import { HashRouter, Route, Routes } from 'react-router';
import { ChatScreen } from './ChatScreen';
import { ConnectionScreen } from './ConnectionScreen';
import { ErrorBoundary } from './ErrorBoundary';
import { NotFound } from './NotFound';

/** Las rutas van tras el `#` porque un sitio estático no puede resolver rutas propias. */
export function App() {
  return (
    <ErrorBoundary>
      <HashRouter>
        <Routes>
          <Route index element={<ChatScreen />} />
          <Route path="conexion" element={<ConnectionScreen />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </HashRouter>
    </ErrorBoundary>
  );
}
