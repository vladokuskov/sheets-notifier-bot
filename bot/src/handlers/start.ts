import type { BotContext } from "../bot.js";
import { uk } from "../i18n/uk.js";
import { users } from "../db/schema.js";
import { eq } from "drizzle-orm";

export async function startHandler(ctx: BotContext): Promise<void> {
  const tgId = ctx.from!.id;
  const [u] = await ctx.db.select().from(users).where(eq(users.telegramId, tgId)).limit(1);
  const webAppUrl = `${ctx.env.WEBAPP_URL}/?tgid=${tgId}`;
  const firstName = ctx.from?.first_name ?? "друже";
  if (u && u.refreshTokenEnc) {
    await ctx.reply(uk.alreadyConnected);
    return;
  }
  await ctx.reply(uk.start(firstName), {
    reply_markup: {
      inline_keyboard: [[{ text: uk.connectButton, web_app: { url: webAppUrl } }]],
    },
  });
}
