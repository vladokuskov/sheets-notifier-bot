import type { BotContext } from "../bot.js";
import { uk } from "../i18n/uk.js";
import { watches } from "../db/schema.js";
import { eq } from "drizzle-orm";

export async function sheetsHandler(ctx: BotContext): Promise<void> {
  const tgId = ctx.from!.id;
  const rows = await ctx.db.select().from(watches).where(eq(watches.userId, tgId));
  if (rows.length === 0) {
    await ctx.reply(uk.noWatches);
    return;
  }
  const lines = [uk.watchesHeader];
  rows.forEach((w, i) =>
    lines.push(uk.watchLine(i + 1, w.spreadsheetTitle, w.sheetTitle, w.rangeA1)),
  );
  await ctx.reply(lines.join("\n"), { parse_mode: "MarkdownV2" });
}
