import type { BotContext } from "../bot.js";
import { uk } from "../i18n/uk.js";
import { users, watches, snapshots } from "../db/schema.js";
import { eq } from "drizzle-orm";
import { getAccessToken } from "../google/oauth.js";
import { getSpreadsheet, isValidA1, rangeForTab, getValues } from "../google/sheets.js";
import { getFileMeta, listSpreadsheets, startWatch } from "../google/drive.js";
import { redis } from "../redis.js";
import { hmacHex } from "../crypto.js";

interface PendingPick {
  spreadsheetId: string;
  spreadsheetTitle: string;
  sheetId: number;
  sheetTitle: string;
}

const pendingKey = (tgId: number) => `pendingpick:${tgId}`;
const PAGE_SIZE = 20;

export async function addHandler(ctx: BotContext): Promise<void> {
  const tgId = ctx.from!.id;
  const [u] = await ctx.db.select().from(users).where(eq(users.telegramId, tgId)).limit(1);
  if (!u?.refreshTokenEnc) {
    await ctx.reply(uk.connectFirst);
    return;
  }
  await showSpreadsheetList(ctx, 0);
}

async function showSpreadsheetList(ctx: BotContext, page: number): Promise<void> {
  const tgId = ctx.from!.id;
  try {
    const token = await getAccessToken(ctx.env, ctx.db, tgId);
    const files = await listSpreadsheets(token, 100);
    if (files.length === 0) {
      await ctx.reply("У вашому Google Drive не знайдено жодної таблиці.");
      return;
    }
    const start = page * PAGE_SIZE;
    const slice = files.slice(start, start + PAGE_SIZE);
    const buttons = slice.map((f) => [
      { text: truncate(f.name, 60), callback_data: `ss:${f.id}` },
    ]);
    const nav: { text: string; callback_data: string }[] = [];
    if (page > 0) nav.push({ text: "◀️ Назад", callback_data: `ssp:${page - 1}` });
    if (start + PAGE_SIZE < files.length)
      nav.push({ text: "Далі ▶️", callback_data: `ssp:${page + 1}` });
    if (nav.length) buttons.push(nav);

    const header = `Оберіть таблицю (${start + 1}–${start + slice.length} з ${files.length}):`;
    if (ctx.callbackQuery?.message) {
      await ctx.editMessageText(header, { reply_markup: { inline_keyboard: buttons } });
    } else {
      await ctx.reply(header, { reply_markup: { inline_keyboard: buttons } });
    }
  } catch (err) {
    console.error("listSpreadsheets failed", err);
    await ctx.reply("❌ Не вдалося отримати список таблиць. Спробуйте /start, щоб переконатися, що Google підключено.");
  }
}

export async function spreadsheetPageCallback(ctx: BotContext): Promise<void> {
  const data = ctx.callbackQuery?.data ?? "";
  const m = data.match(/^ssp:(\d+)$/);
  if (!m) return;
  await ctx.answerCallbackQuery();
  await showSpreadsheetList(ctx, Number(m[1]));
}

export async function spreadsheetCallback(ctx: BotContext): Promise<void> {
  const data = ctx.callbackQuery?.data ?? "";
  const m = data.match(/^ss:(.+)$/);
  if (!m) return;
  const spreadsheetId = m[1]!;
  const tgId = ctx.from!.id;
  await ctx.answerCallbackQuery();
  try {
    const token = await getAccessToken(ctx.env, ctx.db, tgId);
    const info = await getSpreadsheet(token, spreadsheetId);
    const buttons = info.sheets.map((s) => [
      { text: s.title, callback_data: `tab:${spreadsheetId}:${s.sheetId}` },
    ]);
    await ctx.editMessageText(uk.pickTabPrompt(info.title), {
      parse_mode: "HTML",
      reply_markup: { inline_keyboard: buttons },
    });
  } catch (err) {
    console.error("getSpreadsheet failed", err);
    await ctx.reply("❌ Не вдалося отримати інформацію про таблицю.");
  }
}

export async function tabCallback(ctx: BotContext): Promise<void> {
  const data = ctx.callbackQuery?.data ?? "";
  const m = data.match(/^tab:([^:]+):(-?\d+)$/);
  if (!m) return;
  const spreadsheetId = m[1]!;
  const sheetId = Number(m[2]);
  const tgId = ctx.from!.id;
  await ctx.answerCallbackQuery();
  try {
    const token = await getAccessToken(ctx.env, ctx.db, tgId);
    const info = await getSpreadsheet(token, spreadsheetId);
    const tab = info.sheets.find((s) => s.sheetId === sheetId);
    if (!tab) return;
    const pending: PendingPick = {
      spreadsheetId,
      spreadsheetTitle: info.title,
      sheetId,
      sheetTitle: tab.title,
    };
    await redis(ctx.env).set(pendingKey(tgId), pending, { ex: 600 });
    await ctx.reply(uk.rangePrompt);
  } catch (err) {
    console.error("tabCallback failed", err);
    await ctx.reply("❌ Не вдалося обрати вкладку.");
  }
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

    const rng = rangeForTab(pending.sheetTitle, rangeA1);
    const values = await getValues(token, pending.spreadsheetId, rng);
    await ctx.db.insert(snapshots).values({ watchId: inserted.id, valuesJson: values });

    const meta = await getFileMeta(token, pending.spreadsheetId);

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
      parse_mode: "HTML",
    });
  } catch (err) {
    console.error("finalizeWatch failed", err);
    const msg = err instanceof Error ? err.message : String(err);
    await ctx.reply(`❌ Не вдалося додати відстеження.\n\n${truncate(msg, 350)}`);
  }
}

function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}
