import { useEffect, useId, useMemo, useRef, useState } from "react";

// GPU console visuals (2026-12-15): count-up numbers, sparklines, an area chart and a gauge, drawn in SVG.
// No chart library: small, themable with CSS variables, and every animation stops for prefers-reduced-motion.
export const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// Animates from the previous value to `value` (ease-out), then holds it; live values keep counting smoothly.
export function useCountUp(value, ms = 900) {
  const target = Number(value) || 0;
  const [shown, setShown] = useState(reducedMotion() ? target : 0);
  const from = useRef(shown);
  useEffect(() => {
    if (reducedMotion()) { setShown(target); from.current = target; return undefined; }
    const start = performance.now(), a = from.current;
    let raf;
    const step = (t) => {
      const k = Math.min(1, (t - start) / ms), e = 1 - Math.pow(1 - k, 3);
      const v = a + (target - a) * e; setShown(v); from.current = v;
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return shown;
}

export function CountUp({ value, format = (v) => Math.round(v).toLocaleString(), ms }) {
  const v = useCountUp(value, ms);
  return <span className="cv-num">{format(v)}</span>;
}

// Smooth path through points (monotone-ish cubic), in a w x h box.
function smooth(pts) {
  if (pts.length < 2) return "";
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], cx = (x0 + x1) / 2;
    d += ` C${cx},${y0} ${cx},${y1} ${x1},${y1}`;
  }
  return d;
}

export function Sparkline({ data, w = 120, h = 36, label }) {
  const id = useId().replace(/:/g, "");
  const max = Math.max(...data, 0.0001);
  const pts = data.map((v, i) => [(i / Math.max(1, data.length - 1)) * w, h - 3 - (v / max) * (h - 8)]);
  const line = smooth(pts);
  return (
    <svg className="cv-spark" viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label={label}>
      <defs><linearGradient id={`sg${id}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--cv-a)" stopOpacity=".45" /><stop offset="1" stopColor="var(--cv-a)" stopOpacity="0" /></linearGradient></defs>
      <path d={`${line} L${w},${h} L0,${h} Z`} fill={`url(#sg${id})`} className="cv-fade" />
      <path d={line} className="cv-draw cv-line" pathLength="1" />
    </svg>
  );
}

// Area chart with hover/focus tooltips per point. data: [{label, value}]
export function AreaChart({ data, format = (v) => v, h = 240, empty = "No data yet." }) {
  const id = useId().replace(/:/g, "");
  const [hover, setHover] = useState(null);
  const box = useRef(null);
  const [W, setW] = useState(640);                         // drawn at the real width, so dots and labels never stretch
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const P = { l: 14, r: 14, t: 22, b: 30 };
  const max = Math.max(...data.map((d) => d.value), 0);
  const top = max > 0 ? max * 1.18 : 1;
  const pts = useMemo(() => data.map((d, i) => [P.l + (i / Math.max(1, data.length - 1)) * (W - P.l - P.r), P.t + (1 - d.value / top) * (h - P.t - P.b)]), [data, top, h, W]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!max) return <p className="cv-empty" ref={box}>{empty}</p>;
  const every = Math.ceil(data.length / Math.max(2, Math.floor(W / 64)));   // thin out x labels on narrow charts
  const line = smooth(pts);
  const grid = [0.25, 0.5, 0.75].map((g) => P.t + g * (h - P.t - P.b));
  return (
    <div className="cv-area" ref={box} onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${h}`} width={W} height={h} role="img"
           aria-label={data.map((d) => `${d.label} ${format(d.value)}`).join(", ")}>
        <defs>
          <linearGradient id={`ag${id}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--cv-a)" stopOpacity=".55" /><stop offset=".7" stopColor="var(--cv-a)" stopOpacity=".08" /><stop offset="1" stopColor="var(--cv-a)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {grid.map((y) => <line key={y} x1="0" x2={W} y1={y} y2={y} className="cv-grid" />)}
        <path d={`${line} L${pts[pts.length - 1][0]},${h - P.b} L${pts[0][0]},${h - P.b} Z`} fill={`url(#ag${id})`} className="cv-fade" />
        <path d={line} className="cv-draw cv-line cv-line-lg" pathLength="1" />
        {pts.map(([x, y], i) => (
          <g key={data[i].label} className={hover === i ? "cv-pt on" : "cv-pt"}>
            <rect x={x - (W / data.length) / 2} y="0" width={W / data.length} height={h} fill="transparent"
                  onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} aria-label={`${data[i].label}: ${format(data[i].value)}`} />
            <line x1={x} x2={x} y1={P.t} y2={h - P.b} className="cv-cross" />
            <circle cx={x} cy={y} r="5" className="cv-dot" />
            {(i % every === 0 || i === data.length - 1) && <text x={x} y={h - 8} textAnchor={i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"} className="cv-x">{data[i].label}</text>}
          </g>
        ))}
      </svg>
      {hover != null && (
        <div className="cv-tip" style={{ left: `${(pts[hover][0] / W) * 100}%`, top: `${(pts[hover][1] / h) * 100}%` }}>
          <small>{data[hover].label}</small><b>{format(data[hover].value)}</b>
        </div>
      )}
    </div>
  );
}

// Semi-circle gauge: share of `max` filled, animated on mount. Used for "credit left".
export function Gauge({ value, max, label, sub }) {
  const k = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const r = 52, c = Math.PI * r;
  const tone = k > 0.5 ? "ok" : k > 0.2 ? "warn" : "low";
  return (
    <div className={`cv-gauge ${tone}`}>
      <svg viewBox="0 0 128 72" role="img" aria-label={`${label}: ${sub}`}>
        <path d="M12,66 A52,52 0 0 1 116,66" className="cv-gauge-track" />
        <path d="M12,66 A52,52 0 0 1 116,66" className="cv-gauge-fill" style={{ strokeDasharray: c, strokeDashoffset: c * (1 - k) }} />
      </svg>
      <div className="cv-gauge-txt"><b>{label}</b><small>{sub}</small></div>
    </div>
  );
}

export function Skeleton({ h = 18, w = "100%" }) {
  return <span className="cv-skel" style={{ height: h, width: w }} aria-hidden="true" />;
}
