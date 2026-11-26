import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './ui/App';
import { ForgeEmbers } from './ui/ForgeEmbers';
import './ui/styles.css';
import { startUpdateChecks } from './update';

startUpdateChecks();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ForgeEmbers />
    <App />
  </React.StrictMode>,
);
