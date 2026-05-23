import { verifyInitData } from "../_lib/telegram.js";

interface Env {
  BOT_TOKEN: string;
  WORKER_BASE_URL: string;
  WEBAPP_SHARED_SECRET: string;
}

export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  const body = (await ctx.request.json()) as {
    initData: string;
    code: string;
    redirect_uri: string;
  };
  const v = await verifyInitData(body.initData, ctx.env.BOT_TOKEN);
  if (!v.ok || !v.userId) return new Response("invalid initData", { status: 401 });

  const r = await fetch(`${ctx.env.WORKER_BASE_URL}/webapp/connect`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-webapp-secret": ctx.env.WEBAPP_SHARED_SECRET,
    },
    body: JSON.stringify({
      tgid: v.userId,
      code: body.code,
      redirect_uri: body.redirect_uri,
    }),
  });
  if (!r.ok) return new Response(await r.text(), { status: r.status });
  return Response.json({ ok: true });
};
