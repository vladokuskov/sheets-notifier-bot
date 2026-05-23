export const uk = {
  start: (firstName: string) =>
    `Привіт, ${firstName}! 👋\n\nЯ сповіщатиму вас про зміни у ваших Google Таблицях.\n\nНатисніть кнопку нижче, щоб підключити Google-акаунт і обрати таблиці для відстеження.`,
  connectButton: "🔗 Підключити Google",
  notAllowed: "Доступ обмежено. Зверніться до адміністратора.",
  alreadyConnected: "Google вже підключено. Використайте /add щоб додати таблицю, /sheets щоб переглянути активні відстеження.",
  connectFirst: "Спочатку підключіть Google через /start.",
  pickerOpened: "Відкрив вікно вибору таблиць. Поверніться сюди, коли оберете.",
  connectedOk: "✅ Google підключено!",
  noWatches: "У вас поки немає активних відстежень. Використайте /add щоб додати таблицю.",
  watchesHeader: "📋 Активні відстеження:",
  watchLine: (i: number, ss: string, sheet: string, range: string | null) =>
    `${i}. *${escapeMd(ss)}* → \`${escapeMd(sheet)}\`${range ? ` (${escapeMd(range)})` : ""}`,
  removePrompt: "Оберіть, що видалити:",
  removed: "🗑 Відстеження видалено.",
  addPickPrompt: "Натисніть кнопку нижче, щоб обрати таблиці:",
  addPickButton: "📂 Обрати таблиці",
  noSheetsPicked: "Ви не обрали жодної таблиці.",
  pickTabPrompt: (ss: string) => `Оберіть вкладку у таблиці *${escapeMd(ss)}*:`,
  rangePrompt:
    "Надішліть діапазон у форматі A1 (напр. `A1:D50`) або /skip, щоб відстежувати всю вкладку.",
  rangeInvalid: "Не схоже на діапазон A1. Спробуйте ще раз або /skip.",
  watchAdded: (ss: string, sheet: string, range: string | null) =>
    `✅ Додано відстеження для *${escapeMd(ss)}* → \`${escapeMd(sheet)}\`${range ? ` (${escapeMd(range)})` : ""}.`,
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
    `🔔 Зміни у *${escapeMd(ss)}* → вкладка \`${escapeMd(sheet)}\``,
  notifChange: (a1: string, before: string, after: string) =>
    `• \`${escapeMd(a1)}\`: ${formatCell(before)} → ${formatCell(after)}`,
  notifMore: (n: number) => `…і ще ${n} змін.`,
  notifOpen: "Відкрити в таблиці",
  cmdDescriptions: {
    start: "Розпочати роботу",
    sheets: "Список активних відстежень",
    add: "Додати нове відстеження",
    remove: "Видалити відстеження",
    settings: "Налаштування (тихі години)",
    help: "Довідка",
  },
  help:
    "Команди:\n" +
    "/start — підключити Google\n" +
    "/add — додати таблицю для відстеження\n" +
    "/sheets — список активних відстежень\n" +
    "/remove — видалити відстеження\n" +
    "/settings — налаштування тихих годин",
  cancelled: "Скасовано.",
};

function pad(n: number): string {
  return n.toString().padStart(2, "0");
}

function escapeMd(s: string): string {
  return s.replace(/([_*[\]()~`>#+\-=|{}.!\\])/g, "\\$1");
}

function formatCell(v: string): string {
  if (v === "" || v === undefined || v === null) return "_(порожньо)_";
  const trimmed = v.length > 40 ? v.slice(0, 40) + "…" : v;
  return `"${escapeMd(trimmed)}"`;
}

export { escapeMd };
