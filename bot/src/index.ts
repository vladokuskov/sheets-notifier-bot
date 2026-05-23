import { webhookCallback } from "grammy";
import type { Env } from "./env.js";
import { createBot, registerCommands } from "./bot.js";
import { handleDriveWebhook } from "./drive-webhook.js";
import { runCron } from "./cron.js";
import { webappConnect, webappPickFiles } from "./webapp-api.js";

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);

    if (req.method === "POST" && url.pathname === "/telegram/webhook") {
      const bot = createBot(env);
      const handler = webhookCallback(bot, "cloudflare-mod");
      return handler(req);
    }

    if (req.method === "POST" && url.pathname === "/drive/webhook") {
      return handleDriveWebhook(req, env);
    }

    if (req.method === "POST" && url.pathname === "/webapp/connect") {
      return webappConnect(req, env);
    }

    if (req.method === "POST" && url.pathname === "/webapp/pick") {
      return webappPickFiles(req, env);
    }

    // One-shot admin endpoints — protected by WEBAPP_SHARED_SECRET.
    if (req.method === "POST" && url.pathname === "/admin/register-commands") {
      if (req.headers.get("x-webapp-secret") !== env.WEBAPP_SHARED_SECRET) {
        return new Response("forbidden", { status: 403 });
      }
      const bot = createBot(env);
      await registerCommands(bot);
      return Response.json({ ok: true });
    }
    if (req.method === "POST" && url.pathname === "/admin/set-webhook") {
      if (req.headers.get("x-webapp-secret") !== env.WEBAPP_SHARED_SECRET) {
        return new Response("forbidden", { status: 403 });
      }
      const bot = createBot(env);
      await bot.api.setWebhook(`${env.PUBLIC_BASE_URL}/telegram/webhook`, {
        allowed_updates: ["message", "callback_query"],
      });
      return Response.json({ ok: true });
    }

    if (url.pathname === "/healthz") return new Response("ok");

    return new Response("not found", { status: 404 });
  },

  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runCron(env));
  },
};
