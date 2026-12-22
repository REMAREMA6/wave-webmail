/* Compose window (own contenteditable editor + toolbar, recipient chips, attachments,
 * signature prefill, reply / reply-all / forward / edit-as-new / draft editing). */
window.Compose = (function () {
  "use strict";
  const $ = UI.$, $$ = UI.$$, esc = UI.esc;
  const I = window.ICONS;
  const S = { openTabs: new Set(), idSeq: 0 };

  function appName() { return (window.MailStore.catalog && MailStore.catalog.appName) || "Wave Webmail"; }
  function nextId() { return "n" + Date.now().toString(36) + "-" + (++S.idSeq); }

  function identities() {
    const list = (MailStore.prefs && MailStore.prefs.identities) || [];
    if (!list.length) {
      const u = (MailStore.catalog && MailStore.catalog.user) || {};
      return [{ email: u.login || u.email || "", display: u.name || "", label: "Primary Account (" + (u.name || "") + ", <" + (u.login || u.email || "") + ">)" }];
    }
    return list.map((id, i) => {
      const a = id._attrs || id.attrs || {};
      const email = a.zimbraPrefFromAddress || (MailStore.catalog.user && MailStore.catalog.user.login) || "";
      let disp = String(a.zimbraPrefFromDisplay || "").trim().replace(/[,\s]+$/, "");
      const label = (i === 0 ? "Primary Account" : (id.name || "Account")) + " (" + (disp ? disp + ", " : "") + "<" + email + ">)";
      return { email: email, display: disp, label: label };
    });
  }
  function signatureText() {
    const sig = MailStore.signature && MailStore.signature();
    if (!sig) return "";
    const first = (sig.content && sig.content[0]) || {};
    return first._content || first.content || "";
  }
  function sigHtml() {
    const t = signatureText();
    if (!t) return "";
    return esc(t).replace(/\r?\n/g, "<br>");
  }

  function recipsOf(entry, row) {
    const out = { from: [], to: [], cc: [], bcc: [], replyTo: [] };
    const src = (entry && entry.e && entry.e.length) ? entry.e : ((row && row.e) || []);
    src.forEach((a) => {
      const o = { email: a[0] || "", name: a[1] || "", personal: a[2] || "", type: a[3] || "" };
      if (o.type === "f") out.from.push(o);
      else if (o.type === "t") out.to.push(o);
      else if (o.type === "c") out.cc.push(o);
      else if (o.type === "b") out.bcc.push(o);
      else if (o.type === "r") out.replyTo.push(o);
    });
    return out;
  }
  function emailList(objs) {
    const seen = {}, out = [];
    objs.forEach((o) => {
      const e = (o.email || "").trim();
      if (!e) return;
      const k = e.toLowerCase();
      if (seen[k]) return;
      seen[k] = 1; out.push(e);
    });
    return out;
  }
  function prefixSubject(subject, prefix) {
    const s = String(subject || "").trim();
    const word = prefix.replace(/:\s*$/, "");
    const re = new RegExp("^\\s*" + word + "\\s*:", "i");
    if (re.test(s)) return s;
    return prefix.replace(/:$/, ":") + " " + (s || "<No Subject>");
  }
  function stripSelf(list, selfEmail) {
    const me = (selfEmail || "").toLowerCase();
    return (list || []).filter((o) => (o.email || "").toLowerCase() !== me);
  }
  function quoteHeaderOn(entry, row) {
    const rec = recipsOf(entry, row);
    const from = rec.from[0] || { email: row.fromEmail || "", personal: "", name: "" };
    const fromLabel = from.personal || from.name || row.fromLabel || from.email || "";
    return "On " + UI.formatFullDate(row.date) + ", " + fromLabel + " wrote:";
  }

  function sanitizeRoot(html) {
    const doc = new DOMParser().parseFromString("<div id=\"__r\">" + (html || "") + "</div>", "text/html");
    const root = doc.body.firstElementChild || doc.body;
    root.querySelectorAll("script,style,iframe,object,embed,link,meta,base,form").forEach((n) => n.remove());
    root.querySelectorAll("img").forEach((im) => {
      const src = im.getAttribute("src") || "";
      if (/^(https?:)?\/\//i.test(src)) { im.removeAttribute("src"); im.setAttribute("data-blocked-src", src); }
    });
    root.querySelectorAll("*").forEach((el) => {
      for (const a of Array.from(el.attributes)) {
        if (/^on/i.test(a.name)) el.removeAttribute(a.name);
        if (a.name === "href" && /^\s*javascript:/i.test(a.value)) el.removeAttribute(a.name);
      }
    });
    return root;
  }
  function entryToEditorHtml(entry, row) {
    if (!entry) return "";
    const isPlain = ((entry.ct || "").toLowerCase().indexOf("text/plain") === 0);
    if (isPlain) return "<pre>" + esc(entry.html || "") + "</pre>";
    const rewritten = MailStore.rewriteCids(entry.html || "", row.id, entry.parts || []);
    return sanitizeRoot(rewritten).innerHTML;
  }
  function cleanEditorHtml(html) {
    return sanitizeRoot(html).innerHTML;
  }
  function guessCt(name) {
    const ext = String(name || "").toLowerCase().split(".").pop();
    const map = {
      pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
      txt: "text/plain", zip: "application/zip", doc: "application/msword",
      docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    };
    return map[ext] || "application/octet-stream";
  }
  function byteLen(s) {
    try { return new Blob([s]).size; } catch (e) { return String(s || "").length; }
  }
  function textFragment(text) {
    const t = String(text || "").replace(/\s+/g, " ").trim();
    if (t.length > 140) return t.slice(0, 140) + " ...";
    return t;
  }
  function entryAttachmentParts(entry) {
    const out = [];
    ((entry && entry.parts) || []).forEach((p) => {
      const cd = (p.cd || "").toLowerCase();
      if (cd === "attachment" || (!cd && !p.ci && (p.fn || p.filename))) out.push(p);
    });
    return out;
  }

  function open(opts) {
    opts = opts || {};
    const st = {
      mode: opts.mode || "new",
      row: opts.row || null,
      draftRow: opts.mode === "draft" ? opts.row : null,
      entry: opts.entry || null,
      dirty: false,
      closing: false,
      attachments: [],
      recips: { to: [], cc: [], bcc: [] },
      tab: null
    };
    let tabRef = null;
    const tab = App.openDynamic({
      type: "compose",
      label: "Compose",
      title: appName() + ": Compose",
      beforeClose: () => {
        if (st.closing || !st.dirty) return true;
        if (st.confirmClose) st.confirmClose(st.tab || tabRef);
        return false;
      },
      onClose: () => { S.openTabs.delete(tab); },
      build: (el) => {
        el.classList.add("compose-view");
        (async () => {
          let entry = st.entry;
          if (!entry && st.row) {
            try { entry = await MailApp.getBodyEntry(st.row); } catch (e) { entry = null; }
          }
          st.entry = entry;
          initCompose(el, opts, st, entry);
        })();
      }
    });
    tabRef = tab;
    st.tab = tab;
    S.openTabs.add(tab);
    return tab;
  }

  function initCompose(el, opts, st, entry) {
    const idents = identities();
    const ident = idents[0];
    const mode = st.mode;
    const row = st.row;
    const sig = sigHtml();
    let initialSubject = "";
    let initialBody = "";
    const initialRecips = { to: [], cc: [], bcc: [] };

    if (mode === "new") {
      initialSubject = opts.subject || "";
      initialBody = (opts.body || "") + sig;
    } else if (mode === "draft") {
      initialSubject = row ? (row.subject || "") : "";
      const rec = recipsOf(entry, row);
      initialRecips.to = emailList(rec.to);
      initialRecips.cc = emailList(rec.cc);
      initialRecips.bcc = emailList(rec.bcc);
      initialBody = entryToEditorHtml(entry, row);
    } else if (row) {
      const rec = recipsOf(entry, row);
      const quote = entryToEditorHtml(entry, row);
      const self = ident.email;
      if (mode === "reply") {
        initialSubject = prefixSubject(row.subject, "Re:");
        initialRecips.to = emailList([rec.replyTo[0] || rec.from[0] || { email: row.fromEmail }]);
        initialBody = (sig ? sig + "<div><br></div>" : "") +
          "<div>" + esc(quoteHeaderOn(entry, row)) + "</div>" +
          "<blockquote style=\"margin:0 0 0 .8ex;border-left:1px solid #ccc;padding-left:1ex\">" + quote + "</blockquote>";
      } else if (mode === "replyAll") {
        initialSubject = prefixSubject(row.subject, "Re:");
        const toObjs = [rec.replyTo[0] || rec.from[0] || { email: row.fromEmail }].concat(stripSelf(rec.to, self));
        initialRecips.to = emailList(toObjs);
        initialRecips.cc = emailList(stripSelf(rec.cc, self));
        initialBody = (sig ? sig + "<div><br></div>" : "") +
          "<div>" + esc(quoteHeaderOn(entry, row)) + "</div>" +
          "<blockquote style=\"margin:0 0 0 .8ex;border-left:1px solid #ccc;padding-left:1ex\">" + quote + "</blockquote>";
      } else if (mode === "forward") {
        initialSubject = prefixSubject(row.subject, "Fwd:");
        const from = rec.from[0] || {};
        const fwdHeader =
          "<div>---------- Forwarded message ---------</div>" +
          "<div><b>From:</b> " + esc(from.personal || from.name || row.fromLabel || row.fromEmail || "") + " &lt;" + esc(from.email || row.fromEmail || "") + "&gt;</div>" +
          "<div><b>Date:</b> " + esc(UI.formatFullDate(row.date)) + "</div>" +
          "<div><b>Subject:</b> " + esc(row.subject || "<No Subject>") + "</div>" +
          "<div><b>To:</b> " + esc(rec.to.map((o) => o.email).join(", ")) + "</div><br>";
        initialBody = (sig ? sig + "<div><br></div>" : "") + fwdHeader + quote + "<br>";
      } else { // editNew
        initialSubject = row.subject || "";
        initialRecips.to = emailList(rec.to);
        initialRecips.cc = emailList(rec.cc);
        initialRecips.bcc = emailList(rec.bcc);
        initialBody = quote;
      }
    }
    st.recips = initialRecips;
    const origAtts = entry ? entryAttachmentParts(entry) : [];
    if (opts.attachments && opts.attachments.length) {
      st.attachments = opts.attachments.map((a) => Object.assign({}, a));
    } else if ((mode === "draft") && entry) {
      st.attachments = origAtts.map((p) => ({
        name: p.fn || p.filename || ("Attachment " + p.part),
        size: p.s || 0, ct: p.ct || "", part: p.part,
        file: p.file || "", url: p.url || (p.file ? MailStore.attUrl(row.id, p) : "")
      }));
    }

    el.innerHTML =
      '<div class="compose-row"><div class="compose-label">From:</div><div class="compose-field">' +
        '<select class="identity" data-role="identity" title="From">' +
        idents.map((x) => '<option value="' + esc(x.email) + '">' + esc(x.label) + "</option>").join("") +
        "</select></div></div>" +
      '<div class="compose-row"><div class="compose-label">To:</div><div class="compose-field" data-role="f-to"><input type="text" data-role="in-to" aria-label="To" autocomplete="off"></div></div>' +
      '<div class="compose-row"><div class="compose-label">Cc:</div><div class="compose-field" data-role="f-cc"><input type="text" data-role="in-cc" aria-label="Cc" autocomplete="off"></div></div>' +
      '<div class="compose-row"><div class="compose-label">Bcc:</div><div class="compose-field" data-role="f-bcc"><input type="text" data-role="in-bcc" aria-label="Bcc" autocomplete="off"></div></div>' +
      '<div class="compose-row"><div class="compose-label">Subject:</div><div class="compose-field"><input class="subject" type="text" data-role="subject" aria-label="Subject" autocomplete="off"></div></div>' +
      '<div class="compose-attachbar">' +
        '<button type="button" class="btn compose-attach-btn" data-role="attach" title="Attach a file">' + (I.paperclip || "") + " Attach</button>" +
        '<div class="compose-atts" data-role="files"></div>' +
        '<span class="attach-tip">Tip: drag and drop files from your desktop to add attachments to this message.</span>' +
      "</div>" +
      (origAtts.length && (mode === "reply" || mode === "replyAll" || mode === "forward" || mode === "editNew" || mode === "draft")
        ? '<div class="compose-attachbar"><button type="button" class="btn btn--small" data-role="add-orig-atts">Add attachments from original message</button></div>' : "") +
      '<div class="compose-editor">' +
        '<div class="compose-editor__toolbar" role="toolbar" aria-label="Formatting">' +
          '<select data-cmd="fontName" title="Font"><option value="Arial, Helvetica, sans-serif">Sans Serif</option><option value="Times New Roman, serif">Serif</option><option value="Courier New, monospace">Monospace</option></select>' +
          '<select data-cmd="fontSize" title="Font size"><option value="1">8pt</option><option value="2">10pt</option><option value="3" selected>12pt</option><option value="4">14pt</option><option value="5">18pt</option><option value="6">24pt</option></select>' +
          '<select data-cmd="formatBlock" title="Paragraph style"><option value="P">Paragraph</option><option value="H1">Heading 1</option><option value="H2">Heading 2</option><option value="PRE">Preformatted</option></select>' +
          '<span class="tb-sep"></span>' +
          '<button type="button" class="fmt-btn" data-cmd="bold" title="Bold"><b>B</b></button>' +
          '<button type="button" class="fmt-btn" data-cmd="italic" title="Italic"><i>I</i></button>' +
          '<button type="button" class="fmt-btn" data-cmd="underline" title="Underline"><u>U</u></button>' +
          '<button type="button" class="fmt-btn" data-cmd="strikeThrough" title="Strikethrough"><s>S</s></button>' +
          '<span class="tb-sep"></span>' +
          '<button type="button" class="fmt-btn" data-cmd="insertUnorderedList" title="Bulleted list">•≡</button>' +
          '<button type="button" class="fmt-btn" data-cmd="insertOrderedList" title="Numbered list">1≡</button>' +
          '<button type="button" class="fmt-btn" data-cmd="justifyLeft" title="Align left">≡</button>' +
          '<button type="button" class="fmt-btn" data-cmd="link" title="Insert link">🔗</button>' +
          '<button type="button" class="fmt-btn" data-cmd="removeFormat" title="Remove formatting">Tx</button>' +
        "</div>" +
        '<div class="compose-editor__body" contenteditable="true" role="textbox" aria-multiline="true" spellcheck="true" data-role="editor" aria-label="Message body"></div>' +
      "</div>" +
      '<div class="compose-bottom">' +
        '<button type="button" class="btn btn--primary" data-role="send" title="Send this message">' + (I.send || "") + " Send</button>" +
        '<button type="button" class="btn" data-role="cancel" title="Cancel [Esc]">Cancel</button>' +
        '<button type="button" class="btn" data-role="save" title="Save this message as a draft">Save Draft</button>' +
        '<span class="spacer"></span>' +
        '<button type="button" class="btn" data-role="spell" title="Check spelling">ABC ✓</button>' +
      "</div>";

    const q = (sel) => el.querySelector(sel);
    const subject = q('[data-role=subject]');
    const editor = q('[data-role=editor]');
    const identSel = q('[data-role=identity]');
    const filesEl = q('[data-role=files]');
    const fields = { to: q('[data-role=f-to]'), cc: q('[data-role=f-cc]'), bcc: q('[data-role=f-bcc]') };
    const inputs = { to: q('[data-role=in-to]'), cc: q('[data-role=in-cc]'), bcc: q('[data-role=in-bcc]') };

    subject.value = initialSubject;
    editor.innerHTML = initialBody || "";
    if (idents.length > 1) identSel.value = ident.email;

    const markDirty = () => { st.dirty = true; };

    function currentIdentity() {
      const em = identSel.value;
      return idents.find((x) => x.email === em) || ident;
    }

    /* ----- recipient chips ----- */
    function drawRecips(role) {
      const field = fields[role], input = inputs[role];
      $$(".compose-chip", field).forEach((n) => n.remove());
      st.recips[role].forEach((addr, i) => {
        const chip = document.createElement("span");
        chip.className = "compose-chip";
        chip.innerHTML = esc(addr) + '<button type="button" aria-label="Remove ' + esc(addr) + '">×</button>';
        chip.querySelector("button").addEventListener("click", () => {
          st.recips[role].splice(i, 1);
          drawRecips(role);
          markDirty();
          input.focus();
        });
        field.insertBefore(chip, input);
      });
    }
    function commitInput(role) {
      const input = inputs[role];
      const raw = input.value;
      if (!raw) return;
      raw.split(/[,;\s]+/).forEach((t) => {
        const a = t.trim().replace(/^<|>$/g, "");
        if (!a) return;
        if (a.indexOf("@") === -1) return;
        if (st.recips[role].some((x) => x.toLowerCase() === a.toLowerCase())) return;
        st.recips[role].push(a);
        markDirty();
      });
      input.value = "";
      drawRecips(role);
    }
    function commitAllInputs() { ["to", "cc", "bcc"].forEach(commitInput); }

    Object.keys(fields).forEach((role) => {
      const input = inputs[role];
      drawRecips(role);
      input.addEventListener("input", markDirty);
      input.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === "," || ev.key === ";") {
          ev.preventDefault();
          commitInput(role);
        } else if (ev.key === "Backspace" && input.value === "" && st.recips[role].length) {
          st.recips[role].pop();
          drawRecips(role);
          markDirty();
        } else if (ev.key === "Tab" && input.value.trim()) {
          commitInput(role);
        }
      });
      input.addEventListener("blur", () => commitInput(role));
    });

    subject.addEventListener("input", markDirty);
    identSel.addEventListener("change", markDirty);
    editor.addEventListener("input", markDirty);

    /* ----- attachments ----- */
    function drawFiles() {
      filesEl.innerHTML = "";
      st.attachments.forEach((a, i) => {
        const chip = document.createElement("span");
        chip.className = "compose-file";
        chip.innerHTML = (I.file || "") + '<span class="att__name">' + esc(a.name) + "</span>" +
          '<span class="att__size">(' + esc(UI.formatSize(a.size || 0)) + ")</span>" +
          '<button type="button" aria-label="Remove attachment">×</button>';
        chip.querySelector("button").addEventListener("click", () => {
          st.attachments.splice(i, 1);
          drawFiles();
          markDirty();
        });
        filesEl.appendChild(chip);
      });
    }
    function addFiles(fileList) {
      Array.from(fileList || []).forEach((f) => {
        let url = "";
        try { url = URL.createObjectURL(f); } catch (e) { url = ""; }
        st.attachments.push({ name: f.name, size: f.size || 0, ct: f.type || guessCt(f.name), url: url, file: "" });
        markDirty();
      });
      drawFiles();
    }
    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.multiple = true;
    fileInput.hidden = true;
    fileInput.addEventListener("change", () => { addFiles(fileInput.files); fileInput.value = ""; });
    el.appendChild(fileInput);
    q('[data-role=attach]').addEventListener("click", () => fileInput.click());

    // drag and drop onto editor / attach bar
    const dropTargets = [q(".compose-attachbar"), editor];
    dropTargets.forEach((zone) => {
      zone.addEventListener("dragover", (ev) => { if (ev.dataTransfer && ev.dataTransfer.types && Array.from(ev.dataTransfer.types).indexOf("Files") !== -1) ev.preventDefault(); });
      zone.addEventListener("drop", (ev) => {
        if (ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files.length) { ev.preventDefault(); addFiles(ev.dataTransfer.files); }
      });
    });

    const addOrig = q('[data-role=add-orig-atts]');
    if (addOrig) addOrig.addEventListener("click", () => {
      origAtts.forEach((p) => {
        const name = p.fn || p.filename || ("Attachment " + p.part);
        if (st.attachments.some((a) => a.name === name && String(a.part || "") === String(p.part))) return;
        st.attachments.push({
          name: name, size: p.s || 0, ct: p.ct || guessCt(name), part: p.part,
          file: p.file || "", url: p.url || (p.file ? MailStore.attUrl(row.id, p) : "")
        });
      });
      drawFiles();
      markDirty();
    });

    function buildParts() {
      let nextPart = 2;
      st.attachments.forEach((a) => { const n = parseInt(a.part || "0", 10); if (n >= nextPart) nextPart = n + 1; });
      return st.attachments.map((a) => {
        let partNo = a.part;
        if (!partNo) partNo = String(nextPart++);
        const p = { part: String(partNo), ct: a.ct || guessCt(a.name), cd: "attachment", fn: a.name, s: a.size || 0 };
        if (a.url) p.url = a.url;
        if (a.file) p.file = a.file;
        return p;
      });
    }
    drawFiles();

    /* ----- editor toolbar ----- */
    const toolbar = q(".compose-editor__toolbar");
    toolbar.addEventListener("mousedown", (ev) => {
      // keep editor selection for toolbar buttons / selects
      if (ev.target.closest("button")) ev.preventDefault();
    });
    toolbar.addEventListener("click", (ev) => {
      const b = ev.target.closest("button[data-cmd]");
      if (!b) return;
      const cmd = b.getAttribute("data-cmd");
      editor.focus();
      if (cmd === "link") {
        let saved = null;
        try { const sel = window.getSelection(); if (sel.rangeCount) saved = sel.getRangeAt(0).cloneRange(); } catch (e) {}
        UI.dialog({
          title: "Insert Link",
          body: '<div class="field"><label for="lnk-url">Link URL:</label><input id="lnk-url" type="text" placeholder="https://"></div>',
          buttons: [{ label: "Cancel" }, { label: "OK", primary: true, onClick: (w) => {
            const url = (w.querySelector("#lnk-url").value || "").trim();
            if (!url) return false;
            editor.focus();
            try { if (saved) { const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(saved); } } catch (e) {}
            try { document.execCommand("createLink", false, /^(https?:|mailto:)/i.test(url) ? url : "https://" + url); } catch (e) {}
            markDirty();
          } }]
        });
        return;
      }
      try { document.execCommand(cmd, false, null); } catch (e) {}
      markDirty();
      editor.focus();
    });
    toolbar.querySelectorAll("select[data-cmd]").forEach((sel) => {
      sel.addEventListener("change", () => {
        const cmd = sel.getAttribute("data-cmd");
        editor.focus();
        let val = sel.value;
        try {
          if (cmd === "formatBlock") document.execCommand("formatBlock", false, val);
          else if (cmd === "fontName") document.execCommand("fontName", false, val);
          else if (cmd === "fontSize") document.execCommand("fontSize", false, val);
        } catch (e) {}
        if (cmd === "formatBlock") sel.selectedIndex = 0;
        markDirty();
      });
    });

    q('[data-role=spell]').addEventListener("click", () => {
      editor.spellcheck = !editor.spellcheck;
      UI.toast("Spell check " + (editor.spellcheck ? "on" : "off") + ".");
      editor.focus();
    });

    /* ----- messages / rows ----- */
    function makeRow(id, fid, flags, e, size, subjectText, fragment, attachment) {
      const from = e.find((x) => x[3] === "f") || [currentIdentity().email, currentIdentity().display, currentIdentity().display, "f"];
      return {
        id: id, folderId: fid, subject: subjectText, fragment: fragment, date: Date.now(), size: size,
        flags: flags, unread: false, flagged: false, attachment: !!attachment,
        high: false, low: false, replied: false, forwarded: false,
        e: e, fromEmail: from[0], fromLabel: from[2] || from[1] || from[0], fromName: from[1] || ""
      };
    }
    function buildRecipientArrays() {
      commitAllInputs();
      const ident = currentIdentity();
      const e = [[ident.email, ident.display, ident.display, "f"]];
      st.recips.to.forEach((a) => e.push([a, "", "", "t"]));
      st.recips.cc.forEach((a) => e.push([a, "", "", "c"]));
      st.recips.bcc.forEach((a) => e.push([a, "", "", "b"]));
      return e;
    }

    async function saveDraft(closeAfter) {
      commitAllInputs();
      const ident = currentIdentity();
      const e = buildRecipientArrays();
      const subjectText = subject.value.trim();
      const html = cleanEditorHtml(editor.innerHTML);
      const parts = buildParts();
      const size = byteLen(html) + parts.reduce((n, p) => n + (p.s || 0), 0);
      const fragment = textFragment(editor.innerText || editor.textContent || "");
      const entryObj = { id: "", ct: "text/html", html: html, e: e };
      if (parts.length) entryObj.parts = parts;
      let rowObj = st.draftRow;
      if (rowObj) {
        rowObj.subject = subjectText; rowObj.fragment = fragment; rowObj.date = Date.now(); rowObj.size = size;
        rowObj.flags = "sd"; rowObj.unread = false; rowObj.attachment = parts.length > 0;
        rowObj.e = e;
        const from = e[0];
        rowObj.fromEmail = from[0]; rowObj.fromLabel = from[2] || from[1] || from[0]; rowObj.fromName = from[1] || "";
        entryObj.id = rowObj.id;
        MailApp.registerExtraBody(rowObj.id, entryObj);
        MailApp.refreshListDomOnly();
      } else {
        const id = nextId();
        entryObj.id = id;
        rowObj = makeRow(id, "6", "sd", e, size, subjectText, fragment, parts.length > 0);
        st.draftRow = rowObj;
        await MailApp.addMessage("6", rowObj, entryObj);
      }
      MailApp.updateFolderUI();
      st.dirty = false;
      UI.toast("Message Saved");
      if (closeAfter !== false) {
        st.closing = true;
        App.closeDynamic(st.tab, { force: true });
      }
      return true;
    }

    async function sendMessage() {
      commitAllInputs();
      const total = st.recips.to.length + st.recips.cc.length + st.recips.bcc.length;
      if (total === 0) {
        UI.toast("Please specify at least one recipient.");
        inputs.to.focus();
        return false;
      }
      const e = buildRecipientArrays();
      const subjectText = subject.value.trim();
      const html = cleanEditorHtml(editor.innerHTML);
      const parts = buildParts();
      const size = byteLen(html) + parts.reduce((n, p) => n + (p.s || 0), 0);
      const fragment = textFragment(editor.innerText || editor.textContent || "");
      const id = nextId();
      const entryObj = { id: id, ct: "text/html", html: html, e: e };
      if (parts.length) entryObj.parts = parts;
      const rowObj = makeRow(id, "5", "s", e, size, subjectText, fragment, parts.length > 0);
      await MailApp.addMessage("5", rowObj, entryObj);
      if (st.draftRow) {
        await MailApp.removeRow(st.draftRow);
      }
      MailApp.updateFolderUI();
      MailApp.refreshListDomOnly();
      st.dirty = false;
      UI.toast("Message Sent");
      st.closing = true;
      App.closeDynamic(st.tab, { force: true });
      return true;
    }

    st.confirmClose = (tab) => {
      UI.dialog({
        title: "Save Draft?",
        body: "<p>Save this message as a draft before closing?</p>",
        buttons: [
          { label: "Cancel" },
          { label: "Don't Save", onClick: () => {
            st.dirty = false; st.closing = true;
            App.closeDynamic(tab, { force: true });
          } },
          { label: "Save Draft", primary: true, onClick: () => {
            saveDraft(false).then(() => {
              UI.closeDialog();
              st.closing = true;
              App.closeDynamic(tab, { force: true });
            }).catch((err) => { console.error(err); UI.toast("Could not save draft."); });
            return false;
          } }
        ]
      });
    };

    q('[data-role=send]').addEventListener("click", () => { sendMessage().catch((e) => { console.error(e); UI.toast("Could not send message."); }); });
    q('[data-role=save]').addEventListener("click", () => { saveDraft(true).catch((e) => { console.error(e); UI.toast("Could not save draft."); }); });
    q('[data-role=cancel]').addEventListener("click", () => {
      if (!st.dirty) { st.closing = true; App.closeDynamic(st.tab, { force: true }); }
      else App.closeDynamic(st.tab); // triggers beforeClose guard → Save Draft? dialog
    });

    // focus the first empty recipient field (or subject when replying)
    setTimeout(() => {
      try {
        if (!st.recips.to.length) inputs.to.focus();
        else if (!subject.value) subject.focus();
        else editor.focus();
      } catch (e) {}
    }, 30);
  }

  return { open: open, identities: identities, signatureText: signatureText };
})();
