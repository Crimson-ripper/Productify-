// Console hero art (2026-12-15): an original GPU-chip illustration drawn in SVG. Signals run along the traces
// and the die breathes while `live` (a machine is running). All motion is CSS, off for prefers-reduced-motion.
const TRACES = [
  "M30,60 H86 V88 H120", "M30,120 H70 V104 H120", "M30,180 H92 V140 H120",
  "M290,60 H234 V88 H200", "M290,120 H250 V104 H200", "M290,180 H228 V140 H200",
  "M140,10 V40 H152 V70", "M180,10 V54 H168 V70", "M140,230 V196 H152 V170", "M180,230 V206 H168 V170",
];

export default function GpuArt({ live = false }) {
  return (
    <svg className={live ? "ga live" : "ga"} viewBox="0 0 320 240" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="ga-die" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f6fbe6" /><stop offset=".55" stopColor="#dff3a0" /><stop offset="1" stopColor="#c8f04c" />
        </linearGradient>
        <radialGradient id="ga-glow" cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#c8f04c" stopOpacity=".7" /><stop offset="1" stopColor="#c8f04c" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="160" cy="120" r="110" fill="url(#ga-glow)" className="ga-halo" />
      {TRACES.map((d, i) => (
        <g key={d}>
          <path d={d} className="ga-trace" />
          <path d={d} className="ga-pulse" pathLength="100" style={{ animationDelay: `${(i * 0.37) % 2.4}s` }} />
        </g>
      ))}
      {TRACES.map((d) => { const m = d.match(/^M(\d+),(\d+)/); return <circle key={`p${d}`} cx={m[1]} cy={m[2]} r="4" className="ga-pad" />; })}
      <rect x="112" y="62" width="96" height="116" rx="14" className="ga-pkg" />
      <rect x="124" y="74" width="72" height="92" rx="8" fill="url(#ga-die)" className="ga-die" />
      <g className="ga-grid">
        {[0, 1, 2].map((r) => [0, 1].map((c) => <rect key={`${r}${c}`} x={134 + c * 28} y={84 + r * 26} width="20" height="18" rx="3" />))}
      </g>
    </svg>
  );
}
