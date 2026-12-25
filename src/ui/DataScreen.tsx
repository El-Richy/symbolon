import { useState, type ChangeEvent } from 'react';
import { useChatStore } from '../chat/store';
import { writeBackup } from '../core/backup';
import { exportEverything } from '../storage/backup';
import { describeStorageError } from '../storage/db';
import { resetAppearance } from './appearance';
import { Dialog } from './Dialog';
import { Page } from './Page';
import { DataIcon, DownloadIcon, TrashIcon, UploadIcon } from './icons';

type Result = { ok: boolean; text: string };

export function DataScreen() {
  const importBackup = useChatStore((state) => state.importBackup);
  const clearAll = useChatStore((state) => state.clearAll);
  const [result, setResult] = useState<Result | null>(null);
  const [confirming, setConfirming] = useState(false);

  const handleExport = async () => {
    try {
      const now = new Date();
      download(writeBackup(await exportEverything(), now), `symbolon-${now.toISOString().slice(0, 10)}.json`);
      setResult({ ok: true, text: 'Copia descargada.' });
    } catch (error) {
      setResult({ ok: false, text: `No se pudo exportar. ${describeStorageError(error)}` });
    }
  };

  const handleImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const { conversations, projects, memories } = await importBackup(await file.text());
      setResult({
        ok: true,
        text:
          conversations.length + projects.length + memories.length > 0
            ? `Conversaciones importadas: ${conversations.length}. Proyectos: ${projects.length}. Recuerdos: ${memories.length}.`
            : 'No había nada nuevo: ya tienes lo mismo, igual o más reciente.',
      });
    } catch (error) {
      setResult({ ok: false, text: error instanceof Error ? error.message : String(error) });
    } finally {
      input.value = ''; // Para poder elegir otra vez el mismo archivo.
    }
  };

  const handleClear = async () => {
    try {
      await clearAll();
      resetAppearance();
      setResult({ ok: true, text: 'Se borró todo de este navegador.' });
    } catch {
      setResult({ ok: false, text: 'No se pudo borrar. Bórralo desde los ajustes del navegador.' });
    }
  };

  return (
    <Page title="Tus datos" icon={<DataIcon />} className="space-y-4">
      <p className="px-2 text-muted">
        Todo se guarda solo en este navegador. Si borras sus datos, se pierde: exporta una copia de vez en
        cuando.
      </p>
      {result && (
        <p role={result.ok ? 'status' : 'alert'} className={result.ok ? '' : 'text-danger'}>
          {result.text}
        </p>
      )}
      <section className="card">
        <h2 className="card-title">
          <DownloadIcon />
          Exportar
        </h2>
        <p>
          Un archivo con todas tus conversaciones, los proyectos con sus archivos y la memoria, sin claves.
          Incluye lo que vio el modelo en cada respuesta, también tus instrucciones.
        </p>
        <button type="button" className="button" onClick={() => void handleExport()}>
          Exportar
        </button>
      </section>
      <section className="card">
        <h2 className="card-title">
          <UploadIcon />
          Importar
        </h2>
        <p>
          Añade lo de una copia a lo que ya tienes. Si algo está en los dos sitios, queda lo más reciente.
        </p>
        <label className="drop">
          <input
            type="file"
            className="sr-only"
            aria-label="Copia para importar"
            accept="application/json,.json"
            onChange={(event) => void handleImport(event)}
          />
          <UploadIcon />
          Elegir una copia
        </label>
      </section>
      <section className="card">
        <h2 className="card-title">
          <TrashIcon />
          Borrar todo
        </h2>
        <p>
          Borra de este navegador las conversaciones, los proyectos, la memoria, los borradores, las
          instrucciones y las claves.
        </p>
        <button type="button" className="button button-danger" onClick={() => setConfirming(true)}>
          Borrar todo…
        </button>
      </section>
      <p className="text-sm text-muted">
        Symbolon es código abierto, con licencia MIT. Usa piezas de{' '}
        <a href="./licencias.txt" target="_blank" rel="noopener noreferrer">
          otros proyectos
        </a>
        .
      </p>
      {confirming && (
        <Dialog
          title="¿Borrar todo?"
          confirmLabel="Borrar todo"
          destructive
          onConfirm={() => void handleClear()}
          onClose={() => setConfirming(false)}
        >
          <p>
            Se borrarán tus conversaciones, tus proyectos, tu memoria, tus instrucciones y tus claves. No se
            puede deshacer.
          </p>
        </Dialog>
      )}
    </Page>
  );
}

function download(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // La descarga empieza después del clic: soltar la URL en el acto puede cortarla.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
