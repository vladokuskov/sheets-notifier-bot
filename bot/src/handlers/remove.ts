import type { BotContext } from "../bot.js";
import { uk } from "../i18n/uk.js";
import { watches } from "../db/schema.js";
import { and, eq } from "drizzle-orm";
import { getAccessToken } from "../google/oauth.js";
import { stopWatch } from "../google/drive.js";

export async function removeHandler(ctx: BotContext): Promise<void> {
  const tgId = ctx.from!.id;
  const rows = await ctx.db.select().from(watches).where(eq(watches.userId, tgId));
  if (rows.length === 0) {
    await ctx.reply(uk.noWatches);
    return;
  }
  const buttons = rows.map((w) => [
    {
      text: `${w.spreadsheetTitle} → ${w.sheetTitle}${w.rangeA1 ? ` (${w.rangeA1})` : ""}`,
      callback_data: `rm:${w.id}`,
    },
  ]);
  await ctx.reply(uk.removePrompt, { reply_markup: { inline_keyboard: buttons } });
}

export async function removeCallback(ctx: BotContext): Promise<void> {
  const data = ctx.callbackQuery?.data ?? "";
  const m = data.match(/^rm:(\d+)$/);
  if (!m) return;
  const id = Number(m[1]);
  const tgId = ctx.from!.id;
  const [w] = await ctx.db
    .select()
    .from(watches)
    .where(and(eq(watches.id, id), eq(watches.userId, tgId)))
    .limit(1);
  if (!w) {
    await ctx.answerCallbackQuery();
    return;
  }
  if (w.driveChannelId && w.driveResourceId) {
    try {
      const token = await getAccessToken(ctx.env, ctx.db, tgId);
      await stopWatch(token, w.driveChannelId, w.driveResourceId);
    } catch {
      // best effort
    }
  }
  await ctx.db.delete(watches).where(eq(watches.id, id));
  await ctx.answerCallbackQuery();
  await ctx.editMessageText(uk.removed);
}
