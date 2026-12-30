export const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function page(title: string, body: string, notice = "") {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>
body{font:15px/1.5 system-ui,sans-serif;margin:0 auto;max-width:640px;padding:16px;background:#f4f5f7;color:#1c2430}
section{background:#fff;border:1px solid #dfe3e8;border-radius:8px;padding:16px;margin:0 0 16px}
h1{font-size:20px}h2{font-size:16px;margin:0 0 8px}
label{display:block;margin:8px 0}
input,textarea{display:block;width:100%;box-sizing:border-box;padding:9px;border:1px solid #c3cad3;border-radius:6px;font:inherit}
button{padding:8px 14px;border:0;border-radius:6px;background:#1f5fbf;color:#fff;font:inherit;cursor:pointer}
button.plain{background:#e6e9ee;color:#1c2430}
.row{display:flex;justify-content:space-between;gap:8px;align-items:center;border-top:1px solid #eef0f3;padding:8px 0;overflow-wrap:anywhere}
.row form{margin:0}.muted{color:#647083;font-size:13px}.notice{background:#fff6d6;border:1px solid #ecd27a;border-radius:8px;padding:10px}
code{overflow-wrap:anywhere}
</style></head><body><h1>${esc(title)}</h1>${notice ? `<p class="notice">${esc(notice)}</p>` : ""}${body}</body></html>`;
}

export const loginPage = (notice = "") =>
  page("Back office", `<section><form method="post" action="/login">
<label>Password<input type="password" name="password" required autofocus></label>
<button>Sign in</button></form></section>`, notice);

export const confirmPage = (gmail: string, person: string, pending: string) =>
  page("Connect Gmail", `<section><p>Connect <b>${esc(gmail)}</b> to the mail account <b>${esc(person)}</b>?</p>
<p class="muted">That account will be able to read and send this Gmail. If you do not recognise ${esc(person)}, close this tab.</p>
<form method="post" action="/oauth/confirm"><input type="hidden" name="pending" value="${esc(pending)}"><button>Connect</button></form></section>`);

export const recoveryPage = (username: string, link: string) =>
  page("Recovery link", `<section><p>Send this link to <b>${esc(username)}</b>. It works once, only with that username, for 24 hours.</p>
<label>Link<input id="link" value="${esc(link)}" readonly onfocus="this.select()"></label>
<button type="button" onclick="const i=document.getElementById('link');i.select();navigator.clipboard.writeText(i.value).then(()=>this.textContent='Copied')">Copy link</button></section>
<p><a href="/">Back to the back office</a></p>`);

export function home(d: {
  redirectUri: string; settings: Record<string, string>; footer: string; users: any[];
  accounts: any[]; messages: any[]; counts: any[]; stopped: string[]; notice: string;
}) {
  const s = d.settings;
  return page("Back office", `
<section><h2>Google OAuth client</h2>
<p class="muted">In Google Cloud, add this as an authorised redirect URI:<br><code>${esc(d.redirectUri)}</code></p>
<form method="post" action="/settings/google">
<label>Client ID<input name="client_id" value="${esc(s.client_id)}" required autocomplete="off"></label>
<label>Client secret<input type="password" name="client_secret" autocomplete="new-password" placeholder="${s.client_secret ? "Saved. Leave empty to keep it" : ""}" ${s.client_secret ? "" : "required"}></label>
<button>Save</button></form></section>

<section><h2>People</h2>
${d.users.map((u) => `<div class="row"><span>${esc(u.email)}</span>
<span style="display:flex;gap:8px"><form method="post" action="/users/recovery"><input type="hidden" name="id" value="${u.id}"><button>Create recovery link</button></form>
<form method="post" action="/users/remove" onsubmit="return confirm('Remove this person and all their data?')"><input type="hidden" name="id" value="${u.id}"><button class="plain">Remove</button></form></span></div>`).join("") || '<p class="muted">Nobody has signed up yet.</p>'}</section>

<section><h2>Gmail accounts</h2>
${d.accounts.map((a) => `<div class="row"><span>${esc(a.email)}<br><span class="muted">${a.owner ? `${esc(a.owner)} · ` : ""}${a.status === "ok" ? (a.resting ? "Hit a Gmail limit, resting" : "Ready") : "Sign-in expired: connect it again"}</span></span>
<form method="post" action="/accounts/remove"><input type="hidden" name="id" value="${a.id}"><button class="plain">Remove</button></form></div>`).join("") || '<p class="muted">None yet.</p>'}
<p class="muted">Each person adds their own Gmail on the mail site, under Preferences, Accounts.</p></section>

<section><h2>Sending</h2>
<form method="post" action="/settings/sending">
<label>Seconds between emails (for each person)<input type="number" name="gap_seconds" min="1" value="${esc(s.gap_seconds ?? 5)}"></label>
<label>Line added under every email<textarea name="footer" rows="2">${esc(d.footer)}</textarea></label>
<button>Save</button></form></section>

<section><h2>Stop list</h2><p class="muted">Addresses here are never emailed.</p>
<form method="post" action="/stop/add"><label>Email<input type="email" name="email" required></label><button>Add</button></form>
${d.stopped.map((e) => `<div class="row"><span>${esc(e)}</span><form method="post" action="/stop/remove"><input type="hidden" name="email" value="${esc(e)}"><button class="plain">Remove</button></form></div>`).join("")}</section>

<section><h2>Recent emails</h2>
<p class="muted">${d.counts.map((c) => `${esc(c.status)}: ${c.n}`).join(" · ") || "Nothing sent yet."}</p>
${d.messages.map((m) => `<div class="row"><span>${esc(m.recipient)}<br><span class="muted">${esc(m.subject)}${m.error ? ` · ${esc(m.error)}` : ""}</span></span><span>${esc(m.status)}</span></div>`).join("")}
${d.counts.some((c) => c.status === "queued") ? '<form method="post" action="/queue/cancel"><button class="plain">Cancel queued emails</button></form>' : ""}</section>
<form method="post" action="/logout"><button class="plain">Sign out</button></form>`, d.notice);
}
