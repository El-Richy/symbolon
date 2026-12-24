import type { Theme } from '../storage/appearance';
import { changeAppearance, useAppearance } from './appearance';
import { Page } from './Page';

const THEMES: [Theme, string][] = [
  [null, 'Como el sistema'],
  ['light', 'Claro'],
  ['dark', 'Oscuro'],
];

export function AppearanceScreen() {
  const { theme, mascot } = useAppearance();
  return (
    <Page title="Apariencia" className="space-y-8">
      <fieldset className="space-y-2">
        <legend className="mb-2 font-semibold">Tema</legend>
        {THEMES.map(([value, label]) => (
          <label key={label} className="option">
            <input
              type="radio"
              name="theme"
              checked={theme === value}
              onChange={() => changeAppearance({ theme: value })}
            />
            {label}
          </label>
        ))}
      </fieldset>
      <section className="space-y-2">
        <h2 className="font-semibold">Bolo</h2>
        <p id="mascot-help" className="text-muted">
          Es tu mitad de la ficha: te acompaña mientras escribes y encaja cuando el modelo responde. Si
          prefieres menos movimiento, quítalo aquí. También se queda quieto si tu equipo pide menos
          animaciones.
        </p>
        <label className="option">
          <input
            type="checkbox"
            aria-describedby="mascot-help"
            checked={mascot}
            onChange={(event) => changeAppearance({ mascot: event.target.checked })}
          />
          Mostrar a Bolo
        </label>
      </section>
    </Page>
  );
}
