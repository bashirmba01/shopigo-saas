import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
// Register the PWA service worker (auto-updates immediately on new deploys).
import { registerSW } from 'virtual:pwa-register';

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', () => {
    window.location.reload();
  });
}

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    updateSW(true);
  },
});

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
