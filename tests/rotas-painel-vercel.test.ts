import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

// Regressão 2027-01-01: /social-selling caía no slug de minisite público
// (404 "Minisite não encontrado") porque a rota nova do painel não estava
// nos rewrites do vercel.json nem na lista de exclusão do slug.
// Toda rota do painel declarada no App.tsx precisa de rewrite próprio
// ANTES da regra de slug, senão o clique no menu abre 404 de minisite.
describe('rotas do painel no vercel.json', () => {
  const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const shell = readFileSync(new URL('../src/components/AppShell.tsx', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const panelRoutes = [...new Set([
    ...[...shell.matchAll(/path: '(\/[a-z][a-z-]*)'/g)].map((m) => m[1]),
    ...[...app.matchAll(/currentPath === '(\/[a-z][a-z-]*)'/g)].map((m) => m[1]),
  ])];
  const rewrites: Array<{ source: string; destination: string }> = vercel.rewrites;
  const slugIndex = rewrites.findIndex((r) => r.destination.startsWith('/api/minisite-html'));

  it('encontra as rotas do painel e a regra de slug', () => {
    assert.ok(panelRoutes.includes('/social-selling'));
    assert.ok(slugIndex > 0);
  });

  it('toda rota do painel tem rewrite para /index.html antes do slug', () => {
    for (const route of panelRoutes) {
      const idx = rewrites.findIndex((r) => r.source === route && r.destination === '/index.html');
      assert.ok(idx >= 0, `rota do painel sem rewrite: ${route}`);
      assert.ok(idx < slugIndex, `rewrite de ${route} precisa vir antes da regra de slug`);
    }
  });

  it('slug de minisite continua indo para o HTML do minisite', () => {
    assert.equal(rewrites[slugIndex].destination, '/api/minisite-html?slug=:slug');
  });
});
