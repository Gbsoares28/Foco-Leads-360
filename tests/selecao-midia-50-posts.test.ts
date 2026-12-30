import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildMinisiteMediaPools,
  mergeMediaPool,
  resolveMinisiteMedia,
  resolveSectionVideos,
} from '../src/lib/minisite-layout.ts';
import { importInstagramByHandle } from '../src/lib/social-import.ts';
import { MinisiteRenderer } from '../src/components/MinisiteRenderer.tsx';

// Cenário reportado por Gabriel (minisite 28): Serviços automático com 3 de
// 5 vídeos no editor, Vídeos do perfil e Galeria manuais — ao publicar, os
// cards de Serviços mostravam outra coisa. Causas: editor e renderizador
// calculavam o automático de jeitos diferentes (priorização/capa) e seleção
// manual numa seção esvaziava a outra.
const poolVideos = [
  { url: 'https://cdn.exemplo/fogos.mp4', posterUrl: 'https://cdn.exemplo/fogos.jpg', caption: 'Seu cachorro tem medo dos fogos de artifício?' },
  { url: 'https://cdn.exemplo/frescura.mp4', posterUrl: 'https://cdn.exemplo/frescura.jpg', caption: 'Ainda acha que adestramento é frescura? cliente e equipe' },
  { url: 'https://cdn.exemplo/calor.mp4', posterUrl: 'https://cdn.exemplo/calor.jpg', caption: 'Seu gato está passando calor? Experimente Churu' },
  { url: 'https://cdn.exemplo/ceia.mp4', posterUrl: 'https://cdn.exemplo/ceia.jpg', caption: 'Ceia de Natal com a família e o cachorro' },
  { url: 'https://cdn.exemplo/passeio.mp4', posterUrl: 'https://cdn.exemplo/passeio.jpg', caption: 'Passeio calmo na rua' },
];

test('editor e publicado resolvem a mesma mídia (fonte única)', () => {
  const theme = {
    coverVideo: poolVideos[3].url,
    mediaPool: { videos: poolVideos, images: [] },
    mediaSelection: {
      videos: [poolVideos[4].url, poolVideos[1].url, poolVideos[0].url],
      gallery: [poolVideos[3].posterUrl, poolVideos[0].posterUrl],
    },
  };
  const blocks = [
    { blockType: 'videos', visible: true, content: { videos: poolVideos.slice(0, 2) } },
    { blockType: 'galeria', visible: true, content: { images: [{ url: 'https://cdn.exemplo/foto1.jpg' }] } },
  ];
  // Lado do editor e lado público chamam as mesmas funções com os mesmos dados.
  const editorPools = buildMinisiteMediaPools({ blocks, mediaPool: theme.mediaPool });
  const publicPools = buildMinisiteMediaPools({ blocks, mediaPool: theme.mediaPool });
  assert.deepEqual(editorPools, publicPools);

  const resolved = resolveMinisiteMedia({
    videoPool: editorPools.videoPool,
    imagePool: editorPools.imagePool,
    serviceCount: 3,
    selection: theme.mediaSelection,
    coverVideoUrl: theme.coverVideo,
  });
  // Vídeos do perfil: exatamente a seleção manual, na ordem escolhida.
  assert.deepEqual(
    resolved.profileVideos.map((v) => v.url),
    theme.mediaSelection.videos
  );
  // Serviços automático não fica vazio nem repete o perfil/capa: usa o restante.
  assert.deepEqual(
    resolved.serviceVideos.map((v) => v.url),
    [poolVideos[2].url]
  );
  // Galeria manual com capas de vídeo é respeitada (antes eram descartadas).
  assert.deepEqual(
    resolved.galleryImages.map((img) => img.url),
    theme.mediaSelection.gallery
  );
});

test('seleção manual de Serviços é exata, inclusive vídeo da capa e >12 itens', () => {
  const many = Array.from({ length: 20 }, (_, i) => ({
    url: `https://cdn.exemplo/v${i}.mp4`,
    posterUrl: `https://cdn.exemplo/v${i}.jpg`,
    caption: `post ${i}`,
  }));
  const selection = {
    services: [many[19].url, many[0].url],
    videos: many.slice(1, 16).map((v) => v.url),
    gallery: many.map((v) => v.posterUrl),
  };
  const { videoPool, imagePool } = buildMinisiteMediaPools({
    blocks: [],
    mediaPool: { videos: many, images: [] },
  });
  const resolved = resolveMinisiteMedia({
    videoPool,
    imagePool,
    serviceCount: 3,
    selection,
    coverVideoUrl: many[0].url,
  });
  assert.deepEqual(resolved.serviceVideos.map((v) => v.url), selection.services);
  assert.equal(resolved.profileVideos.length, 15);
  assert.deepEqual(resolved.profileVideos.map((v) => v.url), selection.videos);
  assert.equal(resolved.galleryImages.length, 20);
});

test('manual numa seção não esvazia a outra', () => {
  const pool = ['a', 'b', 'c', 'd', 'e'].map((url) => ({ url }));
  const onlyProfile = resolveSectionVideos(pool, 3, { videos: ['e', 'b'] });
  assert.deepEqual(onlyProfile.profileVideos.map((v) => v.url), ['e', 'b']);
  assert.deepEqual(onlyProfile.serviceVideos.map((v) => v.url), ['a', 'c', 'd']);

  const onlyServices = resolveSectionVideos(pool, 3, { services: ['c'] });
  assert.deepEqual(onlyServices.serviceVideos.map((v) => v.url), ['c']);
  assert.deepEqual(onlyServices.profileVideos.map((v) => v.url), ['a', 'b', 'd', 'e']);
});

test('renderização pública exibe os vídeos selecionados nos cards de Serviços', () => {
  const html = renderToStaticMarkup(
    React.createElement(MinisiteRenderer, {
      minisite: {
        title: 'Gabriel Soares',
        slug: 'gabriel-soares',
        status: 'publicado',
        templateId: 'adestramento',
        theme: {
          primaryColor: '#C2410C',
          secondaryColor: '#FACC15',
          backgroundColor: '#FAF5ED',
          surfaceColor: '#FFFFFF',
          textColor: '#1E293B',
          buttonTextColor: '#FFFFFF',
          coverVideo: poolVideos[3].url,
          mediaPool: { videos: poolVideos, images: [] },
          mediaSelection: {
            services: [poolVideos[0].url, poolVideos[1].url, poolVideos[2].url],
            videos: [poolVideos[4].url],
          },
        },
        business: {
          name: 'Gabriel Soares',
          category: 'Adestrador de cães e gatos',
          whatsapp: '5521965107060',
          instagram: '@gabrieltreinadordeanimais',
        },
        blocks: [
          { blockType: 'capa', position: 0, visible: true, content: { title: 'Gabriel Soares' } },
          { blockType: 'produto_servico', position: 1, visible: true, content: { name: 'Consultoria' } },
          { blockType: 'produto_servico', position: 2, visible: true, content: { name: 'Adestramento' } },
          { blockType: 'produto_servico', position: 3, visible: true, content: { name: 'Comportamento felino' } },
          { blockType: 'videos', position: 4, visible: true, content: { videos: poolVideos } },
        ],
      },
    })
  );
  const positions = [0, 1, 2].map((i) => html.indexOf(poolVideos[i].url));
  assert.ok(positions.every((pos) => pos >= 0), 'vídeos selecionados presentes');
  assert.ok(positions[0] < positions[1] && positions[1] < positions[2], 'ordem da seleção');
  // Rótulos dos tiles com enquadramento responsivo (sem vazar).
  assert.match(html, /clamp\(11px, 3\.9vw, 15px\)/);
  assert.match(html, /max-w-full truncate/);
});

test('atualizar acervo preserva seleção manual e reaproveita por permalink', () => {
  const current = [
    { url: '/uploads/antigo1.mp4', permalink: 'https://www.instagram.com/p/A/' },
    { url: '/uploads/selecionado.mp4', permalink: 'https://www.instagram.com/p/B/' },
  ];
  const refreshed = [
    { url: '/uploads/novo1.mp4', permalink: 'https://www.instagram.com/p/C/' },
    { url: '/uploads/antigo1.mp4', permalink: 'https://www.instagram.com/p/A/' },
  ];
  const merged = mergeMediaPool(current, refreshed, ['/uploads/selecionado.mp4'], 2);
  assert.deepEqual(
    merged.map((v) => v.url),
    ['/uploads/novo1.mp4', '/uploads/antigo1.mp4', '/uploads/selecionado.mp4']
  );
});

test('importação traz carrossel com filhos como opções do acervo', async () => {
  const result = await importInstagramByHandle({
    username: 'loja.teste',
    env: {
      META_INSTAGRAM_BUSINESS_ACCOUNT_ID: '123',
      META_INSTAGRAM_ACCESS_TOKEN: 'token',
    },
    fetchFn: (async () => ({
      status: 200,
      json: async () => ({
        business_discovery: {
          username: 'loja.teste',
          name: 'Loja Teste',
          biography: 'Bio',
          media: {
            data: [
              {
                caption: 'carrossel',
                media_type: 'CAROUSEL_ALBUM',
                media_url: 'https://scontent.cdninstagram.com/capa.jpg',
                permalink: 'https://www.instagram.com/p/CAR/',
                children: {
                  data: [
                    { media_type: 'IMAGE', media_url: 'https://scontent.cdninstagram.com/f1.jpg' },
                    {
                      media_type: 'VIDEO',
                      media_url: 'https://scontent.cdninstagram.com/f2.mp4',
                      thumbnail_url: 'https://scontent.cdninstagram.com/f2.jpg',
                    },
                  ],
                },
              },
            ],
          },
        },
      }),
    })) as unknown as typeof fetch,
  });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.profile.posts.length, 3);
    assert.equal(result.profile.posts[2].videoUrl, 'https://scontent.cdninstagram.com/f2.mp4');
  }
});
