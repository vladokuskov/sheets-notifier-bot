// Connect flow: OAuth code → POST initData + code to Pages Function /api/connect.
const SCOPES =
  "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/spreadsheets.readonly openid email";

const statusEl = document.getElementById("status");
const btn = document.getElementById("connect");

const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();

async function getConfig() {
  const r = await fetch("/api/config");
  if (!r.ok) throw new Error("config fetch failed");
  return r.json();
}

async function waitForGsi() {
  while (!window.google?.accounts?.oauth2) {
    await new Promise((r) => setTimeout(r, 50));
  }
}

async function main() {
  if (!tg || !tg.initData) {
    statusEl.textContent = "Цю сторінку слід відкривати з Telegram.";
    return;
  }
  const cfg = await getConfig();
  await waitForGsi();
  statusEl.textContent = "Натисніть кнопку, щоб авторизуватися в Google.";
  btn.hidden = false;

  btn.onclick = () => {
    statusEl.textContent = "Очікую підтвердження від Google…";
    const client = google.accounts.oauth2.initCodeClient({
      client_id: cfg.googleClientId,
      scope: SCOPES,
      ux_mode: "popup",
      redirect_uri: "postmessage",
      access_type: "offline",
      prompt: "consent",
      callback: async (resp) => {
        if (resp.error) {
          statusEl.textContent = "Помилка: " + resp.error;
          return;
        }
        try {
          const r = await fetch("/api/connect", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              initData: tg.initData,
              code: resp.code,
              redirect_uri: "postmessage",
            }),
          });
          if (!r.ok) throw new Error(await r.text());
          statusEl.textContent = "Готово! Зараз перейдемо до вибору таблиць…";
          location.href = "/pick.html";
        } catch (e) {
          statusEl.textContent = "Помилка: " + e.message;
        }
      },
    });
    client.requestCode();
  };
}

main().catch((e) => {
  statusEl.textContent = "Помилка: " + e.message;
});
