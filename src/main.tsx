import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './ui/App';
import { HumanCheck } from './ui/HumanCheck';
import { ForgeEmbers } from './ui/ForgeEmbers';
import './ui/styles.css';
import { startUpdateChecks } from './update';
import { startRules } from './state/rules';
import { noteError } from './engine/feedback';
import { reportError } from './engine/errorLog';
import { noteVisit } from './engine/visits';
import { ownAddress } from './ui/back';

noteVisit(undefined, undefined, undefined, !!ownAddress()); // which kind of link brought them (engine/visits.ts), before anything changes the address
startUpdateChecks();
startRules(); // your own rules for every deck (state/rules.ts)
// Remember the last few errors so a bug report can include them (engine/feedback.ts).
// They also go to the error log (engine/errorLog.ts), sent once there's an account (guest or real).
window.addEventListener('error', (e) => { noteError(e.error ?? e.message); reportError('error', e.error ?? e.message); });
window.addEventListener('unhandledrejection', (e) => { noteError(e.reason); reportError('error', e.reason); });

// Offline support (public/sw.js). Skipped on localhost so dev hot reload isn't cached.
if ('serviceWorker' in navigator && location.hostname !== 'localhost') {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ForgeEmbers />
    <App />
    <HumanCheck />
  </React.StrictMode>,
);
