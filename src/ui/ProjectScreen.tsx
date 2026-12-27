import { useEffect, useId, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useChatStore, type ActiveModel } from '../chat/store';
import { answerRoom } from '../core/context';
import { costOf, formatCost } from '../core/cost';
import { filesLimit, NORMAL_FILES_TOKENS, wholeTokens } from '../core/files';
import { formatCount } from '../core/format';
import { shortModelName } from '../core/model-name';
import {
  MAX_INSTRUCTIONS,
  MAX_PROJECT_NAME,
  type Project,
  type ProjectFile,
  type Reading,
} from '../core/project';
import { readFile } from '../files/read';
import { Dialog } from './Dialog';
import { NotFound } from './NotFound';
import { Page } from './Page';
import { CloseIcon, NewIcon, ProjectIcon, TrashIcon, UploadIcon } from './icons';

export function ProjectScreen() {
  const { projectId } = useParams();
  const project = useChatStore((state) => state.projects.find(({ id }) => id === projectId));
  // Con `key`, al pasar de un proyecto a otro no se queda lo escrito en el primero.
  return project ? <ProjectSettings key={project.id} project={project} /> : <NotFound />;
}

function ProjectSettings({ project }: { project: Project }) {
  const conversations = useChatStore((state) => state.conversations);
  const removeProject = useChatStore((state) => state.removeProject);
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const own = conversations.filter(({ projectId }) => projectId === project.id);

  return (
    <Page title={project.name} icon={<ProjectIcon />} className="space-y-4">
      <Link to={`/p/${project.id}/nueva`} className="button-primary w-full">
        <NewIcon />
        Conversar en este proyecto
      </Link>
      <Files project={project} />
      <Details project={project} />
      {own.length > 0 && (
        <section className="card">
          <h2 className="font-semibold">Conversaciones</h2>
          <ul>
            {own.map(({ id, title }) => (
              <li key={id}>
                <Link to={`/c/${id}`} className="nav-item -mx-1">
                  <span className="truncate">{title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <button type="button" className="button button-danger" onClick={() => setConfirming(true)}>
        <TrashIcon />
        Borrar proyecto…
      </button>
      {confirming && (
        <Dialog
          title={`¿Borrar «${project.name}»?`}
          confirmLabel="Borrar"
          destructive
          onConfirm={() => {
            removeProject(project.id);
            void navigate('/', { replace: true });
          }}
          onClose={() => setConfirming(false)}
        >
          <p>
            Se borran sus instrucciones, sus archivos y sus recuerdos, y no se puede deshacer. Las
            conversaciones se quedan, fuera del proyecto.
          </p>
        </Dialog>
      )}
    </Page>
  );
}

function Files({ project }: { project: Project }) {
  const files = useChatStore((state) => state.files[project.id]);
  const acceptsImages = useChatStore((state) => state.connections[0]?.images);
  const { openProject, addFile, removeFile } = useChatStore.getState();
  const [reading, setReading] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  useEffect(() => void openProject(project.id), [openProject, project.id]);

  const handleAdd = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const chosen = [...(input.files ?? [])];
    input.value = ''; // Para poder elegir otra vez el mismo archivo.
    setProblems([]);
    // De uno en uno: leer varios PDF grandes a la vez agota la memoria de un teléfono.
    for (const file of chosen) {
      setReading(file.name);
      let problem: string | null;
      try {
        problem = addFile(project.id, await readFile(file));
      } catch (error) {
        problem = error instanceof Error ? error.message : String(error);
      }
      if (problem) setProblems((others) => [...others, problem]);
    }
    setReading('');
  };

  return (
    <section className="card">
      <h2 className="font-semibold">Archivos</h2>
      <p className="text-muted">
        PDF, Word, imágenes y cualquier archivo de texto. Se leen y se guardan en este navegador. Lo que haga
        falta de ellos va con cada pregunta al proveedor del modelo.
      </p>
      {files && files.length > 0 && (
        <ul className="space-y-2">
          {files.map((file) => (
            <li key={file.id} className="option justify-between gap-3 py-2">
              <FileName file={file} />
              <button
                type="button"
                className="icon-button text-muted"
                title="Quitar"
                aria-label={`Quitar ${file.name}`}
                onClick={() => removeFile(project.id, file.id)}
              >
                <CloseIcon />
              </button>
            </li>
          ))}
        </ul>
      )}
      <label className="drop">
        <input
          type="file"
          multiple
          className="sr-only"
          disabled={!files || reading !== ''}
          onChange={(event) => void handleAdd(event)}
        />
        <UploadIcon />
        Añadir archivos
      </label>
      <p role="status" className="text-sm text-muted">
        {reading && `Leyendo ${reading}…`}
      </p>
      {acceptsImages === false && files?.some(({ kind }) => kind === 'image') && (
        <p className="text-sm text-muted">El modelo que usas ahora no admite imágenes: no las verá.</p>
      )}
      {problems.length > 0 && (
        <div role="alert" className="space-y-1 text-danger">
          {problems.map((problem, index) => (
            <p key={index} className="wrap-anywhere">
              {problem}
            </p>
          ))}
        </div>
      )}
      {files && files.length > 0 && <HowMuch project={project} files={files} />}
    </section>
  );
}

const READINGS: { value: Reading; label: string; hint: string }[] = [
  {
    value: 'normal',
    label: 'Normal',
    hint: `Hasta ${formatCount(NORMAL_FILES_TOKENS)} tokens en cada pregunta.`,
  },
  {
    value: 'wide',
    label: 'Amplio',
    hint: 'Hasta la mitad de lo que admite el modelo, para que quepan enteros. Cuesta más.',
  },
];

function HowMuch({ project, files }: { project: Project; files: ProjectFile[] }) {
  const active = useChatStore((state) => state.connections[0]);
  const editProject = useChatStore((state) => state.editProject);
  const id = useId();
  return (
    <fieldset className="space-y-2 pt-3">
      <legend className="float-left mb-2 w-full font-semibold">Cuánto leer de los archivos</legend>
      {READINGS.map(({ value, label, hint }) => (
        <label key={value} className="option clear-both py-2">
          <input
            type="radio"
            name="reading"
            aria-label={label}
            aria-describedby={`${id}-${value}`}
            checked={project.reading === value}
            onChange={() => void editProject(project.id, { reading: value })}
          />
          <span>
            <span className="block">{label}</span>
            <span id={`${id}-${value}`} className="block text-sm text-muted">
              {hint}
            </span>
          </span>
        </label>
      ))}
      <p role="status" className="text-sm text-muted">
        {describeReading(project.reading, files, active)}
      </p>
    </fieldset>
  );
}

/** Lo que supone en cada pregunta, con el modelo que se usa ahora. */
function describeReading(reading: Reading, files: ProjectFile[], active: ActiveModel | undefined): string {
  const total = wholeTokens(files);
  const own = files.reduce((sum, { tokens }) => sum + tokens, 0);
  const sum = `Los archivos son unos ${formatCount(own)} tokens.`;
  if (!active) return sum;
  const { contextSize, price } = active;
  const model = shortModelName(active.model);
  const allowed = filesLimit(reading, contextSize);
  const limit = Math.min(allowed, contextSize - answerRoom(contextSize));
  const sent = Math.min(total, limit);
  const how =
    total <= limit
      ? `Con ${model} van enteros en cada pregunta, si caben junto a la conversación`
      : `Con ${model} entran en cada pregunta los fragmentos que comparten palabras con ella, hasta unos ${formatCount(limit)}`;
  const cost =
    price && costOf(price, sent, 0) > 0 ? `: hasta ${formatCost(costOf(price, sent, 0))} cada vez` : '';
  const note =
    reading === 'wide' && allowed === NORMAL_FILES_TOKENS
      ? ` Ese modelo admite ${formatCount(contextSize)} tokens, así que Amplio no lee más que Normal.`
      : '';
  return `${sum} ${how}${cost}.${note}`;
}

function FileName({ file }: { file: ProjectFile }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      {file.kind === 'image' && (
        <img src={file.content} alt="" className="size-11 shrink-0 rounded-lg object-cover" />
      )}
      <span className="min-w-0">
        <span className="block wrap-anywhere">{file.name}</span>
        <span className="block text-sm text-muted">unos {formatCount(file.tokens)} tokens</span>
      </span>
    </span>
  );
}

function Details({ project }: { project: Project }) {
  const editProject = useChatStore((state) => state.editProject);
  const [name, setName] = useState(project.name);
  const [instructions, setInstructions] = useState(project.instructions);
  const [done, setDone] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setDone(await editProject(project.id, { name, instructions }));
  };

  return (
    <form
      className="card space-y-4"
      onSubmit={(event) => void handleSubmit(event)}
      onChange={() => setDone(false)}
    >
      <label className="block space-y-1">
        <span className="font-semibold">Nombre</span>
        <input
          className="field w-full"
          required
          maxLength={MAX_PROJECT_NAME}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <label className="block space-y-1">
        <span className="font-semibold">Instrucciones del proyecto</span>
        <textarea
          className="field w-full"
          rows={5}
          maxLength={MAX_INSTRUCTIONS}
          placeholder="Responde solo con lo que digan los archivos y cita de cuál sale."
          value={instructions}
          onChange={(event) => setInstructions(event.target.value)}
        />
      </label>
      <p className="text-sm text-muted">Se suman a tus instrucciones generales.</p>
      <div className="flex items-center gap-4">
        <button type="submit" className="button">
          Guardar
        </button>
        <p role="status">{done && 'Guardado.'}</p>
      </div>
    </form>
  );
}
