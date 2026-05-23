import type { Env } from "./env.js";
import { db } from "./db/client.js";
import { watches } from "./db/schema.js";
import { eq } from "drizzle-orm";
import { redis, KEYS } from "./redis.js";
import { hmacHex, constantTimeEqual } from "./crypto.js";

export async function handleDriveWebhook(req: Request, env: Env): Promise<Response> {
  const state = req.headers.get("X-Goog-Resource-State");
  const channelId = req.headers.get("X-Goog-Channel-ID");
  const token = req.headers.get("X-Goog-Channel-Token");

  // sync = initial handshake; ignore.
  if (state === "sync" || !channelId || !token) {
    return new Response(null, { status: 200 });
  }

  const conn = db(env);
  const [w] = await conn
    .select()
    .from(watches)
    .where(eq(watches.driveChannelId, channelId))
    .limit(1);
  if (!w) {
    return new Response(null, { status: 200 });
  }

  const expected = await hmacHex(env.DRIVE_WATCH_TOKEN_SECRET, String(w.id));
  if (!constantTimeEqual(expected, token)) {
    return new Response("bad token", { status: 401 });
  }

  const r = redis(env);
  // 30s debounce per watch. SET NX EX 30 — only newest event will trigger a diff after 30s.
  const setRes = await r.set(KEYS.debounce(w.id), Date.now(), { ex: 30, nx: true });
  // Track the watch id in the pending set so cron knows what to look at.
  // Use a plain list with dedupe via debounce key — push only on the first event.
  if (setRes === "OK") {
    await r.rpush(KEYS.pendingList, w.id);
  }
  return new Response(null, { status: 200 });
}
