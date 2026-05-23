export interface Env {
  BOT_TOKEN: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  NEON_DATABASE_URL: string;
  UPSTASH_REDIS_REST_URL: string;
  UPSTASH_REDIS_REST_TOKEN: string;
  WORKER_ENC_KEY: string;
  WEBAPP_SHARED_SECRET: string;
  ALLOWED_TELEGRAM_IDS: string;
  WEBAPP_URL: string;
  PUBLIC_BASE_URL: string;
  DRIVE_WATCH_TOKEN_SECRET: string;
}

export function allowedIds(env: Env): Set<number> {
  return new Set(
    env.ALLOWED_TELEGRAM_IDS.split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => Number(s)),
  );
}
