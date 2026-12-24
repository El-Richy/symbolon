import { useId } from 'react';
import { MIN_CONTEXT_SIZE } from '../core/context';
import { formatCost } from '../core/cost';
import { formatCount } from '../core/format';
import type { ModelPick } from './useModelPick';

/** El nombre del modelo y cuánto puede leer. */
export function ModelFields({ pick, contextSize }: { pick: ModelPick; contextSize: string }) {
  const { models, listed, loading } = pick;
  const listId = useId();
  const helpId = useId();
  const size = listed?.contextSize ?? null;
  return (
    <>
      <label className="block space-y-1">
        <span>Modelo</span>
        <input
          className="field w-full"
          list={listId}
          required
          autoComplete="off"
          value={pick.model}
          onChange={(event) => pick.changeModel(event.target.value)}
        />
      </label>
      <datalist id={listId}>
        {models.map(({ id }) => (
          <option key={id} value={id} />
        ))}
      </datalist>
      <p role="status" className="text-sm text-muted">
        {loading
          ? 'Cargando modelos…'
          : models.length > 0
            ? `${models.length} modelos. Escribe para buscar.`
            : 'Carga la lista, o escribe el nombre del modelo.'}
      </p>
      {listed?.price && (
        <p className="text-sm text-muted">
          {listed.price.input + listed.price.output === 0
            ? 'Este modelo es gratis.'
            : `Cobra ${formatCost(listed.price.input)} por millón de tokens que lee y ${formatCost(listed.price.output)} por millón que escribe.`}
        </p>
      )}
      <label className="block space-y-1">
        <span>Tamaño de contexto, en tokens</span>
        <input
          className="field w-full"
          type="number"
          required
          min={MIN_CONTEXT_SIZE}
          step={1}
          aria-describedby={helpId}
          value={contextSize}
          onChange={(event) => pick.setTypedSize(event.target.value)}
        />
      </label>
      <p id={helpId} className="text-sm text-muted">
        Cuánto puede leer el modelo de una vez.{' '}
        {size !== null
          ? `El proveedor informa de ${formatCount(size)}. Con menos, gastas menos.`
          : models.length > 0
            ? 'El proveedor no lo informa para este modelo: si lo conoces, ponlo aquí.'
            : 'Al cargar los modelos se rellena solo, si el proveedor lo informa.'}
      </p>
    </>
  );
}
