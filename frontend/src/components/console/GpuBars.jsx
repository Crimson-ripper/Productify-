import { useMemo, useState } from "react";
import { money } from "@/lib/api";
import { spentOn } from "@/lib/gpu";
import { Jugnu } from "@/components/console/Jugnu";

const key = (d) => d.toLocaleDateString("en-CA");          // local YYYY-MM-DD

// Credits used per local day, split by GPU, from the credit history. A rental is charged when its machine stops.
export function usageDays(n, entries) {
  const out = [...Array(n)].map((_, k) => { const d = new Date(); d.setDate(d.getDate() - (n - 1 - k)); return { date: d, key: key(d), total: 0, parts: {} }; });
  for (const e of entries || []) {
    const on = spentOn(e), slot = on && out.find((x) => x.key === key(new Date(e.at)));
    if (!slot) continue;
    const p = slot.parts[on.name] || (slot.parts[on.name] = { ...on, value: 0 });
    p.value += -e.delta; slot.total += -e.delta;
  }
  return out;
}
export function byGpu(days) {
  const all = {};
  days.forEach((d) => Object.values(d.parts).forEach((p) => { (all[p.name] = all[p.name] || { ...p, value: 0 }).value += p.value; }));
  return Object.values(all).sort((a, b) => b.value - a.value);
}
const nice = (v) => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 1.5, 2, 3, 5, 7.5, 10].map((k) => k * p).find((k) => k >= v); };

export default function GpuBars({ days, awake }) {
  const [on, setOn] = useState(null);
  const top = useMemo(() => nice(Math.max(0.03, ...days.map((d) => d.total)) * 1.18), [days]);
  const gpus = useMemo(() => byGpu(days), [days]);
  const sel = days[on ?? days.length - 1] || days[days.length - 1];
  const f = (d) => d.date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  const parts = (d) => Object.values(d.parts).sort((a, b) => b.value - a.value);
  const read = (d) => `${f(d)}: ${money(d.total)}${parts(d).length > 1 ? ` (${parts(d).map((p) => `${p.name} ${money(p.value)}`).join(", ")})` : parts(d)[0] ? `, ${parts(d)[0].name}` : ""}`;
  const last = days[days.length - 1].total / top;
  return (
    <>
      <p className="gb-read" aria-live="polite">{read(sel)}</p>
      <div className="gb-chart">
        <div className="gb-ax" aria-hidden="true">{[3, 2, 1, 0].map((k) => <span key={k}>${(top * k / 3).toFixed(top < 1 ? 2 : top < 30 ? 1 : 0)}</span>)}</div>
        <div className="gb-bars" onMouseLeave={() => setOn(null)}>
          {days.map((d, i) => (
            <button key={d.key} type="button" className={sel === d ? "on" : ""} aria-label={read(d)} onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)} onClick={() => setOn(i)}>
              {parts(d).map((p) => <i key={p.name} className={p.cls} style={{ height: `calc((100% - 26px) * ${p.value / top})` }} />)}
              <small>{days.length <= 7 ? d.date.toLocaleDateString(undefined, { weekday: "short" }) : i % 7 === 1 ? d.date.toLocaleDateString(undefined, { day: "numeric", month: "short" }) : ""}</small>
            </button>
          ))}
          <span className="gb-perch" style={{ right: `${50 / days.length}%`, bottom: `calc(26px + (100% - 26px) * ${last})` }}><Jugnu size={2} mood={awake ? "up" : "zz"} /></span>
        </div>
      </div>
      <ul className="gb-key">{gpus.map((g) => <li key={g.name} className={g.cls}><i />{g.name} <b>{money(g.value)}</b></li>)}</ul>
    </>
  );
}
