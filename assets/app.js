/* Hearts From Friends — front-end logic (original code) */
(function () {
  "use strict";
  const STICKER_EMOJI = { heart: "❤️", rose: "🌹", star: "⭐", gift: "🎁", kiss: "💋", bear: "🧸", cupid: "💘", chocolate: "🍫" };
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];

  function fillerId() {
    let id = localStorage.getItem("hff_filler_id");
    if (!id) { id = "f_" + Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem("hff_filler_id", id); }
    return id;
  }
  async function api(path, options) {
    const res = await fetch(path, { headers: { "content-type": "application/json" }, ...options });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
    return data;
  }
  function show(el, msg) { if (!el) return; el.textContent = msg; el.style.display = msg ? "block" : "none"; }

  /* ---------- Home: create calendar ---------- */
  const createForm = $("#createForm");
  if (createForm) {
    let style = "blush";
    $$(".style-opt").forEach((opt) => opt.addEventListener("click", () => {
      style = opt.dataset.style;
      $$(".style-opt").forEach((o) => o.setAttribute("aria-checked", String(o === opt)));
    }));
    // Welcome back: calendars made on this device
    const mine = JSON.parse(localStorage.getItem("hff_mine") || "[]");
    if (mine.length) {
      const box = $("#welcomeBack");
      box.style.display = "block";
      $("#myCalendars").innerHTML = mine.map((c) =>
        `<p><a href="/c/${c.code}">${escapeHtml(c.name)}'s calendar</a> <span class="code-chip">${c.code}</span></p>`).join("");
    }
    createForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = $("#createBtn"), errBox = $("#createError");
      show(errBox, ""); btn.disabled = true; btn.textContent = "Making your hearts…";
      try {
        const name = $("#nameInput").value.trim();
        const data = await api("/api/calendars", { method: "POST", body: JSON.stringify({ name, style }) });
        localStorage.setItem("hff_owner_" + data.code, data.ownerToken);
        const list = JSON.parse(localStorage.getItem("hff_mine") || "[]");
        list.unshift({ code: data.code, name }); localStorage.setItem("hff_mine", JSON.stringify(list.slice(0, 10)));
        location.href = "/c/" + data.code;
      } catch (err) {
        show(errBox, err.message); btn.disabled = false; btn.textContent = "Create my calendar";
      }
    });
    const codeForm = $("#codeForm");
    if (codeForm) codeForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const code = $("#codeInput").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (code) location.href = "/c/" + code;
    });
  }

  /* ---------- Calendar page ---------- */
  const grid = $("#heartsGrid");
  if (grid) initCalendar();

  async function initCalendar() {
    const code = (location.pathname.match(/\/c\/([A-Za-z0-9]+)/) || [])[1]
      || new URLSearchParams(location.search).get("code") || "";
    const errBox = $("#calError");
    if (!code) { show(errBox, "No calendar code in this link."); return; }
    let cal;
    try { cal = await api("/api/calendars/" + encodeURIComponent(code.toUpperCase())); }
    catch (err) { show(errBox, err.message); $("#calTitle").textContent = "Calendar not found"; return; }

    document.body.dataset.style = cal.style;
    document.title = `${cal.name}'s 14 Hearts of February | Hearts From Friends`;
    $("#calTitle").textContent = `${cal.name}'s 14 Hearts`;
    $("#calSub").textContent = cal.filledCount >= 14
      ? "Every heart is filled. Open one a day from February 1 to 14."
      : `${cal.filledCount} of 14 hearts filled — pick an empty heart and hide a note for ${cal.name}.`;
    $("#calCode").textContent = cal.code;
    const shareUrl = location.origin + "/c/" + cal.code;
    $("#shareLink").value = shareUrl;

    const isOwner = !!localStorage.getItem("hff_owner_" + cal.code);
    if (isOwner) $("#ownerTools").style.display = "block";

    renderHearts(cal, isOwner);
    wireShare(cal, shareUrl);
  }

  function renderHearts(cal, isOwner) {
    grid.innerHTML = "";
    for (let day = 1; day <= 14; day++) {
      const h = cal.hearts[day] || { filled: false };
      const btn = document.createElement("button");
      btn.className = "heart-cell" + (h.filled ? "" : " empty");
      btn.setAttribute("aria-label", h.filled ? `February ${day}, filled by ${h.from}` : `February ${day}, empty — tap to fill`);
      btn.innerHTML = `<span class="heart-shape wrap-${h.wrapping || "classic"}">
          <span class="feb">Feb</span><span class="day">${day}</span>
          ${h.filled
            ? `<span class="sticker">${STICKER_EMOJI[h.sticker] || "❤️"}</span><span class="from">${escapeHtml(h.from)}</span>`
            : `<span class="from">Tap to fill</span>`}
        </span>`;
      btn.addEventListener("click", () => {
        if (!h.filled) openFillDialog(cal, day);
        else openHeartDialog(cal, day, h, isOwner);
      });
      grid.appendChild(btn);
    }
  }

  /* Fill dialog */
  let fillState = { sticker: "heart", wrapping: "classic" };
  function openFillDialog(cal, day) {
    fillState = { sticker: "heart", wrapping: "classic", day };
    $("#fillTitle").textContent = `Hide a note in February ${day}`;
    $("#fillError").style.display = "none"; $("#fillSuccess").style.display = "none";
    $$(".sticker-opt").forEach((o) => o.setAttribute("aria-checked", String(o.dataset.sticker === "heart")));
    $$("input[name=wrapping]").forEach((r) => { r.checked = r.value === "classic"; });
    $("#fillDialog").showModal();
  }
  $$(".sticker-opt").forEach((opt) => opt.addEventListener("click", () => {
    fillState.sticker = opt.dataset.sticker;
    $$(".sticker-opt").forEach((o) => o.setAttribute("aria-checked", String(o === opt)));
  }));
  const fillForm = $("#fillForm");
  if (fillForm) fillForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errBox = $("#fillError"), okBox = $("#fillSuccess");
    show(errBox, "");
    const wrapping = ($("input[name=wrapping]:checked") || {}).value || "classic";
    if (wrapping !== "classic") { // paid wrapping: hearts packs placeholder
      $("#fillDialog").close(); $("#packsDialog").showModal(); return;
    }
    const btn = $("#fillBtn"); btn.disabled = true;
    try {
      const code = $("#calCode").textContent;
      await api(`/api/calendars/${code}/hearts/${fillState.day}`, {
        method: "POST",
        body: JSON.stringify({
          from: $("#fromInput").value.trim(),
          note: $("#noteInput").value.trim(),
          sticker: fillState.sticker, wrapping, fillerId: fillerId(),
        }),
      });
      show(okBox, "Hidden! They will read it on February " + fillState.day + ".");
      setTimeout(() => location.reload(), 1400);
    } catch (err) { show(errBox, err.message); btn.disabled = false; }
  });
  const noteInput = $("#noteInput");
  if (noteInput) noteInput.addEventListener("input", () => {
    $("#noteCount").textContent = noteInput.value.length + " / 200";
  });

  /* Open / view dialog */
  async function openHeartDialog(cal, day, h, isOwner) {
    const dlg = $("#openDialog");
    $("#openTitle").textContent = `February ${day} — from ${h.from}`;
    const body = $("#openBody");
    if (h.opened && h.note) {
      body.innerHTML = `<p style="font-size:2rem;margin:.2em 0">${STICKER_EMOJI[h.sticker] || "❤️"}</p><p>${escapeHtml(h.note)}</p>`;
    } else if (isOwner) {
      body.innerHTML = "<p>Checking the lock…</p>";
      try {
        const data = await api(`/api/calendars/${cal.code}/open/${day}`, {
          method: "POST",
          body: JSON.stringify({ ownerToken: localStorage.getItem("hff_owner_" + cal.code) }),
        });
        body.innerHTML = `<p style="font-size:2rem;margin:.2em 0">${STICKER_EMOJI[data.sticker] || "❤️"}</p><p>${escapeHtml(data.note)}</p>`;
      } catch (err) {
        body.innerHTML = `<p>🔒 This heart opens on <strong>February ${day}</strong>. ${escapeHtml(h.from)} hid something for you — no peeking.</p>`;
      }
    } else {
      body.innerHTML = `<p>🔒 ${escapeHtml(h.from)} hid a note here. ${escapeHtml(cal.name)} opens it on <strong>February ${day}</strong>.</p>
        <p class="note">Want your own 14 hearts? <a href="/">Make your calendar free</a> and send it to your favourite people.</p>`;
    }
    dlg.showModal();
  }

  /* Share tools + story picture */
  function wireShare(cal, shareUrl) {
    const copyBtn = $("#copyBtn");
    if (copyBtn) copyBtn.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(shareUrl); copyBtn.textContent = "Copied!"; }
      catch { $("#shareLink").select(); document.execCommand("copy"); copyBtn.textContent = "Copied!"; }
      setTimeout(() => { copyBtn.textContent = "Copy link"; }, 2000);
    });
    const nativeBtn = $("#nativeShareBtn");
    if (nativeBtn) {
      if (!navigator.share) nativeBtn.style.display = "none";
      nativeBtn.addEventListener("click", () => navigator.share({
        title: `${cal.name}'s 14 Hearts`,
        text: `Hide a note in one of my 14 hearts of February 💌`,
        url: shareUrl,
      }).catch(() => {}));
    }
    const picBtn = $("#storyPicBtn");
    if (picBtn) picBtn.addEventListener("click", () => drawStoryPic(cal));
  }

  function drawStoryPic(cal) {
    const canvas = $("#shareCanvas");
    const ctx = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height;
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, "#ff8fab"); grad.addColorStop(0.55, "#e5385f"); grad.addColorStop(1, "#8e2a5b");
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(255,255,255,.16)";
    for (let i = 0; i < 14; i++) { // scattered soft hearts
      const x = (i * 173) % W, y = (i * 311) % H, s = 26 + (i % 4) * 12;
      drawHeart(ctx, x, y, s);
    }
    ctx.fillStyle = "#fff"; ctx.textAlign = "center";
    ctx.font = "700 54px system-ui, sans-serif";
    ctx.fillText("14 HEARTS OF FEBRUARY", W / 2, 300);
    ctx.font = "800 92px system-ui, sans-serif";
    wrapText(ctx, cal.name, W / 2, 450, W - 160, 104);
    ctx.font = "500 46px system-ui, sans-serif";
    ctx.fillText("Hide a note in one of my hearts.", W / 2, 760);
    ctx.fillText("I open one a day, Feb 1–14.", W / 2, 830);
    // code card
    ctx.fillStyle = "#fff";
    roundRect(ctx, W / 2 - 340, 980, 680, 300, 36); ctx.fill();
    ctx.fillStyle = "#7a4a58"; ctx.font = "700 40px system-ui, sans-serif";
    ctx.fillText("MY CALENDAR CODE", W / 2, 1065);
    ctx.fillStyle = "#b3123f"; ctx.font = "800 104px ui-monospace, monospace";
    ctx.fillText(cal.code, W / 2, 1195);
    ctx.fillStyle = "#fff"; ctx.font = "600 42px system-ui, sans-serif";
    ctx.fillText(location.host, W / 2, 1420);
    ctx.font = "500 38px system-ui, sans-serif";
    ctx.fillText("Free · no app · no sign-up", W / 2, 1500);
    const a = document.createElement("a");
    a.download = "my-14-hearts.png";
    a.href = canvas.toDataURL("image/png");
    a.click();
  }
  function drawHeart(ctx, x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.9);
    ctx.bezierCurveTo(x - s * 1.2, y, x - s * 0.6, y - s, x, y - s * 0.35);
    ctx.bezierCurveTo(x + s * 0.6, y - s, x + s * 1.2, y, x, y + s * 0.9);
    ctx.fill();
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
    const words = String(text).split(" "); let line = "", yy = y;
    for (const word of words) {
      const test = line ? line + " " + word : word;
      if (ctx.measureText(test).width > maxWidth && line) { ctx.fillText(line, x, yy); line = word; yy += lineHeight; }
      else line = test;
    }
    ctx.fillText(line, x, yy);
  }
  function escapeHtml(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
})();
