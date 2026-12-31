// Pesquisa expandida da empresa na internet (detect-networks):
// extração de dados públicos (JSON-LD, tel:, wa.me, sameAs) e
// classificação de cada dado encontrado contra o cadastro atual.
// Funções puras, sem rede — o servidor busca as páginas e chama aqui.
//
// Regra do produto: campo vazio importa automático; igual ao cadastro
// é ignorado (same); diferente NÃO sobrescreve — vira conflito para
// aprovação lado a lado no editor.

import {
  classifySocialUrl,
  extractSocialLinks,
  SOCIAL_PLATFORM_LABELS,
  type DetectedSocialLink,
  type SocialPlatform,
} from './social-links.ts';

export type ResearchFieldStatus = 'auto' | 'conflict' | 'same';

export interface ResearchField {
  /** 'name'|'category'|'address'|'phone'|'whatsapp'|'website'|'instagram'|'hours'|'social:<platform>' */
  field: string;
  label: string;
  /** Valor encontrado. Para 'hours', linhas separadas por '\n'. */
  value: string;
  /** Valor atual no cadastro ('' quando vazio). */
  currentValue: string;
  /** Fonte legível: 'Ficha do Google (Places)', 'Site oficial', … */
  source: string;
  sourceUrl?: string;
  status: ResearchFieldStatus;
}

export interface ResearchResult {
  fields: ResearchField[];
  /** Labels dos campos 'auto' efetivamente persistidos no servidor. */
  autoApplied: string[];
  conflicts: ResearchField[];
  /** Fontes realmente consultadas na pesquisa. */
  sources: string[];
}

export interface ExtractedBusinessData {
  name?: string;
  category?: string;
  address?: string;
  phone?: string;
  /** Só dígitos, com DDI (ex.: 5521999990000). */
  whatsapp?: string;
  website?: string;
  /** '@handle'. */
  instagram?: string;
  hours?: string[];
  socialLinks: DetectedSocialLink[];
  sourceUrl: string;
}

const FIELD_LABELS: Record<string, string> = {
  name: 'Nome da empresa',
  category: 'Categoria',
  address: 'Endereço',
  phone: 'Telefone',
  whatsapp: 'WhatsApp',
  website: 'Site oficial',
  instagram: 'Instagram',
  hours: 'Horários de funcionamento',
};

export function researchFieldLabel(field: string): string {
  if (field.startsWith('social:')) {
    const platform = field.slice('social:'.length) as SocialPlatform;
    return SOCIAL_PLATFORM_LABELS[platform] || platform;
  }
  return FIELD_LABELS[field] || field;
}

/** Normaliza um valor para comparação "é o mesmo dado?" por tipo de campo. */
export function normalizeForCompare(field: string, value: string): string {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (field === 'phone' || field === 'whatsapp') {
    let digits = raw.replace(/\D/g, '');
    // DDI 55 opcional: +55 21 99999-0000 == (21) 99999-0000
    if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
      digits = digits.slice(2);
    }
    return digits;
  }
  if (field === 'instagram') {
    const link = classifySocialUrl(raw);
    if (link) return link.handle.replace(/^@/, '').toLowerCase();
    return raw.replace(/^@/, '').replace(/\/+$/, '').toLowerCase();
  }
  if (field === 'website' || field.startsWith('social:')) {
    try {
      const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
      const host = url.hostname.replace(/^www\./i, '').toLowerCase();
      const path = url.pathname.replace(/\/+$/, '').toLowerCase();
      return `${host}${path}`;
    } catch {
      return normalizeText(raw);
    }
  }
  if (field === 'hours') {
    return raw
      .split('\n')
      .map((line) => normalizeText(line))
      .filter(Boolean)
      .sort()
      .join('\n');
  }
  return normalizeText(raw);
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Classifica um dado encontrado contra o cadastro atual:
 * vazio → auto (importa), igual → same (ignora), diferente → conflict
 * (não sobrescreve; aprovação do operador).
 */
export function classifyResearchField(
  field: string,
  current: string,
  found: string
): ResearchFieldStatus {
  if (!String(current || '').trim()) return 'auto';
  const a = normalizeForCompare(field, current);
  const b = normalizeForCompare(field, found);
  if (a && b && a === b) return 'same';
  return 'conflict';
}

export function buildResearchField(params: {
  field: string;
  value: string;
  currentValue: string;
  source: string;
  sourceUrl?: string;
}): ResearchField {
  return {
    field: params.field,
    label: researchFieldLabel(params.field),
    value: params.value,
    currentValue: params.currentValue || '',
    source: params.source,
    ...(params.sourceUrl ? { sourceUrl: params.sourceUrl } : {}),
    status: classifyResearchField(params.field, params.currentValue || '', params.value),
  };
}

// ---------- Extração de HTML público ----------

const DAY_NAMES_PT: Record<string, string> = {
  monday: 'Segunda-feira',
  tuesday: 'Terça-feira',
  wednesday: 'Quarta-feira',
  thursday: 'Quinta-feira',
  friday: 'Sexta-feira',
  saturday: 'Sábado',
  sunday: 'Domingo',
};

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function formatPostalAddress(address: unknown): string {
  if (typeof address === 'string') return address.trim();
  if (!address || typeof address !== 'object') return '';
  const a = address as Record<string, unknown>;
  const cityState = [asString(a.addressLocality), asString(a.addressRegion)]
    .filter(Boolean)
    .join(' - ');
  return [asString(a.streetAddress), cityState, asString(a.postalCode)]
    .filter(Boolean)
    .join(', ');
}

function formatOpeningHours(node: Record<string, unknown>): string[] {
  const lines: string[] = [];
  const openingHours = node.openingHours;
  if (typeof openingHours === 'string' && openingHours.trim()) lines.push(openingHours.trim());
  if (Array.isArray(openingHours)) {
    for (const item of openingHours) {
      if (typeof item === 'string' && item.trim()) lines.push(item.trim());
    }
  }
  const spec = node.openingHoursSpecification;
  const specs = Array.isArray(spec) ? spec : spec && typeof spec === 'object' ? [spec] : [];
  for (const item of specs) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Record<string, unknown>;
    const days = (Array.isArray(s.dayOfWeek) ? s.dayOfWeek : [s.dayOfWeek])
      .map((d) => asString(d).split('/').pop()?.toLowerCase() || '')
      .map((d) => DAY_NAMES_PT[d] || d)
      .filter(Boolean);
    const opens = asString(s.opens);
    const closes = asString(s.closes);
    if (days.length && (opens || closes)) {
      lines.push(`${days.join(', ')}: ${opens}${closes ? `–${closes}` : ''}`);
    }
  }
  return lines;
}

/** Coleta objetos JSON-LD (incl. @graph e arrays) com cara de empresa. */
function collectJsonLdBusinesses(html: string): Array<Record<string, unknown>> {
  const found: Array<{ node: Record<string, unknown>; score: number }> = [];
  const scriptRe =
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRe.exec(html)) !== null) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(match[1].trim());
    } catch {
      continue;
    }
    const walk = (value: unknown) => {
      if (Array.isArray(value)) {
        value.forEach(walk);
        return;
      }
      if (!value || typeof value !== 'object') return;
      const node = value as Record<string, unknown>;
      const types = (Array.isArray(node['@type']) ? node['@type'] : [node['@type']])
        .map((t) => asString(t))
        .filter(Boolean);
      const isBusinessType = types.some((t) =>
        /LocalBusiness|Organization|Store|Restaurant|HealthAndBeautyBusiness|ProfessionalService|MedicalBusiness|FoodEstablishment|AutoRepair|BeautySalon|HairSalon|PetStore|VeterinaryCare|Dentist|Physician|Attorney|RealEstateAgent|TravelAgency|SportsActivityLocation|EntertainmentBusiness|HomeAndConstructionBusiness|FinancialService/i.test(
          t
        )
      );
      const hasBusinessData = Boolean(
        node.telephone || node.address || node.openingHours || node.openingHoursSpecification || node.sameAs
      );
      if ((isBusinessType || hasBusinessData) && (node.name || hasBusinessData)) {
        // LocalBusiness e subtipos vencem Organization genérica.
        const score = types.some((t) => /LocalBusiness|Store|Restaurant|Salon|PetStore|VeterinaryCare/i.test(t))
          ? 2
          : isBusinessType
            ? 1
            : 0;
        found.push({ node, score });
      }
      if (node['@graph']) walk(node['@graph']);
    };
    walk(parsed);
  }
  return found.sort((a, b) => b.score - a.score).map((f) => f.node);
}

function whatsappDigitsFromUrl(raw: string): string {
  const waMe = raw.match(/wa\.me\/(\d{8,15})/i);
  if (waMe) return waMe[1];
  const api = raw.match(/(?:api\.)?whatsapp\.com\/send\?[^"'\s<>]*phone=(\d{8,15})/i);
  if (api) return api[1];
  return '';
}

/**
 * Extrai dados da empresa do HTML público de uma página (site oficial,
 * link da bio): JSON-LD LocalBusiness/Organization, links tel:,
 * wa.me/api.whatsapp.com, sameAs e links de redes sociais.
 */
export function extractBusinessDataFromHtml(
  html: string,
  sourceUrl: string
): ExtractedBusinessData {
  const text = String(html || '');
  const result: ExtractedBusinessData = { socialLinks: [], sourceUrl };
  const socialByPlatform = new Map<SocialPlatform, DetectedSocialLink>();

  const addSocial = (link: DetectedSocialLink | null) => {
    if (link && !socialByPlatform.has(link.platform)) {
      socialByPlatform.set(link.platform, link);
    }
  };

  // 1) JSON-LD (fonte estruturada mais confiável da página)
  for (const node of collectJsonLdBusinesses(text)) {
    if (!result.name) result.name = asString(node.name) || undefined;
    if (!result.phone) result.phone = asString(node.telephone) || undefined;
    if (!result.address) result.address = formatPostalAddress(node.address) || undefined;
    if (!result.website) {
      const url = asString(node.url);
      if (/^https?:\/\//i.test(url)) result.website = url;
    }
    if (!result.hours?.length) {
      const hours = formatOpeningHours(node);
      if (hours.length) result.hours = hours;
    }
    const sameAs = Array.isArray(node.sameAs) ? node.sameAs : node.sameAs ? [node.sameAs] : [];
    for (const entry of sameAs) {
      const url = asString(entry);
      if (!url) continue;
      if (!result.whatsapp) result.whatsapp = whatsappDigitsFromUrl(url) || undefined;
      addSocial(classifySocialUrl(url));
    }
  }

  // 2) Links tel: e WhatsApp no HTML
  if (!result.phone) {
    const tel = text.match(/href=["']tel:([^"']+)["']/i);
    if (tel) {
      const phone = decodeURIComponent(tel[1]).replace(/[^\d+()\-.\s]/g, '').trim();
      if (phone.replace(/\D/g, '').length >= 8) result.phone = phone;
    }
  }
  if (!result.whatsapp) {
    result.whatsapp = whatsappDigitsFromUrl(text) || undefined;
  }

  // 3) Redes sociais linkadas na página (incl. sameAs já coletadas)
  for (const link of extractSocialLinks(text, sourceUrl)) addSocial(link);
  result.socialLinks = [...socialByPlatform.values()];

  const instagram = socialByPlatform.get('instagram');
  if (instagram) result.instagram = instagram.handle;

  return result;
}
