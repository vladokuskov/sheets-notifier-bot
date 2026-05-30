import type { Env } from "./env.js";
import { allowedIds } from "./env.js";
import { db } from "./db/client.js";
import { exchangeCode, storeRefreshToken, SCOPES } from "./google/oauth.js";
import { redis } from "./redis.js";
import { sha256Hex, constantTimeEqual } from "./crypto.js";
import { Bot } from "grammy";

const STATE_TTL = 600; // 10 min
export const LOGIN_TOKEN_TTL = 600; // 10 min
const stateKey = (s: string) => `oauthstate:${s}`;
export const loginKey = (t: string) => `logintoken:${t}`;
const NONCE_COOKIE = "oauth_nonce";

interface StateData {
  tgid: number;
  nonceHash: string;
}

function redirectUri(env: Env): string {
  return `${env.PUBLIC_BASE_URL}/oauth/callback`;
}

function expiredPage(): Response {
  return htmlPage(
    "Сесія застаріла",
    "Посилання застаріло або вже використане. Поверніться в Telegram і надішліть /start ще раз.",
  );
}

export async function oauthStart(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const token = url.searchParams.get("t");
  if (!token) return expiredPage();

  const r = redis(env);
  // Resolve the single-use login token to a tgid and consume it immediately.
  const tgidRaw = await r.get<number | string>(loginKey(token));
  if (tgidRaw === null || tgidRaw === undefined) return expiredPage();
  await r.del(loginKey(token));

  const tgid = Number(tgidRaw);
  if (!tgid || !allowedIds(env).has(tgid)) {
    return htmlPage("Доступ обмежено", "Цей бот недоступний для вашого Telegram-акаунта.");
  }

  // Bind the flow to this browser: stash a nonce hash with the state and hand the
  // raw nonce to the browser as an HttpOnly cookie. The callback must present it.
  const state = crypto.randomUUID();
  const nonce = crypto.randomUUID();
  const data: StateData = { tgid, nonceHash: await sha256Hex(nonce) };
  await r.set(stateKey(state), data, { ex: STATE_TTL });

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
  return new Response(null, {
    status: 302,
    headers: {
      location: googleUrl,
      "set-cookie": `${NONCE_COOKIE}=${nonce}; HttpOnly; Secure; SameSite=Lax; Path=/oauth; Max-Age=${STATE_TTL}`,
    },
  });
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
  const data = await r.get<StateData>(stateKey(state));
  if (!data) return expiredPage();
  await r.del(stateKey(state));

  // Verify the same browser that started the flow is completing it: the nonce
  // cookie must hash to the value bound to this state. This blocks account-linking
  // CSRF where a victim's Google consent gets stored under an attacker's tgid.
  const cookieNonce = readCookie(req, NONCE_COOKIE);
  if (!cookieNonce || !constantTimeEqual(await sha256Hex(cookieNonce), data.nonceHash)) {
    return htmlPage(
      "Помилка перевірки",
      "Не вдалося підтвердити сесію браузера. Поверніться в Telegram і надішліть /start ще раз.",
    );
  }

  const tgid = Number(data.tgid);
  if (!tgid || !allowedIds(env).has(tgid)) {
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
      { "set-cookie": `${NONCE_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/oauth; Max-Age=0` },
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

function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return null;
}

function htmlPage(title: string, body: string, extraHeaders?: Record<string, string>): Response {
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
    headers: { "content-type": "text/html; charset=utf-8", ...extraHeaders },
  });
}
