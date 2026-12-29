/** One sag of the wire is a 200×44 tile, at most 230 px wide (season.css): enough for either orientation. */
const TILES = Math.max(2, Math.ceil(Math.max(window.screen.width, window.screen.height) / 230));
const COLORS = ['red', 'gold', 'green', 'blue'] as const;
const BULBS_PER_TILE = 6;

function bulbAt(index: number) {
  const t = (index + 0.5) / BULBS_PER_TILE;
  // Same curve as the wire below: from y=2 at the ends down to y=20.
  return { x: 200 * t, y: 2 + 72 * t * (1 - t) };
}

export function Garland() {
  return (
    <div className="garland" aria-hidden="true">
      {/* Gradients instead of blur(): much cheaper to animate on a phone. */}
      <svg className="garland-defs" width="0" height="0">
        <defs>
          {COLORS.map((color) => (
            <radialGradient key={color} id={`glow-${color}`} className={`bulb-${color}`}>
              <stop offset="0" stopColor="currentColor" />
              <stop offset="1" stopColor="currentColor" stopOpacity="0" />
            </radialGradient>
          ))}
        </defs>
      </svg>
      {Array.from({ length: TILES }, (_, tile) => (
        <svg key={tile} className="garland-tile" viewBox="0 0 200 44">
          <path className="garland-wire" d="M0 2 Q100 38 200 2" />
          {Array.from({ length: BULBS_PER_TILE }, (_, i) => {
            const n = tile * BULBS_PER_TILE + i;
            const { x, y } = bulbAt(i);
            const color = COLORS[n % COLORS.length];
            return (
              <g
                key={i}
                className={`bulb bulb-${color}${n % 2 ? ' bulb-odd' : ''}`}
                transform={`translate(${x} ${y})`}
              >
                <circle className="bulb-glow" cy="10" r="14" fill={`url(#glow-${color})`} />
                <rect className="bulb-cap" x="-2.2" y="-1" width="4.4" height="5" rx="1" />
                <path className="bulb-glass" d="M-2.2 4 C-5.5 8 -4.6 15.5 0 17 C4.6 15.5 5.5 8 2.2 4 Z" />
              </g>
            );
          })}
        </svg>
      ))}
    </div>
  );
}
