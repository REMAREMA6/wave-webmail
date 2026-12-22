/* Wave Webmail data access layer — the single place that knows the pack layout.
 *
 * Everything the UI shows comes through MailStore, so adapting the clone to another
 * mailbox means changing the files under data/ and, if needed, this file.
 *
 * Pack format (data/*.js):  window.__PACK__="<base64 of a gzip JSON file>"
 *   catalog.js           window.MAIL_CATALOG  folders snapshot, user, snapshot time
 *   prefs.js             window.MAIL_PREFS    preference attrs, signatures, identities, filters, calendar, tasks
 *   lists/<fid>.js       {folder, rows:[[id,subject,fragment,dateMs,size,flags,recipients],...]}
 *   bodies/<fid>/<nnn>.js {folder, chunk, msgs:[{id,ct,html,parts?,inv?},...]}  20 messages per chunk
 *   contacts.js          {contacts:[[id,fileAs,attrs,date],...], recent:[...], emailed:[...]}
 *   att/<msgId>/<part>__<name>   raw attachment / inline-image binaries
 */
window.MailStore = (function () {
  "use strict";
  const CATALOG = window.MAIL_CATALOG || {};
  const PREFS = window.MAIL_PREFS || {};
  const CHUNK = 20;

  /* ---------- pack loading ---------- */
  let queue = Promise.resolve();
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = () => { s.remove(); resolve(); };
      s.onerror = () => { s.remove(); reject(new Error("Could not load " + src)); };
      document.head.appendChild(s);
    });
  }
  function b64ToBytes(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  async function gunzipToText(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    return await new Response(stream).text();
  }
  function loadPack(src) {
    const job = queue.then(async () => {
      window.__PACK__ = null;
      await loadScript(src);
      const b64 = window.__PACK__;
      window.__PACK__ = null;
      if (!b64) throw new Error("Empty data pack: " + src);
      return JSON.parse(await gunzipToText(b64ToBytes(b64)));
    });
    queue = job.then(() => {}, () => {});
    return job;
  }

  /* ---------- folders ---------- */
  const folders = (CATALOG.folders || []).map((f) => Object.assign({}, f));
  function folderById(id) { return folders.find((f) => String(f.id) === String(id)); }

  /* ---------- lists ---------- */
  const listCache = {}, listPromises = {}, indexCache = {};
  function mapRow(fid, t) {
    const flags = t[5] || "";
    let fromEmail = "", fromLabel = "", fromName = "";
    const rec = t[6] || [];
    for (let i = 0; i < rec.length; i++) {
      const r = rec[i];
      if (r[3] === "f") {
        fromEmail = r[0] || "";
        fromName = r[1] || "";
        fromLabel = r[2] || r[1] || r[0] || "";
        break;
      }
    }
    return {
      id: String(t[0]), folderId: String(fid),
      subject: t[1] || "", fragment: t[2] || "", date: t[3] || 0, size: t[4] || 0,
      flags: flags,
      unread: flags.indexOf("u") !== -1,
      flagged: flags.indexOf("f") !== -1,
      attachment: flags.indexOf("a") !== -1,
      high: flags.indexOf("!") !== -1,
      low: flags.indexOf("?") !== -1,
      replied: flags.indexOf("r") !== -1,
      forwarded: flags.indexOf("w") !== -1,
      e: rec,
      fromEmail: fromEmail, fromLabel: fromLabel, fromName: fromName
    };
  }

  function loadList(fid) {
    fid = String(fid);
    if (listCache[fid]) return Promise.resolve(listCache[fid]);
    if (!listPromises[fid]) {
      listPromises[fid] = loadPack("data/lists/" + fid + ".js").then((pack) => {
        const rows = pack.rows.map((t) => mapRow(fid, t));
        listCache[fid] = rows;
        const idx = new Map();
        rows.forEach((r, i) => idx.set(r.id, i));
        indexCache[fid] = idx;
        return rows;
      }).catch(() => {
        // A folder created in this session has no list pack on disk: treat as empty.
        const rows = [];
        listCache[fid] = rows;
        indexCache[fid] = new Map();
        return rows;
      });
    }
    return listPromises[fid];
  }

  function recipientObjects(row) {
    const out = { from: null, to: [], cc: [], bcc: [], replyTo: [] };
    (row.e || []).forEach((r) => {
      const o = { email: r[0] || "", name: r[1] || "", personal: r[2] || "", type: r[3] || "", label: r[2] || r[1] || r[0] || "" };
      if (o.type === "f") { if (!out.from) out.from = o; }
      else if (o.type === "t") out.to.push(o);
      else if (o.type === "c") out.cc.push(o);
      else if (o.type === "b") out.bcc.push(o);
      else if (o.type === "r") out.replyTo.push(o);
    });
    if (!out.from) out.from = { email: row.fromEmail, name: row.fromName, personal: "", type: "f", label: row.fromLabel };
    return out;
  }

  /* ---------- bodies ---------- */
  const chunkCache = new Map(), chunkPromises = new Map();
  async function getBody(fid, id) {
    fid = String(fid); id = String(id);
    const rows = await loadList(fid);
    const idx = indexCache[fid].get(id);
    if (idx === undefined) throw new Error("Message is not in folder list");
    const chunk = Math.floor(idx / CHUNK);
    const key = fid + ":" + chunk;
    let map = chunkCache.get(key);
    if (!map) {
      let p = chunkPromises.get(key);
      if (!p) {
        const file = "data/bodies/" + fid + "/" + ("00000" + chunk).slice(-5) + ".js";
        p = loadPack(file).then((pack) => {
          const m = new Map();
          (pack.msgs || []).forEach((x) => m.set(String(x.id), x));
          return m;
        });
        chunkPromises.set(key, p);
      }
      map = await p;
      chunkPromises.delete(key);
      chunkCache.set(key, map);
      if (chunkCache.size > 30) chunkCache.delete(chunkCache.keys().next().value);
    }
    const entry = map.get(id);
    if (!entry) throw new Error("Message body was not captured");
    entry._fid = fid;
    return entry;
  }

  function attUrl(msgId, part) {
    return "data/att/" + msgId + "/" + part.file;
  }

  /* ---------- contacts ---------- */
  let contactsPromise = null;
  function sortContacts(list) {
    return list.sort((a, b) => {
      const fa = a.fileAs.toLowerCase(), fb = b.fileAs.toLowerCase();
      if (fa < fb) return -1;
      if (fa > fb) return 1;
      return Number(a.id) - Number(b.id);
    });
  }
  function mapContact(folder, t) {
    const attrs = t[2] || {};
    const fileAs = t[1] || "";
    const first = attrs.firstName || "", last = attrs.lastName || "";
    let displayName = "";
    if (first || last) displayName = (first + " " + last).trim();
    else if (attrs.fullName) displayName = attrs.fullName;
    else if (fileAs) displayName = fileAs;
    else if (attrs.email) displayName = attrs.email;
    else displayName = "<No Name>";
    return {
      id: String(t[0]), folder: folder, fileAs: fileAs, attrs: attrs, date: t[3] || 0,
      listLabel: fileAs || (first || last ? (first + " " + last).trim() : displayName),
      displayName: displayName
    };
  }
  function loadContacts() {
    if (!contactsPromise) {
      contactsPromise = loadPack("data/contacts.js").then((pack) => {
        const contacts = sortContacts((pack.contacts || []).map((t) => mapContact("258", t)));
        const recent = sortContacts((pack.recent || []).map((t) => mapContact("257", t)));
        const emailed = sortContacts((pack.emailed || []).map((t) => mapContact("13", t)));
        return { contacts: contacts, recent: recent, emailed: emailed };
      });
    }
    return contactsPromise;
  }

  /* ---------- prefs / catalog ---------- */
  function pref(key, fallback) {
    const a = PREFS.attrs || {};
    return a[key] === undefined || a[key] === null ? fallback : a[key];
  }
  function prefBool(key, fallback) {
    const v = pref(key, undefined);
    if (v === undefined) return fallback;
    return String(v).toLowerCase() === "true" || v === true;
  }
  function signature() {
    const list = PREFS.signatures || [];
    return list.length ? list[0] : null;
  }

  /* ---------- inline cid: rewriting ---------- */
  function stripCi(ci) { return String(ci || "").replace(/^<|>$/g, ""); }
  function decodeSafe(s) { try { return decodeURIComponent(s); } catch (e) { return s; } }
  function rewriteCids(html, msgId, parts) {
    if (!html || html.indexOf("cid:") === -1 || !parts || !parts.length) return html;
    const map = new Map();
    parts.forEach((p) => {
      if (!p.ci || !p.file) return;
      const key = stripCi(p.ci);
      const url = attUrl(msgId, p);
      map.set(key.toLowerCase(), url);
      map.set(encodeURIComponent(key).toLowerCase(), url);
    });
    return html.replace(/cid:([^"'\s)>]+)/gi, (m, ref) => {
      const r = decodeSafe(ref).replace(/^<|>$/g, "");
      const hit = map.get(r.toLowerCase()) || map.get(encodeURIComponent(r).toLowerCase());
      return hit || m;
    });
  }

  return {
    catalog: CATALOG, folders: folders, prefs: PREFS,
    folderById: folderById,
    loadList: loadList,
    recipientObjects: recipientObjects,
    getBody: getBody,
    attUrl: attUrl,
    loadContacts: loadContacts,
    pref: pref, prefBool: prefBool, signature: signature,
    rewriteCids: rewriteCids
  };
})();
