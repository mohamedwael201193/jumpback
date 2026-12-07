import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

// Minimal mount entry (scaffolding only — design gate 2026-12-07: no
// production visuals or routes until the design judges sign off).
// Removes the static first-paint shell with a double requestAnimationFrame,
// never a cross-fade, never starting from opacity 0.
const shell = document.getElementById('first-paint');
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
if (shell) {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      shell.remove();
    });
  });
}
