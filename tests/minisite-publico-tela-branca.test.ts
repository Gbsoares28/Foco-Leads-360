import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { alignMinisiteHtmlAssets } from '../src/lib/minisite-html-assets.ts';

const backendHtml = `<!doctype html><html><head>
<title>Negócio Exemplo</title>
<meta property="og:title" content="Negócio Exemplo" />
<script type="module" crossorigin src="/assets/index-HASHBACKEND.js"></script>
<link rel="stylesheet" crossorigin href="/assets/index-HASHBACKEND.css">
</head><body><div id="root"></div></body></html>`;

const frontHtml = `<!doctype html><html><head>
<title>Foco Leads 360</title>
<script type="module" crossorigin src="/assets/index-HASHFRONT.js"></script>
<link rel="stylesheet" crossorigin href="/assets/index-HASHFRONT.css">
</head><body><div id="root"></div></body></html>`;

test('HTML público usa os assets do front, preservando título e OG do backend', () => {
  const html = alignMinisiteHtmlAssets(backendHtml, frontHtml);
  assert.match(html, /\/assets\/index-HASHFRONT\.js/);
  assert.match(html, /\/assets\/index-HASHFRONT\.css/);
  assert.doesNotMatch(html, /HASHBACKEND/);
  assert.match(html, /<title>Negócio Exemplo<\/title>/);
  assert.match(html, /og:title" content="Negócio Exemplo"/);
});

test('sem assets no front, mantém o HTML do backend', () => {
  assert.equal(alignMinisiteHtmlAssets(backendHtml, '<html></html>'), backendHtml);
});

test('slug público é servido pela função que alinha os assets', () => {
  const vercel = JSON.parse(
    readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')
  );
  const slugRewrite = vercel.rewrites.find((r: { source: string }) =>
    r.source.startsWith('/:slug')
  );
  assert.equal(slugRewrite.destination, '/api/minisite-html?slug=:slug');
});

test('index.html tem fallback visível em vez de tela branca sem JS', () => {
  const index = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(index, /Carregando…/);
});
