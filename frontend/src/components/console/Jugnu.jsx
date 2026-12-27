import { useEffect, useState } from "react";
import "@/jugnu.css";

// Jugnu, Productify's pixel firefly (2026-12-26). A character for moments (loading, errors, empty pages, news), never the
// logo. Same 16x14 sprite as the Productify Node app; awake while machines run, asleep when nothing does.
const C = { K: "#101112", H: "#3a3f47", W: "#fff", L: "#c8f04c", l: "#9fc23a", G: "rgba(200,240,76,.4)", w: "#cfd3da", P: "#ff7a59", B: "#4a505a" };
const BASE = ["..L.......L.....", "...H.....H......", "....H...H.......", "...KKKKKKK......", "..KHHHHHHHK.ww..", "..KHWWHWWHKwwww.", "..KHWKHWKHKwwww.",
  "..KHHHHHHHKKww..", "..KPHHKHHPKBBK..", "...KKKKKKKBBBKK.", "........KBKLLLLK", ".........KLLLLLK", "..........KlllK.", "...........KKK.."];
const swap = (rows, a, b) => rows.map((x, i) => (i === 5 ? a : i === 6 ? b : x));
const SHUT = "..KHKKHKKHKwwww.", OPEN = "..KHHHHHHHKwwww.";
const BLINK = swap(BASE, OPEN, SHUT);
const GLOW = BASE.map((x, i) => (i === 8 ? "..KPHHKHHPKBBKGG" : i < 9 ? x : [...x].map((c, k) => (c === "." && k >= 9 ? "G" : c)).join("")));
const OOPS = swap(BASE, "..KHWKHWKHKwwww.", "..KHWWHWWHKwwww.").map((x, i) => (i > 8 ? x.replace(/[Ll]/g, "P") : x));
const FRAMES = {
  up: { idle: BASE, blink: BLINK, glow: GLOW },
  zz: { still: BLINK.map((x) => x.replace(/L/g, "l")) },
  yay: { still: swap(GLOW, SHUT, OPEN) },
  oops: { oops: OOPS, dim: OOPS.map((x, i) => (i > 8 ? x.replace(/P/g, "B") : x)) },
};
const Pixels = ({ rows, colors = C }) => rows.flatMap((row, y) => {
  let x = 0;
  return (row.match(/(.)\1*/g) || []).map((m) => { const at = x; x += m.length; return m[0] === "." ? null : <rect key={`${at}-${y}`} x={at} y={y} width={m.length} height="1" fill={colors[m[0]]} />; });
});
const Body = ({ mood }) => Object.entries(FRAMES[mood]).map(([k, rows]) => <g key={k} className={`jf ${k}`}><Pixels rows={rows} /></g>);

// mood: up (awake) | zz (asleep) | yay (happy) | oops (worried). size = screen pixels per sprite pixel.
export function Jugnu({ mood = "up", size = 3, className = "" }) {
  return <svg className={`jug ${className}`} width={16 * size} height={14 * size} viewBox="0 0 16 14" aria-hidden="true"><Body mood={mood} /></svg>;
}

const R = ({ b, ...p }) => <rect x={b[0]} y={b[1]} width={b[2]} height={b[3]} {...p} />;
const At = ({ x, y, mood, move = "bob", children }) => <g transform={`translate(${x} ${y})`}><g className={move}>{children}<Body mood={mood} /></g></g>;
const DIGIT = { 4: ["K.K", "K.K", "KKK", "..K", "..K"], 0: ["KKK", "K.K", "K.K", "K.K", "KKK"] };
const Zed = ({ x, y }) => <g className="z"><g transform={`translate(${x} ${y})`}><Pixels rows={["KKK", ".K.", "KKK"]} colors={{ K: "#c8f04c" }} /></g></g>;
const SCENES = {
  sleep: ["Jugnu asleep on a leaf", () => <><R b={[34, 29, 44, 2]} fill="#6d9a12" /><R b={[40, 27, 30, 2]} fill="#8bbd2a" /><R b={[46, 31, 24, 1]} fill="#4d7300" /><R b={[76, 30, 3, 6]} fill="#4d7300" />
    <At x={50} y={14} mood="zz" move="" /><Zed x={48} y={12} /><Zed x={44} y={11} /></>],
  error: ["Jugnu beside an unplugged cable", () => <><R b={[0, 29, 30, 2]} fill="#7e8c72" /><R b={[30, 26, 8, 8]} fill="#cfd3da" /><R b={[38, 27, 4, 2]} fill="#ffc648" /><R b={[38, 31, 4, 2]} fill="#ffc648" />
    <R b={[78, 25, 10, 10]} fill="#cfd3da" /><R b={[78, 27, 3, 2]} fill="#14210e" /><R b={[78, 31, 3, 2]} fill="#14210e" /><R b={[88, 29, 32, 2]} fill="#7e8c72" />
    <R b={[46, 25, 2, 2]} fill="#ff7a59" className="spark" /><R b={[70, 23, 2, 2]} fill="#ffc648" className="spark late" /><R b={[44, 33, 2, 1]} fill="#ffc648" className="spark late" /><R b={[73, 33, 2, 2]} fill="#ff7a59" className="spark" />
    <At x={52} y={12} mood="oops" /></>],
  search: ["Jugnu searching with its light", () => <><R b={[14, 30, 14, 6]} fill="#355823" /><R b={[17, 27, 8, 3]} fill="#355823" /><R b={[90, 28, 18, 8]} fill="#355823" /><R b={[94, 25, 9, 3]} fill="#355823" />
    <At x={52} y={6} mood="up" move="seek"><path d="M9 13h5l9 17H0z" fill="#c8f04c" opacity=".28" /></At></>],
  lost: ["Jugnu at a signpost that says 404", () => <><R b={[83, 20, 3, 16]} fill="#8a6a3c" /><R b={[70, 8, 29, 13]} fill="#c99b58" />
    {[4, 0, 4].map((d, i) => <g key={i} transform={`translate(${75 + i * 7} 12)`}><Pixels rows={DIGIT[d]} colors={{ K: "#2b1d0a" }} /></g>)}<At x={38} y={12} mood="oops" /></>],
  boot: ["Jugnu lighting up a chip", () => <><R b={[40, 21, 40, 14]} fill="#0e180a" />
    {[...Array(18)].map((_, i) => <R key={i} b={[42 + (i % 9) * 4, 23 + Math.floor(i / 9) * 5, 3, 4]} className="cel" style={{ animationDelay: `${(i % 9) * 0.13}s` }} />)}<At x={52} y={4} mood="up" /></>],
};
SCENES.play = ["Jugnu at an arcade cabinet", () => <><R b={[30, 6, 24, 30]} fill="#5b3fd6" /><R b={[30, 6, 24, 4]} fill="#8f74ff" /><R b={[33, 12, 18, 11]} fill="#0e0a1e" />
  {[[35, 20, "#c8f04c"], [38, 20, "#ff7d5c"], [41, 17, "#58c4ff"], [44, 20, "#ffc648"], [41, 20, "#ff8ec6"], [47, 14, "#c8f04c"]].map(([x, y, f], i) => <R key={i} b={[x, y, 2, 2]} fill={f} className="star" style={{ animationDelay: `${i * 0.35}s` }} />)}
  <R b={[32, 25, 20, 3]} fill="#3b2894" /><R b={[36, 23, 1, 3]} fill="#fff" /><R b={[35, 22, 3, 2]} fill="#ff7a59" /><R b={[44, 25, 2, 2]} fill="#c8f04c" /><R b={[47, 25, 2, 2]} fill="#ffc648" /><At x={58} y={13} mood="up" /></>];
SCENES.draw = ["Jugnu drawing at an easel", () => <><R b={[33, 6, 24, 20]} fill="#8a6a3c" /><R b={[35, 8, 20, 16]} fill="#fffdf5" /><R b={[35, 26, 2, 10]} fill="#8a6a3c" /><R b={[53, 26, 2, 10]} fill="#8a6a3c" />
  <R b={[37, 18, 16, 1]} fill="#17130f" /><R b={[39, 11, 5, 6]} fill="#b3122e" /><R b={[46, 13, 6, 1]} fill="#17130f" /><R b={[46, 15, 4, 1]} fill="#17130f" /><At x={62} y={12} mood="up"><R b={[-4, 9, 7, 1]} fill="#ffc648" /><R b={[-5, 9, 1, 1]} fill="#17130f" /></At></>];
// fill: crop to the box it sits in instead of keeping the 3:1 shape.
export function JugnuScene({ kind, fill }) {
  const [label, Art] = SCENES[kind];
  return (
    <svg className="jscene" viewBox="0 0 120 40" preserveAspectRatio={fill ? "xMidYMax slice" : undefined} role="img" aria-label={label}>
      {[[8, 6], [22, 12], [36, 4], [66, 5], [104, 5], [112, 14], [94, 3]].map(([x, y], i) => <R key={x} b={[x, y, 1, 1]} fill="#dfe8cf" className={i % 2 ? "star late" : "star"} />)}
      <R b={[0, 36, 120, 4]} fill="#2d4a20" />
      {[5, 19, 31, 60, 87, 101, 115].map((x) => <g key={x} fill="#2d4a20"><R b={[x, 34, 1, 2]} /><R b={[x + 2, 33, 1, 3]} /></g>)}
      <Art />
    </svg>
  );
}

// A full message: scene, title, text and what to do next.
export function JugnuMessage({ kind, title, children, action, as: H = "h2", ...rest }) {
  return <div className="jmsg" role={kind === "error" ? "alert" : undefined} {...rest}><JugnuScene kind={kind} /><H>{title}</H>{children && <p>{children}</p>}{action && <div className="jmsg-act">{action}</div>}</div>;
}

// Loading strip: Jugnu flies along a row of lamps. Waits half a second first, so quick pages never flash it.
export function JugnuLoading({ children, wait = 500 }) {
  const [show, setShow] = useState(wait === 0);
  useEffect(() => { if (show) return undefined; const t = setTimeout(() => setShow(true), wait); return () => clearTimeout(t); }, [show, wait]);
  return <div role="status" className={show ? "jlane" : "jlane-wait"}>{show && <div className="jtrk" aria-hidden="true"><div className="jfly"><Jugnu size={3} /></div></div>}{show ? <span>{children}</span> : <span className="jsr">{children}</span>}</div>;
}
