export const uk = {
  start: (firstName: string) =>
    `Привіт, ${firstName}! 👋\n\nЯ сповіщатиму вас про зміни у ваших Google Таблицях.\n\nНатисніть кнопку нижче, щоб підключити Google-акаунт і обрати таблиці для відстеження.`,
  connectButton: "🔗 Підключити Google",
  notAllowed: "Доступ обмежено. Зверніться до адміністратора.",
  alreadyConnected:
    "Google вже підключено. Використайте /add щоб додати таблицю, /sheets щоб переглянути активні відстеження.",
  connectFirst: "Спочатку підключіть Google через /start.",
  connectedOk: "✅ Google підключено!",
  noWatches: "У вас поки немає активних відстежень. Використайте /add щоб додати таблицю.",
  watchesHeader: "📋 Активні відстеження:",
  watchLine: (i: number, ss: string, sheet: string, range: string | null) =>
    `${i}. <b>${esc(ss)}</b> → <code>${esc(sheet)}</code>${range ? ` (${esc(range)})` : ""}`,
  removePrompt: "Оберіть, що видалити:",
  removed: "🗑 Відстеження видалено.",
  noSheetsPicked: "Ви не обрали жодної таблиці.",
  pickTabPrompt: (ss: string) => `Оберіть вкладку у таблиці <b>${esc(ss)}</b>:`,
  rangePrompt:
    "Надішліть діапазон у форматі A1 (напр. A1:D50) або /skip, щоб відстежувати всю вкладку.",
  rangeInvalid: "Не схоже на діапазон A1. Спробуйте ще раз або /skip.",
  watchAdded: (ss: string, sheet: string, range: string | null) =>
    `✅ Додано відстеження для <b>${esc(ss)}</b> → <code>${esc(sheet)}</code>${range ? ` (${esc(range)})` : ""}.`,
  watchAddFailed: "❌ Не вдалося додати відстеження. Спробуйте пізніше.",
  settingsHeader: "⚙️ Налаштування",
  settingsCurrent: (qhs: number | null, qhe: number | null, tz: string) => {
    const q =
      qhs !== null && qhe !== null
        ? `Тихі години: з ${pad(qhs)}:00 до ${pad(qhe)}:00 (${tz})`
        : "Тихі години: вимкнено";
    return `${q}\n\nНадішліть /quiet HH-HH щоб увімкнути (напр. /quiet 22-08) або /quiet off щоб вимкнути.`;
  },
  quietSet: (qhs: number, qhe: number) =>
    `✅ Тихі години: з ${pad(qhs)}:00 до ${pad(qhe)}:00.`,
  quietOff: "✅ Тихі години вимкнено.",
  quietInvalid: "Невірний формат. Приклад: /quiet 22-08 або /quiet off.",
  notifTitle: (ss: string, sheet: string) =>
    `🔔 Зміни у <b>${esc(ss)}</b> → вкладка <code>${esc(sheet)}</code>`,
  notifChange: (a1: string, before: string, after: string) =>
    `• <code>${esc(a1)}</code>: ${formatCell(before)} → ${formatCell(after)}`,
  notifMore: (n: number) => `…і ще ${n} змін.`,
  notifOpen: "Відкрити в таблиці",
  cmdDescriptions: {
    start: "Розпочати роботу",
    sheets: "Список активних відстежень",
    add: "Додати нове відстеження",
    remove: "Видалити відстеження",
    settings: "Налаштування (тихі години)",
    logout: "Від'єднати Google",
    help: "Довідка",
  },
  help:
    "Команди:\n" +
    "/start — підключити Google\n" +
    "/add — додати таблицю для відстеження\n" +
    "/sheets — список активних відстежень\n" +
    "/remove — видалити відстеження\n" +
    "/settings — налаштування тихих годин\n" +
    "/logout — від'єднати Google",
  cancelled: "Скасовано.",
};

function pad(n: number): string {
  return n.toString().padStart(2, "0");
}

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function formatCell(v: string): string {
  if (v === "" || v === undefined || v === null) return "<i>(порожньо)</i>";
  const trimmed = v.length > 40 ? v.slice(0, 40) + "…" : v;
  return `"${esc(trimmed)}"`;
}

export { esc };
