import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { createProvider } from './data';
import { initTelegram } from './telegram/webapp';
import './styles.css';
import './season/season.css';

initTelegram();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App provider={createProvider()} />
  </StrictMode>,
);
