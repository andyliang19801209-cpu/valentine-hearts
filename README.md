# Hearts From Friends — 14 Hearts of February

English viral tool site: a free Valentine countdown calendar with 14 hearts
(Feb 1–14) that friends / a partner fill with hidden notes. One link + short
code to share, story picture (1080×1920 canvas PNG) with the code, no
sign-up, no app. Original copy and design.

## Structure

```
site/
├── index.html                  home: create calendar, code entry, how-it-works, FAQ, guide links
├── calendar.html               calendar page (served at /c/:code by a Function)
├── assets/style.css            styles (4 calendar themes)
├── assets/app.js               front-end: create / fill / open / share / story picture
├── guides/                     5 SEO long-tail pages (boyfriend / girlfriend / best friend / long distance / ideas)
├── functions/
│   ├── api/[[path]].js         API: create, view, fill, open, health (KV-backed)
│   └── c/[code].js             /c/:code -> calendar.html
├── tests/api.test.mjs          local API self-test with mock KV
├── sitemap.xml / robots.txt    (placeholder domain: valentine-hearts.pages.dev — update after custom domain)
└── wrangler.toml.example       CLI deploy config template
```

## API

| Route | What |
|---|---|
| `POST /api/calendars` `{name, style}` | create → `{code, ownerToken, seasonYear, url}` |
| `GET /api/calendars/:code` | public view; note text hidden until its Feb day |
| `POST /api/calendars/:code/hearts/:day` `{from, note≤200, sticker, wrapping, fillerId}` | fill a heart; max 3 per filler per calendar; 409 if taken |
| `POST /api/calendars/:code/open/:day` `{ownerToken}` | owner-only; 423 locked until Feb `day`, then returns the note |
| `GET /api/health` | `{ok:true}` once KV is bound |

Storage: one KV key `cal:CODE` (JSON) per calendar, TTL until ~Apr 15 after
the season. Owner token is returned once at creation and stored hashed
(SHA-256) server-side; the browser keeps it in `localStorage`.
Abuse guards: name ≤40 / note ≤200 chars, sticker & wrapping allow-lists,
3 fills per filler, KV fixed-window rate limits (20 creates / 30 fills per
IP per 10 min).

Season logic: created before Feb 15 → opens that Feb 1–14; created after →
next year's February. (Created Dec 2026 → opens Feb 2027.)

## Monetisation (placeholder)

Special wrappings (gold / velvet / sparkle), AI love letter and AI song are
designed to unlock with "hearts" points. Packs $4.99 / $9.99 / $19.99 are in
the UI with **disabled PayPal buttons** — wire real PayPal checkout links /
Orders API + a points balance in KV when the receiving account is ready.
Do not enable paid wrappings server-side until payment verification exists
(the API currently accepts the wrapping field; gate it then).

## Deploy (Cloudflare Pages, free pages.dev first)

Dashboard route (no CLI needed):

1. Push this `site/` folder to a GitHub repo (or use direct upload).
2. Cloudflare dashboard → Workers & Pages → Create → Pages →
   Connect to Git (or Upload assets). Project name e.g. `valentine-hearts`
   → URL `valentine-hearts.pages.dev`. Framework preset: None.
   Build command: empty. Output directory: `/` (repo root = this folder).
3. **Create KV namespace**: Workers & Pages → KV → Create namespace,
   name e.g. `valentine-hearts-cal`.
4. **Bind it**: Pages project → Settings → Functions → KV namespace
   bindings → Add binding: Variable name **`CAL_KV`** → the namespace
   from step 3. Add for both Production and Preview. Redeploy.
5. Verify: open `https://valentine-hearts.pages.dev/api/health`
   → `{"ok":true,"kv":true}`, then create a test calendar end-to-end.
6. Later, custom domain: Pages project → Custom domains → add domain,
   then update canonical/sitemap/robots URLs from the pages.dev placeholder.

CLI route: `cp wrangler.toml.example wrangler.toml`, create the namespace
(`npx wrangler kv namespace create valentine-hearts-cal`), paste its id,
then `npx wrangler pages deploy . --project-name valentine-hearts`.
Local dev with real Functions+KV: `npx wrangler pages dev . --kv CAL_KV`.

Note: free KV tier limits (reads/writes per day) are fine for launch;
watch usage if it goes viral and upgrade or add caching then.

## Self-test

```
node tests/api.test.mjs   # 19 checks: create → fill → cap → hidden note → locked open
```

Static pages verified locally over HTTP (all 200). Full browser flow
(create → share link → fill → story picture) needs the deployed site or
`wrangler pages dev`, since `/api/*` and `/c/:code` are Functions.

Production domains: `valentine-hearts.pages.dev`, `feb.kk5.uk`, `febhearts.wwxx.uk` (CNAME to `valentine-hearts.pages.dev`, added 2026-12-19).

