import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useChatStore } from '../chat/store';
import { MAX_FILES_TOKENS, NO_FILES } from '../core/files';
import { formatCount } from '../core/format';
import { MAX_INSTRUCTIONS, MAX_PROJECT_NAME, type Project, type ProjectFile } from '../core/project';
import { readFile } from '../files/read';
import { Dialog } from './Dialog';
import { NotFound } from './NotFound';
import { Page } from './Page';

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
    <Page title={project.name} className="space-y-8">
      <Link to={`/p/${project.id}/nueva`} className="button-primary w-full">
        Conversar en este proyecto
      </Link>
      <Files project={project} />
      <Details project={project} />
      {own.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">Conversaciones</h2>
          <ul className="space-y-1">
            {own.map(({ id, title }) => (
              <li key={id}>
                <Link to={`/c/${id}`} className="block truncate py-1.5">
                  {title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <button type="button" className="button" onClick={() => setConfirming(true)}>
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

  const total = (files ?? NO_FILES).reduce((sum, { tokens }) => sum + tokens, 0);
  return (
    <section className="space-y-3">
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
                className="button-quiet"
                aria-label={`Quitar ${file.name}`}
                onClick={() => removeFile(project.id, file.id)}
              >
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}
      <label className="button w-fit cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-accent has-disabled:opacity-50">
        <input
          type="file"
          multiple
          className="sr-only"
          disabled={!files || reading !== ''}
          onChange={(event) => void handleAdd(event)}
        />
        Añadir archivos
      </label>
      <p role="status" className="text-sm text-muted">
        {reading
          ? `Leyendo ${reading}…`
          : total > MAX_FILES_TOKENS
            ? `Son unos ${formatCount(total)} tokens. En cada pregunta entran solo los fragmentos que comparten palabras con ella, hasta ${formatCount(MAX_FILES_TOKENS)}.`
            : total > 0 &&
              `Son unos ${formatCount(total)} tokens, que van en cada pregunta si caben en el modelo.`}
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
    </section>
  );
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

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    editProject(project.id, { name, instructions });
    setDone(true);
  };

  return (
    <form className="space-y-4" onSubmit={handleSubmit} onChange={() => setDone(false)}>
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
