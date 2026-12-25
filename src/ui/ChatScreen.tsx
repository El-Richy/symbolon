import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import {
  availableModels,
  materialFor,
  modelsToAsk,
  planCalls,
  useChatStore,
  type Sending,
} from '../chat/store';
import { estimateCost, formatCost, type PlannedCall } from '../core/cost';
import { NO_FILES } from '../core/files';
import { formatCount } from '../core/format';
import { memoriesFor } from '../core/memory';
import { shortModelName } from '../core/model-name';
import { chosenAnswer, isBusy, phaseOf, requestsOf, type Phase, type Turn } from '../core/turn';
import { useAppearance } from './appearance';
import { Stage } from './bolo/Stage';
import { BoloNews } from './BoloNews';
import { Coin } from './Coin';
import { Composer } from './Composer';
import { ConnectionLink } from './ConnectionLink';
import { CompareIcon, MenuIcon, NewIcon, ProjectIcon } from './icons';
import { NotFound } from './NotFound';
import { TurnView } from './TurnView';
import { useReturn } from './useReturn';

// Solo sale con memoria o archivos: se descarga entonces.
const SendingPanel = lazy(async () => ({ default: (await import('./SendingPanel')).SendingPanel }));

const NO_TURNS: Turn[] = [];
const ALL: Sending = { memory: true, files: true };

/** Lo que oye quien usa un lector de pantalla. Un fallo ya se anuncia donde ocurre. */
const ANNOUNCEMENTS: Partial<Record<Phase, string>> = {
  waiting: 'Mensaje enviado.',
  reasoning: 'El modelo está razonando.',
  writing: 'El modelo está respondiendo.',
  done: 'Respuesta terminada.',
  cancelled: 'Cancelada.',
};

export function ChatScreen() {
  const params = useParams();
  const id = params.id ?? null;
  const { here } = useReturn();
  const navigate = useNavigate();
  const connections = useChatStore((state) => state.connections);
  const comparison = useChatStore((state) => state.comparison);
  const instructions = useChatStore((state) => state.instructions);
  const model = connections[0]?.model;
  const conversation = useChatStore((state) => state.conversations.find((one) => one.id === id));
  const title = conversation?.title;
  const projectId = conversation?.projectId ?? params.projectId ?? null;
  const projects = useChatStore((state) => state.projects);
  const project = projects.find((one) => one.id === projectId);
  const files = useChatStore((state) => state.files);
  const memories = useChatStore((state) => state.memories);
  const memoryOn = useChatStore((state) => state.memoryOn);
  const notes = useChatStore((state) => state.notes);
  const saying = useChatStore((state) =>
    state.notes.quiet ? undefined : state.news.find((one) => one.conversationId === id),
  );
  /** Lo elegido para la conversación que se va a empezar. Se identifica como su borrador. */
  const [chosenFor, setChosenFor] = useState<{ draftKey: string; sending: Sending } | null>(null);
  const saved = useChatStore((state) => (id === null ? NO_TURNS : state.turns[id]));
  const mascot = useAppearance((state) => state.mascot);
  const { open, openProject, send, cancel, setComparison, setSending, askBolo } = useChatStore.getState();

  const loaded = saved !== undefined;
  const exists = id === null ? projectId === null || project !== undefined : title !== undefined;
  useEffect(() => {
    if (id !== null && exists && !loaded) void open(id);
  }, [id, exists, loaded, open]);

  const projectToOpen = project?.id;
  useEffect(() => {
    if (projectToOpen !== undefined) void openProject(projectToOpen);
  }, [projectToOpen, openProject]);

  const main = useRef<HTMLElement>(null);
  const flow = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const turns = saved ?? NO_TURNS;
  const count = turns.length;
  const connected = model !== undefined;

  // Al abrir una conversación y al enviar, lleva la vista al final. Como el último turno
  // ocupa al menos toda la pantalla, una pregunta nueva queda arriba y la respuesta, debajo.
  useEffect(() => {
    if (count > 0) flow.current?.scrollIntoView({ block: 'end' });
  }, [id, count]);

  // El resumen sale debajo de las respuestas: sin esto, nadie lo vería empezar.
  const summary = turns.at(-1)?.summary;
  const summarizing = summary?.status === 'streaming' ? summary.id : null;
  useEffect(() => {
    if (summarizing !== null) flow.current?.scrollIntoView({ block: 'end' });
  }, [summarizing]);

  // Hueco al final para que el cuadro de texto, que crece al escribir, no tape nada.
  useEffect(() => {
    if (!dock.current) return;
    const observer = new ResizeObserver(([entry]) => {
      main.current?.style.setProperty('--dock', `${entry!.contentRect.height}px`);
    });
    observer.observe(dock.current);
    return () => observer.disconnect();
  }, [exists, connected]);

  const draftKey = id ?? project?.id ?? 'new';
  const sending = conversation ?? (chosenFor?.draftKey === draftKey ? chosenFor.sending : ALL);
  const { memory, files: withFiles } = sending;
  const material = useMemo(
    () =>
      materialFor(
        { instructions, projects, files, memories, memoryOn, notes },
        { projectId, memory, files: withFiles },
      ),
    [instructions, projects, files, memories, memoryOn, notes, projectId, memory, withFiles],
  );
  const busy = !loaded || !material || isBusy(turns);
  const models = useMemo(() => modelsToAsk({ connections, comparison }), [connections, comparison]);
  const describe = useCallback(
    (text: string) =>
      material ? describeCost(planCalls(models, material, turns, text), models.length, text) : '',
    [models, material, turns],
  );

  if (!exists) return <NotFound />;
  if (!connected) return <Navigate to="/conexion" replace />;

  const handleSend = (question: string) => {
    const conversationId = send(id, question, { projectId, memory, files: withFiles });
    if (conversationId !== null && id === null) {
      setChosenFor(null); // La siguiente empieza otra vez con todo.
      void navigate(`/c/${conversationId}`);
    }
    return conversationId !== null;
  };

  const last = turns.at(-1);
  const chosen = last && chosenAnswer(last);
  // Al comparar, la vista va a la elegida y, cuando termina, a las que aún llegan.
  const answer =
    chosen?.status === 'streaming'
      ? chosen
      : (last?.answers.find(({ status }) => status === 'streaming') ?? chosen);
  const streaming = last ? requestsOf(last).filter(({ status }) => status === 'streaming') : [];
  const comparing = models.length > 1;
  const projectFiles = (project && files[project.id]) ?? NO_FILES;
  const memoryCount = memoryOn ? memoriesFor(memories, projectId).length : 0;
  const newPath = project ? `/p/${project.id}/nueva` : '/';
  const canCompare = availableModels({ connections, comparison }).length > 1;

  return (
    <main ref={main} className="chat" data-mascot={mascot || undefined}>
      <Stage
        main={main}
        flow={flow}
        turn={last}
        answer={answer}
        saying={saying}
        onTouch={id === null || !memoryOn ? undefined : () => askBolo(id)}
      />
      <header className="capsule absolute inset-x-3 top-3 z-20 mx-auto flex max-w-3xl items-center gap-1 md:pl-5">
        <Link to="/conversaciones" className="icon-button md:hidden" aria-label="Conversaciones">
          <MenuIcon />
        </Link>
        {project && (
          <Link to={`/p/${project.id}`} state={here} className="model gap-2 px-3 md:-ml-3 md:max-w-1/3">
            <ProjectIcon />
            <span className="sr-only">Proyecto </span>
            <span className="truncate max-md:sr-only">{project.name}</span>
          </Link>
        )}
        <h1 className="flex-1 truncate font-semibold max-md:sr-only">{title ?? 'Symbolon'}</h1>
        <ConnectionLink
          to={comparing ? '/comparar' : '/conexion'}
          className="model max-md:flex-1 md:max-w-1/2"
          title={comparing ? 'Cambiar los modelos que se comparan' : `${model}. Cambiar de modelo`}
        >
          <span className="truncate">{shortModelName(model)}</span>
          {comparing && <span className="shrink-0 whitespace-pre"> + {models.length - 1}</span>}
        </ConnectionLink>
        {(memoryCount > 0 || projectFiles.length > 0) && (
          <Suspense>
            <SendingPanel
              sending={sending}
              onChange={(change) => {
                if (id !== null) setSending(id, change);
                else setChosenFor({ draftKey, sending: { memory, files: withFiles, ...change } });
              }}
              memories={memoryCount}
              files={projectFiles.length}
              fileTokens={projectFiles.reduce((sum, { tokens }) => sum + tokens, 0)}
            />
          </Suspense>
        )}
        <Link to={newPath} className="icon-button md:hidden" aria-label="Nueva conversación">
          <NewIcon />
        </Link>
      </header>
      <div className="chat-scroll" role="region" aria-label="Conversación" tabIndex={0}>
        <div className="relative mx-auto max-w-3xl px-4.5 pt-20 pb-[calc(var(--dock,3.5rem)+5rem)]">
          {id !== null &&
            turns.map((turn, index) => (
              <TurnView key={turn.id} conversationId={id} turn={turn} isLast={index === count - 1} />
            ))}
          <div ref={flow} className="pointer-events-none absolute inset-0" aria-hidden="true" />
        </div>
      </div>
      {id === null && (
        <div className="hello">
          <Coin state="waiting" className="size-37" />
          <p className="max-w-60 text-[2rem]/tight font-bold text-balance">Tu pregunta es la mitad</p>
          {project && (
            <p className="max-w-80 text-muted">
              En {project.name}
              {projectFiles.length > 0 &&
                (withFiles ? `, con ${filesLabel(projectFiles.length)}` : ', sin sus archivos')}
            </p>
          )}
        </div>
      )}
      <p role="status" className="sr-only">
        {answer && ANNOUNCEMENTS[phaseOf(answer)]}
      </p>
      <div ref={dock} className="absolute inset-x-3 bottom-3 z-10 mx-auto max-w-3xl">
        <Composer
          key={draftKey}
          draftKey={draftKey}
          busy={busy}
          describe={!busy && (comparing || material.files.length > 0) ? describe : undefined}
          notice={id !== null && <BoloNews key={id} conversationId={id} place="dock" />}
          before={
            canCompare ? (
              <button
                type="button"
                className={`icon-button size-11 ${comparing ? 'chip-on' : ''}`}
                aria-label="Comparar modelos"
                aria-pressed={comparing}
                onClick={() => setComparison({ ...comparison, on: !comparison.on })}
              >
                <CompareIcon />
              </button>
            ) : (
              <ConnectionLink to="/comparar" className="icon-button size-11" aria-label="Comparar modelos">
                <CompareIcon />
              </ConnectionLink>
            )
          }
          onSend={handleSend}
          onCancel={streaming.length > 0 ? () => streaming.forEach((one) => cancel(one.id)) : undefined}
        />
      </div>
    </main>
  );
}

const filesLabel = (count: number) => (count === 1 ? 'un archivo' : `${count} archivos`);

/** Lo que se va a gastar, antes de enviar. */
function describeCost(calls: PlannedCall[], models: number, text: string): string {
  const several = models > 1;
  if (!text.trim()) return several ? `Pregunta a ${models} modelos a la vez.` : '';
  if (calls.length < models) return `El mensaje no cabe en ${several ? 'todos los modelos' : 'este modelo'}.`;
  const { tokens, max, unknown } = estimateCost(calls);
  const sent = `${several ? `${models} modelos · se` : 'Se'} envían unos ${formatCount(tokens)} tokens`;
  if (unknown === models) return `${sent} · precio desconocido`;
  const cost = max === 0 ? 'gratis' : `cuesta hasta ${formatCost(max)}`;
  return `${sent} · ${cost}${unknown > 0 ? `, sin contar ${unknown} de precio desconocido` : ''}`;
}
