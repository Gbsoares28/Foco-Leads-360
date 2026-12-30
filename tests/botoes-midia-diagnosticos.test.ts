import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  applyMediaSelection,
  resolveButtonLabels,
  resolveSectionVideos,
  shortBusinessName,
} from '../src/lib/minisite-layout.ts';
import {
  analyzeGoogleHealth,
  buildGoogleHealthReportText,
} from '../src/lib/google-health.ts';
import {
  importInstagramByHandle,
  sanitizeReviewedSocialData,
} from '../src/lib/social-import.ts';
import { mergeSocialProfiles, type SocialProfileData } from '../src/lib/social-profile.ts';
import { MinisiteRenderer } from '../src/components/MinisiteRenderer.tsx';

test('nome curto corta ramo/localização e botões aceitam texto editável', () => {
  assert.equal(
    shortBusinessName('Animal Ville RJ Pet Shop Vila Isabel', 'Pet Shop'),
    'Animal Ville'
  );
  const auto = resolveButtonLabels({
    businessName: 'Animal Ville RJ Pet Shop Vila Isabel',
    category: 'Pet Shop',
  });
  assert.equal(auto.primary, 'Falar com o Animal Ville');
  assert.equal(auto.fixedPrimary, 'Falar com o Animal Ville');
  assert.equal(auto.fixedWhatsapp, 'WhatsApp');

  const manual = resolveButtonLabels({
    businessName: 'Animal Ville RJ Pet Shop Vila Isabel',
    category: 'Pet Shop',
    shortName: 'Animal Ville',
    overrides: { primary: 'Pedir pelo WhatsApp', fixedPrimary: 'Agendar banho' },
  });
  assert.equal(manual.primary, 'Pedir pelo WhatsApp');
  assert.equal(manual.fixedPrimary, 'Agendar banho');
  assert.equal(manual.whatsapp, 'Chamar no WhatsApp');
});

test('barra fixa não deforma com nome longo e usa textos editados', () => {
  const html = renderToStaticMarkup(
    React.createElement(MinisiteRenderer, {
      minisite: {
        title: 'Animal Ville RJ Pet Shop Vila Isabel',
        slug: 'animal-ville',
        status: 'demonstracao',
        templateId: 'pet_shop',
        theme: {
          primaryColor: '#15803D',
          secondaryColor: '#FACC15',
          backgroundColor: '#F7F3EA',
          surfaceColor: '#FFFFFF',
          textColor: '#1E293B',
          buttonTextColor: '#FFFFFF',
          fixedWhatsappButton: true,
          buttonLabels: { fixedPrimary: 'Agendar banho' },
        },
        business: {
          name: 'Animal Ville RJ Pet Shop Vila Isabel',
          category: 'Pet Shop',
          address: 'Blvd. 28 de Setembro, 226 - Vila Isabel',
          phone: '(21) 2137-8168',
          whatsapp: '5521999990000',
        },
        blocks: [
          {
            blockType: 'capa',
            position: 0,
            visible: true,
            content: { title: 'Animal Ville RJ Pet Shop Vila Isabel', subtitle: 'Pet Shop' },
          },
          {
            blockType: 'whatsapp',
            position: 1,
            visible: true,
            content: { label: 'WhatsApp', phone: '5521999990000' },
          },
        ],
      },
    })
  );
  assert.match(html, /Falar com o Animal Ville/);
  assert.match(html, /Agendar banho/);
  assert.doesNotMatch(html, /Falar com o Animal Ville RJ Pet Shop Vila Isabel/);
  // Pílula com altura fixa + truncamento: sem círculo deformado.
  assert.match(html, /h-12/);
  assert.match(html, /truncate/);
  assert.match(html, /rounded-\[28px\]/);
});

test('seleção manual de mídia respeita ordem e não repete entre seções', () => {
  const pool = ['a', 'b', 'c', 'd'].map((url) => ({ url }));
  assert.deepEqual(
    applyMediaSelection(pool, ['c', 'a'])?.map((v) => v.url),
    ['c', 'a']
  );
  assert.equal(applyMediaSelection(pool, undefined), null);

  const manual = resolveSectionVideos(pool, 2, {
    services: ['b'],
    videos: ['b', 'd', 'a'],
  });
  assert.deepEqual(manual.serviceVideos.map((v) => v.url), ['b']);
  assert.deepEqual(manual.profileVideos.map((v) => v.url), ['d', 'a']);

  const auto = resolveSectionVideos(pool, 2, null);
  assert.deepEqual(auto.serviceVideos.map((v) => v.url), ['a', 'b']);
  assert.deepEqual(auto.profileVideos.map((v) => v.url), ['c', 'd']);
});

test('importação Instagram pede e guarda os últimos 50 posts', async () => {
  let requestedUrl = '';
  const posts = Array.from({ length: 50 }, (_, i) => ({
    caption: `post ${i}`,
    media_type: i % 2 === 0 ? 'VIDEO' : 'IMAGE',
    media_product_type: i % 2 === 0 ? 'REELS' : 'FEED',
    media_url:
      i % 2 === 0
        ? `https://scontent.cdninstagram.com/v${i}.mp4`
        : `https://scontent.cdninstagram.com/i${i}.jpg`,
    thumbnail_url: `https://scontent.cdninstagram.com/t${i}.jpg`,
    permalink: `https://www.instagram.com/p/ABC${i}/`,
  }));
  const result = await importInstagramByHandle({
    username: 'loja.teste',
    env: {
      META_INSTAGRAM_BUSINESS_ACCOUNT_ID: '123',
      META_INSTAGRAM_ACCESS_TOKEN: 'token',
    },
    fetchFn: (async (url: string) => {
      requestedUrl = String(url);
      return {
        status: 200,
        json: async () => ({
          business_discovery: {
            username: 'loja.teste',
            name: 'Loja Teste',
            biography: 'Bio',
            media: { data: posts },
          },
        }),
      };
    }) as unknown as typeof fetch,
  });
  assert.equal(result.ok, true);
  assert.match(decodeURIComponent(requestedUrl), /media\.limit\(50\)/);
  if (result.ok) {
    assert.equal(result.profile.posts.length, 50);
    const merged = mergeSocialProfiles([result.profile as SocialProfileData]);
    assert.equal(merged.ok, true);
    if (merged.ok) {
      assert.equal(merged.data.feedVideos.length, 25);
      assert.equal(merged.data.feedImages.length, 25);
      assert.equal(merged.data.feedVideos.length + merged.data.feedImages.length, 50);
    }
  }

  const sanitized = sanitizeReviewedSocialData({
    brandName: 'Loja Teste',
    feedImages: Array.from({ length: 60 }, (_, i) => ({
      url: `https://scontent.cdninstagram.com/i${i}.jpg`,
    })),
    feedVideos: Array.from({ length: 60 }, (_, i) => ({
      url: `https://scontent.cdninstagram.com/v${i}.mp4`,
    })),
  });
  assert.equal(sanitized.data.feedImages.length, 50);
  assert.equal(sanitized.data.feedVideos.length, 50);
});

test('diagnóstico Google: score, itens honestos e relatório só com selecionados', () => {
  const report = analyzeGoogleHealth({
    name: 'Animal Ville RJ Pet Shop Vila Isabel',
    category: 'Pet Shop',
    rating: 4.2,
    userRatingCount: 8,
    photosCount: 2,
    weekdayDescriptions: [],
    phone: '(21) 2137-8168',
    website: '',
    description: '',
    address: 'Blvd. 28 de Setembro, 226 - Vila Isabel',
    businessStatus: 'OPERATIONAL',
  });
  assert.ok(report.score >= 0 && report.score <= 100);
  const byId = Object.fromEntries(report.items.map((i) => [i.id, i]));
  assert.equal(byId.horario.status, 'critico');
  assert.equal(byId.site.status, 'critico');
  assert.equal(byId.avaliacoes.status, 'atencao');
  assert.equal(byId.categoria.status, 'ok');
  // API não expõe: nunca afirmar ausência.
  for (const id of ['postagens', 'videos', 'fotos360', 'respostas']) {
    assert.equal(byId[id].status, 'nao_verificavel');
    assert.match(byId[id].evidence, /Não verificável/);
  }
  assert.ok(report.suggestedItemIds.includes('horario'));

  const text = buildGoogleHealthReportText({
    businessName: 'Animal Ville',
    score: report.score,
    gradeLabel: report.gradeLabel,
    items: report.items,
    selectedIds: ['avaliacoes', 'fotos360'],
  });
  assert.match(text, /Número de avaliações/);
  assert.match(text, /Fotos 360º/);
  assert.match(text, /Placa de avaliações/);
  assert.doesNotMatch(text, /Horário de funcionamento/);
  assert.doesNotMatch(text, /Site na ficha/);
});
