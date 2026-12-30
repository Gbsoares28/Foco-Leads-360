import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MinisiteRenderer } from '../src/components/MinisiteRenderer.tsx';
import { downloadSocialVideo } from '../src/lib/social-import.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('tiles limpos exibem só ícone, rótulo completo e subtexto, sem nome do negócio', () => {
  const html = renderToStaticMarkup(
    React.createElement(MinisiteRenderer, {
      minisite: {
        title: 'Gabriel Soares',
        slug: 'gabriel-soares',
        status: 'publicado',
        templateId: 'pet',
        theme: {
          primaryColor: '#9A3412',
          secondaryColor: '#F59E0B',
          backgroundColor: '#FFF7ED',
          surfaceColor: '#FFFFFF',
          textColor: '#1C1917',
          buttonTextColor: '#FFFFFF',
          coverImage: '/uploads/capa.jpg',
          mediaPool: {
            images: [{ url: '/uploads/foto1.jpg', caption: 'Treino' }],
            videos: [{ url: '/uploads/video1.mp4', posterUrl: '/uploads/foto1.jpg', caption: 'Aula' }],
          },
        },
        business: {
          name: 'Gabriel Soares Adestrador',
          category: 'Adestrador de cães e gatos',
          address: 'Tijuca, Rio de Janeiro - RJ',
          whatsapp: '5521965107060',
          instagram: '@gabrieltreinadordeanimais',
        },
        blocks: [
          {
            blockType: 'servicos',
            visible: true,
            position: 0,
            content: { items: [{ name: 'Adestramento', description: 'Aulas em domicílio' }] },
          },
          {
            blockType: 'videos',
            visible: true,
            position: 1,
            content: { videos: [{ url: '/uploads/video1.mp4', posterUrl: '/uploads/foto1.jpg' }] },
          },
          {
            blockType: 'galeria',
            visible: true,
            position: 2,
            content: { images: [{ url: '/uploads/foto1.jpg', caption: 'Treino' }] },
          },
        ],
      },
    })
  );
  for (const label of ['WhatsApp', 'Instagram', 'Serviços', 'Vídeos', 'Fotos']) {
    assert.match(html, new RegExp(`>${label}<`), `rótulo ${label} visível no tile`);
  }
  assert.match(html, /grid-rows-\[1fr_auto_auto\]/);
  assert.match(html, /color:#FFFFFF/);
  assert.match(html, /@gabrieltreinadordeanimais/);
  assert.match(html, /\(21\) 96510-7060/);
});

test('refresh do acervo baixa em rodadas com orçamento e informa pendências', () => {
  const server = read('server.ts');
  assert.match(server, /deadline: Date\.now\(\) \+ 18000/);
  assert.match(server, /pendingDownloads/);
  assert.match(server, /complete: pendingDownloads === 0/);
  // Reaproveita só o já persistido; URL original pendente é tentada de novo.
  assert.match(server, /persistedUrl\(existingImageByPermalink/);
  const editor = read('src/views/MinisiteEditorPreview.tsx');
  assert.match(editor, /pendingDownloads/);
  assert.match(editor, /rodada \$\{round\} concluída/);
});

test('erro de gateway vira mensagem clara em pt-BR, nunca só o código', () => {
  const auth = read('src/contexts/AuthContext.tsx');
  assert.doesNotMatch(auth, /Erro na requisição \(\$\{response\.status\}\)/);
  assert.match(auth, /O servidor demorou demais para responder/);
});

test('download de vídeo respeita timeout curto do orçamento', async () => {
  const slowFetch = (_url: string, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () =>
        reject(new DOMException('aborted', 'AbortError'))
      );
    });
  await assert.rejects(
    downloadSocialVideo(
      'https://scontent.cdninstagram.com/video.mp4',
      slowFetch as typeof fetch,
      50
    )
  );
});
