import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './ui/App';
import { ForgeEmbers } from './ui/ForgeEmbers';
import './ui/styles.css';
import { startUpdateChecks } from './update';

startUpdateChecks();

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
