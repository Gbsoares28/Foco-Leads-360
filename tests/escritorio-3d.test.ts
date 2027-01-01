import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Roupas pedidas pelo Gabriel + integração da cena 3D sem Claude/hooks.
const scene = readFileSync(new URL('../src/components/Escritorio3D.tsx', import.meta.url), 'utf8');
const central = readFileSync(new URL('../src/views/CentralOperacoesView.tsx', import.meta.url), 'utf8');

test('mulheres em rosa/lilás/roxo e variações; homens em azul/verde/marrom', () => {
  for (const [key, hex] of Object.entries({
    aurora: '#EC4899', monique: '#C4B5FD', 'ana-clara': '#7C3AED',
    jocelia: '#FBCFE8', priscila: '#FDE2F3', alice: '#FF1493',
    arthur: '#2563EB', luis: '#16A34A',
  })) {
    assert.match(scene, new RegExp(`'?${key}'?: \\{ clothes: '${hex}'`), key);
  }
  assert.match(scene, /luis: \{ clothes: '#16A34A', pants: '#795548'/);
});

test('cena 3D preguiçosa com fallback e sem hooks/serviço local', () => {
  assert.match(central, /lazy\(\(\) => import\('\.\.\/components\/Escritorio3D'\)/);
  assert.match(central, /webglFailed/);
  assert.doesNotMatch(scene, /4317|settings\.json|claude code/i);
  assert.match(scene, /OrbitControls/);
  assert.match(scene, /prefers-reduced-motion/);
});
