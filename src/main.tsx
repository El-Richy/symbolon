import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './ui/App';
import { applyTheme } from './ui/appearance';

const root = document.getElementById('root');
if (!root) throw new Error('Falta el elemento #root en index.html');

applyTheme();

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
