import { memo } from 'react';
import { Half } from './shapes';

const EYES = [-13.4, -1.6];

/**
 * El dibujo de Bolo: la mitad naranja de la ficha, con cara, brazos y piernas. React lo pinta
 * una vez y `Bolo` lo mueve; por eso cada parte móvil lleva un nombre en `data-part`.
 * El (0, 0) queda en el suelo, entre los pies.
 */
export const BoloFigure = memo(function BoloFigure() {
  return (
    <svg className="bolo" viewBox="0 0 1 1" width="1" height="1" aria-hidden="true">
      <g className="bolo-breath">
        <g data-part="body">
          <path data-part="legs" className="bolo-limb" strokeWidth="4.6" />
          <g data-part="trunk">
            <path data-part="armA" className="bolo-limb" strokeWidth="4" />
            <Half side="mine" />
            <g className="bolo-cheeks">
              <ellipse cx="-18" cy="5" rx="2.6" ry="1.7" />
              <ellipse cx="3" cy="5" rx="2.4" ry="1.7" />
            </g>
            {EYES.map((x) => (
              <g key={x}>
                <g data-part="eye">
                  <ellipse cx={x} cy="-4" rx="5" ry="6.2" fill="#fff" />
                  <circle data-part="pupil" cx={x} cy="-4" r="2.9" className="bolo-ink" />
                </g>
                <path data-part="lid" className="bolo-line" strokeWidth="2.1" />
              </g>
            ))}
            <path data-part="mouth" className="bolo-line" strokeWidth="2" />
            <g data-part="laptop" className="bolo-laptop">
              <rect x="-21" y="8" width="29" height="18" rx="3.2" />
              <circle cx="-6.5" cy="17" r="3" />
              <rect x="-24" y="25.4" width="35" height="3" rx="1.5" />
            </g>
            <path data-part="armB" className="bolo-limb" strokeWidth="4" />
          </g>
        </g>
      </g>
      <g className="bolo-snore">
        <text fontSize="11">z</text>
        <text fontSize="8">z</text>
      </g>
      <path className="bolo-touch" data-part="touch" d="M-30-60h42v70h-42z" />
    </svg>
  );
});
