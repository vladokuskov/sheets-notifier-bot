import type { Env } from "./env.js";
import { db } from "./db/client.js";
import { snapshots, users, watches } from "./db/schema.js";
import { eq, isNull, lt, or } from "drizzle-orm";
import { redis, KEYS } from "./redis.js";
import { getAccessToken } from "./google/oauth.js";
import { getFileMeta, startWatch, stopWatch } from "./google/drive.js";
import type { SpreadsheetMeta } from "./google/drive.js";
import { getValues, rangeForTab } from "./google/sheets.js";
import { diffGrids } from "./diff.js";
import { hmacHex } from "./crypto.js";
import { sendNotification, buildMessage } from "./notify.js";
import { Bot } from "grammy";

const RENEW_WINDOW_MS = 24 * 60 * 60 * 1000;

export async function runCron(env: Env): Promise<void> {
  const conn = db(env);
  const r = redis(env);
  const bot = new Bot(env.BOT_TOKEN);

  await drainPendingEvents(env, conn, r, bot);
  await pollWatches(env, conn, r, bot);
  await flushDeferred(env, conn, r, bot);
  await renewExpiringChannels(env, conn);
}

// Drive push notifications for Google Sheets are delayed and unreliable (Drive
// only pushes on committed revisions, which can lag by minutes to hours, and
// channels can silently stall). Push alone is therefore not enough to deliver
// notifications promptly. This pass polls each watch's headRevisionId directly
// every cron tick so changes are detected within the cron cadence regardless of
// whether (or when) a push arrives.
async function pollWatches(
  env: Env,
  conn: ReturnType<typeof db>,
  r: ReturnType<typeof redis>,
  bot: Bot,
): Promise<void> {
  const all = await conn.select().from(watches);
  for (const w of all) {
    // Skip watches the push pipeline is already handling, to avoid double work.
    const debounceLeft = await r.ttl(KEYS.debounce(w.id));
    if (debounceLeft > 0) continue;
    if (await r.get(KEYS.lock(w.id))) continue;

    try {
      const token = await getAccessToken(env, conn, w.userId);
      const meta = await getFileMeta(token, w.spreadsheetId);
      if (!meta.headRevisionId || meta.headRevisionId === w.lastRevisionId) continue;

      const lockOk = await r.set(KEYS.lock(w.id), 1, { ex: 60, nx: true });
      if (lockOk !== "OK") continue;
      try {
        await processWatch(env, conn, r, bot, w.id, { token, meta });
      } finally {
        await r.del(KEYS.lock(w.id));
      }
    } catch (err) {
      console.error("pollWatch failed", w.id, err);
    }
  }
}

async function drainPendingEvents(
  env: Env,
  conn: ReturnType<typeof db>,
  r: ReturnType<typeof redis>,
  bot: Bot,
): Promise<void> {
  const allIds = (await r.lrange<number>(KEYS.pendingList, 0, -1)) ?? [];
  if (allIds.length === 0) return;

  const processed = new Set<number>();
  for (const id of allIds) {
    if (processed.has(id)) continue;
    processed.add(id);

    const debounceLeft = await r.ttl(KEYS.debounce(id));
    if (debounceLeft > 0) continue; // still in debounce window

    const lockOk = await r.set(KEYS.lock(id), 1, { ex: 60, nx: true });
    if (lockOk !== "OK") continue;

    try {
      await processWatch(env, conn, r, bot, id);
    } catch (err) {
      console.error("processWatch failed", id, err);
    } finally {
      await r.del(KEYS.lock(id));
      await r.lrem(KEYS.pendingList, 0, id);
    }
  }
}

async function processWatch(
  env: Env,
  conn: ReturnType<typeof db>,
  r: ReturnType<typeof redis>,
  bot: Bot,
  watchId: number,
  pre?: { token?: string; meta?: SpreadsheetMeta },
): Promise<void> {
  const [w] = await conn.select().from(watches).where(eq(watches.id, watchId)).limit(1);
  if (!w) return;

  const token = pre?.token ?? (await getAccessToken(env, conn, w.userId));

  // Cheap revision check — skip if revision unchanged.
  const meta = pre?.meta ?? (await getFileMeta(token, w.spreadsheetId));
  if (meta.headRevisionId && w.lastRevisionId === meta.headRevisionId) {
    return;
  }

  const rng = rangeForTab(w.sheetTitle, w.rangeA1);
  const nextValues = await getValues(token, w.spreadsheetId, rng);
  const [snap] = await conn
    .select()
    .from(snapshots)
    .where(eq(snapshots.watchId, w.id))
    .limit(1);
  const prevValues = (snap?.valuesJson as string[][] | undefined) ?? [];

  const changes = diffGrids(prevValues, nextValues, w.rangeA1, 200);

  await conn
    .insert(snapshots)
    .values({ watchId: w.id, valuesJson: nextValues, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: snapshots.watchId,
      set: { valuesJson: nextValues, updatedAt: new Date() },
    });
  await conn
    .update(watches)
    .set({ lastRevisionId: meta.headRevisionId ?? null })
    .where(eq(watches.id, w.id));

  if (changes.length === 0) return;

  const [u] = await conn.select().from(users).where(eq(users.telegramId, w.userId)).limit(1);
  if (!u) return;

  if (inQuietHours(u.quietHoursStart, u.quietHoursEnd, u.tz)) {
    const built = buildMessage(w, changes);
    const releaseAt = nextQuietEndMs(u.quietHoursEnd!, u.tz);
    await r.zadd(KEYS.deferred(u.telegramId), {
      score: releaseAt,
      member: JSON.stringify({ text: built.text, url: built.url }),
    });
    return;
  }

  await sendNotification(bot, w.userId, w, changes);
}

async function flushDeferred(
  env: Env,
  conn: ReturnType<typeof db>,
  r: ReturnType<typeof redis>,
  bot: Bot,
): Promise<void> {
  const allUsers = await conn.select({ id: users.telegramId }).from(users);
  const now = Date.now();
  for (const { id } of allUsers) {
    const due = (await r.zrange<string[]>(KEYS.deferred(id), 0, now, {
      byScore: true,
    })) ?? [];
    if (due.length === 0) continue;
    for (const item of due) {
      try {
        const { text, url } = JSON.parse(item) as { text: string; url: string };
        await bot.api.sendMessage(id, text, {
          parse_mode: "HTML",
          link_preview_options: { is_disabled: true },
          reply_markup: { inline_keyboard: [[{ text: "Відкрити в таблиці", url }]] },
        });
      } catch (err) {
        console.error("deferred send failed", err);
      }
      await r.zrem(KEYS.deferred(id), item);
    }
  }
}

async function renewExpiringChannels(env: Env, conn: ReturnType<typeof db>): Promise<void> {
  const cutoff = new Date(Date.now() + RENEW_WINDOW_MS);
  const expiring = await conn
    .select()
    .from(watches)
    .where(or(isNull(watches.driveChannelExpiresAt), lt(watches.driveChannelExpiresAt, cutoff)));

  for (const w of expiring) {
    try {
      const token = await getAccessToken(env, conn, w.userId);
      if (w.driveChannelId && w.driveResourceId) {
        await stopWatch(token, w.driveChannelId, w.driveResourceId).catch(() => {});
      }
      const channelId = crypto.randomUUID();
      const channelToken = await hmacHex(env.DRIVE_WATCH_TOKEN_SECRET, String(w.id));
      const address = `${env.PUBLIC_BASE_URL}/drive/webhook`;
      const ch = await startWatch(token, w.spreadsheetId, channelId, address, channelToken);
      await conn
        .update(watches)
        .set({
          driveChannelId: ch.id,
          driveResourceId: ch.resourceId,
          driveChannelExpiresAt: new Date(ch.expiration),
        })
        .where(eq(watches.id, w.id));
    } catch (err) {
      console.error("renew failed", w.id, err);
    }
  }
}

function inQuietHours(start: number | null, end: number | null, tz: string): boolean {
  if (start === null || end === null) return false;
  const hour = currentHourInTz(tz);
  if (start === end) return false;
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}

function currentHourInTz(tz: string): number {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric",
    hour12: false,
  });
  return Number(fmt.format(new Date())) % 24;
}

function nextQuietEndMs(endHour: number, tz: string): number {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric",
    hour12: false,
  });
  const curHour = Number(fmt.format(now)) % 24;
  const hoursAhead = (endHour - curHour + 24) % 24 || 24;
  return now.getTime() + hoursAhead * 60 * 60 * 1000;
}
