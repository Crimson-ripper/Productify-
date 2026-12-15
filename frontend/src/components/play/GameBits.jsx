// Gamezone app gaming touches (2026-12-15), all original SVG:
// GlyphField - a faint field of gaming symbols (d-pad, buttons, bolt, star, controller) drifting slowly behind a hero.
// Signal     - phone-style signal bars for network delay; signalOf() gives the label and tone for a delay in ms.

export const signalOf = (ms) => {
  if (ms == null) return { bars: 0, label: "unknown", tone: "off" };
  if (ms <= 30) return { bars: 4, label: "excellent", tone: "great" };
  if (ms <= 60) return { bars: 3, label: "good", tone: "good" };
  if (ms <= 100) return { bars: 2, label: "fair", tone: "fair" };
  return { bars: 1, label: "high", tone: "poor" };
};

export function Signal({ ms }) {
  const { bars, label, tone } = signalOf(ms);
  return (
    <span className={`gb-signal ${tone}`} role="img" aria-label={`Connection: ${label}`}>
      {[1, 2, 3, 4].map((b) => <i key={b} className={b <= bars ? "on" : ""} style={{ height: `${4 + b * 3}px` }} />)}
    </span>
  );
}

const Dpad = () => <path d="M-4-12h8v8h8v8h-8v8h-8v-8h-8v-8h8z" />;
const Bolt = () => <path d="M2-13 -8 2h7l-3 11 11-16H0z" />;
const Star = () => <path d="M0-12 3.5-3.7 12-3.7 5.2 1.6 7.6 10.4 0 5.3-7.6 10.4-5.2 1.6-12-3.7-3.5-3.7z" />;
const Ring = () => <circle r="9" fill="none" strokeWidth="4" />;
const Pad = () => <path d="M-14-6a6 6 0 0 1 6-6h16a6 6 0 0 1 6 6l2 10a4 4 0 0 1-7 3l-3-4h-12l-3 4a4 4 0 0 1-7-3z" />;
const SHAPES = [Dpad, Bolt, Star, Ring, Pad];
const SPOTS = [[6, 20, 0.9, -12], [18, 72, 0.7, 18], [31, 34, 1.1, 8], [44, 82, 0.8, -20], [57, 18, 0.75, 25], [69, 60, 1, -8],
               [81, 26, 0.85, 14], [92, 70, 0.7, -16], [12, 46, 0.6, 30], [50, 50, 0.55, -30], [74, 88, 0.65, 10], [88, 8, 0.6, -6]];

export function GlyphField() {
  return (
    <div className="gb-glyphs" aria-hidden="true">
      {SPOTS.map(([x, y, sc, r], i) => {
        const S = SHAPES[i % SHAPES.length];
        return (
          <span key={i} className="gb-glyph" style={{ left: `${x}%`, top: `${y}%`, "--r": `${r}deg`, "--d": `${(i % 5) * 1.3}s`, "--t": `${9 + (i % 4) * 2}s`, width: `${Math.round(34 * sc)}px` }}>
            <svg viewBox="-16 -16 32 32" className={i % 3 === 0 ? "v" : i % 3 === 1 ? "l" : "f"} focusable="false"><S /></svg>
          </span>
        );
      })}
    </div>
  );
}
