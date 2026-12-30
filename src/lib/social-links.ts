// Detecção de redes sociais do negócio a partir de fontes públicas:
// site oficial, link da bio (linktree etc.) e textos públicos (bio/legenda).
// Só extraímos URLs que a própria empresa publica — sem scraping de perfil
// de terceiro nem acesso a dados não públicos.

export type SocialPlatform =
  | 'instagram'
  | 'tiktok'
  | 'youtube'
  | 'facebook'
  | 'linkedin'
  | 'threads'
  | 'x'
  | 'pinterest'
  | 'spotify'
  | 'kwai';

export interface DetectedSocialLink {
  platform: SocialPlatform;
  url: string;
  handle: string;
  /** De onde veio: site, bio, texto público ou manual. */
  source?: string;
}

export const SOCIAL_PLATFORM_LABELS: Record<SocialPlatform, string> = {
  instagram: 'Instagram',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  facebook: 'Facebook',
  linkedin: 'LinkedIn',
  threads: 'Threads',
  x: 'X',
  pinterest: 'Pinterest',
  spotify: 'Spotify',
  kwai: 'Kwai',
};

const HOST_PATTERNS: Array<{ platform: SocialPlatform; pattern: RegExp }> = [
  { platform: 'instagram', pattern: /(?:^|\.)instagram\.com$/i },
  { platform: 'tiktok', pattern: /(?:^|\.)tiktok\.com$/i },
  { platform: 'youtube', pattern: /(?:^|\.)(youtube\.com|youtu\.be)$/i },
  { platform: 'facebook', pattern: /(?:^|\.)(facebook\.com|fb\.com|fb\.watch)$/i },
  { platform: 'linkedin', pattern: /(?:^|\.)linkedin\.com$/i },
  { platform: 'threads', pattern: /(?:^|\.)threads\.(net|com)$/i },
  { platform: 'x', pattern: /(?:^|\.)(twitter\.com|x\.com)$/i },
  { platform: 'pinterest', pattern: /(?:^|\.)pinterest\.[a-z.]+$/i },
  { platform: 'spotify', pattern: /(?:^|\.)open\.spotify\.com$/i },
  { platform: 'kwai', pattern: /(?:^|\.)kwai\.com$/i },
];

// Caminhos que não são perfil (post, login, compartilhamento…).
const NON_PROFILE_PATH =
  /^\/(p|reel|reels|tv|stories|explore|accounts|login|sharer|share|watch|shorts|video|photo|groups|events|marketplace|search|hashtag|tag|intent|home|privacy|terms|help|about)(\/|$)/i;

export function classifySocialUrl(raw: string): DetectedSocialLink | null {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\./i, '').toLowerCase();
  const match = HOST_PATTERNS.find((h) => h.pattern.test(host));
  if (!match) return null;
  const path = url.pathname.replace(/\/+$/, '');
  if (!path || path === '/' || NON_PROFILE_PATH.test(path)) return null;
  const segments = path.split('/').filter(Boolean);
  let handle = segments[segments.length - 1] || '';
  if (match.platform === 'youtube' && segments[0] === 'channel') handle = segments[1] || handle;
  handle = decodeURIComponent(handle).replace(/^@/, '');
  if (!handle || handle.length < 2) return null;
  return {
    platform: match.platform,
    url: `https://${host}${path}`,
    handle: `@${handle}`,
  };
}

/** Extrai links de redes de um texto/HTML público (bio, site, link da bio). */
export function extractSocialLinks(text: string, source = 'publico'): DetectedSocialLink[] {
  const found = new Map<SocialPlatform, DetectedSocialLink>();
  const candidates = String(text || '').match(
    /(?:https?:\/\/)?(?:www\.)?(?:instagram\.com|tiktok\.com|youtube\.com|youtu\.be|facebook\.com|fb\.com|linkedin\.com|threads\.(?:net|com)|twitter\.com|x\.com|pinterest\.[a-z.]+|open\.spotify\.com|kwai\.com)\/[^\s"'<>)\\]+/gi
  ) || [];
  for (const candidate of candidates) {
    const link = classifySocialUrl(candidate.replace(/[.,;]+$/, ''));
    if (link && !found.has(link.platform)) found.set(link.platform, { ...link, source });
  }
  return [...found.values()];
}

export function mergeSocialLinks(
  existing: DetectedSocialLink[] | undefined,
  detected: DetectedSocialLink[]
): DetectedSocialLink[] {
  const byPlatform = new Map<SocialPlatform, DetectedSocialLink>();
  for (const link of detected) byPlatform.set(link.platform, link);
  // Manual/existente vence detecção automática da mesma rede.
  for (const link of existing || []) {
    if (link?.platform && link?.url) byPlatform.set(link.platform, link);
  }
  return [...byPlatform.values()];
}

/** URLs candidatas a analisar: site oficial e link da bio. */
export function candidateUrlsForDetection(params: {
  website?: string | null;
  bioLink?: string | null;
  extraText?: string | null;
}): string[] {
  const urls: string[] = [];
  for (const raw of [params.website, params.bioLink]) {
    const value = String(raw || '').trim();
    if (!value) continue;
    try {
      const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
      if (['http:', 'https:'].includes(url.protocol)) urls.push(url.toString());
    } catch {
      /* ignora */
    }
  }
  const fromText = String(params.extraText || '').match(/https?:\/\/[^\s"'<>)]+/gi) || [];
  for (const u of fromText.slice(0, 5)) if (!urls.includes(u)) urls.push(u);
  return urls.slice(0, 6);
}
