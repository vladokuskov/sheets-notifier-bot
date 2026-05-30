import type { BotContext } from "../bot.js";
import { users, watches } from "../db/schema.js";
import { eq } from "drizzle-orm";
import { getAccessToken } from "../google/oauth.js";
import { stopWatch } from "../google/drive.js";

export async function logoutHandler(ctx: BotContext): Promise<void> {
  const tgId = ctx.from!.id;
  const [u] = await ctx.db.select().from(users).where(eq(users.telegramId, tgId)).limit(1);
  if (!u?.refreshTokenEnc) {
    await ctx.reply("Google не підключено. Нічого видаляти.");
    return;
  }
  const cnt = await ctx.db.select().from(watches).where(eq(watches.userId, tgId));
  await ctx.reply(
    `Ви впевнені, що хочете від'єднати Google?\nБуде зупинено ${cnt.length} відстеження і видалено токени.`,
    {
      reply_markup: {
        inline_keyboard: [
          [
            { text: "✅ Так, від'єднати", callback_data: "logout:yes" },
            { text: "❌ Скасувати", callback_data: "logout:no" },
          ],
        ],
      },
    },
  );
}

export async function logoutCallback(ctx: BotContext): Promise<void> {
  const data = ctx.callbackQuery?.data ?? "";
  const tgId = ctx.from!.id;
  await ctx.answerCallbackQuery();
  if (data === "logout:no") {
    await ctx.editMessageText("Скасовано.");
    return;
  }
  if (data !== "logout:yes") return;

  let stopped = 0;
  let failed = 0;
  try {
    const userWatches = await ctx.db.select().from(watches).where(eq(watches.userId, tgId));
    if (userWatches.length > 0) {
      let token: string | null = null;
      try {
        token = await getAccessToken(ctx.env, ctx.db, tgId);
      } catch {
        token = null;
      }
      for (const w of userWatches) {
        if (token && w.driveChannelId && w.driveResourceId) {
          try {
            await stopWatch(token, w.driveChannelId, w.driveResourceId);
            stopped++;
          } catch {
            failed++;
          }
        }
      }
    }
    // Delete watches (cascade removes snapshots).
    await ctx.db.delete(watches).where(eq(watches.userId, tgId));
    // Delete user row (clears tokens).
    await ctx.db.delete(users).where(eq(users.telegramId, tgId));

    const note = failed > 0 ? ` (${stopped} зупинено, ${failed} не вдалося)` : "";
    await ctx.editMessageText(
      `✅ Google від'єднано${note}. Надішліть /start, щоб підключити знову.`,
    );
  } catch (err) {
    console.error("logout failed", err);
    const msg = err instanceof Error ? err.message : String(err);
    await ctx.editMessageText(`❌ Не вдалося від'єднати:\n${msg}`);
  }
}
