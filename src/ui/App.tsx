import { lazy } from 'react';
import { HashRouter, Route, Routes } from 'react-router';
import { ChatScreen } from './ChatScreen';
import { ConversationsScreen } from './ConversationsScreen';
import { ErrorBoundary } from './ErrorBoundary';
import { NotFound } from './NotFound';
import { Shell } from './Shell';

// Lo que no hace falta para empezar a chatear se descarga al abrirlo.
const AppearanceScreen = lazy(async () => ({
  default: (await import('./AppearanceScreen')).AppearanceScreen,
}));
const CompareScreen = lazy(async () => ({ default: (await import('./CompareScreen')).CompareScreen }));
const ConnectionScreen = lazy(async () => ({
  default: (await import('./ConnectionScreen')).ConnectionScreen,
}));
const DataScreen = lazy(async () => ({ default: (await import('./DataScreen')).DataScreen }));
const InstructionsScreen = lazy(async () => ({
  default: (await import('./InstructionsScreen')).InstructionsScreen,
}));
const MemoryScreen = lazy(async () => ({ default: (await import('./MemoryScreen')).MemoryScreen }));
const ProjectScreen = lazy(async () => ({ default: (await import('./ProjectScreen')).ProjectScreen }));

/** Las rutas van tras el `#` porque un sitio estático no puede resolver rutas propias. */
export function App() {
  return (
    <ErrorBoundary>
      <HashRouter>
        <Routes>
          <Route element={<Shell />}>
            <Route index element={<ChatScreen />} />
            <Route path="c/:id" element={<ChatScreen />} />
            <Route path="p/:projectId" element={<ProjectScreen />} />
            <Route path="p/:projectId/nueva" element={<ChatScreen />} />
            <Route path="conversaciones" element={<ConversationsScreen />} />
            <Route path="comparar" element={<CompareScreen />} />
            <Route path="conexion" element={<ConnectionScreen />} />
            <Route path="instrucciones" element={<InstructionsScreen />} />
            <Route path="memoria" element={<MemoryScreen />} />
            <Route path="apariencia" element={<AppearanceScreen />} />
            <Route path="datos" element={<DataScreen />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </HashRouter>
    </ErrorBoundary>
  );
}
