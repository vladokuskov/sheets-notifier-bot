import type { Env } from "./env.js";
import { allowedIds } from "./env.js";
import { db } from "./db/client.js";
import { exchangeCode, storeRefreshToken, SCOPES } from "./google/oauth.js";
import { redis } from "./redis.js";
import { Bot } from "grammy";

const STATE_TTL = 600; // 10 min
const stateKey = (s: string) => `oauthstate:${s}`;

function redirectUri(env: Env): string {
  return `${env.PUBLIC_BASE_URL}/oauth/callback`;
}

export async function oauthStart(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const tgid = Number(url.searchParams.get("tgid"));
  if (!tgid || !allowedIds(env).has(tgid)) {
    return htmlPage("Доступ обмежено", "Цей бот недоступний для вашого Telegram-акаунта.");
  }
  const state = crypto.randomUUID();
  await redis(env).set(stateKey(state), tgid, { ex: STATE_TTL });

  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(env),
    response_type: "code",
    scope: SCOPES,
    access_type: "offline",
    prompt: "consent",
    state,
    include_granted_scopes: "true",
  });
  const googleUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
  return Response.redirect(googleUrl, 302);
}

export async function oauthCallback(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const errorParam = url.searchParams.get("error");

  if (errorParam) {
    return htmlPage("Помилка авторизації", `Google повернув помилку: ${escapeHtml(errorParam)}.`);
  }
  if (!code || !state) {
    return htmlPage("Помилка", "Відсутній параметр code або state.");
  }

  const r = redis(env);
  const tgidRaw = await r.get<number | string>(stateKey(state));
  if (tgidRaw === null || tgidRaw === undefined) {
    return htmlPage(
      "Сесія застаріла",
      "Посилання застаріло або вже використане. Поверніться в Telegram і надішліть /start ще раз.",
    );
  }
  const tgid = Number(tgidRaw);
  await r.del(stateKey(state));

  if (!allowedIds(env).has(tgid)) {
    return htmlPage("Доступ обмежено", "Цей бот недоступний для вашого Telegram-акаунта.");
  }

  try {
    const tok = await exchangeCode(env, code, redirectUri(env));
    let googleSub: string | null = null;
    if (tok.id_token) {
      try {
        const payload = JSON.parse(atob(tok.id_token.split(".")[1]!));
        googleSub = payload.sub ?? null;
      } catch {
        // ignore
      }
    }
    await storeRefreshToken(env, db(env), tgid, tok, googleSub);
    const bot = new Bot(env.BOT_TOKEN);
    await bot.api.sendMessage(
      tgid,
      "✅ Google підключено! Надішліть /add щоб обрати таблицю для відстеження.",
    );
    return htmlPage(
      "Готово! ✅",
      "Google підключено. Можете закрити цю вкладку та повернутися в Telegram.",
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("oauth callback error", err);
    return htmlPage("Не вдалося підключити Google", escapeHtml(msg));
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function htmlPage(title: string, body: string): Response {
  const html = `<!doctype html>
<html lang="uk">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: -apple-system, system-ui, sans-serif; max-width: 480px; margin: 40px auto; padding: 0 16px; line-height: 1.5; color: #111; background: #fff; }
    @media (prefers-color-scheme: dark) { body { background: #111; color: #eee; } }
    h1 { font-size: 1.25rem; }
    p { font-size: 1rem; }
  </style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <p>${body}</p>
</body>
</html>`;
  return new Response(html, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}
