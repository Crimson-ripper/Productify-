// Renders the "launching soon" social posts to PNG. Run from the repo root:
//   node marketing/launch-teaser/render.js
// Images are real photos/screenshots already used on productifynow.com (frontend/public/img).
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");

const IMG = path.resolve(__dirname, "../../frontend/public/img");
const OUT = __dirname;
const img = (f) => "data:image/jpeg;base64," + fs.readFileSync(path.join(IMG, f)).toString("base64");

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400;62..125,600;62..125,800&display=swap');
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:100%;height:100%}
body{background:#0a0a0b;color:#f2f2ee;font-family:'Archivo',Arial,sans-serif;overflow:hidden}
.c{position:relative;width:100%;height:100%;padding:var(--pad);display:flex;flex-direction:column}
.logo{display:flex;align-items:center;gap:.45em;font-weight:800;font-size:var(--logo);letter-spacing:-.01em}
.logo i{font-style:normal;display:grid;place-items:center;width:1.45em;height:1.45em;background:#c8f04c;color:#0a0a0b;border-radius:.18em}
.logo b{color:#c8f04c}
.pill{display:inline-block;align-self:flex-start;border:2px solid #c8f04c;color:#c8f04c;font-weight:800;text-transform:uppercase;letter-spacing:.12em;font-size:var(--pill);padding:.5em .9em}
.h{font-weight:800;font-stretch:62%;text-transform:uppercase;line-height:.88;letter-spacing:-.005em;font-size:var(--h)}
.h em{font-style:normal;color:#c8f04c}
.p{font-size:var(--p);line-height:1.35;color:#b9bbb5;max-width:24em}
.foot{margin-top:auto;display:flex;justify-content:space-between;align-items:flex-end;gap:1em}
.url{font-weight:800;font-size:var(--p);color:#f2f2ee}
.url span{color:#c8f04c}
.photo{position:absolute;inset:0;background-size:cover;background-position:center}
.shade{position:absolute;inset:0}
.z{position:relative;z-index:2}
.list{display:grid;gap:.6em;font-size:var(--p)}
.list div{display:flex;gap:.6em;align-items:baseline}
.list b{color:#c8f04c;font-weight:800;min-width:1.3em}
.tag{font-weight:800;text-transform:uppercase;letter-spacing:.14em;font-size:var(--pill);color:#c8f04c}
.term{font-family:ui-monospace,Menlo,Consolas,monospace}
`;

const logo = `<div class="logo"><i>P</i><span>productify<b>.</b></span></div>`;
const vars = (w) => `--pad:${w * 0.07}px;--logo:${w * 0.034}px;--pill:${w * 0.017}px;--h:${w * 0.115}px;--p:${w * 0.03}px`;

const POSTS = [
  // ---------- LinkedIn (1200x1200) ----------
  { file: "linkedin-1-launching-soon.png", w: 1200, h: 1200, html: (w) => `
    <div class="photo" style="background-image:url(${img("gx-pc-dark.jpg")});opacity:.45"></div>
    <div class="shade" style="background:linear-gradient(180deg,#0a0a0b 25%,rgba(10,10,11,.55) 65%,#0a0a0b)"></div>
    <div class="c z" style="${vars(w)};gap:${w * 0.035}px">
      ${logo}
      <span class="pill">Launching soon · Closed beta</span>
      <div class="h">Computing power<br>when you <em>need it.</em></div>
      <div class="list">
        <div><b>01</b><span><span style="color:#f2f2ee;font-weight:600">Rent compute</span> · GPUs for AI &amp; ML, set up for you</span></div>
        <div><b>02</b><span><span style="color:#f2f2ee;font-weight:600">Earn with hardware</span> · make your idle GPU rentable</span></div>
        <div><b>03</b><span><span style="color:#f2f2ee;font-weight:600">Limitless Play Cloud</span> · your games on a cloud PC</span></div>
      </div>
      <div class="foot"><span class="url">productify<span>now</span>.com</span><span class="tag">Join the waitlist →</span></div>
    </div>` },
  { file: "linkedin-2-earn-with-hardware.png", w: 1200, h: 1200, html: (w) => `
    <div class="photo" style="background-image:url(${img("gx-rtx3090.jpg")});opacity:.5"></div>
    <div class="shade" style="background:linear-gradient(90deg,#0a0a0b 30%,rgba(10,10,11,.2))"></div>
    <div class="c z" style="${vars(w)};gap:${w * 0.035}px">
      ${logo}
      <span class="pill">Hosts wanted · Closed beta</span>
      <div class="h">Your GPU<br>is idle.<br><em>Put it to work.</em></div>
      <div class="p">Make your NVIDIA GPU rentable to AI developers, on your terms.</div>
      <div class="list" style="font-size:${w * 0.026}px">
        <div><b>✓</b><span>You choose when it's available</span></div>
        <div><b>✓</b><span>Jobs run sealed off from your files and home network</span></div>
        <div><b>✓</b><span>Pause or stop everything anytime</span></div>
      </div>
      <div class="foot"><span class="url">productify<span>now</span>.com/earn-with-hardware</span></div>
      <div style="font-size:${w * 0.016}px;color:#8f918d">Earnings depend on how often your machine is rented. No guaranteed income.</div>
    </div>` },

  // ---------- Instagram carousel (1080x1350) ----------
  { file: "instagram-1-coming.png", w: 1080, h: 1350, html: (w) => `
    <div class="c" style="${vars(w)};justify-content:center;align-items:flex-start;gap:${w * 0.05}px">
      ${logo}
      <div class="h" style="font-size:${w * 0.19}px">Something<br>big is<br><em>coming.</em></div>
      <span class="pill">Launching soon</span>
      <div class="foot" style="width:100%"><span class="tag" style="color:#8f918d">Swipe →</span></div>
    </div>` },
  { file: "instagram-2-rent-compute.png", w: 1080, h: 1350, html: (w) => `
    <div class="c" style="${vars(w)};gap:${w * 0.045}px">
      ${logo}
      <span class="tag">01 · Rent compute</span>
      <div class="h" style="font-size:${w * 0.14}px">Need a GPU<br>for <em>AI?</em></div>
      <div class="p" style="color:#f2f2ee">Tell us the GPU and the time. We set it up and remind you when it's ready.</div>
      <div style="border:1px solid #2e3034;background:#111214;padding:${w * 0.02}px;border-radius:6px"><img src="${img("smi.jpg")}" style="width:100%;display:block"></div>
      <div class="foot"><span class="p">JupyterLab · Python · PyTorch</span><span class="tag" style="color:#8f918d">Swipe →</span></div>
    </div>` },
  { file: "instagram-3-earn.png", w: 1080, h: 1350, html: (w) => `
    <div class="photo" style="background-image:url(${img("gx-rgb-pc.jpg")});opacity:.55"></div>
    <div class="shade" style="background:linear-gradient(180deg,#0a0a0b 20%,rgba(10,10,11,.3) 55%,#0a0a0b 92%)"></div>
    <div class="c z" style="${vars(w)};gap:${w * 0.045}px">
      ${logo}
      <span class="tag">02 · Earn with hardware</span>
      <div class="h" style="font-size:${w * 0.14}px">Got an idle<br><em>GPU?</em></div>
      <div class="p" style="color:#f2f2ee">Make it rentable to AI developers. Your schedule, your rules.</div>
      <div class="foot"><span class="p" style="font-size:${w * 0.022}px">No guaranteed income. Earnings depend on rentals.</span><span class="tag" style="color:#8f918d">Swipe →</span></div>
    </div>` },
  { file: "instagram-4-play-cloud.png", w: 1080, h: 1350, html: (w) => `
    <div class="photo" style="background-image:url(${img("og-veloren-horizon.jpg")});opacity:.6"></div>
    <div class="shade" style="background:linear-gradient(180deg,#0a0a0b 22%,rgba(10,10,11,.15) 55%,#0a0a0b 95%)"></div>
    <div class="c z" style="${vars(w)};gap:${w * 0.045}px">
      ${logo}
      <span class="tag">03 · Limitless Play Cloud</span>
      <div class="h" style="font-size:${w * 0.13}px">Play your games<br><em>anywhere.</em></div>
      <div class="p" style="color:#f2f2ee">Your own Steam &amp; Epic games on a cloud gaming PC, streamed to your Windows PC.</div>
      <div class="foot"><span class="p" style="font-size:${w * 0.022}px">Screenshot: Veloren (open-source game)</span><span class="tag" style="color:#8f918d">Swipe →</span></div>
    </div>` },
  { file: "instagram-5-waitlist.png", w: 1080, h: 1350, html: (w) => `
    <div class="c" style="${vars(w)};justify-content:center;gap:${w * 0.05}px;background:#c8f04c;color:#0a0a0b">
      <div class="logo"><i style="background:#0a0a0b;color:#c8f04c">P</i><span>productify.</span></div>
      <div class="h" style="font-size:${w * 0.17}px;color:#0a0a0b">Be first<br>in line.</div>
      <div style="font-size:${w * 0.04}px;font-weight:800">Closed beta · Join the waitlist</div>
      <div style="font-size:${w * 0.035}px;font-weight:600">productifynow.com · link in bio</div>
    </div>` },

  // ---------- X (1600x900) ----------
  { file: "x-1-thread-header.png", w: 1600, h: 900, html: (w) => `
    <div class="photo" style="background-image:url(${img("gx-pc-dark.jpg")});opacity:.5;left:50%"></div>
    <div class="shade" style="background:linear-gradient(90deg,#0a0a0b 50%,rgba(10,10,11,.1))"></div>
    <div class="c z" style="${vars(w)};--h:${w * 0.075}px;--p:${w * 0.02}px;--logo:${w * 0.024}px;--pill:${w * 0.012}px;gap:${w * 0.022}px">
      ${logo}
      <span class="pill">Launching soon</span>
      <div class="h">Your laptop wasn't built<br>to train AI.<br><em>We've got you.</em></div>
      <div class="foot"><span class="url">productify<span>now</span>.com</span></div>
    </div>` },
  { file: "x-2-earn.png", w: 1600, h: 900, html: (w) => `
    <div class="photo" style="background-image:url(${img("gx-rtx3090.jpg")});opacity:.55;left:45%"></div>
    <div class="shade" style="background:linear-gradient(90deg,#0a0a0b 48%,rgba(10,10,11,.1))"></div>
    <div class="c z" style="${vars(w)};--h:${w * 0.075}px;--p:${w * 0.02}px;--logo:${w * 0.024}px;--pill:${w * 0.012}px;gap:${w * 0.022}px">
      ${logo}
      <span class="pill">Hosts wanted</span>
      <div class="h">Idle GPU?<br><em>Make it rentable.</em></div>
      <div class="p">AI developers need GPUs. You've got one. Closed beta now open to hosts.</div>
      <div class="foot"><span class="url">productify<span>now</span>.com/earn-with-hardware</span></div>
    </div>` },
  { file: "x-3-play-cloud.png", w: 1600, h: 900, html: (w) => `
    <div class="photo" style="background-image:url(${img("og-xonotic.jpg")});opacity:.6"></div>
    <div class="shade" style="background:linear-gradient(90deg,#0a0a0b 35%,rgba(10,10,11,.2))"></div>
    <div class="c z" style="${vars(w)};--h:${w * 0.075}px;--p:${w * 0.02}px;--logo:${w * 0.024}px;--pill:${w * 0.012}px;gap:${w * 0.022}px">
      <div class="tag" style="font-size:${w * 0.018}px">Limitless Play Cloud · by Productify</div>
      <span class="pill">Coming soon</span>
      <div class="h">No gaming PC?<br><em>No problem.</em></div>
      <div class="p">Play your own Steam &amp; Epic games on a cloud gaming PC.</div>
      <div class="foot"><span class="url">productify<span>now</span>.com</span><span style="font-size:${w * 0.011}px;color:#8f918d">Screenshot: Xonotic (open-source game)</span></div>
    </div>` },
];

(async () => {
  const b = await chromium.launch();
  for (const p of POSTS) {
    const page = await b.newPage({ viewport: { width: p.w, height: p.h }, deviceScaleFactor: 1 });
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>${p.html(p.w)}</body></html>`, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(OUT, p.file) });
    await page.close();
    console.log("wrote", p.file);
  }
  await b.close();
})();
