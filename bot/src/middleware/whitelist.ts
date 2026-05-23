import type { MiddlewareFn } from "grammy";
import type { BotContext } from "../bot.js";
import { uk } from "../i18n/uk.js";

export function whitelistMiddleware(allowed: Set<number>): MiddlewareFn<BotContext> {
  return async (ctx, next) => {
    const id = ctx.from?.id;
    if (!id || !allowed.has(id)) {
      if (ctx.chat) await ctx.reply(uk.notAllowed);
      return;
    }
    await next();
  };
}
