import { HashRouter, Route, Routes } from 'react-router';
import { AppearanceScreen } from './AppearanceScreen';
import { ChatScreen } from './ChatScreen';
import { CompareScreen } from './CompareScreen';
import { ConnectionScreen } from './ConnectionScreen';
import { ConversationsScreen } from './ConversationsScreen';
import { DataScreen } from './DataScreen';
import { ErrorBoundary } from './ErrorBoundary';
import { InstructionsScreen } from './InstructionsScreen';
import { NotFound } from './NotFound';
import { ProjectScreen } from './ProjectScreen';
import { Shell } from './Shell';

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
            <Route path="apariencia" element={<AppearanceScreen />} />
            <Route path="datos" element={<DataScreen />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </HashRouter>
    </ErrorBoundary>
  );
}
