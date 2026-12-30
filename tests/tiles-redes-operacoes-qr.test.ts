import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildQuickTiles } from '../src/lib/minisite-layout.ts';
import { extractSocialLinks, mergeSocialLinks, classifySocialUrl } from '../src/lib/social-links.ts';
import { buildPixPayload, crc16Ccitt, resolvePixPayload } from '../src/lib/pix-brcode.ts';
import { TILE_ICON_BANK, TILE_ICON_STYLES } from '../src/lib/tile-icons.ts';

let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

const base = {
  whatsappHref: 'https://wa.me/5521999990000',
  instagramUrl: 'https://instagram.com/negocio',
  directionsUrl: 'https://maps.google.com/?q=negocio',
  reviewsUrl: 'https://g.page/r/x/review',
  hasRating: true,
  hasHours: true,
  hasServices: true,
  hasVideos: true,
  hasGallery: true,
  images: [],
};

test('tiles limpos: redes detectadas, Pix e QR entram; texto editado vence', () => {
  const tiles = buildQuickTiles({
    ...base,
    socialLinks: [
      { platform: 'tiktok', url: 'https://tiktok.com/@negocio', handle: '@negocio' },
      { platform: 'youtube', url: 'https://youtube.com/@negocio', handle: '@negocio' },
    ],
    hasPix: true,
    qrHref: '/q/abc123',
    labels: { services: 'Meus serviços' },
  });
  const kinds = tiles.map((t) => t.kind);
  assert.ok(kinds.includes('tiktok'));
  assert.ok(kinds.includes('youtube'));
  assert.ok(kinds.includes('pix'));
  assert.ok(kinds.includes('qrcode'));
  assert.equal(tiles.find((t) => t.kind === 'services')?.label, 'Meus serviços');
  assert.equal(tiles.find((t) => t.kind === 'whatsapp')?.label, 'WhatsApp');
  assert.equal(tiles.find((t) => t.kind === 'instagram')?.label, 'Instagram');
});

test('tile oculto pelo operador não aparece', () => {
  const tiles = buildQuickTiles({ ...base, hidden: ['hours', 'reviews'] });
  assert.ok(!tiles.some((t) => t.kind === 'hours'));
  assert.ok(!tiles.some((t) => t.kind === 'reviews'));
});

test('detecção de redes em texto/HTML público, sem post/login', () => {
  const html = `
    <a href="https://www.tiktok.com/@petshoprj">TikTok</a>
    <a href="https://youtube.com/@petshoprj">YouTube</a>
    <a href="https://facebook.com/petshoprj">Facebook</a>
    <a href="https://instagram.com/p/ABC123/">post</a>
    <a href="https://instagram.com/accounts/login/">login</a>`;
  const links = extractSocialLinks(html, 'site-oficial');
  assert.deepEqual(links.map((l) => l.platform).sort(), ['facebook', 'tiktok', 'youtube']);
  assert.equal(classifySocialUrl('https://tiktok.com/@loja')?.handle, '@loja');
  assert.equal(classifySocialUrl('https://instagram.com/reel/xyz'), null);
});

test('rede manual vence detecção automática', () => {
  const merged = mergeSocialLinks(
    [{ platform: 'tiktok', url: 'https://tiktok.com/@manual', handle: '@manual', source: 'manual' }],
    [{ platform: 'tiktok', url: 'https://tiktok.com/@auto', handle: '@auto' }]
  );
  assert.equal(merged[0].url, 'https://tiktok.com/@manual');
});

test('Pix BR Code a partir só da chave, com CRC válido', () => {
  const payload = buildPixPayload({
    key: 'loja@exemplo.com.br',
    receiverName: 'Pet Shop RJ',
    city: 'Rio de Janeiro',
    amount: 49.9,
  });
  assert.ok(payload.startsWith('000201'));
  assert.ok(payload.includes('br.gov.bcb.pix'));
  assert.ok(payload.includes('loja@exemplo.com.br'));
  assert.ok(payload.includes('540549.90'));
  assert.equal(payload.slice(-4), crc16Ccitt(payload.slice(0, -4)));
  assert.equal(resolvePixPayload({ key: 'a@b.com', qrPayload: '000201dinamico' }), '000201dinamico');
  assert.equal(buildPixPayload({ key: '' }), '');
});

test('banco de ícones tem redes, ações, nichos e 4 estilos', () => {
  assert.ok(TILE_ICON_BANK.length >= 35);
  for (const id of ['whatsapp', 'instagram', 'tiktok', 'pix', 'qrcode', 'paw', 'camera', 'clapper']) {
    assert.ok(TILE_ICON_BANK.some((i) => i.id === id), id);
  }
  assert.deepEqual(TILE_ICON_STYLES.map((s) => s.id), ['3d', 'colorido', 'vetorial', 'minimalista']);
});

test('renderizador: tile sem nome do negócio e sem truncar a palavra', () => {
  const renderer = readFileSync('src/components/MinisiteRenderer.tsx', 'utf8');
  assert.ok(!renderer.includes('tileBrandName'));
  assert.ok(renderer.includes('whitespace-nowrap'));
  assert.ok(renderer.includes('Pagar com Pix'));
  assert.ok(renderer.includes('Copiar chave Pix'));
});

test('abas operacionais ligadas a dados reais, sem roadmap', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  for (const route of ['/propostas', '/whatsapp', '/fluxos', '/agenda', '/projetos', '/clientes', '/cobrancas', '/relatorios', '/integracoes']) {
    assert.ok(app.includes(`'${route}':`), route);
  }
  const server = readFileSync('server.ts', 'utf8');
  assert.ok(server.includes("'/api/operacoes'"));
  assert.ok(server.includes("'/api/minisites/:id/detect-networks'"));
  assert.ok(server.includes("'/api/integracoes/status'"));
  const shell = readFileSync('src/components/AppShell.tsx', 'utf8');
  assert.ok(!/phase: \d/.test(shell));
});

console.log(`\n${passed} testes passaram`);
