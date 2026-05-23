interface Env {
  GOOGLE_CLIENT_ID: string;
  GOOGLE_API_KEY?: string;
  GOOGLE_APP_ID?: string;
}

export const onRequestGet: PagesFunction<Env> = (ctx) => {
  return Response.json({
    googleClientId: ctx.env.GOOGLE_CLIENT_ID,
    googleApiKey: ctx.env.GOOGLE_API_KEY ?? "",
    googleAppId: ctx.env.GOOGLE_APP_ID ?? "",
  });
};
