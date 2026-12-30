import {
  enforceThemePaletteContrast,
  getContrastRatio,
  getRelativeLuminance,
  hexToRgb,
  mixHexColors,
  pickReadableTextColor,
  rgbToHex,
} from './minisite-types.ts';

/**
 * Pure, shared helpers for building minisites from Instagram/TikTok profiles.
 * Used by the panel (review screen) and re-validated on the server before
 * anything is persisted. Bios/captions are treated as data, never as
 * instructions, and every link is validated before it can enter a page.
 */

export type SocialPlatform = 'instagram' | 'tiktok';

export type SocialFieldSource = SocialPlatform | 'manual' | 'operator' | 'demo';

export interface FieldProvenance {
  source: SocialFieldSource;
  detail?: string;
}

export type SocialLinkKind = 'whatsapp' | 'website' | 'instagram' | 'tiktok' | 'other';

export interface SocialLink {
  url: string;
  label?: string;
  kind: SocialLinkKind;
}

export interface SocialPost {
  id?: string;
  caption: string;
  imageUrl: string;
  permalink: string;
  timestamp?: string;
  mediaType?: string;
}

export interface SocialProfileData {
  platform: SocialPlatform;
  username: string;
  profileUrl: string;
  displayName: string;
  bio: string;
  profileImageUrl: string;
  websiteUrl: string;
  whatsappUrl: string;
  whatsappPhone: string;
  links: SocialLink[];
  posts: SocialPost[];
  followersCount?: number | null;
  mediaCount?: number | null;
  isVerified?: boolean;
  /** How the data was obtained: official lookup by @, owner connection, manual or demo. */
  obtainedVia: 'business_discovery' | 'owner_connection' | 'manual' | 'demo';
  provenance: Record<string, FieldProvenance>;
  limitations: string[];
}

export interface ReviewedFeedImage {
  url: string;
  caption?: string;
  permalink?: string;
  platform?: SocialPlatform;
}

export interface ReviewedSocialProfileRef {
  platform: SocialPlatform;
  username: string;
  profileUrl: string;
  obtainedVia?: SocialProfileData['obtainedVia'];
}

/** Editable, merged data the operator reviewed before generating the draft. */
export interface ReviewedSocialData {
  brandName: string;
  category: string;
  bio: string;
  profileImageUrl: string;
  feedImages: ReviewedFeedImage[];
  whatsappUrl: string;
  whatsappPhone: string;
  websiteUrl: string;
  links: SocialLink[];
  profiles: ReviewedSocialProfileRef[];
  /** Services explicitly supported by bio/captions/operator input. Never invented. */
  supportedServices: Array<{ name: string; description: string }>;
  provenance: Record<string, FieldProvenance>;
  limitations: string[];
}

export interface SocialPalette {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  backgroundColor: string;
  surfaceColor: string;
  serviceCardBg: string;
  textColor: string;
  buttonTextColor: string;
}

export const SOCIAL_PLATFORM_LABEL: Record<SocialPlatform, string> = {
  instagram: 'Instagram',
  tiktok: 'TikTok',
};

export function socialProfileUrl(platform: SocialPlatform, username: string): string {
  const clean = username.replace(/^@/, '').trim().toLowerCase();
  return platform === 'instagram'
    ? `https://www.instagram.com/${clean}/`
    : `https://www.tiktok.com/@${clean}`;
}

const INSTAGRAM_RESERVED_PATHS = new Set([
  'p', 'reel', 'reels', 'tv', 'explore', 'accounts', 'direct', 'stories',
  'challenge', 'about', 'legal', 'privacy', 'terms', 'developer', 'press',
  'api', 'oauth', 'login', 'signup', 'directory', 'web', 'graphql',
]);

const TIKTOK_RESERVED_PATHS = new Set([
  'video', 'photo', 'tag', 'music', 'discover', 'search', 'upload', 'live',
  'following', 'foryou', 'login', 'signup', 'about', 'legal', 'privacy',
  'terms', 'business', 'creator', 'embed', 'share',
]);

function isValidUsername(platform: SocialPlatform, username: string): boolean {
  if (!username || username.startsWith('.') || username.endsWith('.') || username.includes('..')) {
    return false;
  }
  if (platform === 'instagram') return /^[a-z0-9._]{1,30}$/.test(username);
  return /^[a-z0-9._]{2,24}$/.test(username);
}

export type ParseSocialInputResult =
  | { ok: true; platform: SocialPlatform; username: string; profileUrl: string }
  | { ok: false; code: string; error: string };

/**
 * Parses an @handle or a profile URL. A bare @ uses the selected platform;
 * a URL always wins over the selector. Post/reel/video URLs are rejected.
 */
export function parseSocialProfileInput(
  rawInput: string,
  selectedPlatform: SocialPlatform
): ParseSocialInputResult {
  const input = String(rawInput || '').trim();
  if (!input) {
    return { ok: false, code: 'EMPTY_INPUT', error: 'Informe o @usuário ou a URL do perfil.' };
  }
  if (/\s/.test(input)) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      error: 'Informe apenas o @usuário ou a URL do perfil, sem espaços.',
    };
  }

  const looksLikeUrl =
    /^https?:\/\//i.test(input) ||
    /^(www\.|m\.)?(instagram\.com|tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com)\//i.test(input);

  if (!looksLikeUrl) {
    const username = input.replace(/^@/, '').toLowerCase();
    if (!isValidUsername(selectedPlatform, username)) {
      return {
        ok: false,
        code: 'INVALID_USERNAME',
        error: `O @ informado não parece um usuário válido de ${SOCIAL_PLATFORM_LABEL[selectedPlatform]}.`,
      };
    }
    return {
      ok: true,
      platform: selectedPlatform,
      username,
      profileUrl: socialProfileUrl(selectedPlatform, username),
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
  } catch {
    return { ok: false, code: 'INVALID_URL', error: 'A URL do perfil não é válida.' };
  }

  const host = parsed.hostname.toLowerCase();
  const segments = parsed.pathname.split('/').filter(Boolean).map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  });

  if (host === 'instagram.com' || host === 'www.instagram.com') {
    const first = (segments[0] || '').toLowerCase();
    if (!first || INSTAGRAM_RESERVED_PATHS.has(first)) {
      return {
        ok: false,
        code: 'NOT_A_PROFILE_URL',
        error:
          'Esse link parece ser de uma publicação, reel ou página do Instagram, não de um perfil. Informe o @usuário ou a URL do perfil (instagram.com/usuario).',
      };
    }
    if (segments.length > 1) {
      return {
        ok: false,
        code: 'NOT_A_PROFILE_URL',
        error:
          'Informe a URL principal do perfil (instagram.com/usuario), sem o caminho da publicação.',
      };
    }
    if (!isValidUsername('instagram', first)) {
      return { ok: false, code: 'INVALID_USERNAME', error: 'Usuário do Instagram inválido na URL.' };
    }
    return {
      ok: true,
      platform: 'instagram',
      username: first,
      profileUrl: socialProfileUrl('instagram', first),
    };
  }

  if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com') {
    return {
      ok: false,
      code: 'SHORT_LINK_UNSUPPORTED',
      error:
        'Links curtos do TikTok (vm.tiktok.com) apontam para vídeos e não identificam o perfil. Informe o @usuário ou a URL do perfil (tiktok.com/@usuario).',
    };
  }

  if (host === 'tiktok.com' || host === 'www.tiktok.com' || host === 'm.tiktok.com') {
    const first = segments[0] || '';
    if (!first.startsWith('@')) {
      return {
        ok: false,
        code: 'NOT_A_PROFILE_URL',
        error:
          'Esse link parece ser de um vídeo ou página do TikTok, não de um perfil. Informe o @usuário ou a URL do perfil (tiktok.com/@usuario).',
      };
    }
    if (segments.length > 1) {
      return {
        ok: false,
        code: 'NOT_A_PROFILE_URL',
        error: 'Informe a URL principal do perfil (tiktok.com/@usuario), sem o caminho do vídeo.',
      };
    }
    const username = first.slice(1).toLowerCase();
    if (TIKTOK_RESERVED_PATHS.has(username) || !isValidUsername('tiktok', username)) {
      return { ok: false, code: 'INVALID_USERNAME', error: 'Usuário do TikTok inválido na URL.' };
    }
    return {
      ok: true,
      platform: 'tiktok',
      username,
      profileUrl: socialProfileUrl('tiktok', username),
    };
  }

  return {
    ok: false,
    code: 'UNSUPPORTED_HOST',
    error: 'A URL precisa ser de um perfil do Instagram (instagram.com) ou do TikTok (tiktok.com).',
  };
}

// ---- WhatsApp validation (exact bio URL is preserved) ----

export interface ValidatedWhatsapp {
  /** Exact validated URL (bio destination preserved, including ?text=). */
  url: string;
  phone: string;
  preserved: boolean;
}

function isPlausiblePhoneDigits(digits: string): boolean {
  if (!/^\d{10,15}$/.test(digits)) return false;
  if (digits.startsWith('55')) {
    // BR: 55 + DDD (2) + 8/9 digits
    if (digits.length !== 12 && digits.length !== 13) return false;
    const ddd = Number(digits.slice(2, 4));
    return ddd >= 11 && ddd <= 99;
  }
  return true;
}

/** Validates a wa.me / api.whatsapp.com URL, preserving it exactly as provided. */
export function validateWhatsappUrl(raw: string): ValidatedWhatsapp | null {
  const input = String(raw || '').trim();
  if (!input) return null;
  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  const host = parsed.hostname.toLowerCase();

  if (host === 'wa.me' || host === 'www.wa.me') {
    const digits = parsed.pathname.replace(/\D/g, '');
    if (!isPlausiblePhoneDigits(digits)) return null;
    // Reject paths that are not exactly /<digits>
    if (!/^\/\d+\/?$/.test(parsed.pathname)) return null;
    return { url: input, phone: digits, preserved: true };
  }

  if (host === 'api.whatsapp.com') {
    if (parsed.pathname !== '/send' && parsed.pathname !== '/send/') return null;
    const digits = (parsed.searchParams.get('phone') || '').replace(/\D/g, '');
    if (!isPlausiblePhoneDigits(digits)) return null;
    return { url: input, phone: digits, preserved: true };
  }

  return null;
}

/** Normalizes a manually typed number. BR numbers with 10-11 digits gain the 55 prefix. */
export function normalizeWhatsappPhone(raw: string): string | null {
  let digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('0')) digits = digits.replace(/^0+/, '');
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  return isPlausiblePhoneDigits(digits) ? digits : null;
}

/** Accepts either a WhatsApp link (preserved) or a phone number (normalized). */
export function parseWhatsappInput(raw: string): ValidatedWhatsapp | null {
  const input = String(raw || '').trim();
  if (!input) return null;
  if (/whatsapp|wa\.me/i.test(input)) {
    const withScheme = /^https?:\/\//i.test(input) ? input : `https://${input}`;
    return validateWhatsappUrl(withScheme);
  }
  const phone = normalizeWhatsappPhone(input);
  if (!phone) return null;
  return { url: `https://wa.me/${phone}`, phone, preserved: false };
}

export function isWhatsappUrl(raw: string): boolean {
  return validateWhatsappUrl(raw) !== null;
}

// ---- Commercial link validation ----

function isPrivateOrLocalHost(host: string): boolean {
  const h = host.toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local')) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) {
    const [a, b] = h.split('.').map(Number);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 169 && b === 254) return true;
    return true; // raw IPs are not commercial links
  }
  if (h.includes(':')) return true; // IPv6 literal
  return false;
}

/**
 * Validates a commercial link for the minisite: https only, real hostname,
 * no credentials, no javascript:/data: or local/private destinations.
 * Returns the exact (trimmed) URL when valid.
 */
export function validateCommercialLink(raw: string): string | null {
  const input = String(raw || '').trim();
  if (!input) return null;
  if (/^(javascript|data|vbscript|file|blob):/i.test(input)) return null;
  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  const host = parsed.hostname.toLowerCase();
  if (!host.includes('.') || isPrivateOrLocalHost(host)) return null;
  return input;
}

export function classifyLink(url: string): SocialLinkKind {
  if (isWhatsappUrl(url)) return 'whatsapp';
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host === 'instagram.com' || host === 'www.instagram.com') return 'instagram';
    if (host === 'tiktok.com' || host === 'www.tiktok.com' || host === 'm.tiktok.com') {
      return 'tiktok';
    }
  } catch {
    return 'other';
  }
  return 'website';
}

export function linkLabelFor(url: string): string {
  const kind = classifyLink(url);
  if (kind === 'whatsapp') return 'Falar pelo WhatsApp';
  if (kind === 'instagram') return 'Instagram';
  if (kind === 'tiktok') return 'TikTok';
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'Acessar link';
  }
}

/** Extracts validated links mentioned in a bio/caption. Invalid ones are dropped. */
export function extractLinksFromText(text: string): SocialLink[] {
  const source = String(text || '');
  const found = new Set<string>();
  const links: SocialLink[] = [];

  const push = (candidate: string) => {
    const clean = candidate.replace(/[)\].,;:!?'"”’]+$/g, '');
    const whatsapp = validateWhatsappUrl(clean);
    const valid = whatsapp ? whatsapp.url : validateCommercialLink(clean);
    if (!valid || found.has(valid)) return;
    found.add(valid);
    links.push({ url: valid, kind: classifyLink(valid), label: linkLabelFor(valid) });
  };

  for (const match of source.matchAll(/https?:\/\/[^\s<>"']+/gi)) push(match[0]);
  for (const match of source.matchAll(/(?:^|\s)((?:wa\.me|api\.whatsapp\.com)\/[^\s<>"']+)/gi)) {
    push(`https://${match[1]}`);
  }
  return links;
}

// ---- Social image hosts (SSRF allowlist for proxy/download) ----

const SOCIAL_IMAGE_HOST_SUFFIXES = [
  'cdninstagram.com',
  'fbcdn.net',
  'tiktokcdn.com',
  'tiktokcdn-us.com',
  'tiktokcdn-eu.com',
];

export function isAllowedSocialImageHost(hostname: string): boolean {
  const host = String(hostname || '').toLowerCase();
  return SOCIAL_IMAGE_HOST_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`)
  );
}

export function isAllowedSocialImageUrl(raw: string): boolean {
  try {
    const parsed = new URL(String(raw || '').trim());
    return parsed.protocol === 'https:' && isAllowedSocialImageHost(parsed.hostname);
  } catch {
    return false;
  }
}

/** Images that may enter a social minisite: uploads, repo demo assets, or allowlisted CDNs. */
export function isSafeMinisiteImageUrl(raw: string): boolean {
  const input = String(raw || '').trim();
  if (!input) return false;
  if (input.startsWith('/uploads/')) return /^\/uploads\/[A-Za-z0-9._-]+$/.test(input);
  if (input.startsWith('/src/assets/') || input.startsWith('/assets/')) {
    return !input.includes('..') && /\.(jpe?g|png|webp)$/i.test(input);
  }
  return isAllowedSocialImageUrl(input);
}

// ---- Palette suggestion from dominant colors ----

export interface WeightedColor {
  hex: string;
  weight: number;
}

function colorDistance(a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }) {
  return Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2);
}

function saturationOf(rgb: { r: number; g: number; b: number }): number {
  const max = Math.max(rgb.r, rgb.g, rgb.b);
  const min = Math.min(rgb.r, rgb.g, rgb.b);
  if (max === 0) return 0;
  return (max - min) / max;
}

export const DEFAULT_SOCIAL_PALETTE: SocialPalette = enforceThemePaletteContrast({
  primaryColor: '#1677F2',
  secondaryColor: '#10253D',
  accentColor: '#38BDF8',
  backgroundColor: '#F8FAFC',
  surfaceColor: '#FFFFFF',
  textColor: '#10253D',
  buttonTextColor: '#FFFFFF',
});

/**
 * Suggests an editable palette from dominant colors sampled from the profile
 * photo / feed images. Recurring saturated colors win (brand identity);
 * near-white/near-black are treated as neutrals. Contrast is enforced.
 */
export function suggestPaletteFromColors(colors: WeightedColor[]): SocialPalette {
  const usable = (colors || [])
    .map((c) => ({ hex: String(c.hex || '').toUpperCase(), weight: Number(c.weight) || 0, rgb: hexToRgb(c.hex) }))
    .filter((c) => c.rgb && c.weight > 0) as Array<{
    hex: string;
    weight: number;
    rgb: { r: number; g: number; b: number };
  }>;
  if (usable.length === 0) return { ...DEFAULT_SOCIAL_PALETTE };

  // Cluster similar colors, accumulating weight.
  const clusters: Array<{ hex: string; weight: number; rgb: { r: number; g: number; b: number } }> = [];
  for (const color of usable.sort((a, b) => b.weight - a.weight)) {
    const existing = clusters.find((c) => colorDistance(c.rgb, color.rgb) < 42);
    if (existing) {
      existing.weight += color.weight;
    } else {
      clusters.push({ ...color });
    }
  }

  const brandCandidates = clusters
    .map((c) => {
      const lum = getRelativeLuminance(c.hex);
      const sat = saturationOf(c.rgb);
      const score = c.weight * (0.35 + sat) * (lum > 0.92 || lum < 0.015 ? 0.15 : 1);
      return { ...c, sat, lum, score };
    })
    .sort((a, b) => b.score - a.score);

  const primary = brandCandidates[0];
  const distinct = (exclude: typeof brandCandidates) =>
    brandCandidates.find(
      (c) => !exclude.some((e) => e.hex === c.hex) && colorDistance(c.rgb, primary.rgb) > 70
    );

  const secondary = distinct([primary]) || {
    hex: mixHexColors(primary.hex, '#10253D', 0.45),
    rgb: hexToRgb(mixHexColors(primary.hex, '#10253D', 0.45))!,
  };
  const accent = distinct([primary, secondary as (typeof brandCandidates)[number]]) || {
    hex: mixHexColors(primary.hex, '#FFFFFF', 0.35),
    rgb: hexToRgb(mixHexColors(primary.hex, '#FFFFFF', 0.35))!,
  };

  const backgroundColor = mixHexColors(primary.hex, '#FFFFFF', 0.93);
  const textColor = mixHexColors(primary.hex, '#0F172A', 0.82);

  return enforceThemePaletteContrast({
    primaryColor: primary.hex,
    secondaryColor: secondary.hex,
    accentColor: accent.hex,
    backgroundColor,
    surfaceColor: '#FFFFFF',
    textColor,
    buttonTextColor: pickReadableTextColor(primary.hex),
  });
}

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

/** Validates/ completes an operator-edited palette, enforcing readable contrast. */
export function sanitizeSocialPalette(
  raw: Partial<SocialPalette> | null | undefined
): SocialPalette {
  const base = DEFAULT_SOCIAL_PALETTE;
  const pick = (value: unknown, fallback: string) =>
    isValidHexColor(value) ? (value as string).trim().toUpperCase() : fallback;
  return enforceThemePaletteContrast({
    primaryColor: pick(raw?.primaryColor, base.primaryColor),
    secondaryColor: pick(raw?.secondaryColor, base.secondaryColor),
    accentColor: pick(raw?.accentColor, base.accentColor),
    backgroundColor: pick(raw?.backgroundColor, base.backgroundColor),
    surfaceColor: pick(raw?.surfaceColor, base.surfaceColor),
    serviceCardBg: isValidHexColor(raw?.serviceCardBg) ? raw!.serviceCardBg : undefined,
    textColor: pick(raw?.textColor, base.textColor),
    buttonTextColor: pick(raw?.buttonTextColor, base.buttonTextColor),
  });
}

// ---- Bio helpers ----

export function summarizeBio(bio: string, maxLength = 180): string {
  const cleaned = String(bio || '')
    .replace(/https?:\/\/[^\s]+/gi, '')
    .replace(/(?:wa\.me|api\.whatsapp\.com)\/[^\s]+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLength) return cleaned;
  const cut = cleaned.slice(0, maxLength);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

// ---- Merging one or two profiles of the same brand ----

export interface OperatorOverrides {
  brandName?: string;
  category?: string;
  bio?: string;
  profileImageUrl?: string;
  whatsappInput?: string;
  websiteUrl?: string;
}

export type MergeSocialProfilesResult =
  | { ok: true; data: ReviewedSocialData }
  | { ok: false; code: string; error: string };

/**
 * Merges 1-2 profiles into reviewable data. Two profiles are only merged when
 * the operator explicitly confirms they belong to the same brand — equal @
 * handles never prove that. Operator corrections always win.
 */
export function mergeSocialProfiles(
  profiles: SocialProfileData[],
  options: { sameBrandConfirmed?: boolean; overrides?: OperatorOverrides } = {}
): MergeSocialProfilesResult {
  const list = (profiles || []).filter(Boolean).slice(0, 2);
  if (list.length === 0) {
    return { ok: false, code: 'NO_PROFILES', error: 'Nenhum perfil para importar.' };
  }
  if (list.length > 1 && !options.sameBrandConfirmed) {
    return {
      ok: false,
      code: 'SAME_BRAND_NOT_CONFIRMED',
      error:
        'Confirme que os dois perfis pertencem à mesma marca antes de mesclar. @ iguais em plataformas diferentes não provam que é a mesma empresa.',
    };
  }

  const overrides = options.overrides || {};
  const provenance: Record<string, FieldProvenance> = {};
  const limitations: string[] = [];
  for (const profile of list) limitations.push(...(profile.limitations || []));

  const firstWith = <T,>(pick: (p: SocialProfileData) => T | '' | null | undefined) => {
    for (const profile of list) {
      const value = pick(profile);
      if (value) return { value: value as T, profile };
    }
    return null;
  };

  const displayNameHit = firstWith((p) => p.displayName.trim());
  const bioHit = [...list]
    .filter((p) => p.bio.trim())
    .sort((a, b) => b.bio.trim().length - a.bio.trim().length)[0];
  const imageHit = firstWith((p) => p.profileImageUrl.trim());
  const websiteHit = firstWith((p) => validateCommercialLink(p.websiteUrl) || '');
  const whatsappHit = firstWith((p) => {
    const validated = validateWhatsappUrl(p.whatsappUrl);
    return validated ? validated.url : '';
  });

  let brandName = displayNameHit?.value || '';
  if (brandName) {
    provenance.brandName = {
      source: displayNameHit!.profile.platform,
      detail: `Nome exibido em @${displayNameHit!.profile.username}`,
    };
  } else if (list[0].username) {
    brandName = `@${list[0].username}`;
    provenance.brandName = {
      source: list[0].platform,
      detail: 'Nome exibido indisponível; usado o @ — confirme o nome da marca.',
    };
  }

  let bio = bioHit?.bio.trim() || '';
  if (bioHit) {
    provenance.bio = { source: bioHit.platform, detail: `Bio de @${bioHit.username}` };
  }

  let profileImageUrl = imageHit?.value || '';
  if (imageHit) {
    provenance.profileImageUrl = {
      source: imageHit.profile.platform,
      detail: `Foto de perfil de @${imageHit.profile.username}`,
    };
  }

  let websiteUrl = websiteHit?.value || '';
  // A WhatsApp link in the website field is the contact, not a website.
  if (websiteUrl && isWhatsappUrl(websiteUrl)) websiteUrl = '';
  if (websiteUrl && websiteHit) {
    provenance.websiteUrl = { source: websiteHit.profile.platform, detail: 'Link da bio' };
  }

  let whatsapp: ValidatedWhatsapp | null = whatsappHit
    ? validateWhatsappUrl(whatsappHit.value)
    : null;
  if (whatsapp && whatsappHit) {
    provenance.whatsapp = {
      source: whatsappHit.profile.platform,
      detail: 'Link de WhatsApp da bio (destino preservado)',
    };
  }

  // Links: union, validated, deduped. WhatsApp/website already promoted above.
  const linkMap = new Map<string, SocialLink>();
  for (const profile of list) {
    for (const link of profile.links || []) {
      const valid = validateWhatsappUrl(link.url)?.url || validateCommercialLink(link.url);
      if (!valid || linkMap.has(valid)) continue;
      linkMap.set(valid, { url: valid, kind: classifyLink(valid), label: link.label || linkLabelFor(valid) });
    }
    for (const extracted of extractLinksFromText(profile.bio)) {
      if (!linkMap.has(extracted.url)) linkMap.set(extracted.url, extracted);
    }
  }
  if (!whatsapp) {
    const fromLinks = [...linkMap.values()].find((l) => l.kind === 'whatsapp');
    if (fromLinks) {
      whatsapp = validateWhatsappUrl(fromLinks.url);
      if (whatsapp) {
        provenance.whatsapp = { source: list[0].platform, detail: 'Link de WhatsApp encontrado na bio' };
      }
    }
  }
  if (!websiteUrl) {
    const fromLinks = [...linkMap.values()].find((l) => l.kind === 'website');
    if (fromLinks) websiteUrl = fromLinks.url;
  }
  const links = [...linkMap.values()].filter(
    (l) => l.url !== whatsapp?.url && l.url !== websiteUrl && l.kind !== 'whatsapp'
  );

  const feedImages: ReviewedFeedImage[] = [];
  const seenImages = new Set<string>();
  for (const profile of list) {
    for (const post of profile.posts || []) {
      if (!post.imageUrl || seenImages.has(post.imageUrl)) continue;
      seenImages.add(post.imageUrl);
      feedImages.push({
        url: post.imageUrl,
        caption: summarizeBio(post.caption || '', 140),
        permalink: post.permalink || '',
        platform: profile.platform,
      });
      if (feedImages.length >= 6) break;
    }
    if (feedImages.length >= 6) break;
  }
  if (feedImages.length > 0) {
    provenance.feedImages = {
      source: list[0].platform,
      detail: `${feedImages.length} imagem(ns) de publicações recentes`,
    };
  }

  // Operator corrections have priority over anything imported.
  let category = '';
  if (overrides.brandName?.trim()) {
    brandName = overrides.brandName.trim();
    provenance.brandName = { source: 'operator', detail: 'Corrigido pelo operador' };
  }
  if (overrides.category?.trim()) {
    category = overrides.category.trim();
    provenance.category = { source: 'operator', detail: 'Informado pelo operador' };
  }
  if (overrides.bio?.trim()) {
    bio = overrides.bio.trim();
    provenance.bio = { source: 'operator', detail: 'Corrigido pelo operador' };
  }
  if (overrides.profileImageUrl?.trim()) {
    profileImageUrl = overrides.profileImageUrl.trim();
    provenance.profileImageUrl = { source: 'operator', detail: 'Imagem enviada pelo operador' };
  }
  if (overrides.whatsappInput?.trim()) {
    const parsed = parseWhatsappInput(overrides.whatsappInput);
    if (parsed) {
      whatsapp = parsed;
      provenance.whatsapp = { source: 'operator', detail: 'Informado pelo operador' };
    }
  }
  if (overrides.websiteUrl?.trim()) {
    const valid = validateCommercialLink(overrides.websiteUrl);
    if (valid && !isWhatsappUrl(valid)) {
      websiteUrl = valid;
      provenance.websiteUrl = { source: 'operator', detail: 'Informado pelo operador' };
    }
  }

  return {
    ok: true,
    data: {
      brandName,
      category,
      bio,
      profileImageUrl,
      feedImages,
      whatsappUrl: whatsapp?.url || '',
      whatsappPhone: whatsapp?.phone || '',
      websiteUrl,
      links,
      profiles: list.map((p) => ({
        platform: p.platform,
        username: p.username,
        profileUrl: p.profileUrl,
        obtainedVia: p.obtainedVia,
      })),
      supportedServices: [],
      provenance,
      limitations: [...new Set(limitations)],
    },
  };
}

// ---- Sufficiency / review checklist ----

export interface SocialFieldCheck {
  field: string;
  label: string;
  source?: SocialFieldSource;
  detail?: string;
}

export interface SocialDataAssessment {
  /** Enough data to offer one-click draft generation. */
  sufficient: boolean;
  importedFields: SocialFieldCheck[];
  needsConfirmation: SocialFieldCheck[];
}

const FIELD_LABELS: Record<string, string> = {
  brandName: 'Nome da marca',
  category: 'Segmento',
  bio: 'Bio / descrição',
  profileImageUrl: 'Foto de perfil',
  feedImages: 'Imagens do feed',
  whatsapp: 'WhatsApp',
  websiteUrl: 'Site / link comercial',
  profiles: 'Perfil de origem',
};

export function assessSocialData(data: ReviewedSocialData): SocialDataAssessment {
  const importedFields: SocialFieldCheck[] = [];
  const needsConfirmation: SocialFieldCheck[] = [];
  const prov = data.provenance || {};

  const mark = (field: string, present: boolean, missingDetail: string) => {
    if (present) {
      importedFields.push({
        field,
        label: FIELD_LABELS[field] || field,
        source: prov[field]?.source,
        detail: prov[field]?.detail,
      });
    } else {
      needsConfirmation.push({ field, label: FIELD_LABELS[field] || field, detail: missingDetail });
    }
  };

  const brandIsHandle = data.brandName.trim().startsWith('@');
  mark('brandName', Boolean(data.brandName.trim()) && !brandIsHandle, 'Confirme o nome da marca.');
  mark('bio', Boolean(data.bio.trim()), 'Sem bio importada; escreva uma descrição curta.');
  mark(
    'profileImageUrl',
    Boolean(data.profileImageUrl.trim()),
    'Sem foto de perfil; envie uma imagem ou o logotipo.'
  );
  mark('feedImages', data.feedImages.length > 0, 'Nenhuma imagem do feed importada.');
  mark('whatsapp', Boolean(data.whatsappUrl), 'Nenhum WhatsApp validado encontrado.');
  mark('websiteUrl', Boolean(data.websiteUrl), 'Nenhum site/link comercial além do perfil.');
  if (!data.category.trim()) {
    needsConfirmation.push({
      field: 'category',
      label: FIELD_LABELS.category,
      detail: 'Segmento não identificado automaticamente.',
    });
  }
  needsConfirmation.push({
    field: 'servicos',
    label: 'Produtos / serviços, preços, horários e localização',
    detail: 'Só entram no minisite se estiverem sustentados pela bio/legendas ou forem informados por você.',
  });

  const sufficient = Boolean(
    data.brandName.trim() &&
      (data.bio.trim() || data.profileImageUrl.trim() || data.feedImages.length > 0) &&
      (data.whatsappUrl || data.websiteUrl || data.profiles.length > 0)
  );

  return { sufficient, importedFields, needsConfirmation };
}

/** True when WhatsApp is the only validated direct contact (no website/other links). */
export function isWhatsappOnlyContact(data: ReviewedSocialData): boolean {
  return Boolean(
    data.whatsappUrl && !data.websiteUrl && data.links.filter((l) => l.kind === 'website').length === 0
  );
}

// ---- Demo fixture (fictional, no credentials needed) ----

export const DEMO_SOCIAL_PROFILE: SocialProfileData = {
  platform: 'instagram',
  username: 'barbearia.aurora.demo',
  profileUrl: 'https://www.instagram.com/barbearia.aurora.demo/',
  displayName: 'Barbearia Aurora (demonstração)',
  bio: 'Corte e barba com hora marcada no Centro. Agende pelo WhatsApp: https://wa.me/5511999999999?text=Ol%C3%A1!%20Quero%20agendar%20um%20hor%C3%A1rio.',
  profileImageUrl: '/src/assets/images/demo_barbershop_1795022011506.jpg',
  websiteUrl: '',
  whatsappUrl: 'https://wa.me/5511999999999?text=Ol%C3%A1!%20Quero%20agendar%20um%20hor%C3%A1rio.',
  whatsappPhone: '5511999999999',
  links: [
    {
      url: 'https://wa.me/5511999999999?text=Ol%C3%A1!%20Quero%20agendar%20um%20hor%C3%A1rio.',
      kind: 'whatsapp',
      label: 'Falar pelo WhatsApp',
    },
  ],
  posts: [
    {
      caption: 'Corte degradê e barba desenhada, com acabamento na navalha.',
      imageUrl: '/src/assets/images/demo_barbershop_1795022011506.jpg',
      permalink: 'https://www.instagram.com/barbearia.aurora.demo/',
      mediaType: 'IMAGE',
    },
  ],
  followersCount: null,
  mediaCount: null,
  obtainedVia: 'demo',
  provenance: {
    brandName: { source: 'demo', detail: 'Marca fictícia de demonstração' },
    bio: { source: 'demo', detail: 'Bio fictícia com WhatsApp como único contato' },
    profileImageUrl: { source: 'demo', detail: 'Imagem local do repositório' },
    whatsapp: { source: 'demo', detail: 'WhatsApp fictício da bio (destino preservado)' },
  },
  limitations: [
    'Perfil fictício de demonstração: nenhum dado real foi importado e o WhatsApp é ilustrativo.',
  ],
};

export function buildDemoReviewedSocialData(): ReviewedSocialData {
  const merged = mergeSocialProfiles([DEMO_SOCIAL_PROFILE]);
  if (!merged.ok) throw new Error(merged.error);
  return {
    ...merged.data,
    category: 'Barbearia',
    supportedServices: [
      { name: 'Corte degradê', description: 'Corte degradê com acabamento na navalha.' },
      { name: 'Barba desenhada', description: 'Barba desenhada com hora marcada.' },
    ],
    provenance: {
      ...merged.data.provenance,
      category: { source: 'demo', detail: 'Segmento da demonstração' },
    },
  };
}

export { getContrastRatio, rgbToHex };
