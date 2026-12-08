import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './ui/App';
import { ForgeEmbers } from './ui/ForgeEmbers';
import './ui/styles.css';
import { startUpdateChecks } from './update';
import { noteError } from './engine/feedback';

startUpdateChecks();
// Remember the last few errors so a bug report can include them (engine/feedback.ts).
window.addEventListener('error', (e) => noteError(e.error ?? e.message));
window.addEventListener('unhandledrejection', (e) => noteError(e.reason));

// Offline support (public/sw.js). Skipped on localhost so dev hot reload isn't cached.
if ('serviceWorker' in navigator && location.hostname !== 'localhost') {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ForgeEmbers />
    <App />
  </React.StrictMode>,
);
