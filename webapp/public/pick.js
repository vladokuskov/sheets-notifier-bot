// Picker flow: request a short-lived access token with drive.file scope, open Picker,
// post chosen file ids to /api/pick. The picker creates an implicit grant of the
// picked files under the user's drive.file consent.

const statusEl = document.getElementById("status");
const btn = document.getElementById("pick");

const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();

let cfg;

async function getConfig() {
  const r = await fetch("/api/config");
  if (!r.ok) throw new Error("config fetch failed");
  return r.json();
}

async function waitFor(cond, ms = 50) {
  while (!cond()) await new Promise((r) => setTimeout(r, ms));
}

async function loadPicker() {
  await new Promise((res) => gapi.load("picker", res));
}

function getAccessToken() {
  return new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: cfg.googleClientId,
      scope: "https://www.googleapis.com/auth/drive.file",
      callback: (resp) => {
        if (resp.error) reject(new Error(resp.error));
        else resolve(resp.access_token);
      },
    });
    client.requestAccessToken();
  });
}

function openPicker(accessToken) {
  return new Promise((resolve) => {
    const view = new google.picker.View(google.picker.ViewId.SPREADSHEETS);
    const picker = new google.picker.PickerBuilder()
      .enableFeature(google.picker.Feature.MULTISELECT_ENABLED)
      .setOAuthToken(accessToken)
      .setDeveloperKey(cfg.googleApiKey || "")
      .setAppId(cfg.googleAppId || "")
      .addView(view)
      .setLocale("uk")
      .setCallback((data) => {
        if (data.action === google.picker.Action.PICKED) {
          resolve(data.docs.map((d) => d.id));
        } else if (data.action === google.picker.Action.CANCEL) {
          resolve([]);
        }
      })
      .build();
    picker.setVisible(true);
  });
}

async function main() {
  if (!tg?.initData) {
    statusEl.textContent = "Цю сторінку слід відкривати з Telegram.";
    return;
  }
  cfg = await getConfig();
  await waitFor(() => window.google?.accounts?.oauth2 && window.gapi);
  await loadPicker();
  statusEl.textContent = "Натисніть, щоб обрати таблиці.";
  btn.hidden = false;

  btn.onclick = async () => {
    try {
      statusEl.textContent = "Очікую токен Google…";
      const accessToken = await getAccessToken();
      statusEl.textContent = "Відкриваю вибір…";
      const fileIds = await openPicker(accessToken);
      if (fileIds.length === 0) {
        statusEl.textContent = "Нічого не обрано.";
        return;
      }
      statusEl.textContent = "Надсилаю до бота…";
      const r = await fetch("/api/pick", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ initData: tg.initData, file_ids: fileIds }),
      });
      if (!r.ok) throw new Error(await r.text());
      statusEl.textContent = "Готово! Поверніться до чату, щоб обрати вкладки.";
      setTimeout(() => tg.close(), 1500);
    } catch (e) {
      statusEl.textContent = "Помилка: " + e.message;
    }
  };
}

main().catch((e) => {
  statusEl.textContent = "Помилка: " + e.message;
});
