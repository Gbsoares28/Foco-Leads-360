import {
  classifyBioLink,
  extractInstagramHandleFromUrl,
  isShortenerOrAggregatorUrl,
  type BioLinkCategory,
} from './prospeccao-instagram.ts';
import { isWhatsappUrl } from './social-profile.ts';

/**
 * Script de abordagem adaptado à origem/diagnóstico do lead.
 *
 * A variante é detectada só a partir de dados reais já gravados no sistema
 * (sourceMetadata da empresa: origin, bioLinkCategory, perfil social;
 * website/instagram/ficha do Google). Sem diagnóstico confiável, cai na
 * variante neutra, que não afirma nada que não se sabe. Gabriel pode trocar
 * a variante manualmente e editar o texto antes de enviar — o envio continua
 * individual e revisado, nunca em massa.
 *
 * Exemplos que motivaram (2026-12-30): Marcelo veio do Instagram com a bio
 * só com link de WhatsApp; Teleporto veio do Google, só com o link da ficha;
 * Bruna Lobo tinha link curto personalizado, mas simples demais.
 */

export type LeadScriptVariantId =
  | 'instagram_sem_link'
  | 'instagram_so_whatsapp'
  | 'instagram_link_curto'
  | 'instagram_link_personalizado_simples'
  | 'instagram_site_proprio'
  | 'google_sem_site'
  | 'google_link_simples'
  | 'google_com_site'
  | 'neutro';

export interface LeadScriptVariant {
  id: LeadScriptVariantId;
  label: string;
  description: string;
}

export const LEAD_SCRIPT_VARIANTS: LeadScriptVariant[] = [
  {
    id: 'instagram_so_whatsapp',
    label: 'Instagram · bio só com WhatsApp',
    description: 'O único link da bio leva direto ao WhatsApp, sem página de apresentação.',
  },
  {
    id: 'instagram_sem_link',
    label: 'Instagram · sem link na bio',
    description: 'Quem chega pelo perfil não tem para onde clicar.',
  },
  {
    id: 'instagram_link_curto',
    label: 'Instagram · link curto/encurtador simples',
    description: 'A bio usa encurtador/agregador simples em vez de página própria.',
  },
  {
    id: 'instagram_link_personalizado_simples',
    label: 'Instagram · link personalizado simples',
    description: 'Já tem link com o nome, mas simples demais — não valoriza o trabalho.',
  },
  {
    id: 'instagram_site_proprio',
    label: 'Instagram · já tem site próprio',
    description: 'A bio já aponta para site próprio; abordagem de complemento, sem trocar o que existe.',
  },
  {
    id: 'google_sem_site',
    label: 'Google · ficha sem site',
    description: 'Encontrado na ficha do Google, sem site — só o link do próprio Google.',
  },
  {
    id: 'google_link_simples',
    label: 'Google · ficha com link simples',
    description: 'A ficha aponta para WhatsApp/encurtador em vez de página própria.',
  },
  {
    id: 'google_com_site',
    label: 'Google · ficha com site',
    description: 'A ficha já tem site; abordagem de complemento/campanha.',
  },
  {
    id: 'neutro',
    label: 'Neutro · sem diagnóstico',
    description: 'Origem/diagnóstico não identificados — o texto não afirma nada sobre o lead.',
  },
];

export interface LeadDiagnosisInput {
  name?: string | null;
  website?: string | null;
  instagram?: string | null;
  googleMapsUrl?: string | null;
  googlePlaceId?: string | null;
  sourceMetadata?: Record<string, unknown> | null;
}

export interface LeadOriginDiagnosis {
  variant: LeadScriptVariantId;
  variantLabel: string;
  /** Origem detectada em linguagem simples (ex.: "Instagram"). */
  originLabel: string;
  /** Diagnóstico detectado (ex.: "Só WhatsApp na bio"). */
  diagnosisLabel: string;
  /** Por que esta variante foi aplicada, a partir dos dados reais. */
  reason: string;
  bioLinkCategory: BioLinkCategory | 'link_personalizado_simples' | null;
  bioLinkUrl: string;
  instagramHandle: string;
}

const variantLabel = (id: LeadScriptVariantId) =>
  LEAD_SCRIPT_VARIANTS.find((v) => v.id === id)?.label || id;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Link curto "personalizado": encurtador/agregador cujo caminho é um nome
 * legível (ex.: linktr.ee/brunalobo), diferente de código aleatório
 * (ex.: bit.ly/3xYz9). É o caso da Bruna Lobo: já investiu num link com o
 * nome dela, mas a página é simples e não agrega valor.
 */
export function isPersonalizedShortLink(raw: string): boolean {
  if (!isShortenerOrAggregatorUrl(raw)) return false;
  try {
    const slug = new URL(raw).pathname.split('/').filter(Boolean)[0] || '';
    return /^[a-z][a-z0-9._-]{4,}$/i.test(slug) && /[aeiou]/i.test(slug);
  } catch {
    return false;
  }
}

function isGoogleLink(raw: string): boolean {
  try {
    const host = new URL(raw).hostname.toLowerCase().replace(/^www\./, '');
    return (
      host === 'google.com' ||
      host.endsWith('.google.com') ||
      host === 'maps.app.goo.gl' ||
      host === 'share.google' ||
      host === 'g.page'
    );
  } catch {
    return false;
  }
}

function instagramHandleOf(input: LeadDiagnosisInput, meta: Record<string, unknown>): string {
  const fromMeta = asString(meta.instagramHandle).replace(/^@/, '');
  if (fromMeta) return fromMeta;
  const social = asRecord(meta.social);
  const profiles = Array.isArray(social.profiles) ? social.profiles : [];
  const profile = asRecord(profiles[0]);
  const fromProfile = asString(profile.username).replace(/^@/, '');
  if (fromProfile) return fromProfile;
  const instagram = asString(input.instagram);
  return extractInstagramHandleFromUrl(instagram) || instagram.replace(/^@/, '');
}

type BioDiagnosis = {
  category: BioLinkCategory | 'link_personalizado_simples';
  url: string;
  source: string;
};

/** Diagnóstico do link da bio a partir do que já está gravado; null sem dado. */
function bioDiagnosis(
  input: LeadDiagnosisInput,
  meta: Record<string, unknown>,
  origin: string
): BioDiagnosis | null {
  const stored = asString(meta.bioLinkCategory);
  const website = asString(meta.bioLinkUrl) || asString(input.website);
  if (stored === 'link_personalizado_simples') {
    return { category: stored, url: website, source: 'diagnóstico gravado na prospecção' };
  }
  if (
    stored === 'sem_link' ||
    stored === 'somente_whatsapp' ||
    stored === 'encurtador' ||
    stored === 'site_proprio'
  ) {
    const url = stored === 'sem_link' ? '' : website;
    if (stored === 'encurtador' && isPersonalizedShortLink(url)) {
      return {
        category: 'link_personalizado_simples',
        url,
        source: 'selo do link da bio da prospecção (link com nome legível)',
      };
    }
    return { category: stored, url, source: 'selo do link da bio da prospecção' };
  }

  const social = asRecord(meta.social);
  const profiles = Array.isArray(social.profiles) ? social.profiles : [];
  const profile = asRecord(profiles[0]);
  if (profiles.length > 0) {
    const links = Array.isArray(profile.links)
      ? (profile.links as Array<{ url?: unknown; kind?: unknown }>)
          .map((l) => ({ url: asString(l.url), kind: asString(l.kind) as never }))
          .filter((l) => l.url)
      : [];
    const classified = classifyBioLink({
      websiteUrl: asString(profile.websiteUrl),
      whatsappUrl: asString(profile.whatsappUrl) || asString(social.whatsappUrl),
      links,
    });
    if (classified.category === 'encurtador' && isPersonalizedShortLink(classified.url)) {
      return {
        category: 'link_personalizado_simples',
        url: classified.url,
        source: 'link da bio do perfil importado (link com nome legível)',
      };
    }
    return {
      category: classified.category,
      url: classified.url,
      source: 'link da bio do perfil importado',
    };
  }

  // Origem Instagram sem selo gravado: o website salvo veio do perfil.
  if (origin === 'instagram_prospeccao' && website) {
    const classified = classifyBioLink({ websiteUrl: website });
    if (classified.category === 'encurtador' && isPersonalizedShortLink(classified.url)) {
      return {
        category: 'link_personalizado_simples',
        url: classified.url,
        source: 'link salvo da prospecção do Instagram (link com nome legível)',
      };
    }
    return {
      category: classified.category,
      url: classified.url,
      source: 'link salvo da prospecção do Instagram',
    };
  }
  return null;
}

const INSTAGRAM_VARIANT: Record<string, LeadScriptVariantId> = {
  sem_link: 'instagram_sem_link',
  somente_whatsapp: 'instagram_so_whatsapp',
  encurtador: 'instagram_link_curto',
  link_personalizado_simples: 'instagram_link_personalizado_simples',
  site_proprio: 'instagram_site_proprio',
};

const DIAGNOSIS_LABEL: Record<string, string> = {
  sem_link: 'Sem link na bio',
  somente_whatsapp: 'Só WhatsApp na bio',
  encurtador: 'Encurtador/agregador simples na bio',
  link_personalizado_simples: 'Link personalizado simples na bio',
  site_proprio: 'Site próprio na bio',
};

/**
 * Detecta origem + diagnóstico do lead a partir dos dados reais gravados.
 * Nunca inventa: sem origem/diagnóstico confiável, variante neutra.
 */
export function detectLeadOrigin(input: LeadDiagnosisInput): LeadOriginDiagnosis {
  const meta = asRecord(input.sourceMetadata);
  const origin = asString(meta.origin);
  const handle = instagramHandleOf(input, meta);
  const website = asString(input.website);
  const hasGoogleListing = Boolean(asString(input.googlePlaceId) || asString(input.googleMapsUrl));
  const bio = bioDiagnosis(input, meta, origin);
  const fromInstagram =
    origin === 'instagram_prospeccao' ||
    origin === 'social' ||
    asString(asRecord(meta.social).origin) === 'instagram';

  if (fromInstagram && bio) {
    const variant = INSTAGRAM_VARIANT[bio.category];
    return {
      variant,
      variantLabel: variantLabel(variant),
      originLabel: 'Instagram',
      diagnosisLabel: DIAGNOSIS_LABEL[bio.category] || bio.category,
      reason: `Origem Instagram${handle ? ` (@${handle})` : ''} · ${DIAGNOSIS_LABEL[bio.category] || bio.category} (${bio.source}).`,
      bioLinkCategory: bio.category,
      bioLinkUrl: bio.url,
      instagramHandle: handle,
    };
  }

  const fromGoogle =
    origin.startsWith('google') || (hasGoogleListing && !fromInstagram);
  if (fromGoogle) {
    if (!website || isGoogleLink(website)) {
      return {
        variant: 'google_sem_site',
        variantLabel: variantLabel('google_sem_site'),
        originLabel: 'Google',
        diagnosisLabel: 'Ficha do Google sem site',
        reason: 'Origem Google · a ficha não tem site próprio, só o link do próprio Google.',
        bioLinkCategory: null,
        bioLinkUrl: '',
        instagramHandle: handle,
      };
    }
    if (isWhatsappUrl(website) || isShortenerOrAggregatorUrl(website)) {
      return {
        variant: 'google_link_simples',
        variantLabel: variantLabel('google_link_simples'),
        originLabel: 'Google',
        diagnosisLabel: 'Ficha do Google com link simples',
        reason: `Origem Google · o site da ficha é um link simples (${website}), sem página própria.`,
        bioLinkCategory: null,
        bioLinkUrl: website,
        instagramHandle: handle,
      };
    }
    return {
      variant: 'google_com_site',
      variantLabel: variantLabel('google_com_site'),
      originLabel: 'Google',
      diagnosisLabel: 'Ficha do Google com site',
      reason: `Origem Google · a ficha já aponta para um site (${website}).`,
      bioLinkCategory: null,
      bioLinkUrl: website,
      instagramHandle: handle,
    };
  }

  return {
    variant: 'neutro',
    variantLabel: variantLabel('neutro'),
    originLabel: fromInstagram ? 'Instagram' : 'Não identificada',
    diagnosisLabel: 'Sem diagnóstico do link',
    reason: fromInstagram
      ? 'Origem Instagram, mas o link da bio não foi analisado/gravado — script neutro, sem afirmar o que não se sabe. Troque a variante manualmente se você já sabe o diagnóstico.'
      : 'Origem/diagnóstico não identificados nos dados gravados — script neutro, sem afirmar o que não se sabe. Troque a variante manualmente se você já sabe a origem.',
    bioLinkCategory: null,
    bioLinkUrl: '',
    instagramHandle: handle,
  };
}

export interface ApproachScriptInput extends LeadDiagnosisInput {
  operatorName?: string;
  operatorCity?: string;
  /** Link do minisite/demonstração, quando existir. Sem link, pede permissão. */
  minisiteUrl?: string;
  /** Troca manual da variante (Gabriel decide). */
  variantOverride?: LeadScriptVariantId | '';
}

export interface ApproachScript {
  variant: LeadScriptVariantId;
  variantLabel: string;
  originLabel: string;
  diagnosisLabel: string;
  reason: string;
  /** True quando Gabriel trocou a variante manualmente. */
  overridden: boolean;
  /** Frase de abertura com o diagnóstico (variável {abertura_origem}). */
  opening: string;
  /** Mensagem completa, pronta para revisar/editar e enviar individualmente. */
  text: string;
}

function openingFor(variant: LeadScriptVariantId, name: string, handle: string): string {
  const negocio = name || 'vocês';
  switch (variant) {
    case 'instagram_so_whatsapp':
      return `Vi seu perfil no Instagram${handle ? ` (@${handle})` : ''} e notei que o link da bio leva direto pro WhatsApp.`;
    case 'instagram_sem_link':
      return `Vi seu perfil no Instagram${handle ? ` (@${handle})` : ''} e notei que a bio ainda não tem um link pra quem quer conhecer melhor o trabalho.`;
    case 'instagram_link_curto':
      return `Vi seu perfil no Instagram${handle ? ` (@${handle})` : ''} e notei que o link da bio é um encurtador bem simples.`;
    case 'instagram_link_personalizado_simples':
      return `Vi seu perfil no Instagram${handle ? ` (@${handle})` : ''} e notei que você já tem um link personalizado na bio, mas ele é bem simples e não valoriza seu trabalho do jeito que merece.`;
    case 'instagram_site_proprio':
      return `Vi seu perfil no Instagram${handle ? ` (@${handle})` : ''} e vi que vocês já têm site próprio no link da bio.`;
    case 'google_sem_site':
      return `Encontrei ${negocio} no Google e vi que hoje a ficha não tem um site — só o link do próprio Google.`;
    case 'google_link_simples':
      return `Encontrei ${negocio} no Google e vi que o link da ficha leva pra uma página bem simples, sem apresentar o negócio.`;
    case 'google_com_site':
      return `Encontrei ${negocio} no Google e vi que vocês já têm site na ficha.`;
    default:
      return `Conheci ${negocio} e trabalho montando páginas simples pra negócios aqui da região.`;
  }
}

function painAndSolution(variant: LeadScriptVariantId): string {
  switch (variant) {
    case 'instagram_so_whatsapp':
      return 'Isso funciona pra quem já decidiu chamar, mas quem ainda está conhecendo não vê serviços, fotos, avaliações nem endereço antes de decidir — e muita gente desiste no caminho. Eu monto uma página simples e bonita pra colocar nesse link, reunindo tudo num lugar só, com botão direto pro seu WhatsApp.';
    case 'instagram_sem_link':
      return 'Quem chega pelo Instagram e quer saber mais acaba sem ter pra onde clicar. Eu monto uma página simples e bonita pra esse link, com serviços, fotos, avaliações, endereço e botão direto pro seu WhatsApp.';
    case 'instagram_link_curto':
      return 'Ele até organiza os botões, mas não apresenta seu trabalho: quem clica não vê serviços, fotos nem avaliações, e a página não tem a sua cara. Eu monto uma página com a sua identidade pra colocar nesse link, reunindo tudo num lugar só, com botão direto pro seu WhatsApp.';
    case 'instagram_link_personalizado_simples':
      return 'Quem chega pelo Instagram não vê sua apresentação, seus serviços e suas avaliações antes de chamar — e isso passa uma impressão menor do que o seu trabalho realmente é. Eu monto uma página com a sua identidade pra esse mesmo link, reunindo tudo num lugar só, com botão direto pro seu WhatsApp.';
    case 'instagram_site_proprio':
      return 'A ideia não é trocar o que vocês já têm: é ter também uma página rápida, feita pra bio e pra campanhas, que junta WhatsApp, serviços, fotos e avaliações num link só e carrega num toque no celular.';
    case 'google_sem_site':
      return 'Quem pesquisa e compara acaba clicando em quem tem página com fotos, serviços, horário e botão de WhatsApp. Eu monto essa página pra vocês, simples e bonita, pra colocar na ficha do Google e mandar pros clientes.';
    case 'google_link_simples':
      return 'Quem encontra vocês na pesquisa não vê fotos, serviços, horário nem avaliações antes de decidir — e acaba comparando com quem tem página completa. Eu monto uma página simples e bonita pra colocar nesse link, com botão direto pro WhatsApp de vocês.';
    case 'google_com_site':
      return 'A ideia não é trocar o que vocês já têm: é ter também uma página rápida de campanha, que junta WhatsApp, fotos, avaliações e como chegar num link só, fácil de mandar pros clientes e de colocar no Instagram.';
    default:
      return 'A página junta WhatsApp, serviços, fotos, avaliações, horário e como chegar num link só — pra colocar no Instagram, no Google e mandar pros clientes.';
  }
}

/**
 * Gera o script de primeiro contato adaptado à origem/diagnóstico.
 * Sem minisite, pede permissão para montar a prévia (não inventa link).
 */
export function buildApproachScript(input: ApproachScriptInput): ApproachScript {
  const diagnosis = detectLeadOrigin(input);
  const variant = input.variantOverride || diagnosis.variant;
  const overridden = Boolean(input.variantOverride) && input.variantOverride !== diagnosis.variant;
  const name = asString(input.name);
  const opening = openingFor(variant, name, diagnosis.instagramHandle);
  const operator = asString(input.operatorName);
  const city = asString(input.operatorCity);
  const greeting = operator
    ? `Oi, tudo bem? Aqui é o ${operator}${city ? `, de ${city}` : ''} 🙂`
    : 'Oi, tudo bem? 🙂';
  const minisiteUrl = asString(input.minisiteUrl);
  const cta = minisiteUrl
    ? `Tomei a liberdade de montar uma prévia pra você ver como ficaria: ${minisiteUrl}\n\nAbre no celular e me conta o que achou — dá pra ajustar cores, textos e fotos do seu jeito.`
    : 'Posso montar uma prévia sem compromisso pra você ver como ficaria?';
  const text = `${greeting}\n\n${opening} ${painAndSolution(variant)}\n\n${cta}`;
  return {
    variant,
    variantLabel: variantLabel(variant),
    originLabel: diagnosis.originLabel,
    diagnosisLabel: diagnosis.diagnosisLabel,
    reason: overridden
      ? `Variante trocada manualmente. Detectado automaticamente: ${diagnosis.reason}`
      : diagnosis.reason,
    overridden,
    opening,
    text,
  };
}
