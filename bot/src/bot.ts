import { Bot, Context } from "grammy";
import type { Env } from "./env.js";
import { allowedIds } from "./env.js";
import type { DB } from "./db/client.js";
import { db } from "./db/client.js";
import { whitelistMiddleware } from "./middleware/whitelist.js";
import { uk } from "./i18n/uk.js";
import { startHandler } from "./handlers/start.js";
import { sheetsHandler } from "./handlers/sheets.js";
import {
  addHandler,
  tabCallback,
  rangeMessage,
  spreadsheetCallback,
  spreadsheetPageCallback,
} from "./handlers/add.js";
import { removeHandler, removeCallback } from "./handlers/remove.js";
import { settingsHandler, quietHandler } from "./handlers/settings.js";
import { logoutHandler, logoutCallback } from "./handlers/logout.js";

export interface CustomCtx {
  env: Env;
  db: DB;
}

export type BotContext = Context & CustomCtx;

export function createBot(env: Env): Bot<BotContext> {
  const bot = new Bot<BotContext>(env.BOT_TOKEN);
  const conn = db(env);

  bot.use(async (ctx, next) => {
    ctx.env = env;
    ctx.db = conn;
    await next();
  });

  bot.use(whitelistMiddleware(allowedIds(env)));

  bot.command("start", startHandler);
  bot.command("sheets", sheetsHandler);
  bot.command("add", addHandler);
  bot.command("remove", removeHandler);
  bot.command("settings", settingsHandler);
  bot.command("quiet", quietHandler);
  bot.command("logout", logoutHandler);
  bot.command("help", (ctx) => ctx.reply(uk.help));
  bot.command("cancel", async (ctx) => {
    const { redis, KEYS: _ } = await import("./redis.js");
    await redis(env).del(`pendingpick:${ctx.from!.id}`);
    await ctx.reply(uk.cancelled);
  });
  bot.command("skip", async (ctx) => {
    const handled = await rangeMessage(ctx);
    if (!handled) await ctx.reply(uk.cancelled);
  });

  bot.callbackQuery(/^ss:/, spreadsheetCallback);
  bot.callbackQuery(/^ssp:/, spreadsheetPageCallback);
  bot.callbackQuery(/^tab:/, tabCallback);
  bot.callbackQuery(/^rm:/, removeCallback);
  bot.callbackQuery(/^logout:/, logoutCallback);

  bot.on("message:text", async (ctx, next) => {
    const handled = await rangeMessage(ctx);
    if (!handled) await next();
  });

  bot.catch((err) => {
    console.error("bot error", err);
  });

  return bot;
}

export async function registerCommands(bot: Bot<BotContext>): Promise<void> {
  await bot.api.setMyCommands([
    { command: "start", description: uk.cmdDescriptions.start },
    { command: "sheets", description: uk.cmdDescriptions.sheets },
    { command: "add", description: uk.cmdDescriptions.add },
    { command: "remove", description: uk.cmdDescriptions.remove },
    { command: "settings", description: uk.cmdDescriptions.settings },
    { command: "logout", description: uk.cmdDescriptions.logout },
    { command: "help", description: uk.cmdDescriptions.help },
  ]);
}
