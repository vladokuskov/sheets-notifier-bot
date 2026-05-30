export interface WatchChannel {
  id: string;
  resourceId: string;
  expiration: number;
}

export async function startWatch(
  accessToken: string,
  fileId: string,
  channelId: string,
  address: string,
  token: string,
  ttlMs = 7 * 24 * 60 * 60 * 1000,
): Promise<WatchChannel> {
  const expiration = Date.now() + ttlMs;
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/watch`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        id: channelId,
        type: "web_hook",
        address,
        token,
        expiration,
      }),
    },
  );
  if (!res.ok) throw new Error(`drive watch failed: ${res.status} ${await res.text()}`);
  const j = (await res.json()) as { id: string; resourceId: string; expiration: string };
  return { id: j.id, resourceId: j.resourceId, expiration: Number(j.expiration) };
}

export async function stopWatch(
  accessToken: string,
  channelId: string,
  resourceId: string,
): Promise<void> {
  const res = await fetch("https://www.googleapis.com/drive/v3/channels/stop", {
    method: "POST",
    headers: {
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ id: channelId, resourceId }),
  });
  // 204 expected; ignore 404 (already gone).
  if (!res.ok && res.status !== 404) {
    throw new Error(`drive channels.stop failed: ${res.status} ${await res.text()}`);
  }
}

export interface SpreadsheetMeta {
  id: string;
  name: string;
  headRevisionId?: string;
}

export async function getFileMeta(accessToken: string, fileId: string): Promise<SpreadsheetMeta> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,headRevisionId`,
    { headers: { authorization: `Bearer ${accessToken}` } },
  );
  if (!res.ok) throw new Error(`drive files.get failed: ${res.status} ${await res.text()}`);
  return (await res.json()) as SpreadsheetMeta;
}

export interface SpreadsheetListItem {
  id: string;
  name: string;
}

export async function listSpreadsheets(
  accessToken: string,
  pageSize = 50,
): Promise<SpreadsheetListItem[]> {
  const params = new URLSearchParams({
    q: "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false",
    fields: "files(id,name)",
    orderBy: "modifiedTime desc",
    pageSize: String(pageSize),
  });
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`drive files.list failed: ${res.status} ${await res.text()}`);
  const j = (await res.json()) as { files?: SpreadsheetListItem[] };
  return j.files ?? [];
}
