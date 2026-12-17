import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { ctaProps } from "@/lib/analytics";
import { ROUTES } from "@/lib/routes";
import { useLocalPrice } from "@/lib/localPrice";
import AvailabilityAlert from "@/components/AvailabilityAlert";
import "./RentCostCalculator.css";

// EXAMPLE FIGURES ONLY (CLAUDE.md §3 rule 2). Not live prices.
// [TODO: replace with the real per-model prices from Admin → GPU prices]
// p = example hourly price in USD (1 credit = US$1)
const GPUS = [
  { n: "RTX 3060", v: 12, p: 0.12 },
  { n: "RTX 4060 Ti", v: 16, p: 0.16 },
  { n: "RTX 4070", v: 12, p: 0.18 },
  { n: "RTX 3090", v: 24, p: 0.25 },
  { n: "RTX 4080", v: 16, p: 0.3 },
  { n: "RTX 4090", v: 24, p: 0.45 },
  { n: "RTX 5090", v: 32, p: 0.7 },
];
// What people usually run, the VRAM it tends to need, typical hours per run, and the GPUs we suggest
// (good = best value that fits, fast = quicker / more headroom). Rough guide, not measured.
const WORK = [
  { k: "notebook", t: "Learning / Jupyter notebooks", vram: 8, hrs: 2, good: "RTX 3060", fast: "RTX 4060 Ti", why: "Courses, tutorials and small experiments fit easily in 8–12 GB." },
  { k: "inference", t: "Run or test a model", vram: 12, hrs: 2, good: "RTX 3060", fast: "RTX 4080", why: "Most small and medium models (up to about 7B, quantised) run in 12–16 GB." },
  { k: "llm", t: "Chat with a large language model (13B+)", vram: 24, hrs: 3, good: "RTX 3090", fast: "RTX 4090", why: "13B and bigger models need about 24 GB to load, even when quantised." },
  { k: "image", t: "Image generation (Stable Diffusion, FLUX)", vram: 12, hrs: 2, good: "RTX 4070", fast: "RTX 4090", why: "SDXL runs well in 12 GB; FLUX and big batches are happier with 24 GB." },
  { k: "video", t: "Video generation", vram: 24, hrs: 4, good: "RTX 3090", fast: "RTX 5090", why: "Video models are memory-hungry: 24 GB is a sensible minimum." },
  { k: "speech", t: "Speech and audio (transcription, text-to-speech)", vram: 8, hrs: 2, good: "RTX 3060", fast: "RTX 4070", why: "Whisper and most voice models need under 10 GB." },
  { k: "lora", t: "Fine-tune a model (LoRA, up to ~7B)", vram: 16, hrs: 4, good: "RTX 4060 Ti", fast: "RTX 3090", why: "LoRA on a 7B model fits in 16 GB; 24 GB lets you use bigger batches." },
  { k: "lora13", t: "Fine-tune a bigger model (13B+)", vram: 24, hrs: 6, good: "RTX 3090", fast: "RTX 5090", why: "13B fine-tuning needs 24 GB or more, even with LoRA." },
  { k: "vision", t: "Computer vision (detection, segmentation)", vram: 12, hrs: 4, good: "RTX 3060", fast: "RTX 4080", why: "YOLO-style and segmentation training fits in 12–16 GB." },
  { k: "train", t: "Train a model from scratch", vram: 24, hrs: 8, good: "RTX 3090", fast: "RTX 4090", why: "Training is long: more memory and a faster card save hours." },
  { k: "data", t: "Data science / GPU-accelerated analytics", vram: 8, hrs: 3, good: "RTX 3060", fast: "RTX 4070", why: "GPU dataframes and XGBoost run well on mid-range cards." },
  { k: "custom", t: "Something else", vram: 8, hrs: 3, good: "RTX 3060", fast: "RTX 4090", why: "Tell us what you want to do and we'll help you choose." },
];
const PERIODS = [
  { k: "once", t: "One run", mult: 0 },
  { k: "week", t: "Per week", mult: 1 },
  { k: "month", t: "Per month", mult: 52 / 12 },
];
const DISK_RATE = 0.0002; // $ per GB per hour (from the Pricing page)
const FREE_CREDIT = 2;
const PACKS = [{ n: "Starter", pay: 20, get: 21 }, { n: "Builder", pay: 50, get: 53 }];

const INFO = {
  pref: "If you already know which GPU you want, pick it here. Otherwise keep our recommendation.",
  work: "Pick what you want to do. We suggest a GPU with enough memory (VRAM) for it. It's a rough guide: bigger models need more memory.",
  gpu: "The graphics card your code runs on. VRAM is its memory: the model and data must fit in it. Each GPU model has one fixed hourly price.",
  hours: "How long your instance runs for each session. You pay by the second, so 1 h 30 min costs exactly 1.5 hours. Stop it when you're done.",
  runs: "How many sessions a week you expect to run. Used for the weekly and monthly totals.",
  disk: "Space for your code, datasets and model files while the instance runs. It costs $0.0002 per GB per hour, so 50 GB is $0.01 an hour.",
  credits: "You pay with credits. 1 credit = US$1. Credits are used by the second while an instance runs, and it stops by itself if they run out.",
};

function Label({ htmlFor, id, open, onToggle, children, value }) {
  return (
    <div className="ec-lblrow">
      <label htmlFor={htmlFor}>{children}</label>
      <button type="button" className="ec-info" aria-expanded={open} aria-controls={`rc-info-${id}`} aria-label="What does this mean?" onClick={onToggle}>i</button>
      {value !== undefined && <output>{value}</output>}
    </div>
  );
}

const usd = (x) => "$" + x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const hm = (h) => { const m = Math.round(h * 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`; };

export default function RentCostCalculator() {
  const { local } = useLocalPrice();
  const [work, setWork] = useState("lora");
  const w = WORK.find((x) => x.k === work);
  const fits = (g) => g.v >= w.vram;
  const idxOf = (n) => Math.max(0, GPUS.findIndex((g) => g.n === n));
  const [pref, setPref] = useState("rec");      // "rec" = use our recommendation, else a GPU index
  const [custom, setCustom] = useState("");
  const gpuIdx = pref === "rec" ? idxOf(w.good) : +pref;
  const gpu = GPUS[gpuIdx];
  const [hours, setHours] = useState(w.hrs);
  const [runs, setRuns] = useState(3);
  const [disk, setDisk] = useState(50);
  const [period, setPeriod] = useState("month");
  const [open, setOpen] = useState({});
  const toggle = (k) => setOpen((o) => ({ ...o, [k]: !o[k] }));
  const info = (k) => open[k] && <div className="ec-infobox" id={`rc-info-${k}`}>{INFO[k]}</div>;

  const pickWork = (k) => {
    const nw = WORK.find((x) => x.k === k);
    setWork(k); setHours(nw.hrs);
  };

  const r = useMemo(() => {
    const p = PERIODS.find((x) => x.k === period);
    const hTotal = p.mult === 0 ? hours : hours * runs * p.mult;
    const gpuCost = hTotal * gpu.p;
    const diskCost = hTotal * disk * DISK_RATE;
    const total = gpuCost + diskCost;
    const perHour = gpu.p + disk * DISK_RATE;
    return { hTotal, gpuCost, diskCost, total, perHour, freeHrs: FREE_CREDIT / perHour };
  }, [period, hours, runs, gpu, disk]);

  const pack = PACKS.find((x) => x.get >= r.total);
  const both = (x) => { const l = local(x); return l ? <>{usd(x)} <span className="ec-hint">≈ {l}</span></> : usd(x); };
  const label = { once: `for one ${hm(hours)} run`, week: "per week", month: "per month" }[period];

  return (
    <div className="ec" aria-label="GPU cost calculator">
      <p className="ec-example">Example prices. Real prices per GPU are shown before you start an instance.</p>
      <div className="ec-grid">
        <div className="ec-panel">
          <div className="ec-eyebrow">Your work</div>
          <div className="ec-field">
            <Label htmlFor="rc-work" id="work" open={open.work} onToggle={() => toggle("work")}>What do you want to run?</Label>
            {info("work")}
            <select id="rc-work" value={work} onChange={(e) => pickWork(e.target.value)}>
              {WORK.map((x) => <option key={x.k} value={x.k}>{x.t}</option>)}
            </select>
          </div>
          {work === "custom" && (
            <div className="ec-field">
              <label htmlFor="rc-custom">What do you want to use it for?</label>
              <textarea id="rc-custom" rows={3} maxLength={500} value={custom} onChange={(e) => setCustom(e.target.value)}
                placeholder="For example: render a Blender scene, run a physics simulation, test my game's AI…" />
              <span className="ec-hint">We'll send this with your waitlist request so we can suggest the right GPU.</span>
            </div>
          )}

          <div className="ec-rec" aria-live="polite">
            <div className="ec-eyebrow">Recommended for this work</div>
            {[["good", "Best value", w.good], ["fast", "Faster", w.fast]].map(([k, tag, n]) => {
              const g = GPUS[idxOf(n)];
              const on = gpuIdx === idxOf(n);
              return (
                <button key={k} type="button" className="ec-recopt" aria-pressed={on} onClick={() => setPref(k === "good" ? "rec" : String(idxOf(n)))}>
                  <span className="ec-rectag">{tag}</span>
                  <b>{g.n}</b> <span className="ec-hint">{g.v} GB · ${g.p.toFixed(2)}/h</span>
                </button>
              );
            })}
            <span className="ec-hint">{w.why} Needs about {w.vram} GB of VRAM or more.</span>
          </div>

          <div className="ec-field">
            <Label htmlFor="rc-gpu" id="pref" open={open.pref} onToggle={() => toggle("pref")}>Your preferred GPU</Label>
            {info("pref")}
            <select id="rc-gpu" value={pref === "rec" ? "rec" : String(gpuIdx)} onChange={(e) => setPref(e.target.value)}>
              <option value="rec">No preference: use the recommended ({w.good})</option>
              {GPUS.map((g, i) => <option key={g.n} value={i}>{g.n} · {g.v} GB · ${g.p.toFixed(2)}/h{fits(g) ? "" : " (may be too small)"}</option>)}
            </select>
            {!fits(gpu) && <span className="ec-hint" style={{ color: "#ffb86b" }}>This GPU may not have enough memory for this work.</span>}
          </div>

          <div className="ec-eyebrow">How much you'll use it</div>
          <div className="ec-field">
            <span className="ec-lbl">Show cost</span>
            <div className="ec-seg">
              {PERIODS.map((p) => <button key={p.k} type="button" aria-pressed={period === p.k} onClick={() => setPeriod(p.k)}>{p.t}</button>)}
            </div>
          </div>
          <div className="ec-field">
            <Label htmlFor="rc-hours" id="hours" open={open.hours} onToggle={() => toggle("hours")} value={hm(hours)}>Hours per session</Label>
            {info("hours")}
            <input id="rc-hours" type="range" min="0.5" max="24" step="0.5" value={hours} onChange={(e) => setHours(+e.target.value)} />
          </div>
          {period !== "once" && (
            <div className="ec-field">
              <Label htmlFor="rc-runs" id="runs" open={open.runs} onToggle={() => toggle("runs")} value={`${runs}×`}>Sessions per week</Label>
              {info("runs")}
              <input id="rc-runs" type="range" min="1" max="14" step="1" value={runs} onChange={(e) => setRuns(+e.target.value)} />
            </div>
          )}
          <div className="ec-field">
            <Label htmlFor="rc-disk" id="disk" open={open.disk} onToggle={() => toggle("disk")} value={`${disk} GB`}>Disk space</Label>
            {info("disk")}
            <input id="rc-disk" type="range" min="10" max="500" step="10" value={disk} onChange={(e) => setDisk(+e.target.value)} />
          </div>
        </div>

        <div className="ec-panel ec-result" aria-live="polite">
          <div className="ec-eyebrow">Estimated cost, {label}</div>
          <div className="ec-big">{usd(r.total)}</div>
          {local(r.total) && <div className="ec-hint">≈ {local(r.total)} in your currency (approximate)</div>}
          <div className="ec-hint">{r.total.toFixed(2)} credits · {hm(r.hTotal)} of GPU time</div>
          <table className="ec-table">
            <tbody>
              <tr><td>{gpu.n} · ${gpu.p.toFixed(2)}/h</td><td>{both(r.gpuCost)}</td></tr>
              <tr><td>Disk · {disk} GB</td><td>{both(r.diskCost)}</td></tr>
              <tr><td>Cost per running hour</td><td>{usd(r.perHour)}</td></tr>
              <tr className="ec-total"><td>Total</td><td>{both(r.total)}</td></tr>
            </tbody>
          </table>
          <div className="ec-note">
            <div className="ec-lblrow ec-small">Credits <button type="button" className="ec-info" aria-expanded={!!open.credits} aria-controls="rc-info-credits" aria-label="What does this mean?" onClick={() => toggle("credits")}>i</button></div>
            {info("credits")}
            The free ${FREE_CREDIT} credit covers about <b>{hm(r.freeHrs)}</b> on this GPU.{" "}
            {r.total <= FREE_CREDIT ? "That's enough for this estimate." : pack ? `The ${pack.n} pack ($${pack.pay} for $${pack.get} of credit) would cover it.` : `That's more than our biggest pack ($${PACKS[PACKS.length - 1].get} of credit); you'd top up more than once.`}
          </div>
          <Link to={`${ROUTES.waitlist}?${new URLSearchParams({ workload: work === "custom" ? (custom.trim() || "Something else") : w.t, gpu: `${gpu.n} (${gpu.v} GB)` })}`} className="primary-button ec-cta" {...ctaProps("rent_calculator_waitlist")}>Join the waitlist <ArrowRight size={17} /></Link>
          <span className="ec-hint ec-center">GPU renting is opening to waitlist members first.</span>
        </div>
      </div>
      <AvailabilityAlert workload={work === "custom" ? (custom.trim() || "Something else") : w.t} gpu={`${gpu.n} (${gpu.v} GB)`} />
      <p className="ec-fine">Estimate only, using example prices. You pay by the second for the time your instance runs, at the price shown before you start. Payments are in test mode during the closed beta.</p>
    </div>
  );
}
