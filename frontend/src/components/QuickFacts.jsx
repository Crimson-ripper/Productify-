// "In 30 seconds": three plain facts under a landing-page hero (redesign A).
export default function QuickFacts({ items, label = "In 30 seconds" }) {
  return (
    <section className="qf" aria-label={label}>
      <div className="qf-k">{label}</div>
      <ul>{items.map(([t, d]) => <li key={t}><b>{t}</b><span>{d}</span></li>)}</ul>
    </section>
  );
}
