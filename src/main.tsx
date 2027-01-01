import { createRoot } from 'react-dom/client';
import './index.css';
import { extractPublicMinisiteSlugFromPath } from './lib/slug-utils';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').then((reg) => {
      void reg.update();
      reg.addEventListener('updatefound', () => {
        const worker = reg.installing;
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            worker.postMessage({ type: 'SKIP_WAITING' });
          }
        });
      });
    });
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });
  });
}

(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};

const origError = console.error;
console.error = (...args: unknown[]) => {
  origError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
};

const root = createRoot(document.getElementById('root')!);
const publicSlug = extractPublicMinisiteSlugFromPath(window.location.pathname);
const demoMatch = window.location.pathname.match(/^\/(?:demo|m)\/([a-z0-9-]+)$/i);

// A visitor of a published minisite should not download the internal dashboard,
// Firebase authentication, editor, CRM, or Google Maps code before seeing it.
// Loading the public surface as its own entry keeps the first interaction fast.
if (publicSlug || demoMatch) {
  void import('./public-minisite-entry').then(({ PublicMinisiteEntry }) => {
    root.render(
      <PublicMinisiteEntry
        slug={publicSlug || demoMatch![1]}
        mode={publicSlug ? 'public' : 'demo'}
      />
    );
  });
} else {
  void import('./App.tsx').then(({ default: App }) => {
    root.render(<App />);
  });
}
