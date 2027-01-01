# CLAUDE.md — Productify project instructions

Claude Code reads this file automatically. It explains what Productify is, what the
current 90-day plan requires, and the rules to follow when changing this codebase.
The step-by-step work list is in `ROADMAP_TASKS.md`.

---

## 1. What Productify is

Productify is a two-sided marketplace for renting GPU compute.

- **Renters** get supported GPU resources when they need extra compute, without buying hardware.
- **Providers** make eligible, idle GPU hardware rentable through a managed, verified process.
- Productify sits in the middle: matching, provisioning, isolation, usage metering and billing.

Live site: https://www.productifynow.com/

Planning period: **19 Oct 2026 – 10 Jan 2027** (a validation plan, not a public-launch promise).

## 2. Current scope (do not expand without asking)

| Stage | Offer | Status on the website |
|---|---|---|
| **Now** | GPU compute for AI/ML developers (JupyterLab + Python + PyTorch on NVIDIA GPUs) | Primary offer, shown as **waitlist / closed beta** until inventory is real |
| Next | Blender / 3D rendering, CPU instances, remote dev workspaces | "Coming later" / register interest only |
| Later | Full remote PCs, gaming, Adobe/Autodesk workstations | Do not advertise |

**Digital-products marketplace: paused (2026-11-26).** Shop, Sell, the bag, checkout for products
and orders are switched off "until further notice" behind `MARKETPLACE_ENABLED` (backend env) and
`REACT_APP_MARKETPLACE_ENABLED` (frontend build env), both off by default. Old links redirect to
the homepage. GPU hosting in Seller Studio is unaffected. Ask the user before turning it back on.

## 3. Honesty rules for all copy and UI (non-negotiable)

1. Never show machines as "available" unless they come from verified, live inventory.
   Preview/mock machine cards must be clearly labelled "Preview" or "Example".
2. Never publish performance numbers, uptime, savings or provider-earnings figures that have not
   been measured on real machines.
3. Never guarantee provider income. Earnings depend on utilisation, price, power, downtime and support.
4. Do not advertise unsupported workloads (gaming, Adobe, Autodesk, full remote PCs).
5. Product status language must be accurate: "waitlist", "closed beta", "pilot".
6. Do not use competitor names, prices or features in public copy unless the user supplies a
   dated, sourced comparison.
7. Do not invent testimonials, customer quotes, logos or user counts.
8. Avoid generic AI imagery and heavy "futuristic" effects; keep the visual identity clear and professional.

## 4. Target website structure

Two clear journeys: **Rent Compute** and **Earn with Hardware**.

Homepage sections, in order:
1. **Hero** — "PRODUCTIFY / Rent Compute · Earn with Hardware". Headline: "Computing power when
   you need it." Short explanation + two CTAs (Join renter waitlist / Apply as a provider).
2. **Browse compute** — machine cards (GPU, VRAM, region, availability, price). Labelled as
   preview/waitlist until inventory is live.
3. **Use cases** — AI development, fine-tuning, model testing. 3D rendering marked as a future pilot.
4. **How it works** — Choose a resource → start a rental → connect securely → track usage → stop.
5. **For providers** — application, hardware verification, availability controls, operating
   requirements, payment approach (no income guarantees).
6. **Trust & support** — security approach, pricing explanation, FAQ, contact, privacy notice,
   honest product-status language.

Pages needed: Home, Rent Compute (renter landing), Earn with Hardware (provider landing),
Pricing (pricing logic, not fake prices), Security, FAQ, Contact, Privacy, waitlist confirmation,
provider-application confirmation.

### Renter waitlist form fields
Name, email, role (independent dev / startup / research / 3D artist / other), workload type,
GPU/VRAM needed, how often, region, current provider, approximate monthly spend (optional),
consent checkbox.

### Provider application form fields
Name, preferred contact, country/region, GPU model, VRAM, CPU, RAM, storage, OS, available hours,
power/connectivity notes, individual or business, security concerns, expected compensation
(optional), consent checkbox. **Do not collect ID documents, bank details or other sensitive data.**

## 5. Technical rules

- **Inspect before changing.** Identify the framework, router, styling system, form handling and
  hosting before editing. Follow the existing stack and conventions; do not migrate frameworks
  without explicit approval.
- **SEO / crawlability.** The live site currently returns an empty "enable JavaScript" shell to
  crawlers (client-side-only rendering). Investigate and propose a fix (pre-rendering, SSG/SSR, or
  static HTML for marketing pages) so titles, descriptions and main text are in the initial HTML.
  Propose first; implement only after approval if it changes the build or hosting setup.
- Every page needs a unique `<title>`, meta description, canonical URL and crawlable text.
- **Analytics events** to implement and verify: `page_view`, `cta_click` (with `cta_name`),
  `waitlist_submit`, `provider_form_submit`, `form_success`, `form_error`. Use the existing
  analytics tool if there is one; otherwise ask which to use.
- Forms must show success and error states, validate input, and actually deliver submissions
  (test end-to-end). No secrets or API keys in client code or committed files.
- Mobile-first: test at phone width; no horizontal scroll. Basic accessibility: labels on inputs,
  alt text, colour contrast, keyboard navigation.
- Keep changes small and reviewable. One task per commit/PR with a clear message.

### Later product work (Month 2+, only when the user asks)
The rental platform must separate the **control plane** (API, identity, catalogue, scheduler,
pricing rules, machine state) from the **execution plane** (Host Agent + isolated workload on
provider hardware). Non-negotiables:
- Isolation: customer workloads cannot access host files, home network or other sessions.
- Metering: authoritative start/stop timestamps and usage records.
- Machine health: offline/unhealthy machines cannot be rented.
- Secrets: least privilege, no credentials in images, revocable access.
- Recovery: timeouts, retries, cleanup, refunds.
- Test/sandbox payments only until billing reconciles and legal/payment review is done.

## 6. Definition of done

A task is done only when its acceptance criteria are met, not when code exists. For the website
that means: works on mobile, forms deliver, analytics events fire, copy follows the honesty rules,
and the intended user journey has been clicked through. Report what was tested and what wasn't.

## 7. How to work with the user

- Ask before: deleting features or pages, changing frameworks/hosting, adding paid services,
  adding new third-party tracking, or changing the digital-products marketplace.
- When copy needs a fact you don't have (price, region, GPU model, support hours), use a clearly
  marked placeholder like `[TODO: confirm supported regions]` instead of inventing it.
- At the end of each task, summarise: what changed, files touched, how it was tested, open TODOs.

## 8. Decisions log

Answers the user has already given. Don't ask these again; ask if circumstances change.

| Date | Question | Decision |
|---|---|---|
| 2026-10-19 | Digital-products marketplace | **Separate it later.** Keep it working as-is for now; it will move to its own section/subdomain in a later step. Don't hide or remove it. |
| 2026-10-19 | Self-serve GPU flows vs. waitlist/application | **Keep both public.** Existing self-serve renting and seller pairing stay open; the waitlist and provider application are added alongside. |
| 2026-10-19 | Crawlability fix | **Decide at Task 6.** Options A–D are in the Task 0 audit (recommendation: A, build-time pre-render). |
| 2026-10-19 | Gamezone (advertised but unsupported, rule 4) | **Leave it until later.** Don't change Gamezone during this roadmap. |
| 2026-10-21 | Gamezone hosting experiments | **Test on rented Vast.ai machines.** Backend scripts and test plan only (`backend/gamezone/vast_*.py`, `STREAMING_TEST_PLAN.md`); the live site stays paused and nothing is advertised until tests pass. `VAST_API_KEY` lives only in `backend/.env` / Render env. |
| 2026-10-24 | Gamezone streaming test | **Basic streaming test passed.** Gamezone library work started on preview branch `gamezone-library` (frozen 2026-11-17; all work now on main). Plan and progress: `GAMEZONE_TASKS.md`. |
| 2026-10-24 | Gamezone library scope | Bring-your-own games only (users sign in to their own store accounts); we supply no games or paid software. Free/open-source software (e.g. Blender) as pre-configured containers. Availability only from verified live stock (rule 3.1 stays). Prices not shown until pricing is decided. |
| 2026-11-17 | One working branch | **All work goes to `main`**, unfinished features behind env flags (e.g. `GZ_PLAY_ENABLED`). The `gamezone-library` preview branch is frozen: it had drifted (duplicate commits, missing main features); its only unique files (Gamezone docs, `backend/gamezone/inventory.py` + test, `vast_template/create_template.py`) were copied to main. GitHub Actions runs the backend tests and the production build on every push (`.github/workflows/ci.yml`). |
| 2026-11-15 | Host machine prices and minimums | **Productify admins set prices, not hosts:** one hourly price per GPU model (Admin → GPU prices) plus an optional per-machine price at review. **Minimums per use:** AI/Jupyter 8 GB VRAM, 16 GB RAM, 4 cores; Basic Python 6 GB VRAM, 8 GB RAM, 4 cores; Gamezone RTX 3060 class, 16 GB RAM, 6 cores, Windows Pro + Hyper-V (disk/upload not checked yet). Machines are offered only for the uses they meet (`backend/machine_rules.py`). Ideas for later: phone app to monitor/control machines; phone verification via phone.email. |
| 2026-11-10 | Gamezone user flow | **On-demand rental (option A), built so a warm pool can be added later; slot booking later, not for beta.** Region defaults from the player's IP and can be switched; machines nearest the player are shown. Player signs in to their own Steam/Epic; the VM is wiped and destroyed after each session; saves rely on store cloud saves. **Prices are shown** (Vast cost incl. disk × 2.05, rounded up). Low credits: popup warning plus an email asking to top up. Player picks Steam or Epic; only that launcher opens. |
| 2026-11-26 | Shop and Sell | **Paused until further notice** (replaces the 2026-10-19 "keep it" decision). Hidden everywhere: nav, footer, dashboard, Seller Studio product parts, sitemap, pre-render; `/shop`, `/product/*`, `/sell`, `/cart`, `/checkout`, `/orders` redirect home; backend refuses new products and product checkouts and returns no products/orders. Past buyers' orders are hidden too. Re-enable with `MARKETPLACE_ENABLED=true` (Render) + `REACT_APP_MARKETPLACE_ENABLED=true` (Vercel) and re-add `/shop`, `/sell` to `public/sitemap.xml`. |
| 2026-11-27 | Gamezone on E2E Networks + test codes | **E2E VMs made from the Gamezone E2E image stream through PG Connect's normal join flow** (`provider: "e2e"`, same VM layout as Vast: `gamezone-wg-peer`, `/root/gamezone-secrets`, wg0 on UDP 51820). Admins can give a VM we already run a **test session code** (Admin → Gamezone test codes): not billed, never destroyed or idle-stopped by Productify; ending a code disconnects the tester only. The VM must accept the backend's Gamezone SSH key (the public half registered on the Vast account). On-demand E2E rentals from the website are not built yet. |
| 2026-12-01 | Separate Gamezone site + advertising | **Gamezone gets its own site at play.productifynow.com** (brand name still to be decided; `GZ_NAME` in `frontend/src/lib/site.js`). Same code, built as a **second Vercel project** with `REACT_APP_SITE=play` (Gamezone home, sign-in, sessions, payments, legal pages; other paths go to the main site; own SEO, sitemap, robots.txt). **Same backend and accounts; visitors sign in separately on each site.** The main site keeps `/gamezone` until `REACT_APP_PLAY_URL=https://play.productifynow.com` is set on its Vercel project, then Gamezone links and `/gamezone` go to play.*. Analytics stays GA4 (same ID); no ad pixels yet. Ads: real footage/screenshots, AI tools only for supporting visuals; Productify compute advertised as waitlist/closed beta; Gamezone paid ads wait until capacity exists. WhatsApp slot booking wanted (replaces "slot booking later", not built yet). |
| 2026-12-03 | Gamezone Originals (itch.io-style uploads) | **Built on the play site** (`/originals`, `/originals/<slug>`, `/originals/studio`; rules in `backend/gamezone/originals.py`). Replaces "bring-your-own games only" for this section: **anyone signed in (verified email) can upload**; nothing is public until automatic checks (zip contents, SHA-256, VirusTotal hash lookup if `VIRUSTOTAL_API_KEY` is set) and an **admin approves** it; any later edit takes it off the list until approved again. Builds: .zip per platform, **Windows (via Proton/umu-launcher) and Linux**; the VM unpacks it before billing starts and Sunshine's "Original" app starts it. **Like/dislike**, one vote per player who played or bought it, not the developer. **Developer promo credits:** deposit into a game's promo balance, pick **15/20/30 free minutes** per visitor (once per visitor per game). **Earning per game only after 100 hours of play by others**, then the developer turns it on: optional **price paid in credits (developer 90% / us 10%)** plus a **share of the play time players pay for (admin setting, default 5%)**. **Earnings are recorded in a ledger and payouts are held** until legal/payment review (CLAUDE.md §5). Paid Originals are the only product sales back on; the paused shop stays off. |
| 2026-12-04 | Gamezone ads: when to pay | **Paid Gamezone ads start when the open beta opens** (replaces "Gamezone paid ads wait until capacity exists" from 2026-12-01). Until then, organic posting only. Ad creative (`.work/gz-ad`, Remotion, rendered on a rented GPU VM): story-style vertical video, AI narrator (Chatterbox, MIT), our own drawn visuals and synthesised sound effects, background music under the voice, mixed to -14 LUFS, text inside the Reels safe zone. Claims: 60 FPS only with "measured in our pilot test · results vary by game and connection"; note that some games are blocked by anti-cheat; no Originals in ads until some are live. |
| 2026-12-05 | Vast bandwidth in prices | **Our Vast cost now includes estimated traffic**, so the ×2.05 markup covers it (almost every host charges $/GB each way; of 1,000 offers only 13 were free). Estimates: GPU rentals 1 GB down + 1 GB up per hour; Gamezone 1 GB down + 9 GB up per hour (the stream); Creator Studio adds its one-time template download (prefer hosts ≤ $0.003/GB down). Hosts above **$0.02/GB** are left out. Code: `vast_market.real_cost`, `bandwidth_cost`, `MAX_BANDWIDTH_COST`; `vast_play.STREAM_GB_PER_HOUR`. |
| 2026-12-05 | Gamezone Originals: changes | **Own R2 bucket `gamezone-orignals`** (`ORIGINALS_R2_BUCKET` on Render; falls back to the media bucket). **Paid games sell from day one** (developer 90% / us 10%); the **100-hour rule only unlocks the play-time share**, which is **0.1% of what players pay** while playing (admin setting). **Updates to a live game wait for approval**; players keep the current version meanwhile. **Minimum system:** the developer states it (GPU class RTX 3060..4090, VRAM, RAM, cores, disk); an admin approves it after a test session; players only see machines that meet it. **Test codes can open an Original directly** (Admin -> Gamezone test codes -> Game); the machine unpacks it first, also on E2E machines. **Builds up to 50 GB** (multipart, resumable); **dependencies** the developer ticks (Windows: winetricks runtimes into Proton; Linux: an allow-list of Ubuntu packages) are installed before billing starts. |
| 2026-12-06 | Gamezone names + play site home | **Brand stays "Gamezone"** (the 2026-12-01 "Limitless Play Cloud" preview on branch `gamezone-brand` was not merged). **The streaming app is renamed "Arcadia"** (PG Connect up to 0.2.1) everywhere users see it: site, installer, Start menu, app; the stream window stays titled "Gamezone". Internals keep the old names so nothing breaks (settings name `PG Connect`, `PGConnect.exe`, tunnel service, `productify://`, GitHub repo `PG-Connect`). **play.productifynow.com home** takes from that preview: hero with tagline "Play your games anywhere, without limits.", Start playing / How it works buttons, Windows note, SEO text, How it works (5 steps), FAQ (8) and prices also in the visitor's currency (approximate; credits in USD). The main site's `/gamezone` keeps its layout. **Originals studio** gets "How publishing works" (7 steps) and a developer FAQ in the same style. |
| 2026-12-07 | Credits and payments | **One credit balance for every service** (`compute_credits`: GPU rentals, Gamezone, Originals). Credit packs are sold through **Razorpay Standard Checkout** in INR at today's rate (`/api/payments/razorpay/order` + `/verify`; keys only in Render env). Every change to a balance is written to `credit_ledger` (`credit_log`). **`/credits` page on both sites** (balance, packs, history); all top-up links and low-credit emails go there. **Admin → Payments & credits**: sales totals, payments, a user's credit history, manual adjustments (admins only, reason required). |
| 2026-12-07 | Arcadia sign-in, telemetry, low-credit popup | **Arcadia (0.2.4+) requires a Productify account sign-in before joining**: email/password (`/api/auth/login`) or the browser (`play.productifynow.com/arcadia-signin` -> `/api/auth/app-code` -> `productify://signin` -> `/api/auth/app-token`; one-time code, 5 minutes, stored hashed), so Google accounts work. The token (7-day JWT) is kept in Windows Credential Manager, never in settings; Sign out deletes it. The backend still accepts joins without a token so 0.2.3 and older keep working. **Telemetry while streaming**: every 20 s Arcadia posts runtime, idle time (time since the last keyboard/mouse/controller input, never the input), fps, bitrate, latency, packet loss, decode time, decoder/codec, resolution, app and OS version to `POST /api/gamezone/sessions/{code}/telemetry` (session owner or admin, 1 per ~20 s, 4 KB, 2,000 samples per session; `gz_telemetry`, deleted after 12 months); shown in Admin -> Gamezone -> sessions; listed in the Privacy Policy. **Low-credit popup**: `/gamezone/sessions/{code}/status` adds `low_credit` (15 minutes or less) and links to `/credits`; Arcadia shows a popup with "Top up" once when low and once in the grace period, on its own screen and as a topmost Windows dialog over the stream. |
| 2026-12-14 | GPU console (Kaggle-style) | **One app frame (left sidebar) around the compute pages on their existing URLs**: `/rentals` (Machines), `/instances`, `/instances/:id`, `/credits` (Credits & usage), `/profile` (Settings), plus a new Home at **`/compute`** (running machines with live time/cost, credits used in the last 7 days, recent instances, launch again). Main site only; the play site is unchanged. Machines has a **launch side panel** (same `/instances/deploy` as the reserve page). Templates, Storage, idle auto-stop and spending caps show as **Soon** until built. Next phases: B live usage meters + idle auto-stop + spending cap (backend/agent), C persistent terminal, D storage/datasets. Code: `components/ComputeApp.jsx`, `LaunchPanel.jsx`, `pages/ComputeHome.jsx`, `lib/compute.js`. |
| 2026-12-14 | Gamezone app (play site) | **"Start playing" on play.productifynow.com opens an app frame** (same `AppFrame` as the GPU console) at **`/app`**; the landing page at `/` stays for visitors. Sidebar: Home (`/app`: getting-started checklist download/install/credits/play, live session card, credits, recent sessions), Play (`/play`, the existing `GamezonePlay`), **Get Arcadia** (`/arcadia`: download card + install steps incl. **SmartScreen "More info" -> "Run anyway"**, drawn as a labelled illustration, and why it appears: the installer is not code-signed yet), My sessions (`/sessions`, new `GET /api/gamezone/play/history`; codes only while running), Games, Originals, Credits & usage, Settings, **Help** (`/help`: troubleshooting + how it works + FAQ). Originals studio/review stay outside the frame. Signing the installer would remove the SmartScreen step (paid; ask first). Copy lives in `lib/gamezone.js`. |
| 2026-12-15 | GPU console look | **Lime-and-white theme for the GPU console, no black** (user: "professional, not dull colours"; studied Kaggle and the shadcn/ui dashboard). Tokens and all console styles in `frontend/src/console.css`, scoped to `.cx-light` (frame) and `.nb-light` (top bar on console pages); marketing site and the play site unchanged. White/lime surfaces, forest-green text, teal/sky/amber/rose accents, all text pairs >= 4.5:1. Fonts Geist + Geist Mono (OFL, Google Fonts). Motion: page fade-up, staggered cards, count-ups, drawn charts, live pulses, animated GPU art; all off for prefers-reduced-motion. Charts are our own SVG (`components/console/Viz.jsx`), no chart library. The instance terminal stays dark (deep forest, `--term-*` variables). |
| 2026-12-15 | Gamezone app look + Play page | **Gamezone app (play site, /app /play /arcadia /sessions /games /originals /credits /profile /help) uses the console lime-and-white theme plus gaming touches** (user chose lime & white with gaming elements, after looking at Xbox Cloud Gaming and the Nintendo store): electric violet second accent, Chakra Petch HUD font (OFL), drifting gaming-symbol hero, speed stripes, signal bars for delay, HUD corner brackets, sticker badges, pressable Play button. The landing page at / keeps its dark gaming look. **Play page rebuilt** (`pages/play/GzPlay.jsx`): full machine grid with sort (best value / cheapest / lowest delay), GPU filter, identical offers grouped, sticky Your rig card with credit coverage, setup stepper and HUD session code. Logic shared with the landing panel in `lib/useGamezonePlay.js`; flow, billing and API unchanged. |
| 2026-12-15 | Gamezone status label | **Gamezone is labelled "Beta", not "closed pilot"** in the app (Play hero, Home eyebrow, Arcadia card label and sentence: "Gamezone is in beta: you need a session code from Productify to connect, and it is not open to the public yet"). |
| 2026-12-16 | Creator Studio dashboard | **`/creator-studio` is now an app (same `AppFrame` as the GPU console, lime-and-white + manhwa touches: inked borders, offset shadows, screentone dots, ink-red accent `#b3122e`).** Studio (idea/prompt box with style and format, work area, **mini editor** on a canvas: format crop, light/colour, rotate/flip, comic captions, download or save), **Lab** (pick an open-source model whose licence allows commercial use: FLUX.1 schnell, SDXL, Qwen-Image, Wan 2.1 1.3B, Chatterbox, Whisper; shape it into a template; rent a live machine with credits through the existing launch panel, PyTorch environment; copy a setup script into its terminal, files land in `~/outputs`), **Outputs** (edited images, ideas & prompts, templates, Lab machines). **"Generate here" shows as Soon** until a job backend exists (user chose this, 2026-12-16). Edits/ideas/templates are stored per browser (`localStorage` key `pfy_cs_v1`); a server store is a later step. Examples are our own *Unpaid Debt* panels, labelled "Example". Code: `components/CreatorApp.jsx`, `pages/creator/*`, `components/creator/MiniEditor.jsx`, `lib/creator.js`, `creator.css`. |
| 2026-12-16 | Creator Studio layout (reference) | **Reference is Higgsfield's Cinema Studio, not MangaFlow** (user). Look: **lime + white + dark** (white app frame, near-black studio panels, lime actions; `creator-studio.css`). Pages: **Home** (fanned poster carousel of our art, floating composer: Elements, Style, Camera, Colour palette, Lighting chips; Image/Video, model, format, count; big lime **Run in Lab**; one-click Generate = Soon), **My generations** (masonry with Filter/View, favourites, mini editor) + **My favourites**, **My elements** (Characters/Locations/Props with picture + description, used as **@tag** in prompts, expanded into the full prompt), **Lab · GPUs** (GPU-page hero, machine cards with credits/hour and Run). Skipped from Higgsfield: community, contests, arena, MCP, agentic, apps. `/creator-studio/outputs` redirects to `/generations`. |
| 2026-12-15 | GPU rentals page | **`/rentals` shows "coming soon"** (what it will be, how it will work, FAQ, Join waitlist / Host your GPU) while supply is built up; admins still see the real page. Reopen with `REACT_APP_GPU_RENTALS_ENABLED=true` (Vercel). Code: `lib/features.js`, `pages/RentalsComingSoon.jsx`. |
| 2026-12-16 | Originals: easier uploads | **Developers without disk space paste a share link and our server copies the build into R2** (nothing touches their computer). Links: Google Drive (incl. the large-file confirmation page), Dropbox, OneDrive, MediaFire, Pixeldrain, GitHub releases, any direct link. **MEGA and Gofile are refused with advice** (browser-only downloads). **Not for piracy or "no questions asked" game sites** (user's case: a developer hosting his own game there; we don't build importers for them). **Builds can be .zip, .7z or .rar** (detected from the first bytes; listed for review with py7zr / rarfile; VMs unpack 7z/rar with `unar`). **The start file is optional at upload**: after the copy we list the programs inside, most likely first, and the developer picks one (`PUT /originals/{id}/builds/{platform}/exe`); submitting needs one per build. **Copy progress** in the studio, network drops retried twice, imports cut off by a restart start again. **Limit stays 50 GB**; bigger games: "contact the Productify team at support@productifynow.com" (shown in the studio and in the upload error). |
| 2026-12-18 | Site redesign + launch prices | **Redesign A (clean light, lime + white, Geist) is live on the main site** (`THEME_A`, off with `REACT_APP_THEME=classic`; play site unchanged). Added About, Status & changelog, explainer video, "In 30 seconds" boxes, share image `og-cover-v3.jpg`. **Beta launch prices per GPU hour (USD, 1 credit = $1):** RTX 3060 0.10, 4060 Ti 0.13, 4070 0.15, 3090 0.22, 4080 0.27, 4090 0.39, 5090 0.65; may change; keep Admin → GPU prices in step. |
| 2026-12-26 | Credit store, Usage, payment safety | **`/credits` is now a game-style credit store** on both sites (user's reference: an in-game top-up menu; our own token art): Recommended, Top up, Monthly plans, Gift credits, Redeem a code, Free credit. **The old Credits & usage page moved to `/usage` ("Usage") unchanged.** Packs: $5→5, $10→10.25, $20→21, $50→53, $100→108; custom $5–$500, no bonus. **Monthly plans (Lite $10→11, Plus $25→28, Pro $60→69) show as Soon**; they need Razorpay Subscriptions plus cancel and failed-payment rules. **Gifts:** only bought credits (worked out from `credit_ledger`), 1–50 each, 100 per 24 h, to a confirmed account; gifted, free and code credits can't be passed on; no cash-out. **Codes:** Admin → Payments & credits, full admins only. `?need=&back=&for=` on `/credits` shows what's missing and links back (`storeLink`). **Paid orders are credited by browser, Razorpay webhook (`RAZORPAY_WEBHOOK_SECRET`) or a 10-minute check**, once (`credit_paid_order`). Code: `backend/credit_store.py`, `pages/CreditStore.jsx`, `lib/creditStore.js`. |
| 2026-12-26 | GPU console look + Jugnu | **The GPU console (main site: `/compute`, `/rentals`, `/instances`, `/usage`, `/profile`) has a new light look** (replaces the 2026-12-15 lime hero style there; light only, no dark mode): **the website navbar is hidden inside the console**, which has its own header (page name, credits, New instance, account menu with a way back to the site) and a forest side panel with the logo that can be collapsed; white 1px-border cards, Geist Mono figures, **one colour and a chip drawing per GPU model** (`lib/gpu.js`, `GpuChip.jsx`), usage per day split by GPU from `credit_ledger`. The credit store keeps its own design; the Gamezone app and Creator Studio are unchanged. **Jugnu, the pixel firefly, is a character and never the logo** (the P stays): loading, errors, empty and ended pages, low credit, 404, notifications; awake while machines run, asleep otherwise (same as the Node app). Loading scenes appear only after half a second. Made-up hardware specs and the dead Pause button were removed from the instance pages. Code: `gpu-console.css` (scoped `.cx-gpu`), `jugnu.css`, `components/console/Jugnu.jsx`, `GpuBars.jsx`, `InstanceTable.jsx`, `lib/useInstances.js`. |
| 2026-12-27 | Gamezone app + Creator Studio look | **Both use the GPU console's frame and look** (replaces the 2026-12-15 lime-and-violet Gamezone look and the 2026-12-16 dark Creator Studio look; approved in a demo first): no website navbar or footer inside, own header and forest side panel (`components/AppFrame.jsx`, `console/ConsoleHeader.jsx`), one accent each (Gamezone violet, Creator Studio ink red), GPU colours and Jugnu. **Gamezone:** credit shown as hours of play, session card with the code, coloured machine cards with signal bars. **Creator Studio:** prompt box first, pictures as a manhwa page of inked panels, lore map on a light board. Flows, billing, addresses and saved work are unchanged. The Gamezone landing page at `/` and the Originals studio/review pages keep their dark look. Example `p080` was removed (stray watermark). Styles: `apps.css`; session parts in `components/play/`. |
| 2027-01-01 | Originals library | **Originals is its own section of the Gamezone app**, apart from the Steam and Epic "Games" page (approved in a demo first): Discover (`/originals`), All games (`/originals/all`), Creators (`/originals/creators`, `/originals/creators/<slug>`), My creator page (`/originals/my-page`, for anyone who uploaded a game) and Page approvals (`/originals/approvals`, admins). **Every developer with a live game gets a creator page by itself** (`original_creators`); every change they send **waits for an admin**, who can only approve the version they opened. The approved name replaces the account name on game cards; the page address never changes. An admin picks the large game on Discover from the game's page ("Feature on Discover"); otherwise the best rated one shows, or a browser game while nothing is rated. Browser games have their own row on Discover and a filter in All games. With fewer than 6 live uploaded games Discover shows one list instead of repeated rows. Upload studio, game review, prices and payouts are unchanged. |
| 2026-11-09 | PG Connect download on the live site | **Public now.** The live `/gamezone` page offers "Download for Windows" (latest PG Connect, with a note that WireGuard is needed until it is built in). Mac and Android apps are on hold. Next: build WireGuard into the Windows installer (DESIGN.md "phase 2"). |
| 2027-01-01 | Originals that run in the browser | **Our own browser games are listed on `/originals` as "Play in browser"** (free, no sign-in, no cloud machine; PC and phone). First one: **Bhaago! Zordaar Aa Raha Hai** (`/originals/bhaago`, game files in `frontend/public/games/bhaago/`). Catalogue: `frontend/src/lib/browserGames.js`; page: `pages/BrowserOriginal.jsx`. No ratings or play counts for these yet. **Online rooms** will run on a separate Render free service (`bhaago-rooms`), moved to a paid server before they open to everyone, because free services share one monthly allowance with the backend. |

## 9. Codebase notes (from the Task 0 audit)

- Frontend: React 19, Create React App via craco, react-router-dom 7, plain CSS in `frontend/src/App.css`
  (tokens on `:root`), axios client in `frontend/src/lib/api.js`, per-page meta via `components/SEO.jsx`.
  Hosted on Vercel (`frontend/`, SPA fallback in `vercel.json`).
- Backend: FastAPI in `backend/server.py`, MongoDB, deployed on Render.
- Payments are simulated (checkout shows "Test mode"). Analytics: GA4 (`REACT_APP_GA_ID` in `frontend/.env.production`), loaded only after cookie consent (`lib/analytics.js`, `CookieBanner.jsx`); events page_view, cta_click, waitlist_submit, provider_form_submit, form_success, form_error; UTM source/campaign saved with lead forms (`lib/attribution.js`).
- Host agent: Productify Node v2 in the `Crimson-ripper/Productify-Node` repo (branch `v2/go-agent`).
