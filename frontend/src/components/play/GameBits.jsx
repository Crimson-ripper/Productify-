// Signal: phone-style signal bars for network delay; signalOf() gives the label and tone for a delay in ms.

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
