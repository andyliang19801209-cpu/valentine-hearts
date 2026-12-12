// Hearts From Friends — API (Cloudflare Pages Functions + KV binding: CAL_KV)
// Routes:
//   POST /api/calendars                      create calendar
//   GET  /api/calendars/:code                public view (notes hidden until opened)
//   POST /api/calendars/:code/hearts/:day    fill a heart (1-14)
//   POST /api/calendars/:code/open/:day      owner opens a heart (ownerToken in body)
//   GET  /api/health                         binding check

const STYLES = ["blush", "rosewood", "candy", "midnight"];
const STICKERS = ["heart", "rose", "star", "gift", "kiss", "bear", "cupid", "chocolate"];
const WRAPPINGS = ["classic", "gold", "velvet", "sparkle"]; // non-classic = paid "hearts" later
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}
function err(message, status = 400) { return json({ error: message }, status); }

function randomCode(len = 8) {
  const buf = new Uint8Array(len);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}
function randomToken() {
  const buf = new Uint8Array(24);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function sha256(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function cleanText(value, max) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}
// Valentine season the calendar belongs to: Feb 1-14 of `seasonYear`.
// Created after Feb 14 -> next year's season.
export function seasonYearFor(now = new Date()) {
  const y = now.getUTCFullYear();
  const seasonEnd = Date.UTC(y, 1, 15); // Feb 15
  return now.getTime() < seasonEnd ? y : y + 1;
}
export function openDateFor(seasonYear, day) {
  return Date.UTC(seasonYear, 1, day); // Feb `day`, 00:00 UTC (client shows local hint)
}

// Simple fixed-window rate limit in KV: max N writes per IP per 10 minutes.
async function rateLimited(env, request, bucket, limit) {
  const ip = request.headers.get("cf-connecting-ip") || "local";
  const windowId = Math.floor(Date.now() / 600000);
  const key = `rl:${bucket}:${await sha256(ip)}:${windowId}`;
  const current = parseInt((await env.CAL_KV.get(key)) || "0", 10);
  if (current >= limit) return true;
  await env.CAL_KV.put(key, String(current + 1), { expirationTtl: 900 });
  return false;
}

async function loadCalendar(env, code) {
  const raw = await env.CAL_KV.get(`cal:${code}`);
  return raw ? JSON.parse(raw) : null;
}
async function saveCalendar(env, cal) {
  // Keep calendars until ~60 days after Valentine's Day of their season.
  const ttl = Math.max(86400, Math.floor((Date.UTC(cal.seasonYear, 3, 15) - Date.now()) / 1000));
  await env.CAL_KV.put(`cal:${cal.code}`, JSON.stringify(cal), { expirationTtl: ttl });
}

function publicView(cal, now = new Date()) {
  const hearts = {};
  for (let day = 1; day <= 14; day++) {
    const h = cal.hearts[day];
    if (!h) { hearts[day] = { filled: false }; continue; }
    const opened = now.getTime() >= openDateFor(cal.seasonYear, day);
    hearts[day] = {
      filled: true,
      from: h.from,
      sticker: h.sticker,
      wrapping: h.wrapping,
      opened,
      // Note text is only exposed once its day arrives; owner-open endpoint
      // returns it earlier only in the sense of confirming the unlock date.
      note: opened ? h.note : undefined,
    };
  }
  return {
    code: cal.code, name: cal.name, style: cal.style,
    seasonYear: cal.seasonYear, createdAt: cal.createdAt, hearts,
    filledCount: Object.keys(cal.hearts).length,
  };
}

export async function onRequest(context) {
  const { request, env, params } = context;
  if (!env.CAL_KV) return err("Storage not configured: bind a KV namespace as CAL_KV.", 503);
  const parts = Array.isArray(params.path) ? params.path : [params.path].filter(Boolean);
  const method = request.method;

  if (parts[0] === "health") return json({ ok: true, kv: true });

  // POST /api/calendars
  if (parts.length === 1 && parts[0] === "calendars" && method === "POST") {
    if (await rateLimited(env, request, "create", 20)) return err("Too many calendars created. Try again later.", 429);
    let body; try { body = await request.json(); } catch { return err("Invalid JSON."); }
    const name = cleanText(body.name, 40);
    if (!name) return err("Please add your name.");
    const style = STYLES.includes(body.style) ? body.style : "blush";
    let code = randomCode();
    for (let i = 0; i < 5 && (await loadCalendar(env, code)); i++) code = randomCode();
    const ownerToken = randomToken();
    const cal = {
      code, name, style,
      seasonYear: seasonYearFor(),
      createdAt: new Date().toISOString(),
      ownerTokenHash: await sha256(ownerToken),
      hearts: {},
    };
    await saveCalendar(env, cal);
    return json({ code, ownerToken, seasonYear: cal.seasonYear, url: `/c/${code}` }, 201);
  }

  if (parts[0] === "calendars" && parts[1]) {
    const code = String(parts[1]).toUpperCase().replace(/[^A-Z0-9]/g, "");
    const cal = await loadCalendar(env, code);
    if (!cal) return err("Calendar not found. Check the code and try again.", 404);

    // GET /api/calendars/:code
    if (parts.length === 2 && method === "GET") return json(publicView(cal));

    const day = parseInt(parts[3], 10);
    const validDay = Number.isInteger(day) && day >= 1 && day <= 14;

    // POST /api/calendars/:code/hearts/:day
    if (parts.length === 4 && parts[2] === "hearts" && method === "POST") {
      if (!validDay) return err("Pick a heart from 1 to 14.");
      if (await rateLimited(env, request, "fill", 30)) return err("Too many notes. Try again later.", 429);
      let body; try { body = await request.json(); } catch { return err("Invalid JSON."); }
      const from = cleanText(body.from, 40);
      const note = cleanText(body.note, 200);
      const sticker = STICKERS.includes(body.sticker) ? body.sticker : "heart";
      const wrapping = WRAPPINGS.includes(body.wrapping) ? body.wrapping : "classic";
      const fillerId = cleanText(body.fillerId, 64);
      if (!from) return err("Add your name so they know who it is from.");
      if (!note) return err("Write a short note first.");
      if (cal.hearts[day]) return err("That heart is already taken. Pick an empty one.", 409);
      if (fillerId) {
        const mine = Object.values(cal.hearts).filter((h) => h.fillerId === fillerId).length;
        if (mine >= 3) return err("You can fill up to 3 hearts on one calendar.", 403);
      }
      cal.hearts[day] = { from, note, sticker, wrapping, fillerId, filledAt: new Date().toISOString() };
      await saveCalendar(env, cal);
      return json({ ok: true, day, filledCount: Object.keys(cal.hearts).length }, 201);
    }

    // POST /api/calendars/:code/open/:day  { ownerToken }
    if (parts.length === 4 && parts[2] === "open" && method === "POST") {
      if (!validDay) return err("Pick a heart from 1 to 14.");
      let body; try { body = await request.json(); } catch { body = {}; }
      const tokenHash = body.ownerToken ? await sha256(String(body.ownerToken)) : "";
      if (tokenHash !== cal.ownerTokenHash) return err("Only the calendar owner can open hearts.", 403);
      const h = cal.hearts[day];
      if (!h) return err("This heart is still empty.", 404);
      const opensAt = openDateFor(cal.seasonYear, day);
      if (Date.now() < opensAt) {
        return json({ locked: true, day, opensAt: new Date(opensAt).toISOString(), from: h.from, sticker: h.sticker }, 423);
      }
      return json({ locked: false, day, from: h.from, sticker: h.sticker, wrapping: h.wrapping, note: h.note });
    }
  }

  return err("Not found.", 404);
}
