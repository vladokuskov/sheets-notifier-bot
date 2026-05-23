import type { BotContext } from "../bot.js";
import { uk } from "../i18n/uk.js";
import { users, watches } from "../db/schema.js";
import { eq } from "drizzle-orm";
import { getAccessToken } from "../google/oauth.js";
import { getSpreadsheet, isValidA1, rangeForTab, getValues } from "../google/sheets.js";
import { getFileMeta, startWatch } from "../google/drive.js";
import { redis } from "../redis.js";
import { hmacHex } from "../crypto.js";
import { snapshots } from "../db/schema.js";

interface PendingPick {
  spreadsheetId: string;
  spreadsheetTitle: string;
  sheetId: number;
  sheetTitle: string;
}

const pendingKey = (tgId: number) => `pendingpick:${tgId}`;

export async function addHandler(ctx: BotContext): Promise<void> {
  const tgId = ctx.from!.id;
  const [u] = await ctx.db.select().from(users).where(eq(users.telegramId, tgId)).limit(1);
  if (!u?.refreshTokenEnc) {
    await ctx.reply(uk.connectFirst);
    return;
  }
  const webAppUrl = `${ctx.env.WEBAPP_URL}/pick?tgid=${tgId}`;
  await ctx.reply(uk.addPickPrompt, {
    reply_markup: {
      inline_keyboard: [[{ text: uk.addPickButton, web_app: { url: webAppUrl } }]],
    },
  });
}

export async function promptForTab(
  ctx: BotContext,
  spreadsheetId: string,
): Promise<void> {
  const tgId = ctx.from!.id;
  const token = await getAccessToken(ctx.env, ctx.db, tgId);
  const info = await getSpreadsheet(token, spreadsheetId);
  const buttons = info.sheets.map((s) => [
    { text: s.title, callback_data: `tab:${spreadsheetId}:${s.sheetId}` },
  ]);
  await ctx.reply(uk.pickTabPrompt(info.title), {
    parse_mode: "MarkdownV2",
    reply_markup: { inline_keyboard: buttons },
  });
}

export async function tabCallback(ctx: BotContext): Promise<void> {
  const data = ctx.callbackQuery?.data ?? "";
  const m = data.match(/^tab:([^:]+):(-?\d+)$/);
  if (!m) return;
  const spreadsheetId = m[1]!;
  const sheetId = Number(m[2]);
  const tgId = ctx.from!.id;
  const token = await getAccessToken(ctx.env, ctx.db, tgId);
  const info = await getSpreadsheet(token, spreadsheetId);
  const tab = info.sheets.find((s) => s.sheetId === sheetId);
  if (!tab) {
    await ctx.answerCallbackQuery();
    return;
  }
  const pending: PendingPick = {
    spreadsheetId,
    spreadsheetTitle: info.title,
    sheetId,
    sheetTitle: tab.title,
  };
  await redis(ctx.env).set(pendingKey(tgId), pending, { ex: 600 });
  await ctx.answerCallbackQuery();
  await ctx.reply(uk.rangePrompt, { parse_mode: "MarkdownV2" });
}

export async function rangeMessage(ctx: BotContext): Promise<boolean> {
  const tgId = ctx.from!.id;
  const r = redis(ctx.env);
  const pending = (await r.get<PendingPick>(pendingKey(tgId))) ?? null;
  if (!pending) return false;
  const text = ctx.message?.text?.trim() ?? "";
  if (!text) return false;
  let rangeA1: string | null = null;
  if (text.toLowerCase() === "/skip") {
    rangeA1 = null;
  } else if (text.startsWith("/")) {
    return false;
  } else if (isValidA1(text)) {
    rangeA1 = text.toUpperCase();
  } else {
    await ctx.reply(uk.rangeInvalid);
    return true;
  }
  await r.del(pendingKey(tgId));
  await finalizeWatch(ctx, pending, rangeA1);
  return true;
}

async function finalizeWatch(
  ctx: BotContext,
  pending: PendingPick,
  rangeA1: string | null,
): Promise<void> {
  const tgId = ctx.from!.id;
  try {
    const token = await getAccessToken(ctx.env, ctx.db, tgId);
    const [inserted] = await ctx.db
      .insert(watches)
      .values({
        userId: tgId,
        spreadsheetId: pending.spreadsheetId,
        spreadsheetTitle: pending.spreadsheetTitle,
        sheetId: pending.sheetId,
        sheetTitle: pending.sheetTitle,
        rangeA1: rangeA1 ?? null,
      })
      .returning();
    if (!inserted) throw new Error("insert failed");

    // Seed snapshot
    const rng = rangeForTab(pending.sheetTitle, rangeA1);
    const values = await getValues(token, pending.spreadsheetId, rng);
    await ctx.db.insert(snapshots).values({ watchId: inserted.id, valuesJson: values });

    // Seed headRevisionId
    const meta = await getFileMeta(token, pending.spreadsheetId);

    // Register drive watch
    const channelId = crypto.randomUUID();
    const channelToken = await hmacHex(ctx.env.DRIVE_WATCH_TOKEN_SECRET, String(inserted.id));
    const address = `${ctx.env.PUBLIC_BASE_URL}/drive/webhook`;
    const ch = await startWatch(token, pending.spreadsheetId, channelId, address, channelToken);

    await ctx.db
      .update(watches)
      .set({
        driveChannelId: ch.id,
        driveResourceId: ch.resourceId,
        driveChannelExpiresAt: new Date(ch.expiration),
        lastRevisionId: meta.headRevisionId ?? null,
      })
      .where(eq(watches.id, inserted.id));

    await ctx.reply(uk.watchAdded(pending.spreadsheetTitle, pending.sheetTitle, rangeA1), {
      parse_mode: "MarkdownV2",
    });
  } catch (err) {
    console.error("finalizeWatch failed", err);
    await ctx.reply(uk.watchAddFailed);
  }
}
