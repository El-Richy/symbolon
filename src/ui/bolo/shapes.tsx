import { useId } from 'react';

/**
 * Un symbolon: una moneda partida en dos. La mitad naranja es de la persona y la otra, del
 * modelo. Las dos comparten la línea de rotura, así que encajan justo. El centro es (0, 0)
 * y el radio, 26.
 */
const CUT = 'L9 15 2 5 10-6 1-16z';
const MINE = `M6-25.3A26 26 0 1 0 6 25.3${CUT}`;
const THEIRS = `M6-25.3A26 26 0 0 1 6 25.3${CUT}`;
const CRACK = 'M6-25.3 1-16 10-6 2 5 9 15 6 25.3';

const LEAVES = [
  [12.6, -11, -35],
  [17, -7, 35],
  [11.8, -2.5, -35],
  [17, 1.5, 35],
  [12.6, 7, -35],
] as const;

/** Media moneda: canto, cara, borde de puntos y brillo. */
export function Half({ side }: { side: 'mine' | 'theirs' }) {
  const clip = useId();
  const shape = side === 'mine' ? MINE : THEIRS;
  return (
    <g className={`half-${side}`}>
      <clipPath id={clip}>
        <path d={shape} />
      </clipPath>
      <path d={shape} transform="translate(.8 3)" className="half-edge" strokeWidth="1.4" />
      <path d={shape} className="half-face" strokeWidth="1" />
      <g clipPath={`url(#${clip})`} fill="none" strokeLinecap="round">
        <circle r="21.6" className="half-relief" strokeWidth="2" strokeDasharray="0 4.524" opacity=".85" />
        <path
          d="M-19.4-14.5A24.2 24.2 0 0 1-6-23.4M14.5 19.4A24.2 24.2 0 0 0 23.4 6"
          stroke="#fff"
          strokeWidth="1.5"
          opacity=".45"
        />
        <path d={CRACK} className="half-relief" strokeWidth="1.6" opacity=".7" />
      </g>
    </g>
  );
}

/** La rama de olivo grabada en la mitad del modelo. */
export function Sprig() {
  return (
    <g className="sprig">
      <path d="M14.6 12.5Q15.4 0 14.4-13" fill="none" strokeWidth="1.1" strokeLinecap="round" />
      {LEAVES.map(([x, y, turn]) => (
        <ellipse key={y} cx={x} cy={y} rx="1.5" ry="3" transform={`rotate(${turn} ${x} ${y})`} />
      ))}
    </g>
  );
}

/** El hueco donde encaja la mitad de la persona. */
export function MissingHalf() {
  return (
    <path
      d={MINE}
      transform="translate(-3 0)"
      className="half-missing"
      fill="none"
      strokeWidth="1"
      strokeDasharray="2.4 3"
      strokeLinejoin="round"
    />
  );
}
