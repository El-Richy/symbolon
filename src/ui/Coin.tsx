import { Half, MissingHalf, Sprig } from './bolo/shapes';

interface Props {
  className?: string;
  /** `waiting` enseña solo la mitad del modelo y el hueco de la otra. */
  state?: 'joined' | 'apart' | 'broken' | 'waiting';
}

/** La ficha. Es un adorno: lo que cuenta siempre va también en texto. */
export function Coin({ className = '', state = 'joined' }: Props) {
  return (
    <svg className={`coin coin-${state} ${className}`} viewBox="-30 -30 60 60" aria-hidden="true">
      {state === 'waiting' ? (
        <MissingHalf />
      ) : (
        <g className="coin-mine">
          <Half side="mine" />
          <path
            d="M-17.5-3q3.6 3.4 7.2 0M-5.5-3q3.6 3.4 7.2 0M-11.5 6.5q3.6 3.6 7.2 0"
            className="coin-face"
            fill="none"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </g>
      )}
      {state === 'apart' && (
        <g className="coin-gap">
          <MissingHalf />
        </g>
      )}
      <g className="coin-theirs">
        <Half side="theirs" />
        <Sprig />
      </g>
    </svg>
  );
}
