import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {removeOldServiceWorkers} from './utils/serviceWorkers';
import {startAutoUpdate} from './utils/autoUpdate';

removeOldServiceWorkers().catch(() => {});

// Um app que ficou aberto durante uma atualização pede arquivos que não existem
// mais. Recarregar busca a versão nova; o intervalo evita recarregar em laço.
window.addEventListener('vite:preloadError', event => {
  const KEY = 'ffc_reloaded_at';
  if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < 30_000) return;
  sessionStorage.setItem(KEY, String(Date.now()));
  event.preventDefault();
  window.location.reload();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

startAutoUpdate();
