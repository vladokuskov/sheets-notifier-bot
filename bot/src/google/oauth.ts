import { eq } from "drizzle-orm";
import type { DB } from "../db/client.js";
import { users } from "../db/schema.js";
import { decryptString, encryptString } from "../crypto.js";
import type { Env } from "../env.js";

export const SCOPES = [
  "https://www.googleapis.com/auth/drive.metadata.readonly",
  "https://www.googleapis.com/auth/spreadsheets.readonly",
  "openid",
  "email",
].join(" ");

export interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope: string;
  token_type: string;
  id_token?: string;
}

export async function exchangeCode(
  env: Env,
  code: string,
  redirectUri: string,
): Promise<TokenResponse> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) throw new Error(`oauth token exchange failed: ${res.status} ${await res.text()}`);
  return (await res.json()) as TokenResponse;
}

async function refresh(env: Env, refreshToken: string): Promise<TokenResponse> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) throw new Error(`oauth refresh failed: ${res.status} ${await res.text()}`);
  return (await res.json()) as TokenResponse;
}

export async function getAccessToken(env: Env, db: DB, telegramId: number): Promise<string> {
  const [u] = await db.select().from(users).where(eq(users.telegramId, telegramId)).limit(1);
  if (!u || !u.refreshTokenEnc) throw new Error("user has no Google connection");

  const skewMs = 60_000;
  if (u.accessToken && u.accessTokenExpiresAt && u.accessTokenExpiresAt.getTime() - Date.now() > skewMs) {
    return u.accessToken;
  }
  const refreshToken = await decryptString(u.refreshTokenEnc, env.WORKER_ENC_KEY);
  const t = await refresh(env, refreshToken);
  const expiresAt = new Date(Date.now() + t.expires_in * 1000);
  await db
    .update(users)
    .set({ accessToken: t.access_token, accessTokenExpiresAt: expiresAt })
    .where(eq(users.telegramId, telegramId));
  return t.access_token;
}

export async function storeRefreshToken(
  env: Env,
  db: DB,
  telegramId: number,
  tok: TokenResponse,
  googleSub: string | null,
): Promise<void> {
  if (!tok.refresh_token) {
    throw new Error(
      "no refresh_token in response — ensure access_type=offline and prompt=consent on the auth URL",
    );
  }
  const enc = await encryptString(tok.refresh_token, env.WORKER_ENC_KEY);
  const expiresAt = new Date(Date.now() + tok.expires_in * 1000);
  await db
    .insert(users)
    .values({
      telegramId,
      googleSub,
      refreshTokenEnc: enc,
      accessToken: tok.access_token,
      accessTokenExpiresAt: expiresAt,
    })
    .onConflictDoUpdate({
      target: users.telegramId,
      set: {
        googleSub,
        refreshTokenEnc: enc,
        accessToken: tok.access_token,
        accessTokenExpiresAt: expiresAt,
      },
    });
}
