import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  assessSocialData,
  buildDemoReviewedSocialData,
  extractLinksFromText,
  isWhatsappOnlyContact,
  mergeSocialProfiles,
  parseSocialProfileInput,
  parseWhatsappInput,
  suggestPaletteFromColors,
  validateCommercialLink,
  validateWhatsappUrl,
  type SocialProfileData,
} from '../src/lib/social-profile.ts';
import {
  buildMinisiteBlocksFromGooglePlace,
  buildMinisiteBlocksFromSocialProfile,
} from '../src/lib/minisite-builder.ts';
import {
  downloadSocialImage,
  importSocialProfileByInput,
  sanitizeReviewedSocialData,
} from '../src/lib/social-import.ts';
import { getContrastRatio } from '../src/lib/minisite-types.ts';
import { MinisiteRenderer } from '../src/components/MinisiteRenderer.tsx';

function profile(partial: Partial<SocialProfileData>): SocialProfileData {
  return {
    platform: 'instagram',
    username: 'loja.exemplo',
    profileUrl: 'https://www.instagram.com/loja.exemplo/',
    displayName: 'Loja Exemplo',
    bio: '',
    profileImageUrl: '',
    websiteUrl: '',
    whatsappUrl: '',
    whatsappPhone: '',
    links: [],
    posts: [],
    obtainedVia: 'business_discovery',
    provenance: {},
    limitations: [],
    ...partial,
  };
}

// ---- Parse @ / URL ----

test('parse: @ solto é perfil do Instagram', () => {
  const ig = parseSocialProfileInput('@MinhaLoja', 'instagram');
  assert.equal(ig.ok, true);
  if (ig.ok) {
    assert.equal(ig.platform, 'instagram');
    assert.equal(ig.username, 'minhaloja');
    assert.equal(ig.profileUrl, 'https://www.instagram.com/minhaloja/');
  }
});

test('parse: URL do Instagram normaliza o perfil; TikTok é rejeitado', () => {
  const ig = parseSocialProfileInput('instagram.com/Loja.Exemplo/', 'instagram');
  assert.equal(ig.ok, true);
  if (ig.ok) {
    assert.equal(ig.platform, 'instagram');
    assert.equal(ig.username, 'loja.exemplo');
  }
  // Análise por TikTok removida por decisão do Gabriel (2026-12-30).
  for (const input of [
    'https://www.tiktok.com/@loja.exemplo',
    'tiktok.com/@loja.exemplo',
    'https://vm.tiktok.com/ZMabc/',
  ]) {
    const parsed = parseSocialProfileInput(input, 'instagram');
    assert.equal(parsed.ok, false, input);
    if (!parsed.ok) assert.equal(parsed.code, 'UNSUPPORTED_PLATFORM');
  }
});

test('parse: rejeita URL de post/reel/vídeo e link curto', () => {
  for (const [input, platform] of [
    ['https://www.instagram.com/p/ABC123/', 'instagram'],
    ['https://www.instagram.com/reel/ABC123/', 'instagram'],
    ['https://www.instagram.com/loja.exemplo/p/ABC123/', 'instagram'],
    ['https://example.com/loja', 'instagram'],
  ] as const) {
    const parsed = parseSocialProfileInput(input, platform);
    assert.equal(parsed.ok, false, input);
  }
});

// ---- WhatsApp ----

test('whatsapp: wa.me e api.whatsapp.com preservados exatamente', () => {
  const wa = 'https://wa.me/5511999999999?text=Ol%C3%A1!%20Quero%20agendar.';
  const validated = validateWhatsappUrl(wa);
  assert.equal(validated?.url, wa);
  assert.equal(validated?.phone, '5511999999999');
  assert.equal(validated?.preserved, true);

  const api = 'https://api.whatsapp.com/send?phone=5521988887777&text=Oi';
  assert.equal(validateWhatsappUrl(api)?.url, api);
  assert.equal(validateWhatsappUrl(api)?.phone, '5521988887777');
});

test('whatsapp: inválidos rejeitados e número manual normalizado (BR ganha 55)', () => {
  assert.equal(validateWhatsappUrl('https://wa.me/123'), null);
  assert.equal(validateWhatsappUrl('http://wa.me/5511999999999'), null);
  assert.equal(validateWhatsappUrl('https://chat.whatsapp.com/ConviteGrupo'), null);
  assert.equal(parseWhatsappInput('(11) 99999-9999')?.phone, '5511999999999');
  assert.equal(parseWhatsappInput('11 3333-4444')?.url, 'https://wa.me/551133334444');
  assert.equal(parseWhatsappInput('abc'), null);
});

test('links: só https válido; javascript/data/localhost rejeitados', () => {
  assert.equal(validateCommercialLink('https://loja.com.br/cardapio'), 'https://loja.com.br/cardapio');
  assert.equal(validateCommercialLink('javascript:alert(1)'), null);
  assert.equal(validateCommercialLink('data:text/html,oi'), null);
  assert.equal(validateCommercialLink('http://loja.com.br'), null);
  assert.equal(validateCommercialLink('https://localhost/admin'), null);
  assert.equal(validateCommercialLink('https://192.168.0.1/admin'), null);
  const links = extractLinksFromText(
    'Peça pelo WhatsApp https://wa.me/5511999999999?text=Oi ou veja https://loja.com.br.'
  );
  assert.equal(links.length, 2);
  assert.equal(links[0].kind, 'whatsapp');
});

// ---- Merge / proveniência / prioridade do operador ----

test('merge: usa apenas o perfil do Instagram importado', () => {
  const ig = profile({});
  const other = profile({ username: 'outra.loja', profileUrl: 'https://www.instagram.com/outra.loja/' });
  const merged = mergeSocialProfiles([ig, other]);
  assert.equal(merged.ok, true);
  if (merged.ok) {
    assert.equal(merged.data.profiles.length, 1);
    assert.equal(merged.data.profiles[0].username, 'loja.exemplo');
  }
});

test('merge: correções do operador vencem e origem fica registrada', () => {
  const ig = profile({
    bio: 'Doces artesanais. Pedidos: https://wa.me/5511999999999?text=Quero%20bolo',
    profileImageUrl: 'https://scontent.cdninstagram.com/foto.jpg',
  });
  const merged = mergeSocialProfiles([ig], {
    overrides: { brandName: 'Doces da Aurora', whatsappInput: '(21) 98888-7777' },
  });
  assert.equal(merged.ok, true);
  if (!merged.ok) return;
  assert.equal(merged.data.brandName, 'Doces da Aurora');
  assert.equal(merged.data.provenance.brandName.source, 'operator');
  assert.equal(merged.data.whatsappPhone, '5521988887777');
  assert.equal(merged.data.provenance.bio.source, 'instagram');
  assert.equal(isWhatsappOnlyContact(merged.data), true);
});

test('suficiência: importado x precisa confirmar', () => {
  const demo = buildDemoReviewedSocialData();
  const assessment = assessSocialData(demo);
  assert.equal(assessment.sufficient, true);
  assert.ok(assessment.importedFields.some((f) => f.field === 'whatsapp'));
  assert.ok(assessment.needsConfirmation.some((f) => f.field === 'servicos'));

  const partial = assessSocialData({ ...demo, bio: '', profileImageUrl: '', feedImages: [], whatsappUrl: '', websiteUrl: '', profiles: [] });
  assert.equal(partial.sufficient, false);
});

// ---- Paleta ----

test('paleta: cores recorrentes da marca com contraste legível', () => {
  const palette = suggestPaletteFromColors([
    { hex: '#7C2D12', weight: 50 },
    { hex: '#7C2D12', weight: 30 },
    { hex: '#F59E0B', weight: 20 },
    { hex: '#FFFFFF', weight: 60 },
    { hex: '#111111', weight: 10 },
  ]);
  assert.equal(palette.primaryColor, '#7C2D12');
  assert.ok(getContrastRatio(palette.textColor, palette.backgroundColor) >= 4.5);
  assert.ok(getContrastRatio(palette.buttonTextColor, palette.primaryColor) >= 4.2);
  const fallback = suggestPaletteFromColors([]);
  assert.equal(fallback.primaryColor, '#1677F2');
});

// ---- Limitações por plataforma / integração (fetch mockado) ----

test('importação: URL do TikTok é rejeitada com limitação clara', async () => {
  const result = await importSocialProfileByInput({
    platform: 'instagram',
    input: 'https://www.tiktok.com/@loja.exemplo',
    env: {},
  });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.limitation.code, 'UNSUPPORTED_PLATFORM');
    assert.match(result.limitation.message, /TikTok não está disponível/);
    assert.deepEqual(result.limitation.options, ['manual']);
  }
});

test('instagram sem credenciais: limitação estruturada, não erro genérico', async () => {
  const result = await importSocialProfileByInput({
    platform: 'instagram',
    input: '@loja.exemplo',
    env: {},
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.limitation.code, 'INSTAGRAM_CREDENTIALS_MISSING');
});

test('instagram business discovery: sucesso, fallback de campos e falha de integração', async () => {
  const env = { META_INSTAGRAM_BUSINESS_ACCOUNT_ID: '123', META_INSTAGRAM_ACCESS_TOKEN: 'token' };
  let calls = 0;
  const fetchMock = (async (url: string) => {
    calls += 1;
    const fields = decodeURIComponent(String(url));
    if (fields.includes('profile_picture_url')) {
      return new Response(
        JSON.stringify({ error: { code: 100, message: 'Unknown field profile_picture_url' } }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({
        business_discovery: {
          username: 'loja.exemplo',
          biography: 'Doces. WhatsApp https://wa.me/5511999999999?text=Oi',
          website: 'https://wa.me/5511999999999?text=Oi',
          followers_count: 1200,
          media_count: 40,
          media: {
            data: [
              {
                id: '1',
                caption: 'Bolo de cenoura',
                media_type: 'IMAGE',
                media_url: 'https://scontent.cdninstagram.com/bolo.jpg',
                permalink: 'https://www.instagram.com/p/ABC/',
                timestamp: '2026-12-20T12:00:00+0000',
              },
            ],
          },
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const result = await importSocialProfileByInput({
    platform: 'instagram',
    input: '@loja.exemplo',
    env,
    fetchFn: fetchMock,
  });
  assert.equal(calls, 2, 'tentou conjunto completo e repetiu com conjunto público');
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.profile.whatsappUrl, 'https://wa.me/5511999999999?text=Oi');
    assert.equal(result.profile.websiteUrl, '');
    assert.equal(result.profile.posts.length, 1);
    assert.ok(result.profile.limitations.some((l) => l.includes('foto de perfil')));
  }

  const failing = (async () => {
    throw new Error('network down');
  }) as unknown as typeof fetch;
  const failed = await importSocialProfileByInput({
    platform: 'instagram',
    input: '@loja.exemplo',
    env,
    fetchFn: failing,
  });
  assert.equal(failed.ok, false);
  if (!failed.ok) assert.equal(failed.limitation.code, 'INSTAGRAM_INTEGRATION_ERROR');
});

test('download de imagem social: allowlist e redirect para fora rejeitados', async () => {
  await assert.rejects(() => downloadSocialImage('https://example.com/foto.jpg'));
  const redirecting = (async () =>
    new Response(null, {
      status: 302,
      headers: { location: 'https://example.com/foto.jpg' },
    })) as unknown as typeof fetch;
  await assert.rejects(() =>
    downloadSocialImage('https://scontent.cdninstagram.com/foto.jpg', redirecting)
  );
});

// ---- Geração determinística (parcial/manual/demo) ----

test('builder social: capa=foto de perfil, CTA WhatsApp exato, sem campos inventados', () => {
  const demo = buildDemoReviewedSocialData();
  const blocks = buildMinisiteBlocksFromSocialProfile({
    data: demo,
    profileImageUrl: demo.profileImageUrl,
    feedImages: demo.feedImages,
    aiStructured: null,
  });
  const capa = blocks.find((b) => b.blockType === 'capa');
  assert.equal(capa?.content.image, demo.profileImageUrl);
  assert.equal(capa?.content.imageFit, 'contain');

  const whatsapp = blocks.find((b) => b.blockType === 'whatsapp');
  assert.equal(whatsapp?.content.label, 'Falar pelo WhatsApp');
  assert.equal(whatsapp?.content.url, demo.whatsappUrl);
  assert.equal(whatsapp?.content.primaryCta, true);

  assert.ok(blocks.some((b) => b.blockType === 'botao_instagram'));
  assert.ok(blocks.some((b) => b.blockType === 'galeria'));
  assert.ok(blocks.some((b) => b.blockType === 'redes_sociais'));
  // Nada de horários/endereço/preços inventados
  assert.ok(!blocks.some((b) => b.blockType === 'horarios'));
  assert.ok(!blocks.some((b) => b.blockType === 'endereco_mapa'));
  for (const svc of blocks.filter((b) => b.blockType === 'produto_servico')) {
    assert.equal(svc.content.price, '');
  }
});

test('builder social parcial/manual: só o sustentado entra', () => {
  const { data } = sanitizeReviewedSocialData({
    brandName: 'Loja Manual',
    bio: 'Artesanato local.',
    whatsappUrl: '(11) 99999-9999',
    websiteUrl: 'javascript:alert(1)',
    profileImageUrl: 'https://example.com/roubo.jpg',
    feedImages: [{ url: '/uploads/foto.jpg', caption: 'Peça nova' }],
    profiles: [{ platform: 'instagram', username: 'loja.manual', profileUrl: 'https://www.instagram.com/loja.manual/' }],
    links: [{ url: 'https://loja.com.br' }],
  });
  assert.equal(data.websiteUrl, '');
  assert.equal(data.profileImageUrl, '', 'imagem fora da allowlist removida');
  assert.equal(data.whatsappPhone, '5511999999999');
  const { data: tiktokRef } = sanitizeReviewedSocialData({
    brandName: 'Loja Manual',
    profiles: [{ platform: 'tiktok', username: 'loja.manual', profileUrl: 'https://www.tiktok.com/@loja.manual' }],
  });
  assert.equal(tiktokRef.profiles.length, 0, 'referência de perfil TikTok não entra na criação');

  const blocks = buildMinisiteBlocksFromSocialProfile({
    data,
    profileImageUrl: data.profileImageUrl,
    feedImages: data.feedImages,
  });
  assert.ok(blocks.some((b) => b.blockType === 'botao_instagram'));
  assert.ok(!blocks.some((b) => b.blockType === 'botao_tiktok'));
  assert.ok(!blocks.some((b) => b.blockType === 'produto_servico'));
});

test('renderer: prévia demo mostra foto principal, paleta e WhatsApp correto', () => {
  const demo = buildDemoReviewedSocialData();
  const palette = suggestPaletteFromColors([{ hex: '#7C2D12', weight: 10 }]);
  const blocks = buildMinisiteBlocksFromSocialProfile({
    data: demo,
    profileImageUrl: demo.profileImageUrl,
    feedImages: demo.feedImages,
  }).map((b, idx) => ({ ...b, position: idx }));
  const html = renderToStaticMarkup(
    React.createElement(MinisiteRenderer, {
      minisite: {
        title: demo.brandName,
        slug: 'barbearia-aurora-demo',
        status: 'demonstracao',
        theme: {
          ...palette,
          coverImage: demo.profileImageUrl,
          logoImage: demo.profileImageUrl,
          coverImageFit: 'contain' as const,
          socialOrigin: true,
          fixedWhatsappButton: true,
        },
        business: { name: demo.brandName, whatsapp: demo.whatsappPhone },
        blocks,
      },
    })
  );
  assert.ok(html.includes('Falar pelo WhatsApp'));
  assert.ok(html.includes('https://wa.me/5511999999999?text=Ol%C3%A1!%20Quero%20agendar%20um%20hor%C3%A1rio.'));
  assert.ok(html.includes('object-contain'));
  assert.ok(html.includes(demo.profileImageUrl));
  assert.ok(html.includes('#7C2D12'));
});

// ---- Regressão Google ----

test('regressão: builder Google continua gerando capa/whatsapp/galeria', () => {
  const blocks = buildMinisiteBlocksFromGooglePlace({
    finalName: 'Pet Exemplo',
    heroTitle: 'Pet Exemplo',
    heroSubtitle: 'Banho e tosa',
    coverImageProxy: '/api/google/place-photo?placeId=abc&idx=0',
    firstPhotoAttr: null,
    finalPhone: '1133334444',
    finalWhatsapp: '5511999999999',
    finalAddress: 'Rua Exemplo, 10',
    finalInstagram: '@pet.exemplo',
    confirmedWebsite: '',
    resolvedMapsUrl: 'https://maps.google.com/?cid=1',
    bodyText: 'Sobre o pet.',
    placeData: {
      rating: 4.9,
      userRatingCount: 120,
      weekdayDescriptions: ['segunda-feira: 09:00–18:00'],
      reviews: [],
    },
    galleryImages: [{ url: '/api/google/place-photo?placeId=abc&idx=1', caption: '' }],
    aiStructured: { services: [{ name: 'Banho', description: 'Banho completo' }] },
  });
  assert.equal(blocks[0].blockType, 'capa');
  assert.ok(blocks.some((b) => b.blockType === 'whatsapp' && b.visible));
  assert.ok(blocks.some((b) => b.blockType === 'galeria'));
  assert.ok(blocks.some((b) => b.blockType === 'horarios'));
});
