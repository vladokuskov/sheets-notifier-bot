import type { BotContext } from "../bot.js";
import { uk } from "../i18n/uk.js";
import { users } from "../db/schema.js";
import { eq } from "drizzle-orm";
import { redis } from "../redis.js";
import { LOGIN_TOKEN_TTL, loginKey } from "../oauth-flow.js";

export async function startHandler(ctx: BotContext): Promise<void> {
  const tgId = ctx.from!.id;
  const [u] = await ctx.db.select().from(users).where(eq(users.telegramId, tgId)).limit(1);
  const isConnected = !!u?.refreshTokenEnc;
  const firstName = ctx.from?.first_name ?? "друже";

  // Issue a single-use login token bound to this Telegram id rather than putting
  // the raw tgid in the URL — so a flow can't be initiated for an arbitrary id.
  const loginToken = crypto.randomUUID();
  await redis(ctx.env).set(loginKey(loginToken), tgId, { ex: LOGIN_TOKEN_TTL });
  const authUrl = `${ctx.env.PUBLIC_BASE_URL}/oauth/start?t=${loginToken}`;

  const text = isConnected
    ? `Google вже підключено ✅\n\nКоманди:\n/add — додати таблицю\n/sheets — список відстежень\n/logout — від'єднати Google\n\nЯкщо хочете перепідключити (наприклад, інший акаунт), натисніть кнопку нижче.`
    : uk.start(firstName);

  await ctx.reply(text, {
    reply_markup: {
      inline_keyboard: [
        [{ text: isConnected ? "🔁 Перепідключити Google" : uk.connectButton, url: authUrl }],
      ],
    },
  });
}
