import type { BotContext } from "../bot.js";
import { uk } from "../i18n/uk.js";
import { users } from "../db/schema.js";
import { eq } from "drizzle-orm";

export async function settingsHandler(ctx: BotContext): Promise<void> {
  const tgId = ctx.from!.id;
  const [u] = await ctx.db.select().from(users).where(eq(users.telegramId, tgId)).limit(1);
  if (!u) {
    await ctx.reply(uk.connectFirst);
    return;
  }
  await ctx.reply(uk.settingsCurrent(u.quietHoursStart, u.quietHoursEnd, u.tz), {
    parse_mode: "MarkdownV2",
  });
}

export async function quietHandler(ctx: BotContext): Promise<void> {
  const tgId = ctx.from!.id;
  const arg = (ctx.match as string | undefined)?.trim() ?? "";
  if (!arg) {
    await ctx.reply(uk.quietInvalid);
    return;
  }
  if (arg.toLowerCase() === "off") {
    await ctx.db
      .update(users)
      .set({ quietHoursStart: null, quietHoursEnd: null })
      .where(eq(users.telegramId, tgId));
    await ctx.reply(uk.quietOff);
    return;
  }
  const m = arg.match(/^(\d{1,2})\s*-\s*(\d{1,2})$/);
  if (!m) {
    await ctx.reply(uk.quietInvalid);
    return;
  }
  const start = Number(m[1]);
  const end = Number(m[2]);
  if (start < 0 || start > 23 || end < 0 || end > 23 || start === end) {
    await ctx.reply(uk.quietInvalid);
    return;
  }
  await ctx.db
    .update(users)
    .set({ quietHoursStart: start, quietHoursEnd: end })
    .where(eq(users.telegramId, tgId));
  await ctx.reply(uk.quietSet(start, end));
}
