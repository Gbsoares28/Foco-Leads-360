import {
  classifyLink,
  extractLinksFromText,
  isSafeMinisiteImageUrl,
  isWhatsappUrl,
  linkLabelFor,
  parseSocialProfileInput,
  parseWhatsappInput,
  socialProfileUrl,
  validateCommercialLink,
  validateWhatsappUrl,
  type ReviewedSocialData,
  type SocialLink,
  type SocialPlatform,
  type SocialPost,
  type SocialProfileData,
} from './social-profile.ts';

/**
 * Server-only Instagram/TikTok integration using official APIs only.
 * Credentials live exclusively in the backend environment; tokens from owner
 * connections are used transiently and never returned, logged or persisted.
 *
 * - Instagram by @: Business Discovery with the team's own professional
 *   account token (only Business/Creator, non-private, non-age-gated targets).
 * - Instagram/TikTok owner connection: official OAuth of the account holder.
 * - TikTok has no commercial third-party @ lookup: by-@ requests return a
 *   structured limitation with owner-connection / manual options.
 */

export interface SocialEnv {
  META_INSTAGRAM_BUSINESS_ACCOUNT_ID?: string;
  META_INSTAGRAM_ACCESS_TOKEN?: string;
  META_GRAPH_API_VERSION?: string;
  META_INSTAGRAM_APP_ID?: string;
  META_INSTAGRAM_APP_SECRET?: string;
  TIKTOK_CLIENT_KEY?: string;
  TIKTOK_CLIENT_SECRET?: string;
}

export type FetchFn = typeof fetch;

export interface SocialLimitation {
  code: string;
  platform: SocialPlatform;
  message: string;
  options: Array<'manual' | 'connect_owner'>;
}

export interface ImportStep {
  step: string;
  status: 'done' | 'limited' | 'error';
  detail?: string;
}

export type SocialImportResult =
  | { ok: true; profile: SocialProfileData; steps: ImportStep[] }
  | { ok: false; limitation: SocialLimitation; steps: ImportStep[] };

const MAX_POSTS = 6;

function graphVersion(env: SocialEnv): string {
  const raw = String(env.META_GRAPH_API_VERSION || 'v25.0').trim();
  return /^v\d+\.\d+$/.test(raw) ? raw : 'v25.0';
}

function cleanText(value: unknown, max = 2000): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function buildLinks(params: {
  websiteUrl: string;
  bio: string;
  whatsappUrl: string;
}): SocialLink[] {
  const map = new Map<string, SocialLink>();
  const push = (url: string) => {
    const valid = validateWhatsappUrl(url)?.url || validateCommercialLink(url);
    if (!valid || map.has(valid)) return;
    map.set(valid, { url: valid, kind: classifyLink(valid), label: linkLabelFor(valid) });
  };
  if (params.websiteUrl) push(params.websiteUrl);
  if (params.whatsappUrl) push(params.whatsappUrl);
  for (const link of extractLinksFromText(params.bio)) push(link.url);
  return [...map.values()];
}

function finalizeProfile(
  partial: Omit<SocialProfileData, 'links' | 'whatsappUrl' | 'whatsappPhone' | 'websiteUrl'> & {
    websiteUrl?: string;
  }
): SocialProfileData {
  const rawWebsite = cleanText(partial.websiteUrl, 500);
  const websiteWhatsapp = validateWhatsappUrl(rawWebsite);
  const bioLinks = extractLinksFromText(partial.bio);
  const bioWhatsapp = bioLinks.find((l) => l.kind === 'whatsapp');
  const whatsapp = websiteWhatsapp || (bioWhatsapp ? validateWhatsappUrl(bioWhatsapp.url) : null);
  const websiteUrl = websiteWhatsapp ? '' : validateCommercialLink(rawWebsite) || '';
  const provenance = { ...partial.provenance };
  if (whatsapp) {
    provenance.whatsapp = {
      source: partial.platform,
      detail: websiteWhatsapp
        ? 'Link de WhatsApp do campo de site da bio (destino preservado)'
        : 'Link de WhatsApp encontrado na bio (destino preservado)',
    };
  }
  if (websiteUrl) {
    provenance.websiteUrl = { source: partial.platform, detail: 'Link da bio' };
  }
  return {
    ...partial,
    websiteUrl,
    whatsappUrl: whatsapp?.url || '',
    whatsappPhone: whatsapp?.phone || '',
    links: buildLinks({ websiteUrl, bio: partial.bio, whatsappUrl: whatsapp?.url || '' }),
    provenance,
  };
}

interface MetaError {
  message?: string;
  code?: number;
  error_subcode?: number;
}

async function fetchJson(
  fetchFn: FetchFn,
  url: string,
  init: RequestInit = {}
): Promise<{ status: number; json: Record<string, unknown> }> {
  const resp = await fetchFn(url, { ...init, signal: AbortSignal.timeout(12000) });
  const json = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: resp.status, json };
}

const IG_MEDIA_FIELDS =
  'media.limit(6){caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count}';
const IG_FULL_FIELDS = `business_discovery.username(USERNAME){username,name,biography,website,profile_picture_url,followers_count,media_count,${IG_MEDIA_FIELDS}}`;
const IG_PUBLIC_FIELDS = `business_discovery.username(USERNAME){username,biography,website,followers_count,media_count,${IG_MEDIA_FIELDS}}`;

function mapInstagramMedia(raw: unknown): SocialPost[] {
  const data = (raw as { data?: unknown[] } | undefined)?.data;
  if (!Array.isArray(data)) return [];
  return data.slice(0, MAX_POSTS).map((item) => {
    const post = item as Record<string, unknown>;
    const mediaType = cleanText(post.media_type, 40);
    const imageUrl =
      mediaType === 'VIDEO'
        ? cleanText(post.thumbnail_url, 1000)
        : cleanText(post.media_url, 1000) || cleanText(post.thumbnail_url, 1000);
    return {
      id: cleanText(post.id, 80) || undefined,
      caption: cleanText(post.caption, 1000),
      imageUrl,
      permalink: validateCommercialLink(cleanText(post.permalink, 500)) || '',
      timestamp: cleanText(post.timestamp, 60) || undefined,
      mediaType: mediaType || undefined,
    };
  });
}

export async function importInstagramByHandle(params: {
  username: string;
  env: SocialEnv;
  fetchFn?: FetchFn;
}): Promise<SocialImportResult> {
  const fetchFn = params.fetchFn || fetch;
  const steps: ImportStep[] = [{ step: 'Perfil identificado', status: 'done', detail: `@${params.username}` }];
  const accountId = String(params.env.META_INSTAGRAM_BUSINESS_ACCOUNT_ID || '').trim();
  const token = String(params.env.META_INSTAGRAM_ACCESS_TOKEN || '').trim();

  if (!accountId || !token) {
    steps.push({ step: 'Consulta oficial por @', status: 'limited', detail: 'Credenciais Meta não configuradas' });
    return {
      ok: false,
      steps,
      limitation: {
        code: 'INSTAGRAM_CREDENTIALS_MISSING',
        platform: 'instagram',
        message:
          'A consulta automática por @ no Instagram ainda não está configurada no servidor (faltam META_INSTAGRAM_BUSINESS_ACCOUNT_ID e META_INSTAGRAM_ACCESS_TOKEN da conta profissional da equipe). Você pode conectar a conta do titular ou preencher os dados manualmente.',
        options: ['connect_owner', 'manual'],
      },
    };
  }

  const version = graphVersion(params.env);
  const request = async (fieldsTemplate: string) => {
    const fields = fieldsTemplate.replace('USERNAME', params.username);
    const url = `https://graph.facebook.com/${version}/${encodeURIComponent(accountId)}?fields=${encodeURIComponent(fields)}`;
    return fetchJson(fetchFn, url, {
      headers: { Authorization: `Bearer ${token}` },
    });
  };

  try {
    let { json } = await request(IG_FULL_FIELDS);
    let error = json.error as MetaError | undefined;
    // name/profile_picture_url are not guaranteed: retry with the public set.
    if (error && (error.code === 100 || /field|does not exist|unknown/i.test(error.message || ''))) {
      const retry = await request(IG_PUBLIC_FIELDS);
      if (!retry.json.error) {
        json = retry.json;
        error = undefined;
        steps.push({
          step: 'Consulta oficial por @',
          status: 'done',
          detail: 'Nome/foto de perfil indisponíveis na API; usados os campos públicos.',
        });
      }
    }

    if (error) {
      const code = error.code ?? 0;
      if (code === 190) {
        steps.push({ step: 'Consulta oficial por @', status: 'limited', detail: 'Token Meta inválido ou expirado' });
        return {
          ok: false,
          steps,
          limitation: {
            code: 'INSTAGRAM_TOKEN_INVALID',
            platform: 'instagram',
            message:
              'O token da conta profissional da equipe expirou ou é inválido. Renove META_INSTAGRAM_ACCESS_TOKEN no servidor. Enquanto isso, conecte a conta do titular ou preencha manualmente.',
            options: ['connect_owner', 'manual'],
          },
        };
      }
      if ([4, 17, 32, 613].includes(code)) {
        steps.push({ step: 'Consulta oficial por @', status: 'limited', detail: 'Limite da Meta atingido' });
        return {
          ok: false,
          steps,
          limitation: {
            code: 'INSTAGRAM_RATE_LIMITED',
            platform: 'instagram',
            message:
              'A Meta limitou temporariamente as consultas. Aguarde alguns minutos ou continue com a conexão do titular / preenchimento manual.',
            options: ['connect_owner', 'manual'],
          },
        };
      }
      steps.push({ step: 'Consulta oficial por @', status: 'limited', detail: 'Perfil não elegível ou não encontrado' });
      return {
        ok: false,
        steps,
        limitation: {
          code: 'INSTAGRAM_PROFILE_NOT_ELIGIBLE',
          platform: 'instagram',
          message:
            'Não foi possível consultar esse @ pela API oficial. A consulta por @ só alcança contas Business/Criador públicas (não pessoais, privadas ou com restrição de idade). Conecte a conta do titular ou preencha os dados manualmente.',
          options: ['connect_owner', 'manual'],
        },
      };
    }

    const discovery = json.business_discovery as Record<string, unknown> | undefined;
    if (!discovery) {
      steps.push({ step: 'Consulta oficial por @', status: 'limited', detail: 'Resposta vazia da Meta' });
      return {
        ok: false,
        steps,
        limitation: {
          code: 'INSTAGRAM_PROFILE_NOT_ELIGIBLE',
          platform: 'instagram',
          message:
            'A Meta não retornou dados desse perfil. Ele pode ser pessoal, privado ou ter restrição de idade. Conecte a conta do titular ou preencha manualmente.',
          options: ['connect_owner', 'manual'],
        },
      };
    }

    const username = cleanText(discovery.username, 60).toLowerCase() || params.username;
    const posts = mapInstagramMedia(discovery.media);
    const limitations: string[] = [];
    if (!cleanText(discovery.profile_picture_url, 1000)) {
      limitations.push('A API não retornou a foto de perfil; envie a imagem manualmente na revisão.');
    }
    if (!cleanText(discovery.name, 200)) {
      limitations.push('A API não retornou o nome exibido; confirme o nome da marca na revisão.');
    }
    steps.push({ step: 'Dados importados', status: 'done', detail: `${posts.length} publicação(ões) recente(s)` });

    return {
      ok: true,
      steps,
      profile: finalizeProfile({
        platform: 'instagram',
        username,
        profileUrl: socialProfileUrl('instagram', username),
        displayName: cleanText(discovery.name, 200),
        bio: cleanText(discovery.biography, 1000),
        profileImageUrl: cleanText(discovery.profile_picture_url, 1000),
        websiteUrl: cleanText(discovery.website, 500),
        posts,
        followersCount: typeof discovery.followers_count === 'number' ? discovery.followers_count : null,
        mediaCount: typeof discovery.media_count === 'number' ? discovery.media_count : null,
        obtainedVia: 'business_discovery',
        provenance: {
          brandName: { source: 'instagram', detail: `Business Discovery @${username}` },
          bio: { source: 'instagram', detail: `Bio de @${username}` },
          profileImageUrl: { source: 'instagram', detail: `Foto de perfil de @${username}` },
          feedImages: { source: 'instagram', detail: 'Publicações recentes do perfil' },
        },
        limitations,
      }),
    };
  } catch {
    steps.push({ step: 'Consulta oficial por @', status: 'error', detail: 'Falha de comunicação com a Meta' });
    return {
      ok: false,
      steps,
      limitation: {
        code: 'INSTAGRAM_INTEGRATION_ERROR',
        platform: 'instagram',
        message:
          'Falha de comunicação com a API da Meta. Tente novamente ou continue com a conexão do titular / preenchimento manual.',
        options: ['connect_owner', 'manual'],
      },
    };
  }
}

export function tiktokByHandleLimitation(username: string): SocialImportResult {
  return {
    ok: false,
    steps: [
      { step: 'Perfil identificado', status: 'done', detail: `@${username}` },
      { step: 'Consulta oficial por @', status: 'limited', detail: 'TikTok não oferece consulta comercial de terceiros' },
    ],
    limitation: {
      code: 'TIKTOK_NO_THIRD_PARTY_LOOKUP',
      platform: 'tiktok',
      message:
        'O TikTok não oferece consulta comercial por @ de perfis de terceiros nas APIs oficiais. Para importar automaticamente, o titular precisa conectar a própria conta (Login Kit). Sem isso, preencha os dados manualmente — o rascunho é gerado do mesmo jeito.',
      options: ['connect_owner', 'manual'],
    },
  };
}

export async function importSocialProfileByInput(params: {
  platform: SocialPlatform;
  input: string;
  env: SocialEnv;
  fetchFn?: FetchFn;
}): Promise<SocialImportResult> {
  const parsed = parseSocialProfileInput(params.input, params.platform);
  if (!parsed.ok) {
    return {
      ok: false,
      steps: [{ step: 'Perfil identificado', status: 'error', detail: parsed.error }],
      limitation: {
        code: parsed.code,
        platform: params.platform,
        message: parsed.error,
        options: ['manual'],
      },
    };
  }
  if (parsed.platform === 'tiktok') return tiktokByHandleLimitation(parsed.username);
  return importInstagramByHandle({
    username: parsed.username,
    env: params.env,
    fetchFn: params.fetchFn,
  });
}

// ---- Owner connection (official OAuth of the account holder) ----

export function socialConnectRedirectUri(platform: SocialPlatform, publicBaseUrl: string): string {
  return `${publicBaseUrl.replace(/\/$/, '')}/api/social/connect/${platform}/callback`;
}

export function buildOwnerAuthorizeUrl(params: {
  platform: SocialPlatform;
  state: string;
  publicBaseUrl: string;
  env: SocialEnv;
}): { ok: true; authorizeUrl: string } | { ok: false; limitation: SocialLimitation } {
  const redirectUri = socialConnectRedirectUri(params.platform, params.publicBaseUrl);
  if (params.platform === 'instagram') {
    const appId = String(params.env.META_INSTAGRAM_APP_ID || '').trim();
    if (!appId || !String(params.env.META_INSTAGRAM_APP_SECRET || '').trim()) {
      return {
        ok: false,
        limitation: {
          code: 'INSTAGRAM_APP_CREDENTIALS_MISSING',
          platform: 'instagram',
          message:
            'A conexão da conta do titular no Instagram ainda não está configurada no servidor (faltam META_INSTAGRAM_APP_ID e META_INSTAGRAM_APP_SECRET). Preencha os dados manualmente por enquanto.',
          options: ['manual'],
        },
      };
    }
    const url = new URL('https://www.instagram.com/oauth/authorize');
    url.searchParams.set('client_id', appId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'instagram_business_basic');
    url.searchParams.set('state', params.state);
    return { ok: true, authorizeUrl: url.toString() };
  }

  const clientKey = String(params.env.TIKTOK_CLIENT_KEY || '').trim();
  if (!clientKey || !String(params.env.TIKTOK_CLIENT_SECRET || '').trim()) {
    return {
      ok: false,
      limitation: {
        code: 'TIKTOK_APP_CREDENTIALS_MISSING',
        platform: 'tiktok',
        message:
          'A conexão da conta do titular no TikTok ainda não está configurada no servidor (faltam TIKTOK_CLIENT_KEY e TIKTOK_CLIENT_SECRET). Preencha os dados manualmente por enquanto.',
        options: ['manual'],
      },
    };
  }
  const url = new URL('https://www.tiktok.com/v2/auth/authorize/');
  url.searchParams.set('client_key', clientKey);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'user.info.basic,user.info.profile,user.info.stats,video.list');
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('state', params.state);
  return { ok: true, authorizeUrl: url.toString() };
}

export async function fetchInstagramOwnerProfile(params: {
  code: string;
  publicBaseUrl: string;
  env: SocialEnv;
  fetchFn?: FetchFn;
}): Promise<SocialProfileData> {
  const fetchFn = params.fetchFn || fetch;
  const form = new URLSearchParams({
    client_id: String(params.env.META_INSTAGRAM_APP_ID || ''),
    client_secret: String(params.env.META_INSTAGRAM_APP_SECRET || ''),
    grant_type: 'authorization_code',
    redirect_uri: socialConnectRedirectUri('instagram', params.publicBaseUrl),
    code: params.code,
  });
  const tokenResp = await fetchJson(fetchFn, 'https://api.instagram.com/oauth/access_token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });
  const accessToken = cleanText(tokenResp.json.access_token, 500);
  if (!accessToken) throw new Error('Instagram não autorizou a conexão da conta.');

  const headers = { Authorization: `Bearer ${accessToken}` };
  const me = await fetchJson(
    fetchFn,
    'https://graph.instagram.com/me?fields=id,username,name,biography,website,profile_picture_url,followers_count,media_count,account_type',
    { headers }
  );
  if (me.json.error) throw new Error('Não foi possível ler o perfil conectado do Instagram.');
  const media = await fetchJson(
    fetchFn,
    'https://graph.instagram.com/me/media?fields=id,caption,media_type,media_url,thumbnail_url,permalink,timestamp&limit=6',
    { headers }
  ).catch(() => ({ status: 0, json: {} as Record<string, unknown> }));

  const username = cleanText(me.json.username, 60).toLowerCase();
  return finalizeProfile({
    platform: 'instagram',
    username,
    profileUrl: socialProfileUrl('instagram', username),
    displayName: cleanText(me.json.name, 200),
    bio: cleanText(me.json.biography, 1000),
    profileImageUrl: cleanText(me.json.profile_picture_url, 1000),
    websiteUrl: cleanText(me.json.website, 500),
    posts: mapInstagramMedia(media.json),
    followersCount: typeof me.json.followers_count === 'number' ? me.json.followers_count : null,
    mediaCount: typeof me.json.media_count === 'number' ? me.json.media_count : null,
    obtainedVia: 'owner_connection',
    provenance: {
      brandName: { source: 'instagram', detail: `Conta conectada pelo titular @${username}` },
      bio: { source: 'instagram', detail: `Bio de @${username}` },
      profileImageUrl: { source: 'instagram', detail: `Foto de perfil de @${username}` },
      feedImages: { source: 'instagram', detail: 'Publicações recentes do titular' },
    },
    limitations: [],
  });
}

export async function fetchTiktokOwnerProfile(params: {
  code: string;
  publicBaseUrl: string;
  env: SocialEnv;
  fetchFn?: FetchFn;
}): Promise<SocialProfileData> {
  const fetchFn = params.fetchFn || fetch;
  const form = new URLSearchParams({
    client_key: String(params.env.TIKTOK_CLIENT_KEY || ''),
    client_secret: String(params.env.TIKTOK_CLIENT_SECRET || ''),
    code: params.code,
    grant_type: 'authorization_code',
    redirect_uri: socialConnectRedirectUri('tiktok', params.publicBaseUrl),
  });
  const tokenResp = await fetchJson(fetchFn, 'https://open.tiktokapis.com/v2/oauth/token/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });
  const accessToken = cleanText(tokenResp.json.access_token, 500);
  if (!accessToken) throw new Error('TikTok não autorizou a conexão da conta.');

  const headers = { Authorization: `Bearer ${accessToken}` };
  const fullFields =
    'open_id,union_id,avatar_url,display_name,bio_description,profile_deep_link,profile_web_link,username,is_verified,follower_count,video_count';
  let info = await fetchJson(
    fetchFn,
    `https://open.tiktokapis.com/v2/user/info/?fields=${fullFields}`,
    { headers }
  );
  let user = (info.json.data as { user?: Record<string, unknown> } | undefined)?.user;
  if (!user) {
    // Scope-dependent fields may be rejected; retry with the basic set.
    info = await fetchJson(
      fetchFn,
      'https://open.tiktokapis.com/v2/user/info/?fields=open_id,avatar_url,display_name',
      { headers }
    );
    user = (info.json.data as { user?: Record<string, unknown> } | undefined)?.user;
  }
  if (!user) throw new Error('Não foi possível ler o perfil conectado do TikTok.');

  const videos = await fetchJson(
    fetchFn,
    'https://open.tiktokapis.com/v2/video/list/?fields=id,title,cover_image_url,share_url,create_time',
    {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ max_count: MAX_POSTS }),
    }
  ).catch(() => ({ status: 0, json: {} as Record<string, unknown> }));
  const videoList =
    ((videos.json.data as { videos?: unknown[] } | undefined)?.videos as Array<Record<string, unknown>>) || [];

  const username = cleanText(user.username, 60).toLowerCase();
  const profileWebLink = validateCommercialLink(cleanText(user.profile_web_link, 500)) || '';
  return finalizeProfile({
    platform: 'tiktok',
    username,
    profileUrl: username ? socialProfileUrl('tiktok', username) : profileWebLink,
    displayName: cleanText(user.display_name, 200),
    bio: cleanText(user.bio_description, 1000),
    profileImageUrl: cleanText(user.avatar_url, 1000),
    websiteUrl: profileWebLink && !profileWebLink.includes('tiktok.com') ? profileWebLink : '',
    posts: videoList.slice(0, MAX_POSTS).map((video) => ({
      id: cleanText(video.id, 80) || undefined,
      caption: cleanText(video.title, 1000),
      imageUrl: cleanText(video.cover_image_url, 1000),
      permalink: validateCommercialLink(cleanText(video.share_url, 500)) || '',
      mediaType: 'VIDEO',
    })),
    followersCount: typeof user.follower_count === 'number' ? user.follower_count : null,
    mediaCount: typeof user.video_count === 'number' ? user.video_count : null,
    isVerified: Boolean(user.is_verified),
    obtainedVia: 'owner_connection',
    provenance: {
      brandName: { source: 'tiktok', detail: `Conta conectada pelo titular @${username}` },
      bio: { source: 'tiktok', detail: `Bio de @${username}` },
      profileImageUrl: { source: 'tiktok', detail: `Foto de perfil de @${username}` },
      feedImages: { source: 'tiktok', detail: 'Vídeos recentes do titular (capas)' },
    },
    limitations: username
      ? []
      : ['O TikTok não retornou o @ (escopo user.info.profile); confirme o perfil na revisão.'],
  });
}

// ---- Allowlisted social image download (SSRF-safe) ----

export interface DownloadedImage {
  buf: Buffer;
  contentType: string;
}

const MAX_SOCIAL_IMAGE_BYTES = 8 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export async function downloadSocialImage(
  rawUrl: string,
  fetchFn: FetchFn = fetch
): Promise<DownloadedImage> {
  let current = String(rawUrl || '').trim();
  for (let hop = 0; hop <= 3; hop += 1) {
    if (!isSafeMinisiteImageUrl(current) || current.startsWith('/')) {
      throw new Error('Host de imagem social não permitido.');
    }
    const resp = await fetchFn(current, {
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
      headers: { Accept: 'image/jpeg,image/png,image/webp' },
    });
    if ([301, 302, 303, 307, 308].includes(resp.status)) {
      const location = resp.headers.get('location') || '';
      current = new URL(location, current).toString();
      continue;
    }
    if (!resp.ok) throw new Error(`Falha ao baixar imagem social (${resp.status}).`);
    const contentType = (resp.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_IMAGE_TYPES.includes(contentType)) {
      throw new Error('Tipo de imagem social não suportado.');
    }
    const declared = Number(resp.headers.get('content-length') || 0);
    if (declared > MAX_SOCIAL_IMAGE_BYTES) throw new Error('Imagem social excede 8 MB.');
    const buf = Buffer.from(await resp.arrayBuffer());
    if (buf.length === 0 || buf.length > MAX_SOCIAL_IMAGE_BYTES) {
      throw new Error('Imagem social vazia ou acima de 8 MB.');
    }
    return { buf, contentType };
  }
  throw new Error('Redirecionamentos demais ao baixar imagem social.');
}

// ---- Server-side revalidation of operator-reviewed data ----

export function sanitizeReviewedSocialData(raw: unknown): {
  data: ReviewedSocialData;
  warnings: string[];
} {
  const input = (raw || {}) as Record<string, unknown>;
  const warnings: string[] = [];

  const brandName = cleanText(input.brandName, 140);
  const category = cleanText(input.category, 80);
  const bio = cleanText(input.bio, 1200);

  let profileImageUrl = cleanText(input.profileImageUrl, 1000);
  if (profileImageUrl && !isSafeMinisiteImageUrl(profileImageUrl)) {
    warnings.push('Foto de perfil removida: origem de imagem não permitida.');
    profileImageUrl = '';
  }

  const rawFeed = Array.isArray(input.feedImages) ? input.feedImages : [];
  const feedImages = rawFeed
    .slice(0, 6)
    .map((item) => {
      const img = (item || {}) as Record<string, unknown>;
      const url = cleanText(img.url, 1000);
      if (!url || !isSafeMinisiteImageUrl(url)) return null;
      return {
        url,
        caption: cleanText(img.caption, 300),
        permalink: validateCommercialLink(cleanText(img.permalink, 500)) || '',
        platform:
          img.platform === 'instagram' || img.platform === 'tiktok'
            ? (img.platform as SocialPlatform)
            : undefined,
      };
    })
    .filter(Boolean) as ReviewedSocialData['feedImages'];
  if (rawFeed.length > feedImages.length) {
    warnings.push('Algumas imagens do feed foram removidas por origem não permitida.');
  }

  const whatsappInput = cleanText(input.whatsappUrl, 500) || cleanText(input.whatsappPhone, 40);
  const whatsapp = whatsappInput ? parseWhatsappInput(whatsappInput) : null;
  if (whatsappInput && !whatsapp) warnings.push('WhatsApp inválido removido; confirme o número.');

  let websiteUrl = validateCommercialLink(cleanText(input.websiteUrl, 500)) || '';
  if (websiteUrl && isWhatsappUrl(websiteUrl)) websiteUrl = '';

  const rawLinks = Array.isArray(input.links) ? input.links : [];
  const linkMap = new Map<string, SocialLink>();
  for (const item of rawLinks.slice(0, 8)) {
    const link = (item || {}) as Record<string, unknown>;
    const url = validateCommercialLink(cleanText(link.url, 500));
    if (!url || isWhatsappUrl(url) || url === websiteUrl || linkMap.has(url)) continue;
    linkMap.set(url, {
      url,
      kind: classifyLink(url),
      label: cleanText(link.label, 60) || linkLabelFor(url),
    });
  }

  const rawProfiles = Array.isArray(input.profiles) ? input.profiles : [];
  const profiles: ReviewedSocialData['profiles'] = [];
  for (const item of rawProfiles.slice(0, 2)) {
    const ref = (item || {}) as Record<string, unknown>;
    const platform = ref.platform === 'tiktok' ? 'tiktok' : 'instagram';
    const parsed = parseSocialProfileInput(
      cleanText(ref.profileUrl, 500) || cleanText(ref.username, 80),
      platform
    );
    if (!parsed.ok) continue;
    profiles.push({
      platform: parsed.platform,
      username: parsed.username,
      profileUrl: parsed.profileUrl,
      obtainedVia:
        ref.obtainedVia === 'business_discovery' ||
        ref.obtainedVia === 'owner_connection' ||
        ref.obtainedVia === 'demo'
          ? ref.obtainedVia
          : 'manual',
    });
  }

  const rawServices = Array.isArray(input.supportedServices) ? input.supportedServices : [];
  const supportedServices = rawServices
    .slice(0, 6)
    .map((item) => {
      const svc = (item || {}) as Record<string, unknown>;
      return { name: cleanText(svc.name, 80), description: cleanText(svc.description, 300) };
    })
    .filter((svc) => svc.name);

  const provenance =
    input.provenance && typeof input.provenance === 'object'
      ? (input.provenance as ReviewedSocialData['provenance'])
      : {};
  const limitations = Array.isArray(input.limitations)
    ? input.limitations.map((l) => cleanText(l, 300)).filter(Boolean).slice(0, 8)
    : [];

  return {
    warnings,
    data: {
      brandName,
      category,
      bio,
      profileImageUrl,
      feedImages,
      whatsappUrl: whatsapp?.url || '',
      whatsappPhone: whatsapp?.phone || '',
      websiteUrl,
      links: [...linkMap.values()],
      profiles,
      supportedServices,
      provenance,
      limitations,
    },
  };
}
