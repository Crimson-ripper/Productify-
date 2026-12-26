// Our own credit art: lime tokens marked P, stacked higher for bigger packs (level 1 to 5).
const PILES = {                                   // [x, y of the lowest token, how many]
  1: [[130, 108, 1]],
  2: [[104, 104, 1], [158, 110, 2]],
  3: [[130, 92, 4], [82, 112, 2], [180, 112, 1]],
  4: [[98, 90, 4], [162, 88, 5], [130, 114, 3]],
  5: [[72, 96, 4], [190, 94, 5], [131, 86, 6], [102, 114, 3], [164, 114, 3]],
};

function Token({ x, y }) {
  return (
    <g>
      <ellipse cx={x} cy={y + 11} rx="30" ry="12.6" fill="#3f6b0a" />
      <rect x={x - 30} y={y} width="60" height="11" fill="#5d8f16" />
      <rect x={x - 30} y={y} width="15" height="11" fill="#86bb2b" />
      <ellipse cx={x} cy={y} rx="30" ry="12.6" fill="#c8f04c" />
      <ellipse cx={x} cy={y} rx="22" ry="8.7" fill="none" stroke="#8fbf2c" strokeWidth="2" />
      <text x={x} y={y + 6} textAnchor="middle" fontWeight="800" fontSize="19" fill="#14210e" transform={`matrix(1 0 0 .62 0 ${(y + 6) * 0.38})`}>P</text>
    </g>
  );
}

export default function CreditArt({ level = 1 }) {
  const n = Math.min(5, Math.max(1, level));
  return (
    <svg className="credit-art" viewBox="0 0 260 138" aria-hidden="true" focusable="false">
      <ellipse cx="131" cy="125" rx={48 + n * 13} ry="9" fill="#14210e" opacity=".16" />
      {PILES[n].map(([x, y, count]) => Array.from({ length: count }, (_, i) => <Token key={`${x}-${i}`} x={x + (i % 2 ? 2 : -1)} y={y - i * 12} />))}
    </svg>
  );
}
