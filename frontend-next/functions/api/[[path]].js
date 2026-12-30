// Cloudflare Pages: passes /api/* to the back office, so visitors only ever see
// this site's own address. The "backend-server=2" cookie picks server 2.
export async function onRequest({ request, env }) {
  const second = /(?:^|;\s*)backend-server=2(?:;|$)/.test(request.headers.get("cookie") ?? "");
  const base = (second && env.BACKOFFICE_URL_2) || env.BACKOFFICE_URL_1 || env.BACKOFFICE_URL;
  if (!base) return Response.json({ error: "The back office address is not set." }, { status: 500 });
  const { pathname, search } = new URL(request.url);
  const target = base.replace(/\/$/, "") + pathname + search;
  return fetch(new Request(target, request), { redirect: "manual" });
}
