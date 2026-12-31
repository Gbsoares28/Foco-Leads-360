import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  brandVideosTitle,
  buildQuickTiles,
  distributeProfileVideos,
  resolveVideosTitle,
  tileIconPalette,
  buildScheduleDayOptions,
  buildScheduleMessage,
  computeOpenStatus,
  displayFontForSegment,
  nicheForBusiness,
  parseWeekdaySchedules,
  primaryCtaLabelFor,
  servicesTileLabel,
  splitBrandTitle,
  tileIconKeyFor,
  STANDARD_SECTION_ORDER,
  withWhatsappMessage,
} from '../src/lib/minisite-layout.ts';
import {
  buildDemoReviewedSocialData,
  mergeSocialProfiles,
  type SocialProfileData,
} from '../src/lib/social-profile.ts';
import {
  downloadSocialVideo,
  importSocialProfileByInput,
  sanitizeReviewedSocialData,
} from '../src/lib/social-import.ts';
import {
  buildMinisiteBlocksFromGooglePlace,
  buildMinisiteBlocksFromSocialProfile,
} from '../src/lib/minisite-builder.ts';
import { MinisiteRenderer } from '../src/components/MinisiteRenderer.tsx';

const WEEKDAYS = [
  'segunda-feira: 09:00 – 18:00',
  'terça-feira: 09:00 – 18:00',
  'quarta-feira: 09:00 – 18:00',
  'quinta-feira: 09:00 – 18:00',
  'sexta-feira: 09:00 – 18:00',
  'sábado: 09:00 – 13:00',
  'domingo: Fechado',
];

// 2026-12-30 is a Wednesday.
const WED_10H = new Date('2026-12-30T10:00:00');
const WED_20H = new Date('2026-12-30T20:00:00');
const SUN_10H = new Date('2027-01-03T10:00:00');

test('aberto agora: calcula a partir dos horários, omite sem dados', () => {
  assert.deepEqual(computeOpenStatus(WEEKDAYS, WED_10H), {
    isOpen: true,
    label: 'Aberto agora · até 18h',
    closesAtMinutes: 18 * 60,
  });
  assert.equal(computeOpenStatus(WEEKDAYS, WED_20H).isOpen, false);
  assert.equal(computeOpenStatus(WEEKDAYS, SUN_10H).label, 'Fechado no momento');
  assert.equal(computeOpenStatus([], WED_10H).isOpen, null);
  assert.equal(computeOpenStatus(['horário livre'], WED_10H).isOpen, null);
  assert.equal(
    computeOpenStatus(['quarta-feira: Aberto 24 horas'], WED_20H).label,
    'Aberto 24h'
  );
  const parsed = parseWeekdaySchedules(['sábado: 09:00 – 13:00, 14:00 – 18:00']);
  assert.equal(parsed[0].intervals.length, 2);
});

test('modal agendar: chips de dia/horário dos horários e mensagem montada', () => {
  const days = buildScheduleDayOptions(WEEKDAYS, WED_10H, 7);
  assert.equal(days.length, 7);
  assert.equal(days[0].label, 'Hoje');
  assert.equal(days[0].dateLabel, '30/12');
  assert.ok(!days[0].times.includes('10:00'), 'horários passados de hoje saem');
  assert.ok(days[0].times.includes('11:00'));
  assert.equal(days[1].label, 'Amanhã');
  const sunday = days.find((d) => d.label === 'Dom');
  assert.deepEqual(sunday?.times, [], 'domingo fechado não gera chips');

  const message = buildScheduleMessage({
    brandName: 'Barbearia Aurora',
    customerName: 'Luiz',
    dayLabel: 'Hoje',
    dateLabel: '30/12',
    timeLabel: '15:00',
  });
  assert.match(message, /Luiz/);
  assert.match(message, /Barbearia Aurora/);
  assert.match(message, /Hoje 30\/12 às 15:00/);

  const exact = 'https://wa.me/5511999999999?text=Oi%20original';
  const updated = withWhatsappMessage(exact, message);
  const parsed = new URL(updated);
  assert.equal(parsed.hostname, 'wa.me');
  assert.equal(parsed.pathname, '/5511999999999');
  assert.equal(parsed.searchParams.get('text'), message);
});

test('título em duas linhas, CTA e fonte display por segmento', () => {
  assert.deepEqual(splitBrandTitle('Rêve Beauty'), { first: 'Rêve', second: 'Beauty' });
  assert.deepEqual(splitBrandTitle('Clube do Bicho'), { first: 'Clube', second: 'do Bicho' });
  assert.deepEqual(splitBrandTitle('Onnik'), { first: 'Onnik', second: '' });

  assert.equal(primaryCtaLabelFor('Barbearia'), 'Agendar horário');
  assert.equal(primaryCtaLabelFor('Estética automotiva'), 'Pedir orçamento');
  assert.equal(primaryCtaLabelFor('Loja'), 'Falar com a marca');

  assert.equal(displayFontForSegment('Salão de beleza').family, 'Playfair Display');
  assert.equal(displayFontForSegment('Estética automotiva').family, 'Oswald');
  assert.equal(displayFontForSegment('Pet shop').family, 'Nunito');
  assert.equal(displayFontForSegment('Loja').family, 'Plus Jakarta Sans');
});

test('tiles: só com destino/dado, grade se adapta, máximo 9', () => {
  const full = buildQuickTiles({
    whatsappHref: 'https://wa.me/5511999999999',
    instagramUrl: 'https://www.instagram.com/loja/',
    directionsUrl: 'https://maps.google.com/?cid=1',
    reviewsUrl: 'https://maps.google.com/?cid=1',
    hasRating: true,
    hasHours: true,
    hasServices: true,
    hasVideos: true,
    hasGallery: true,
    images: ['/uploads/a.jpg', '/uploads/b.jpg'],
  });
  assert.equal(full.length, 8);
  assert.deepEqual(
    full.map((t) => t.kind),
    ['whatsapp', 'instagram', 'services', 'videos', 'gallery', 'directions', 'reviews', 'hours']
  );
  assert.equal(full[6].href, '#avaliacoes');
  assert.equal(full[0].imageUrl, '/uploads/a.jpg');

  const minimal = buildQuickTiles({
    whatsappHref: 'https://wa.me/5511999999999',
    instagramUrl: '',
    directionsUrl: '',
    reviewsUrl: '',
    hasRating: false,
    hasHours: false,
    hasServices: false,
    hasVideos: false,
    hasGallery: false,
    images: [],
  });
  assert.deepEqual(minimal.map((t) => t.kind), ['whatsapp']);
  assert.equal(minimal[0].imageUrl, '');
});

test('nicho do negócio define o ícone dominante de Serviços', () => {
  assert.equal(nicheForBusiness('Adestrador de cães e gatos'), 'pet');
  assert.equal(nicheForBusiness('Pet shop'), 'pet');
  assert.equal(nicheForBusiness('Salão de beleza'), 'beleza');
  assert.equal(nicheForBusiness('Barbearia'), 'barbearia');
  assert.equal(nicheForBusiness('Estúdio de tatuagem'), 'tatuagem');
  assert.equal(nicheForBusiness('Estética automotiva'), 'automotivo');
  assert.equal(nicheForBusiness('Clínica odontológica'), 'saude');
  assert.equal(nicheForBusiness('Pizzaria'), 'alimentacao');
  assert.equal(nicheForBusiness('Academia'), 'fitness');
  assert.equal(nicheForBusiness('Loja'), 'generico');
  assert.equal(nicheForBusiness('', 'Clube do Bicho Pet'), 'pet');

  assert.equal(tileIconKeyFor('services', 'pet'), 'paw');
  assert.equal(tileIconKeyFor('services', 'beleza'), 'sparkles');
  assert.equal(tileIconKeyFor('services', 'barbearia'), 'scissors');
  assert.equal(tileIconKeyFor('services', 'tatuagem'), 'tattoo');
  assert.equal(tileIconKeyFor('services', 'automotivo'), 'car');
  assert.equal(tileIconKeyFor('services', 'generico'), 'generic');
  assert.equal(tileIconKeyFor('whatsapp', 'pet'), 'whatsapp');
  assert.equal(tileIconKeyFor('instagram', 'beleza'), 'instagram');
  assert.equal(tileIconKeyFor('directions', 'generico'), 'pin');
  assert.equal(tileIconKeyFor('reviews', 'generico'), 'stars');
  assert.equal(tileIconKeyFor('hours', 'generico'), 'clock');
  assert.equal(servicesTileLabel('tatuagem'), 'Trabalhos');
  assert.equal(servicesTileLabel('pet'), 'Serviços');
});

test('tiles carregam subtexto e rótulo de serviços do nicho', () => {
  const tiles = buildQuickTiles({
    whatsappHref: 'https://wa.me/5521965107060',
    instagramUrl: 'https://www.instagram.com/gabriel/',
    directionsUrl: '',
    reviewsUrl: '',
    hasRating: false,
    hasHours: false,
    hasServices: true,
    hasVideos: false,
    hasGallery: false,
    images: [],
    servicesLabel: servicesTileLabel('tatuagem'),
    sublabels: { whatsapp: '(21) 96510-7060', instagram: '@gabriel', services: '3 opções' },
  });
  assert.deepEqual(
    tiles.map((t) => [t.label, t.sublabel]),
    [
      ['WhatsApp', '(21) 96510-7060'],
      ['Instagram', '@gabriel'],
      ['Trabalhos', '3 opções'],
    ]
  );
});

test('ordem padrão das seções', () => {
  assert.deepEqual([...STANDARD_SECTION_ORDER], [
    'hero',
    'tudo-num-toque',
    'avaliacoes-google',
    'servicos',
    'videos',
    'galeria',
    'sobre',
    'horarios-local',
    'extras',
    'rodape',
  ]);
});

function profileWithVideos(): SocialProfileData {
  return {
    platform: 'instagram',
    username: 'barbearia.exemplo',
    profileUrl: 'https://www.instagram.com/barbearia.exemplo/',
    displayName: 'Barbearia Exemplo',
    bio: 'Corte e barba. WhatsApp https://wa.me/5511999999999',
    profileImageUrl: 'https://scontent.cdninstagram.com/perfil.jpg',
    websiteUrl: '',
    whatsappUrl: 'https://wa.me/5511999999999',
    whatsappPhone: '5511999999999',
    links: [],
    posts: [
      {
        caption: 'Degradê na navalha',
        imageUrl: 'https://scontent.cdninstagram.com/thumb1.jpg',
        thumbnailUrl: 'https://scontent.cdninstagram.com/thumb1.jpg',
        videoUrl: 'https://scontent.cdninstagram.com/video1.mp4',
        permalink: 'https://www.instagram.com/reel/ABC/',
        mediaType: 'REELS',
      },
      {
        caption: 'Foto do salão',
        imageUrl: 'https://scontent.cdninstagram.com/foto.jpg',
        permalink: 'https://www.instagram.com/p/DEF/',
        mediaType: 'IMAGE',
      },
    ],
    obtainedVia: 'business_discovery',
    provenance: {},
    limitations: [],
  };
}

test('vídeos do perfil: merge separa vídeos de imagens e builder grava bloco videos', () => {
  const merged = mergeSocialProfiles([profileWithVideos()]);
  assert.equal(merged.ok, true);
  if (!merged.ok) return;
  assert.equal(merged.data.feedVideos.length, 1);
  assert.equal(merged.data.feedVideos[0].url, 'https://scontent.cdninstagram.com/video1.mp4');
  assert.equal(merged.data.feedImages.length, 1);
  assert.equal(merged.data.feedImages[0].url, 'https://scontent.cdninstagram.com/foto.jpg');

  const blocks = buildMinisiteBlocksFromSocialProfile({
    data: merged.data,
    profileImageUrl: merged.data.profileImageUrl,
    feedImages: merged.data.feedImages,
    feedVideos: merged.data.feedVideos,
  });
  const videos = blocks.find((b) => b.blockType === 'videos');
  assert.ok(videos, 'bloco de vídeos criado');
  assert.equal((videos!.content.videos as unknown[]).length, 1);
  assert.equal(blocks[0].content.video, 'https://scontent.cdninstagram.com/video1.mp4');
  const videosIdx = blocks.findIndex((b) => b.blockType === 'videos');
  const galleryIdx = blocks.findIndex((b) => b.blockType === 'galeria');
  assert.ok(videosIdx > 0 && galleryIdx > videosIdx, 'vídeos antes da galeria');
});

test('importação Instagram captura vídeo/reels; sanitize rejeita host fora da allowlist', async () => {
  const env = { META_INSTAGRAM_BUSINESS_ACCOUNT_ID: '123', META_INSTAGRAM_ACCESS_TOKEN: 'token' };
  const fetchMock = (async () =>
    new Response(
      JSON.stringify({
        business_discovery: {
          username: 'barbearia.exemplo',
          name: 'Barbearia Exemplo',
          biography: 'Corte e barba',
          profile_picture_url: 'https://scontent.cdninstagram.com/perfil.jpg',
          media: {
            data: [
              {
                id: 'v1',
                caption: 'Reel do corte',
                media_type: 'VIDEO',
                media_product_type: 'REELS',
                media_url: 'https://scontent.cdninstagram.com/reel.mp4',
                thumbnail_url: 'https://scontent.cdninstagram.com/reel.jpg',
                permalink: 'https://www.instagram.com/reel/ABC/',
              },
            ],
          },
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;
  const result = await importSocialProfileByInput({
    platform: 'instagram',
    input: '@barbearia.exemplo',
    env,
    fetchFn: fetchMock,
  });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.profile.posts[0].videoUrl, 'https://scontent.cdninstagram.com/reel.mp4');
    assert.equal(result.profile.posts[0].mediaType, 'REELS');
  }

  const sanitized = sanitizeReviewedSocialData({
    brandName: 'Barbearia Exemplo',
    feedVideos: [
      { url: 'https://scontent.cdninstagram.com/reel.mp4', caption: 'Ok' },
      { url: 'https://example.com/video.mp4', caption: 'Fora da allowlist' },
      { url: '/uploads/manual.mp4', caption: 'Upload manual' },
    ],
  });
  assert.equal(sanitized.data.feedVideos.length, 2);
  assert.ok(sanitized.warnings.some((w) => w.includes('vídeos')));

  await assert.rejects(() => downloadSocialVideo('https://example.com/video.mp4'));
});

test('renderer padrão: hero, tudo num toque, avaliações, serviços, vídeos, horários e barra fixa', () => {
  const blocks = buildMinisiteBlocksFromGooglePlace({
    finalName: 'Barbearia Aurora',
    heroTitle: 'Barbearia Aurora',
    heroSubtitle: 'Barbearia · Centro',
    coverImageProxy: '/uploads/capa.jpg',
    firstPhotoAttr: null,
    finalPhone: '1133334444',
    finalWhatsapp: '5511999999999',
    finalAddress: 'Rua Exemplo, 10 - Centro',
    finalInstagram: '@barbearia.aurora',
    confirmedWebsite: '',
    resolvedMapsUrl: 'https://maps.google.com/?cid=1',
    bodyText: 'Corte e barba com hora marcada.',
    placeData: {
      rating: 4.9,
      userRatingCount: 210,
      weekdayDescriptions: WEEKDAYS,
      reviews: [
        { authorName: 'Cliente', rating: 5, relativeTime: 'há 1 semana', text: 'Ótimo corte.' },
      ],
    },
    galleryImages: [{ url: '/uploads/foto1.jpg', caption: 'Salão' }],
    aiStructured: {
      sectionTitle: 'Nossos serviços',
      services: [{ name: 'Corte degradê', description: 'Acabamento na navalha' }],
    },
  });
  blocks.push({
    blockType: 'videos',
    visible: true,
    content: {
      title: 'O trabalho em movimento',
      subtitle: 'Vídeos reais do perfil, rodando sozinhos, sem som, em loop.',
      videos: [{ url: '/uploads/video1.mp4', posterUrl: '/uploads/foto1.jpg', caption: 'Degradê' }],
    },
  });

  const html = renderToStaticMarkup(
    React.createElement(MinisiteRenderer, {
      minisite: {
        title: 'Barbearia Aurora',
        slug: 'barbearia-aurora',
        status: 'publicado',
        templateId: 'barbearia',
        theme: {
          primaryColor: '#92400E',
          secondaryColor: '#F59E0B',
          backgroundColor: '#18181B',
          surfaceColor: '#27272A',
          textColor: '#FAFAFA',
          buttonTextColor: '#FFFFFF',
          coverImage: '/uploads/capa.jpg',
          logoImage: '/uploads/logo.png',
          fixedWhatsappButton: true,
        },
        business: {
          name: 'Barbearia Aurora',
          category: 'Barbearia',
          address: 'Rua Exemplo, 10 - Centro',
          whatsapp: '5511999999999',
          instagram: '@barbearia.aurora',
          googleMapsUrl: 'https://maps.google.com/?cid=1',
        },
        blocks: blocks.map((b, i) => ({ ...b, position: i })),
      },
    })
  );

  // Textos específicos do negócio (sem "Tudo num toque"/"Acesso rápido").
  assert.doesNotMatch(html, /Tudo num toque|Acesso rápido|Os caminhos principais/);
  const order = [
    'Realce sua beleza na Barbearia Aurora',
    'Avaliações no Google',
    'Nossos serviços',
    'Vídeos do perfil',
    'Do nosso perfil',
    'Horários e',
  ].map((label) => html.indexOf(label));
  assert.ok(order.every((idx) => idx > 0), `seções presentes: ${order}`);
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'ordem padrão das seções');
  assert.match(html, /Falar com a Barbearia Aurora/);
  assert.match(html, /Chamar no WhatsApp/);
  assert.match(html, /Ver no Google/);
  assert.match(html, /Traçar rota/);
  assert.match(html, /\/uploads\/video1\.mp4/);
  assert.match(html, /playsInline|playsinline/i);
  assert.match(html, /min-h-\[92svh\]/);
  assert.match(html, /max-w-\[480px\]/);
  // Tiles "Tudo num toque": ícone dominante, nome da marca no topo do tile,
  // subtexto (telefone/@) e foto só como textura esmaecida.
  assert.match(html, /\(11\) 99999-9999/);
  assert.match(html, /@barbearia\.aurora/);
  assert.match(html, /opacity-\[0\.16\]/);
  assert.match(html, /tracking-\[0\.18em\]/);
  // Título genérico antigo da seção de vídeos é trocado por frase da marca.
  assert.doesNotMatch(html, /O trabalho em movimento/);
  assert.match(html, /Barbearia Aurora/);
});

test('ícones dos tiles têm paleta viva com contraste em todos os nichos', () => {
  for (const key of ['pin','stars','clock','clapper','camera','paw','scissors','tattoo','car','sparkles'] as const) {
    const palette = tileIconPalette(key);
    assert.match(palette.from, /^#[0-9A-F]{6}$/i);
    assert.match(palette.to, /^#[0-9A-F]{6}$/i);
    assert.notEqual(palette.from.toLowerCase(), '#ffffff');
  }
  assert.equal(tileIconPalette('paw').to, '#EA580C');
});

test('vídeos distribuídos entre serviços e perfil sem repetir', () => {
  const videos = [1,2,3,4,5].map((n) => ({ url: `/v${n}.mp4` }));
  const split = distributeProfileVideos(videos, 3);
  assert.deepEqual(split.serviceVideos.map((v) => v.url), ['/v1.mp4','/v2.mp4','/v3.mp4']);
  assert.deepEqual(split.profileVideos.map((v) => v.url), ['/v4.mp4','/v5.mp4']);
  // Poucos vídeos: reserva 1 para o perfil; com 1 só, serviços usa foto.
  assert.deepEqual(distributeProfileVideos(videos.slice(0,3), 3).serviceVideos.length, 2);
  assert.deepEqual(distributeProfileVideos(videos.slice(0,1), 3), { serviceVideos: [], profileVideos: videos.slice(0,1) });
  // Duplicados removidos.
  assert.equal(distributeProfileVideos([videos[0], videos[0], videos[1]], 1).profileVideos.length, 1);
});

test('título de vídeos valoriza a marca e preserva edição manual', () => {
  const title = brandVideosTitle({ name: 'Gabriel Soares / Adestrador de cães e gatos', category: 'Adestrador de cães e gatos' });
  assert.match(title, /Gabriel/);
  assert.notEqual(title, 'O trabalho em movimento');
  assert.equal(resolveVideosTitle('Meu título manual', { name: 'Cavet' }), 'Meu título manual');
  assert.match(resolveVideosTitle('O trabalho em movimento', { name: 'Cavet' }), /Cavet/);
});

test('renderer demo WhatsApp único: foto principal, paleta e destino exato preservados', () => {
  const demo = buildDemoReviewedSocialData();
  const blocks = buildMinisiteBlocksFromSocialProfile({
    data: demo,
    profileImageUrl: demo.profileImageUrl,
    feedImages: demo.feedImages,
    feedVideos: demo.feedVideos,
  }).map((b, idx) => ({ ...b, position: idx }));
  const html = renderToStaticMarkup(
    React.createElement(MinisiteRenderer, {
      minisite: {
        title: demo.brandName,
        slug: 'barbearia-aurora-demo',
        status: 'demonstracao',
        theme: {
          primaryColor: '#7C2D12',
          secondaryColor: '#F59E0B',
          backgroundColor: '#18181B',
          surfaceColor: '#27272A',
          textColor: '#FAFAFA',
          buttonTextColor: '#FFFFFF',
          coverImage: demo.profileImageUrl,
          logoImage: demo.profileImageUrl,
          coverImageFit: 'contain' as const,
          socialOrigin: true,
          fixedWhatsappButton: true,
        },
        business: { name: demo.brandName, category: 'Barbearia', whatsapp: demo.whatsappPhone },
        blocks,
      },
    })
  );
  assert.match(html, /Demonstração/);
  assert.match(html, /Falar pelo WhatsApp/);
  assert.ok(
    html.includes('https://wa.me/5511999999999?text=Ol%C3%A1!%20Quero%20agendar%20um%20hor%C3%A1rio.'),
    'URL exata da bio preservada'
  );
  assert.match(html, /object-contain/);
  assert.ok(html.includes(demo.profileImageUrl));
  assert.ok(html.includes('#7C2D12'));
});

test('botão principal fala com o negócio pelo nome, com artigo correto', async () => {
  const { talkToBusinessLabel, articleForBusinessName } = await import(
    '../src/lib/minisite-layout.ts'
  );
  assert.equal(
    talkToBusinessLabel('Gabriel Soares / Adestrador de cães e gatos', 'Adestrador de cães e gatos'),
    'Falar com o Gabriel'
  );
  assert.equal(talkToBusinessLabel('Nosso Pet Favorito'), 'Falar com o Nosso Pet Favorito');
  assert.equal(talkToBusinessLabel('Cavet'), 'Falar com a Cavet');
  assert.equal(talkToBusinessLabel('Petz'), 'Falar com a Petz');
  // Artigo já presente não duplica; plurais e fallback seguro.
  assert.equal(talkToBusinessLabel('A Cavet'), 'Falar com a Cavet');
  assert.equal(talkToBusinessLabel('Clínica Vida Animal'), 'Falar com a Clínica Vida Animal');
  assert.equal(articleForBusinessName('Irmãos Silva'), 'os');
  assert.equal(articleForBusinessName(''), 'o');
  assert.equal(primaryCtaLabelFor('Pet shop', 'Cavet'), 'Falar com a Cavet');
  assert.equal(primaryCtaLabelFor('Oficina mecânica', 'Oficina do Zé'), 'Pedir orçamento');
});

test('subtítulos valorizam/contextualizam a marca e trocam só o texto genérico antigo', async () => {
  const {
    brandValuePhrase,
    businessContextPhrase,
    resolveServicesSubtitle,
    resolveVideosSubtitle,
    LEGACY_SERVICES_SUBTITLE,
    LEGACY_VIDEOS_SUBTITLE,
  } = await import('../src/lib/minisite-layout.ts');
  const videos = resolveVideosSubtitle(LEGACY_VIDEOS_SUBTITLE, {
    name: 'Cavet',
    category: 'Clínica veterinária',
  });
  assert.match(videos, /Cavet/);
  assert.doesNotMatch(videos, /loop|sem som/);
  assert.equal(
    resolveVideosSubtitle('Texto editado manualmente', { name: 'Cavet' }),
    'Texto editado manualmente'
  );
  const services = resolveServicesSubtitle(LEGACY_SERVICES_SUBTITLE, {
    name: 'Gabriel Soares',
    category: 'Adestrador de cães e gatos',
    description: 'Neurociência aplicada ao adestramento de cães e gatos no Rio de Janeiro.',
  });
  assert.match(services, /Neurociência aplicada/);
  assert.doesNotMatch(services, /Direto do perfil/);
  assert.match(brandValuePhrase({ name: 'Petz' }), /Petz/);
  assert.match(
    businessContextPhrase({ name: 'Nosso Pet Favorito', category: 'Pet shop' }),
    /Nosso Pet Favorito: pet shop/
  );
});

test('mídia real com gente vem antes de conteúdo sinalizado como IA', async () => {
  const { prioritizeRealProfileMedia } = await import('../src/lib/minisite-layout.ts');
  const ordered = prioritizeRealProfileMedia([
    { url: 'ia', caption: 'Arte gerada por IA da fachada' },
    { url: 'neutra', caption: 'Foto do espaço' },
    { url: 'equipe', caption: 'Nossa equipe no atendimento de hoje' },
    { url: 'outra', caption: 'Bastidores com cliente' },
  ]);
  assert.deepEqual(
    ordered.map((i) => i.url),
    ['equipe', 'outra', 'neutra', 'ia']
  );
});
