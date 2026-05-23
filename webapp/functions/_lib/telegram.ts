// Validate Telegram WebApp initData per https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app

const enc = new TextEncoder();

async function hmacRawKey(keyBytes: ArrayBuffer, message: string): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return crypto.subtle.sign("HMAC", key, enc.encode(message));
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function verifyInitData(
  initData: string,
  botToken: string,
  maxAgeSec = 24 * 60 * 60,
): Promise<{ ok: boolean; userId?: number; reason?: string }> {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return { ok: false, reason: "no hash" };
  params.delete("hash");

  const dataCheckString = [...params.entries()]
    .map(([k, v]) => `${k}=${v}`)
    .sort()
    .join("\n");

  // secret_key = HMAC_SHA256("WebAppData", bot_token)
  const stage1 = await hmacRawKey(enc.encode("WebAppData"), botToken);
  const sig = await hmacRawKey(stage1, dataCheckString);
  if (toHex(sig) !== hash) return { ok: false, reason: "bad hash" };

  const authDate = Number(params.get("auth_date") ?? 0);
  if (!authDate || Date.now() / 1000 - authDate > maxAgeSec) {
    return { ok: false, reason: "stale" };
  }

  const userRaw = params.get("user");
  if (!userRaw) return { ok: false, reason: "no user" };
  try {
    const u = JSON.parse(userRaw) as { id: number };
    return { ok: true, userId: u.id };
  } catch {
    return { ok: false, reason: "bad user json" };
  }
}
