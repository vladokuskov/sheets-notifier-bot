import type { Bot } from "grammy";
import { uk } from "./i18n/uk.js";
import type { CellChange } from "./diff.js";
import type { Watch } from "./db/schema.js";

const MAX_INLINE = 10;

export function buildMessage(watch: Watch, changes: CellChange[]): { text: string; url: string } {
  const lines = [uk.notifTitle(watch.spreadsheetTitle, watch.sheetTitle)];
  for (const c of changes.slice(0, MAX_INLINE)) {
    lines.push(uk.notifChange(c.a1, c.before, c.after));
  }
  if (changes.length > MAX_INLINE) {
    lines.push(uk.notifMore(changes.length - MAX_INLINE));
  }
  const url = sheetDeepLink(watch.spreadsheetId, watch.sheetId, changes[0]?.a1 ?? watch.rangeA1);
  return { text: lines.join("\n"), url };
}

export function sheetDeepLink(
  spreadsheetId: string,
  gid: number,
  a1?: string | null,
): string {
  const range = a1 ? `&range=${encodeURIComponent(a1)}` : "";
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit#gid=${gid}${range}`;
}

export async function sendNotification(
  bot: Bot,
  chatId: number,
  watch: Watch,
  changes: CellChange[],
): Promise<void> {
  if (changes.length === 0) return;
  const { text, url } = buildMessage(watch, changes);
  await bot.api.sendMessage(chatId, text, {
    parse_mode: "MarkdownV2",
    link_preview_options: { is_disabled: true },
    reply_markup: {
      inline_keyboard: [[{ text: uk.notifOpen, url }]],
    },
  });
}
