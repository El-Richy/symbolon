import type { Theme } from '../storage/appearance';
import { changeAppearance, useAppearance } from './appearance';
import { Page } from './Page';
import { Coin } from './Coin';
import { AppearanceIcon, MonitorIcon, MoonIcon, SunIcon } from './icons';

const THEMES = [
  [null, 'Como el sistema', MonitorIcon],
  ['light', 'Claro', SunIcon],
  ['dark', 'Oscuro', MoonIcon],
] as const satisfies [Theme, string, unknown][];

export function AppearanceScreen() {
  const { theme, mascot } = useAppearance();
  return (
    <Page title="Apariencia" icon={<AppearanceIcon />} className="space-y-4">
      <fieldset className="card">
        <legend className="float-left mb-3 w-full font-semibold">Tema</legend>
        <div className="clear-both grid grid-cols-3 gap-2">
          {THEMES.map(([value, label, Drawn]) => (
            <label key={label} className="tile">
              <input
                type="radio"
                name="theme"
                checked={theme === value}
                onChange={() => changeAppearance({ theme: value })}
              />
              <Drawn />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <section className="card">
        <div className="flex items-center gap-3">
          <Coin state="joined" className="size-12 shrink-0" />
          <h2 className="font-semibold">Bolo</h2>
        </div>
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
