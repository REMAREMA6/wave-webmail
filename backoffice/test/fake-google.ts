// Stands in for Google's two endpoints so the flow can be tested without real credentials.
const real = globalThis.fetch;
export const outbox: string[] = [];
globalThis.fetch = (async (input: any, init?: any) => {
  const url = String(input);
  if (url.startsWith("https://oauth2.googleapis.com/")) {
    const p = new URLSearchParams(init.body);
    if (p.get("grant_type") === "refresh_token") return Response.json({ access_token: "a" });
    const id = Buffer.from(JSON.stringify({ email: "me@gmail.com" })).toString("base64url");
    return Response.json({ scope: "email https://www.googleapis.com/auth/gmail.send", id_token: `x.${id}.y`, refresh_token: "r" });
  }
  if (url.startsWith("https://gmail.googleapis.com/")) {
    outbox.push(Buffer.from(JSON.parse(init.body).raw, "base64url").toString());
    return Response.json({ id: "1" });
  }
  return real(input, init);
}) as typeof fetch;
