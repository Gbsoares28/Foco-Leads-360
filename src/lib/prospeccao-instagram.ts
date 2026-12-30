import {
  analyzeGoogleHealth,
  type GoogleHealthInput,
  type GoogleHealthReport,
} from './google-health.ts';
import { isWhatsappUrl, type SocialLink } from './social-profile.ts';

/**
 * Pure helpers for Instagram prospecting.
 *
 * Honest discovery model: Meta's official API has no search of accounts by
 * niche/neighborhood/keyword — Business Discovery only reads an exact @ of a
 * Business/Creator account. So discovery starts from Google Places
 * (niche + neighborhood + city), the @ is resolved from legitimate public
 * sources (the Places website field when it is an Instagram URL, or an
 * Instagram link published on the business's own public website, or handles
 * pasted by the operator), and only then is the profile read via the
 * official Business Discovery lookup. No Instagram scraping.
 */

export type BioLinkCategory =
  | 'sem_link'
  | 'somente_whatsapp'
  | 'encurtador'
  | 'site_proprio'
  | 'nao_analisado';

export const BIO_LINK_CATEGORY_LABEL: Record<BioLinkCategory, string> = {
  sem_link: 'Sem link na bio',
  somente_whatsapp: 'Só WhatsApp na bio',
  encurtador: 'Encurtador/agregador simples',
  site_proprio: 'Com site próprio',
  nao_analisado: 'Perfil não analisado',
};

const SHORTENER_HOSTS = new Set([
  'bit.ly', 'linktr.ee', 'beacons.ai', 'linkin.bio', 'wa.link', 'linktree.com',
  'lnk.bio', 'bio.link', 'taplink.cc', 'campsite.bio', 'msha.ke', 'milkshake.app',
  'hoo.be', 'solo.to', 'allmylinks.com', 'carrd.co', 'tinyurl.com', 'cutt.ly',
  'rebrand.ly', 'shorturl.at', 'linkbio.co', 'many.link', 'flow.page', 'stan.store',
  'go.hotmart.com', 'pag.ae', 'mpago.la', 'nubank.com.br',
]);

export function isShortenerOrAggregatorUrl(raw: string): boolean {
  try {
    const host = new URL(raw).hostname.toLowerCase().replace(/^www\./, '');
    return SHORTENER_HOSTS.has(host);
  } catch {
    return false;
  }
}

export interface BioLinkClassification {
  category: BioLinkCategory;
  label: string;
  detail: string;
  /** The single bio destination, when there is one. */
  url: string;
}

export function classifyBioLink(params: {
  websiteUrl?: string;
  whatsappUrl?: string;
  links?: SocialLink[];
}): BioLinkClassification {
  const website = (params.websiteUrl || '').trim();
  const whatsapp = (params.whatsappUrl || '').trim();
  const links = params.links || [];

  if (website) {
    if (isWhatsappUrl(website)) {
      return {
        category: 'somente_whatsapp',
        label: BIO_LINK_CATEGORY_LABEL.somente_whatsapp,
        detail: 'O único link da bio leva direto ao WhatsApp — sem página de apresentação.',
        url: website,
      };
    }
    if (isShortenerOrAggregatorUrl(website)) {
      return {
        category: 'encurtador',
        label: BIO_LINK_CATEGORY_LABEL.encurtador,
        detail: 'A bio usa um encurtador/agregador simples em vez de uma página própria da marca.',
        url: website,
      };
    }
    return {
      category: 'site_proprio',
      label: BIO_LINK_CATEGORY_LABEL.site_proprio,
      detail: 'A bio já aponta para um site próprio.',
      url: website,
    };
  }

  const nonWhatsapp = links.find((l) => l.kind !== 'whatsapp' && l.kind !== 'instagram');
  if (nonWhatsapp) {
    return classifyBioLink({ websiteUrl: nonWhatsapp.url });
  }
  if (whatsapp || links.some((l) => l.kind === 'whatsapp')) {
    return {
      category: 'somente_whatsapp',
      label: BIO_LINK_CATEGORY_LABEL.somente_whatsapp,
      detail: 'O único link da bio leva direto ao WhatsApp — sem página de apresentação.',
      url: whatsapp,
    };
  }
  return {
    category: 'sem_link',
    label: BIO_LINK_CATEGORY_LABEL.sem_link,
    detail: 'Nenhum link na bio: quem chega pelo Instagram não tem para onde clicar.',
    url: '',
  };
}

/**
 * Opportunity score (0-100) for offering the minisite as the bio link.
 * Higher = weaker current bio link + stronger profile to convert.
 */
export function minisiteOpportunityScore(params: {
  category: BioLinkCategory;
  followersCount?: number | null;
  mediaCount?: number | null;
  hasWhatsapp: boolean;
  googleScore?: number | null;
}): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  let score =
    params.category === 'sem_link' ? 55 :
    params.category === 'somente_whatsapp' ? 48 :
    params.category === 'encurtador' ? 42 :
    params.category === 'nao_analisado' ? 20 : 8;
  if (params.category === 'sem_link') reasons.push('Sem link na bio');
  if (params.category === 'somente_whatsapp') reasons.push('Bio só com WhatsApp, sem página da marca');
  if (params.category === 'encurtador') reasons.push('Bio com encurtador/agregador simples');
  if (params.category === 'site_proprio') reasons.push('Já tem site próprio na bio');

  const followers = params.followersCount ?? null;
  if (followers !== null && followers >= 1000) {
    score += 15;
    reasons.push(`${followers.toLocaleString('pt-BR')} seguidores`);
  } else if (followers !== null && followers >= 300) {
    score += 9;
    reasons.push(`${followers.toLocaleString('pt-BR')} seguidores`);
  } else if (followers !== null && followers > 0) {
    score += 4;
  }
  if ((params.mediaCount ?? 0) >= 30) {
    score += 8;
    reasons.push('Perfil ativo, com conteúdo para o minisite');
  } else if ((params.mediaCount ?? 0) > 0) {
    score += 4;
  }
  if (params.hasWhatsapp) {
    score += 7;
    reasons.push('WhatsApp identificado para contato');
  }
  if (typeof params.googleScore === 'number' && params.googleScore < 60) {
    score += 10;
    reasons.push(`Ficha do Google fraca (${params.googleScore}/100)`);
  }
  return { score: Math.min(100, score), reasons };
}

const INSTAGRAM_RESERVED = new Set([
  'p', 'reel', 'reels', 'tv', 'explore', 'accounts', 'direct', 'stories',
  'challenge', 'about', 'legal', 'privacy', 'terms', 'developer', 'press',
  'api', 'oauth', 'login', 'signup', 'directory', 'web', 'graphql',
]);

function cleanHandle(raw: string): string | null {
  const handle = raw.replace(/^@/, '').trim().toLowerCase();
  if (!/^[a-z0-9._]{1,30}$/.test(handle)) return null;
  if (handle.startsWith('.') || handle.endsWith('.') || handle.includes('..')) return null;
  if (INSTAGRAM_RESERVED.has(handle)) return null;
  return handle;
}

/** Handle when a URL is an Instagram profile URL, else null. */
export function extractInstagramHandleFromUrl(raw: string): string | null {
  const value = String(raw || '').trim();
  if (!value) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    const host = url.hostname.toLowerCase();
    if (host !== 'instagram.com' && host !== 'www.instagram.com' && host !== 'm.instagram.com') {
      return null;
    }
    const segments = url.pathname.split('/').filter(Boolean);
    if (segments.length !== 1) return null;
    return cleanHandle(decodeURIComponent(segments[0]));
  } catch {
    return null;
  }
}

/**
 * Instagram profile handles linked from a business's own public page HTML.
 * Only profile links count (not posts/reels); order of appearance is kept.
 */
export function extractInstagramHandlesFromHtml(html: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const regex = /(?:https?:)?\/\/(?:www\.|m\.)?instagram\.com\/([a-zA-Z0-9._]{1,30})(?=[/?#"'\s<]|$)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const handle = cleanHandle(match[1]);
    if (handle && !seen.has(handle)) {
      seen.add(handle);
      found.push(handle);
    }
    if (found.length >= 10) break;
  }
  return found;
}

/** Operator-pasted handles: one per line/comma/space, @ optional. */
export function parseManualHandles(raw: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const token of String(raw || '').split(/[\s,;]+/)) {
    const fromUrl = extractInstagramHandleFromUrl(token);
    const handle = fromUrl || cleanHandle(token);
    if (handle && !seen.has(handle)) {
      seen.add(handle);
      out.push(handle);
    }
    if (out.length >= 20) break;
  }
  return out;
}

/** True for localhost / private / link-local hosts (SSRF guard, pure part). */
export function isPrivateHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
  if (host === '::1' || host.startsWith('fe80:') || host.startsWith('fc') && host.includes(':') || host.startsWith('fd') && host.includes(':')) return true;
  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

export function isPublicHttpUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    if (url.username || url.password) return false;
    return !isPrivateHostname(url.hostname);
  } catch {
    return false;
  }
}

// ---- Shared result shape (server -> panel) ----

export interface ProspectInstagramProfile {
  username: string;
  profileUrl: string;
  displayName: string;
  bio: string;
  profileImageUrl: string;
  followersCount: number | null;
  mediaCount: number | null;
  websiteUrl: string;
  whatsappUrl: string;
  whatsappPhone: string;
}

export interface ProspectInstagramResult {
  id: string;
  businessName: string;
  category: string;
  city: string;
  neighborhood: string;
  state: string;
  address: string;
  phone: string;
  whatsapp: string;
  website: string;
  googleMapsUrl: string;
  placeId: string;
  rating: number | null;
  userRatingCount: number | null;
  /** Where the @ came from; null when no @ could be resolved. */
  handleSource: 'google_website' | 'site_da_empresa' | 'manual' | 'demo' | null;
  handleSourceLabel: string;
  profile: ProspectInstagramProfile | null;
  /** Why the profile could not be analyzed (partial result, never fatal). */
  profileError: string;
  bioLink: BioLinkClassification;
  opportunityScore: number;
  opportunityReasons: string[];
  googleHealth: GoogleHealthReport | null;
  /** Raw place fields the panel needs to save the lead / create a minisite. */
  place: Record<string, unknown> | null;
}

export function handleSourceLabel(source: ProspectInstagramResult['handleSource']): string {
  switch (source) {
    case 'google_website': return '@ no campo de site da ficha do Google';
    case 'site_da_empresa': return '@ publicado no site da empresa';
    case 'manual': return '@ informado manualmente';
    case 'demo': return 'Demonstração (dados fictícios)';
    default: return 'Sem @ localizado nas fontes públicas';
  }
}

export function buildProspectResult(params: {
  id: string;
  businessName: string;
  category?: string;
  city?: string;
  neighborhood?: string;
  state?: string;
  address?: string;
  phone?: string;
  whatsapp?: string;
  website?: string;
  googleMapsUrl?: string;
  placeId?: string;
  rating?: number | null;
  userRatingCount?: number | null;
  handleSource: ProspectInstagramResult['handleSource'];
  profile: ProspectInstagramProfile | null;
  profileError?: string;
  googleHealthInput?: GoogleHealthInput | null;
  place?: Record<string, unknown> | null;
}): ProspectInstagramResult {
  const googleHealth = params.googleHealthInput
    ? analyzeGoogleHealth(params.googleHealthInput)
    : null;
  const bioLink = params.profile
    ? classifyBioLink({
        websiteUrl: params.profile.websiteUrl,
        whatsappUrl: params.profile.whatsappUrl,
      })
    : {
        category: 'nao_analisado' as BioLinkCategory,
        label: BIO_LINK_CATEGORY_LABEL.nao_analisado,
        detail: params.profileError || 'Perfil ainda não analisado.',
        url: '',
      };
  const opportunity = minisiteOpportunityScore({
    category: bioLink.category,
    followersCount: params.profile?.followersCount ?? null,
    mediaCount: params.profile?.mediaCount ?? null,
    hasWhatsapp: Boolean(
      params.profile?.whatsappUrl || params.whatsapp || params.phone
    ),
    googleScore: googleHealth?.score ?? null,
  });
  return {
    id: params.id,
    businessName: params.businessName,
    category: params.category || '',
    city: params.city || '',
    neighborhood: params.neighborhood || '',
    state: params.state || '',
    address: params.address || '',
    phone: params.phone || '',
    whatsapp: params.whatsapp || params.profile?.whatsappPhone || '',
    website: params.website || '',
    googleMapsUrl: params.googleMapsUrl || '',
    placeId: params.placeId || '',
    rating: params.rating ?? null,
    userRatingCount: params.userRatingCount ?? null,
    handleSource: params.handleSource,
    handleSourceLabel: handleSourceLabel(params.handleSource),
    profile: params.profile,
    profileError: params.profileError || '',
    bioLink,
    opportunityScore: opportunity.score,
    opportunityReasons: opportunity.reasons,
    googleHealth,
    place: params.place ?? null,
  };
}

// ---- Demonstration data (fictional; covers every bio-link category) ----

function demoProfile(
  partial: Partial<ProspectInstagramProfile> & { username: string }
): ProspectInstagramProfile {
  return {
    profileUrl: `https://www.instagram.com/${partial.username}/`,
    displayName: '',
    bio: '',
    profileImageUrl: '',
    followersCount: null,
    mediaCount: null,
    websiteUrl: '',
    whatsappUrl: '',
    whatsappPhone: '',
    ...partial,
  };
}

export function buildDemoProspectInstagramResults(): ProspectInstagramResult[] {
  const week = [
    'segunda-feira: 09:00–18:00', 'terça-feira: 09:00–18:00',
    'quarta-feira: 09:00–18:00', 'quinta-feira: 09:00–18:00',
    'sexta-feira: 09:00–18:00', 'sábado: 09:00–14:00', 'domingo: Fechado',
  ];
  return [
    buildProspectResult({
      id: 'demo-sem-link',
      businessName: 'Barbearia Aurora (demonstração)',
      category: 'Barbearia', city: 'Rio de Janeiro', neighborhood: 'Tijuca', state: 'RJ',
      address: 'Rua Exemplo, 100 - Tijuca, Rio de Janeiro - RJ',
      phone: '(21) 96510-0000', whatsapp: '5521965100000',
      googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=Barbearia+Aurora+Tijuca',
      rating: 4.8, userRatingCount: 12, handleSource: 'demo',
      profile: demoProfile({
        username: 'barbearia.aurora.demo', displayName: 'Barbearia Aurora',
        bio: 'Cortes clássicos e barba na Tijuca. Agende pelo direct!',
        followersCount: 2400, mediaCount: 86,
      }),
      googleHealthInput: {
        name: 'Barbearia Aurora', rating: 4.8, userRatingCount: 12, photosCount: 3,
        weekdayDescriptions: [], phone: '(21) 96510-0000', whatsapp: '5521965100000',
        website: '', description: '', address: 'Rua Exemplo, 100 - Tijuca',
        businessStatus: 'OPERATIONAL', competitorName: 'Barbearia Líder (demonstração)',
        competitorReviews: 210,
      },
    }),
    buildProspectResult({
      id: 'demo-so-whatsapp',
      businessName: 'Pet Shop Bicho Solto (demonstração)',
      category: 'Pet shop', city: 'Rio de Janeiro', neighborhood: 'Vila Isabel', state: 'RJ',
      address: 'Av. Exemplo, 200 - Vila Isabel, Rio de Janeiro - RJ',
      phone: '(21) 97654-0000', whatsapp: '5521976540000',
      googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=Pet+Shop+Bicho+Solto',
      rating: 4.6, userRatingCount: 48, handleSource: 'demo',
      profile: demoProfile({
        username: 'bichosolto.demo', displayName: 'Pet Shop Bicho Solto',
        bio: 'Banho, tosa e ração. Chama no WhatsApp!',
        followersCount: 5300, mediaCount: 140,
        whatsappUrl: 'https://wa.me/5521976540000', whatsappPhone: '5521976540000',
      }),
      googleHealthInput: {
        name: 'Pet Shop Bicho Solto', rating: 4.6, userRatingCount: 48, photosCount: 6,
        weekdayDescriptions: week, phone: '(21) 97654-0000', whatsapp: '5521976540000',
        website: '', description: '', address: 'Av. Exemplo, 200 - Vila Isabel',
        businessStatus: 'OPERATIONAL', competitorName: 'Pet Líder (demonstração)',
        competitorReviews: 320,
      },
    }),
    buildProspectResult({
      id: 'demo-encurtador',
      businessName: 'Clínica Sorriso Vivo (demonstração)',
      category: 'Dentista', city: 'Rio de Janeiro', neighborhood: 'Madureira', state: 'RJ',
      address: 'Rua Exemplo, 300 - Madureira, Rio de Janeiro - RJ',
      phone: '(21) 98888-0000', whatsapp: '5521988880000',
      website: 'https://linktr.ee/sorrisovivo.demo',
      googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=Clinica+Sorriso+Vivo',
      rating: 4.2, userRatingCount: 19, handleSource: 'demo',
      profile: demoProfile({
        username: 'sorrisovivo.demo', displayName: 'Clínica Sorriso Vivo',
        bio: 'Implantes e estética dental em Madureira.',
        followersCount: 1800, mediaCount: 57,
        websiteUrl: 'https://linktr.ee/sorrisovivo.demo',
      }),
      googleHealthInput: {
        name: 'Clínica Sorriso Vivo', rating: 4.2, userRatingCount: 19, photosCount: 2,
        weekdayDescriptions: week.slice(0, 5), phone: '(21) 98888-0000',
        whatsapp: '5521988880000', website: 'https://linktr.ee/sorrisovivo.demo',
        description: 'Clínica odontológica em Madureira.',
        address: 'Rua Exemplo, 300 - Madureira', businessStatus: 'OPERATIONAL',
        competitorName: 'Odonto Líder (demonstração)', competitorReviews: 150,
      },
    }),
    buildProspectResult({
      id: 'demo-site-proprio',
      businessName: 'Bistrô Varanda Carioca (demonstração)',
      category: 'Restaurante', city: 'Rio de Janeiro', neighborhood: 'Botafogo', state: 'RJ',
      address: 'Rua Exemplo, 400 - Botafogo, Rio de Janeiro - RJ',
      phone: '(21) 99999-0000', whatsapp: '5521999990000',
      website: 'https://bistrovaranda.example.com.br',
      googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=Bistro+Varanda+Carioca',
      rating: 4.9, userRatingCount: 486, handleSource: 'demo',
      profile: demoProfile({
        username: 'bistrovaranda.demo', displayName: 'Bistrô Varanda Carioca',
        bio: 'Cozinha brasileira em Botafogo. Cardápio e reservas no site.',
        followersCount: 12400, mediaCount: 320,
        websiteUrl: 'https://bistrovaranda.example.com.br',
        whatsappUrl: 'https://wa.me/5521999990000', whatsappPhone: '5521999990000',
      }),
      googleHealthInput: {
        name: 'Bistrô Varanda Carioca', rating: 4.9, userRatingCount: 486, photosCount: 10,
        weekdayDescriptions: week, phone: '(21) 99999-0000', whatsapp: '5521999990000',
        website: 'https://bistrovaranda.example.com.br',
        description: 'Bistrô de cozinha brasileira em Botafogo, com varanda e cardápio sazonal.',
        address: 'Rua Exemplo, 400 - Botafogo', businessStatus: 'OPERATIONAL',
        competitorName: 'Bistrô Varanda Carioca (demonstração)', competitorReviews: 486,
      },
    }),
    buildProspectResult({
      id: 'demo-sem-perfil',
      businessName: 'Oficina do Zé (demonstração)',
      category: 'Oficina mecânica', city: 'Rio de Janeiro', neighborhood: 'Méier', state: 'RJ',
      address: 'Rua Exemplo, 500 - Méier, Rio de Janeiro - RJ',
      phone: '(21) 3333-0000', whatsapp: '',
      googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=Oficina+do+Ze+Meier',
      rating: null, userRatingCount: 0, handleSource: null,
      profile: null,
      profileError:
        'Nenhum @ localizado no site/ficha públicos. Informe o @ manualmente para analisar o perfil.',
      googleHealthInput: {
        name: 'Oficina do Zé', rating: null, userRatingCount: 0, photosCount: 0,
        weekdayDescriptions: [], phone: '(21) 3333-0000', website: '',
        description: '', address: 'Rua Exemplo, 500 - Méier',
        businessStatus: 'OPERATIONAL', competitorName: 'Auto Center Líder (demonstração)',
        competitorReviews: 98,
      },
    }),
  ].sort((a, b) => b.opportunityScore - a.opportunityScore);
}
