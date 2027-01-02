import { createRoot } from 'react-dom/client';
import './index.css';
import { extractPublicMinisiteSlugFromPath } from './lib/slug-utils';

if ('serviceWorker' in navigator) {
  // Atualizacao forcada: sem isso, uma aba/app aberto desde antes do deploy
  // continua gerando PDF com o codigo antigo em memoria.
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });
  window.addEventListener('load', () => {
    void navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((registration) => {
        const check = () => { void registration.update().catch(() => undefined); };
        check();
        window.setInterval(check, 5 * 60 * 1000);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') check();
        });
        window.addEventListener('focus', check);
      })
      .catch(() => undefined);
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
