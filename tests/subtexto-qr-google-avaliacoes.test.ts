import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildQuickTiles,
  googleReviewKey,
  selectGoogleReviews,
  showRatingAverage,
} from '../src/lib/minisite-layout.ts';
import { BLOCK_CATALOG, getBlockSummary } from '../src/lib/minisite-types.ts';
import {
  normalizeBusinessName,
  pickGooglePlaceMatch,
  scorePlaceMatch,
} from '../src/lib/google-place-match.ts';

let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

const base = {
  whatsappHref: 'https://wa.me/5521965107060',
  instagramUrl: 'https://instagram.com/gabrieltreinadordeanimais',
  directionsUrl: 'https://maps.google.com/?q=gabriel',
  reviewsUrl: 'https://share.google/exemplo',
  hasRating: true,
  hasHours: true,
  hasServices: true,
  hasVideos: true,
  hasGallery: true,
  images: [],
  sublabels: {
    whatsapp: '(21) 96510-7060',
    instagram: '@gabrieltreinadordeanimais',
    services: '3 opções',
    videos: '3 vídeos',
    gallery: '5 fotos',
  },
};

test('subtexto automático aparece quando não editado', () => {
  const tiles = buildQuickTiles({ ...base });
  assert.equal(tiles.find((t) => t.kind === 'whatsapp')?.sublabel, '(21) 96510-7060');
  assert.equal(tiles.find((t) => t.kind === 'services')?.sublabel, '3 opções');
});

test('subtexto editável: alterar, apagar caracteres e deixar sem subtexto', () => {
  const tiles = buildQuickTiles({
    ...base,
    sublabelOverrides: {
      whatsapp: 'Chama no zap',
      instagram: '',
      services: 'Consultoria e aulas',
      videos: '',
    },
  });
  assert.equal(tiles.find((t) => t.kind === 'whatsapp')?.sublabel, 'Chama no zap');
  assert.equal(tiles.find((t) => t.kind === 'instagram')?.sublabel, '');
  assert.equal(tiles.find((t) => t.kind === 'services')?.sublabel, 'Consultoria e aulas');
  assert.equal(tiles.find((t) => t.kind === 'videos')?.sublabel, '');
  // Sem override, o automático continua.
  assert.equal(tiles.find((t) => t.kind === 'gallery')?.sublabel, '5 fotos');
});

test('editor de tiles: subtexto, cor e fonte do subtexto', () => {
  const editor = readFileSync('src/views/editor/TilesPixSocialEditor.tsx', 'utf8');
  assert.match(editor, /Subtexto/);
  assert.match(editor, /sublabels/);
  assert.match(editor, /Voltar ao automático/);
  assert.match(editor, /Sem subtexto neste tile/);
  assert.match(editor, /Cor da fonte do subtexto/);
  assert.match(editor, /sublabelColor/);
  assert.match(editor, /Fonte do subtexto/);
  assert.match(editor, /sublabelFont/);
  const renderer = readFileSync('src/components/MinisiteRenderer.tsx', 'utf8');
  assert.match(renderer, /sublabelOverrides: theme\.tileCustomization\?\.sublabels/);
  assert.match(renderer, /tileCustomization\?\.sublabelColor/);
  assert.match(renderer, /tileCustomization\?\.sublabelFont/);
});

test('bloco QR codes dinâmicos no catálogo e no editor/renderizador', () => {
  const item = BLOCK_CATALOG.find((b) => b.type === 'qr_dinamico');
  assert.ok(item);
  assert.equal(item.label, 'QR codes dinâmicos');
  assert.match(item.description, /aba QR Codes/);
  assert.equal(
    getBlockSummary({ blockType: 'qr_dinamico', position: 0, visible: true, content: { code: 'abc123', label: 'Placa balcão' } }),
    'QR dinâmico · Placa balcão'
  );
  const editor = readFileSync('src/views/MinisiteEditorPreview.tsx', 'utf8');
  assert.match(editor, /block\.blockType === 'qr_dinamico'/);
  assert.match(editor, /dynamicQrItems/);
  assert.match(editor, /contagem de leituras/);
  const renderer = readFileSync('src/components/MinisiteRenderer.tsx', 'utf8');
  assert.match(renderer, /DynamicQrBlock/);
  assert.match(renderer, /\/q\/\$\{code\}/);
});

test('casamento ficha Google: nome parecido integra, ambíguo pede confirmação', () => {
  const hints = {
    name: 'Gabriel Soares Adestrador de Cães e Gatos',
    instagram: '@gabrieltreinadordeanimais',
    whatsapp: '5521965107060',
  };
  const exact = {
    placeId: 'p1',
    name: 'Gabriel Soares - Adestrador de cães e gatos',
    formattedAddress: 'Tijuca, Rio de Janeiro',
    rating: 4.9,
  };
  const other = {
    placeId: 'p2',
    name: 'Pet Shop Animal Ville',
    formattedAddress: 'Vila Isabel, Rio de Janeiro',
    rating: 4.6,
  };
  assert.ok(scorePlaceMatch(exact, hints) >= 70);
  assert.equal(pickGooglePlaceMatch([other, exact], hints).confident?.placeId, 'p1');
  const ambiguous = pickGooglePlaceMatch(
    [
      { placeId: 'a', name: 'Gabriel Adestrador', rating: 5 },
      { placeId: 'b', name: 'Gabriel Treinador de Animais', rating: 4.8 },
    ],
    hints
  );
  assert.equal(ambiguous.confident, null);
  assert.ok(ambiguous.candidates.length >= 1);
  assert.equal(normalizeBusinessName('Avaliação ÇÃES'), 'avaliacao caes');
});

test('seleção de avaliações e média geral sob controle do operador', () => {
  const reviews = [
    { authorName: 'Ana', rating: 5, relativeTime: 'há 1 semana', text: 'Ótimo', reviewUri: 'https://g.co/1' },
    { authorName: 'Bruno', rating: 4, relativeTime: 'há 2 semanas', text: 'Bom', reviewUri: 'https://g.co/2' },
    { authorName: 'Carla', rating: 5, relativeTime: 'há 1 mês', text: 'Excelente' },
  ];
  // Padrão novo (2027-01-01): só 5 estrelas; todas só se ele habilitar.
  assert.equal(selectGoogleReviews(reviews, undefined).length, 2);
  assert.equal(selectGoogleReviews(reviews, undefined, false).length, 3);
  assert.deepEqual(
    selectGoogleReviews(reviews, [googleReviewKey(reviews[0]), googleReviewKey(reviews[2])]).map(
      (r) => r.authorName
    ),
    ['Ana', 'Carla']
  );
  assert.equal(selectGoogleReviews(reviews, []).length, 0);
  assert.equal(selectGoogleReviews(reviews, ['chave-antiga']).length, 0);
  assert.equal(showRatingAverage({}), true);
  assert.equal(showRatingAverage({ showRatingAverage: false }), false);
  const renderer = readFileSync('src/components/MinisiteRenderer.tsx', 'utf8');
  assert.match(renderer, /showAverage && rating !== null/);
  assert.match(renderer, /selectGoogleReviews\(allReviewItems, selectedReviewKeys, onlyFiveStars\(reviewsControlContent\)\)/);
});

test('importação pelo link e varredura Google no servidor', () => {
  const server = readFileSync('server.ts', 'utf8');
  assert.match(server, /\/api\/minisites\/:id\/google-reviews\/import/);
  assert.match(server, /safeResolveGoogleMapsLink\(link\)/);
  assert.match(server, /applyGooglePlaceToBlocks/);
  assert.match(server, /pickGooglePlaceMatch/);
  assert.match(server, /Varredura no Google \(Places API oficial\)/);
  assert.match(server, /integrateGooglePlaceIntoMinisite/);
  const editor = readFileSync('src/views/MinisiteEditorPreview.tsx', 'utf8');
  assert.match(editor, /importGoogleReviews/);
  assert.match(editor, /Mostrar média geral \(nota\)/);
  assert.match(editor, /Mostrar todas/);
  assert.match(editor, /selectedReviewKeys/);
  assert.match(editor, /Usar esta ficha/);
});

console.log(`\n${passed} testes passaram`);
