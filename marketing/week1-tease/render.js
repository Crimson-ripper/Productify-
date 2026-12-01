// Week 1 "Tease" posts for US/Europe. Run from the repo root: node marketing/week1-tease/render.js
const { chromium } = require("playwright");
const path = require("path");

const OUT = __dirname;
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400;62..125,600;62..125,800;62..125,900&family=JetBrains+Mono:wght@500;700&display=swap');
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:100%;height:100%}
body{background:#0a0a0b;color:#f2f2ee;font-family:'Archivo',Arial,sans-serif;overflow:hidden}
.f{position:relative;width:100%;height:100%;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center}
.big{font-weight:900;font-stretch:62%;text-transform:uppercase;line-height:.9;letter-spacing:-.01em}
.big em{font-style:normal;color:#c8f04c}
.sm{color:#9a9c97;font-weight:600}
.mark{position:absolute;display:flex;align-items:center;gap:.4em;font-weight:800}
.mark i{font-style:normal;display:grid;place-items:center;width:1.4em;height:1.4em;background:#c8f04c;color:#0a0a0b;border-radius:.2em}
.mono{font-family:'JetBrains Mono',ui-monospace,monospace}
.win{background:#16171a;border:2px solid #2a2c30;border-radius:14px;text-align:left;box-shadow:0 30px 80px rgba(0,0,0,.6)}
.bar{background:#25272b;border-radius:99px;overflow:hidden}
.bar span{display:block;height:100%;background:#c8f04c}
.dots{position:absolute;display:flex;gap:10px}
.dots b{width:12px;height:12px;border-radius:50%;background:#2e3034}
.dots b.on{background:#c8f04c}
.stamp{display:inline-block;border:4px solid #ff5c4d;color:#ff5c4d;font-weight:900;text-transform:uppercase;letter-spacing:.06em;transform:rotate(-8deg)}
`;
const mark = (s, pos) => `<div class="mark" style="font-size:${s}px;${pos}"><i>P</i>productify</div>`;
const dots = (n, w) => `<div class="dots" style="bottom:${w * 0.06}px;left:50%;transform:translateX(-50%)">${[1, 2, 3, 4].map((i) => `<b class="${i === n ? "on" : ""}"></b>`).join("")}</div>`;

const POSTS = [
  // Instagram carousel (1080x1350)
  { file: "ig-1-lying.png", w: 1080, h: 1350, html: (w) => `
    <div class="f" style="padding:90px">
      <div class="big" style="font-size:${w * 0.17}px">Your laptop<br>has been<br><em>lying</em><br>to you.</div>
      <div class="sm" style="font-size:30px;margin-top:60px">swipe →</div>
      ${dots(1, w)}
    </div>` },
  { file: "ig-2-training.png", w: 1080, h: 1350, html: (w) => `
    <div class="f" style="padding:80px;gap:70px">
      <div class="win mono" style="width:100%;padding:46px;font-size:30px;line-height:1.7">
        <div style="color:#9a9c97">$ python train.py</div>
        <div>Epoch 1/50</div>
        <div class="bar" style="height:22px;margin:22px 0"><span style="width:3%"></span></div>
        <div>Training model… <span style="color:#ff5c4d;font-weight:700">9h 52m remaining</span></div>
        <div style="color:#9a9c97">CPU fan: 🔊🔊🔊🔊🔊</div>
      </div>
      <div class="big" style="font-size:${w * 0.1}px">"It's just a<br><em>small model</em>"</div>
      ${dots(2, w)}
    </div>` },
  { file: "ig-3-requirements.png", w: 1080, h: 1350, html: (w) => `
    <div class="f" style="padding:80px;gap:70px">
      <div class="win" style="width:100%;padding:46px;font-size:34px;line-height:1.5">
        <div style="font-weight:800;font-size:40px;margin-bottom:18px">System requirements</div>
        <div style="display:grid;grid-template-columns:1fr auto;gap:10px 30px">
          <span style="color:#9a9c97">Graphics</span><span>RTX 3060 or better</span>
          <span style="color:#9a9c97">Your laptop</span><span>Integrated graphics 🫠</span>
        </div>
        <div style="text-align:center;margin-top:40px"><span class="stamp" style="font-size:54px;padding:10px 26px">Not met</span></div>
      </div>
      <div class="big" style="font-size:${w * 0.1}px">Bought it in<br>the sale. <em>Can't run it.</em></div>
      ${dots(3, w)}
    </div>` },
  { file: "ig-4-coming.png", w: 1080, h: 1350, html: (w) => `
    <div class="f" style="padding:90px;gap:60px;background:radial-gradient(circle at 50% 45%,#1c2410 0,#0a0a0b 60%)">
      <div class="big" style="font-size:${w * 0.15}px">Something's<br>coming that<br>fixes <em>both.</em></div>
      <div style="font-size:90px">👀</div>
      <div class="sm" style="font-size:32px;color:#f2f2ee">Follow so you don't miss the reveal</div>
      ${mark(40, "bottom:110px;left:50%;transform:translateX(-50%)")}
      ${dots(4, w)}
    </div>` },

  // LinkedIn image for the founder post (1200x1200)
  { file: "linkedin-imbalance.png", w: 1200, h: 1200, html: (w) => `
    <div class="f" style="padding:90px;gap:70px">
      <div style="display:grid;grid-template-columns:1fr auto 1fr;gap:40px;align-items:center;width:100%">
        <div class="win" style="padding:40px;text-align:center">
          <div style="font-size:90px">⏳</div>
          <div class="big" style="font-size:56px;margin-top:20px">Developers<br><em>waiting</em></div>
          <div class="sm" style="font-size:26px;margin-top:16px">for GPU time</div>
        </div>
        <div class="big" style="font-size:80px;color:#c8f04c">⇄</div>
        <div class="win" style="padding:40px;text-align:center">
          <div style="font-size:90px">💤</div>
          <div class="big" style="font-size:56px;margin-top:20px">GPUs<br><em>sleeping</em></div>
          <div class="sm" style="font-size:26px;margin-top:16px">in gaming PCs</div>
        </div>
      </div>
      <div class="big" style="font-size:${w * 0.075}px">These two problems should<br><em>solve each other.</em></div>
      ${mark(36, "bottom:70px;left:50%;transform:translateX(-50%)")}
    </div>` },

  // X teaser (1600x900)
  { file: "x-teaser.png", w: 1600, h: 900, html: (w) => `
    <div class="f" style="padding:80px;flex-direction:row;gap:90px;text-align:left">
      <div class="big" style="font-size:118px;flex:1.2">Your laptop<br>wasn't built<br><em>for this.</em></div>
      <div style="flex:1;display:grid;gap:26px;font-size:46px;font-weight:700">
        <div>Training AI <span style="color:#ff5c4d">✕</span></div>
        <div>That game from the sale <span style="color:#ff5c4d">✕</span></div>
        <div>Both at once <span style="color:#ff5c4d">✕</span></div>
        <div style="color:#c8f04c;margin-top:20px">Something's coming. 👀</div>
      </div>
      ${mark(34, "bottom:56px;right:70px")}
    </div>` },

  // Reel end card + Story frames (1080x1920)
  { file: "reel-end-card.png", w: 1080, h: 1920, html: (w) => `
    <div class="f" style="padding:100px;gap:70px">
      <div class="big" style="font-size:150px">Your laptop<br>deserves<br><em>a break.</em></div>
      <div class="big" style="font-size:70px;color:#9a9c97">Coming soon</div>
      ${mark(54, "bottom:260px;left:50%;transform:translateX(-50%)")}
    </div>` },
  { file: "story-1-this-or-that.png", w: 1080, h: 1920, html: (w) => `
    <div class="f" style="padding:90px;gap:60px">
      <div class="big" style="font-size:110px">This<br>or <em>that?</em></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:30px;width:100%;margin-top:40px">
        <div class="win" style="padding:50px 20px;text-align:center"><div style="font-size:130px">💻</div><div class="big" style="font-size:52px;margin-top:20px">Train AI on<br>my laptop</div></div>
        <div class="win" style="padding:50px 20px;text-align:center;border-color:#c8f04c"><div style="font-size:130px">☁️</div><div class="big" style="font-size:52px;margin-top:20px">Train AI on<br>a cloud GPU</div></div>
      </div>
      <div style="height:60px"></div>
      ${mark(44, "bottom:180px;left:50%;transform:translateX(-50%)")}
    </div>` },
  { file: "story-2-question.png", w: 1080, h: 1920, html: (w) => `
    <div class="f" style="padding:90px;gap:50px">
      <div class="big" style="font-size:120px">You get a<br>top-tier<br>gaming PC<br>for <em>1 hour.</em></div>
      <div style="font-size:54px;font-weight:700">What do you do? 👇</div>
      <div class="win" style="width:100%;height:330px;display:grid;place-items:center;border-color:transparent;background:transparent;box-shadow:none"></div>
      ${mark(44, "bottom:180px;left:50%;transform:translateX(-50%)")}
    </div>` },
  { file: "story-3-countdown.png", w: 1080, h: 1920, html: (w) => `
    <div class="f" style="padding:90px;gap:60px;background:radial-gradient(circle at 50% 45%,#1c2410 0,#0a0a0b 60%)">
      <div class="big" style="font-size:150px">The<br><em>reveal</em><br>is coming.</div>
      <div class="win" style="width:100%;height:330px;display:grid;place-items:center;border-color:transparent;background:transparent;box-shadow:none"></div>
      <div style="font-size:40px;font-weight:700">Tap 🔔 to get reminded</div>
      ${mark(44, "bottom:180px;left:50%;transform:translateX(-50%)")}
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
