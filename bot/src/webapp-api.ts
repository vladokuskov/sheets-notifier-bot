import type { Env } from "./env.js";
import { allowedIds } from "./env.js";
import { db } from "./db/client.js";
import { exchangeCode, storeRefreshToken } from "./google/oauth.js";
import { constantTimeEqual } from "./crypto.js";
import { createBot } from "./bot.js";
import { promptForTab } from "./handlers/add.js";
import type { BotContext } from "./bot.js";
import { Bot } from "grammy";

function checkSecret(req: Request, env: Env): boolean {
  const got = req.headers.get("x-webapp-secret") ?? "";
  return got.length > 0 && constantTimeEqual(got, env.WEBAPP_SHARED_SECRET);
}

export async function webappConnect(req: Request, env: Env): Promise<Response> {
  if (!checkSecret(req, env)) return new Response("forbidden", { status: 403 });
  const body = (await req.json()) as {
    tgid: number;
    code: string;
    redirect_uri: string;
  };
  if (!allowedIds(env).has(Number(body.tgid))) {
    return new Response("not allowed", { status: 403 });
  }
  const conn = db(env);
  const tok = await exchangeCode(env, body.code, body.redirect_uri);
  let googleSub: string | null = null;
  if (tok.id_token) {
    try {
      const payload = JSON.parse(atob(tok.id_token.split(".")[1]!));
      googleSub = payload.sub ?? null;
    } catch {
      // ignore
    }
  }
  await storeRefreshToken(env, conn, Number(body.tgid), tok, googleSub);
  const bot = new Bot(env.BOT_TOKEN);
  await bot.api.sendMessage(Number(body.tgid), "✅ Google підключено!");
  return Response.json({ ok: true });
}

export async function webappPickFiles(req: Request, env: Env): Promise<Response> {
  if (!checkSecret(req, env)) return new Response("forbidden", { status: 403 });
  const body = (await req.json()) as { tgid: number; file_ids: string[] };
  if (!allowedIds(env).has(Number(body.tgid))) {
    return new Response("not allowed", { status: 403 });
  }
  if (!body.file_ids || body.file_ids.length === 0) {
    const bot = new Bot(env.BOT_TOKEN);
    await bot.api.sendMessage(Number(body.tgid), "Ви не обрали жодної таблиці.");
    return Response.json({ ok: true });
  }
  // Build a one-off bot context shim to reuse promptForTab.
  const conn = db(env);
  const bot = createBot(env);
  const fakeCtx = {
    env,
    db: conn,
    from: { id: Number(body.tgid) },
    reply: (text: string, opts?: object) => bot.api.sendMessage(Number(body.tgid), text, opts as never),
  } as unknown as BotContext;
  for (const fid of body.file_ids) {
    try {
      await promptForTab(fakeCtx, fid);
    } catch (err) {
      console.error("promptForTab failed", fid, err);
      await bot.api.sendMessage(
        Number(body.tgid),
        "❌ Не вдалося отримати інформацію про таблицю. Перевірте доступ.",
      );
    }
  }
  return Response.json({ ok: true });
}
