import { Redis } from "@upstash/redis/cloudflare";
import type { Env } from "./env.js";

export function redis(env: Env): Redis {
  return new Redis({
    url: env.UPSTASH_REDIS_REST_URL,
    token: env.UPSTASH_REDIS_REST_TOKEN,
  });
}

export const KEYS = {
  pendingList: "events:pending",
  debounce: (watchId: number) => `debounce:${watchId}`,
  lock: (watchId: number) => `lock:${watchId}`,
  deferred: (userId: number) => `deferred:${userId}`,
  oauthState: (state: string) => `oauth:${state}`,
};
