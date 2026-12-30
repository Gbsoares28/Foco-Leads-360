/**
 * Casamento ficha do Google × negócio do minisite.
 *
 * A varredura "Detectar redes" também procura a ficha da empresa no
 * Google (Places API oficial). Só integra automaticamente quando há
 * confiança (nome muito parecido, mesmo site ou mesmo telefone);
 * caso contrário devolve candidatas para o operador confirmar — nunca
 * cola avaliações de outra empresa no minisite.
 */

export interface PlaceMatchCandidate {
  placeId: string;
  name: string;
  website?: string;
  phone?: string;
  internationalPhone?: string;
  formattedAddress?: string;
  rating?: number | null;
}

export interface BusinessMatchHints {
  name?: string;
  website?: string;
  phone?: string;
  whatsapp?: string;
  instagram?: string;
  address?: string;
}

const STOP_TOKENS = new Set([
  'de', 'da', 'do', 'das', 'dos', 'e', 'em', 'no', 'na', 'rj', 'sp',
  'ltda', 'me', 'eireli', 'comercio', 'servicos', 'servico',
]);

export function normalizeBusinessName(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function nameTokens(raw: string): string[] {
  return normalizeBusinessName(raw)
    .split(' ')
    .filter((t) => t.length > 1 && !STOP_TOKENS.has(t));
}

function hostOf(raw?: string): string {
  if (!raw) return '';
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return url.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function phoneSuffix(raw?: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.length >= 8 ? digits.slice(-8) : '';
}

/** Pontuação 0–100 de confiança de que a ficha é do negócio. */
export function scorePlaceMatch(
  place: PlaceMatchCandidate,
  hints: BusinessMatchHints
): number {
  let score = 0;
  const placeTokens = new Set(nameTokens(place.name));
  const businessTokens = nameTokens(hints.name || '');
  if (businessTokens.length > 0 && placeTokens.size > 0) {
    const hits = businessTokens.filter((t) => placeTokens.has(t)).length;
    score += Math.round((hits / businessTokens.length) * 60);
    const placeName = normalizeBusinessName(place.name);
    const businessName = normalizeBusinessName(hints.name || '');
    if (businessName && (placeName.includes(businessName) || businessName.includes(placeName))) {
      score += 25;
    }
  }
  const placeHost = hostOf(place.website);
  const businessHost = hostOf(hints.website);
  if (placeHost && businessHost && placeHost === businessHost) score += 45;
  const placePhone = phoneSuffix(place.internationalPhone || place.phone);
  const businessPhones = [phoneSuffix(hints.phone), phoneSuffix(hints.whatsapp)].filter(Boolean);
  if (placePhone && businessPhones.includes(placePhone)) score += 45;
  const handle = normalizeBusinessName(String(hints.instagram || '').replace(/^@/, '')).replace(/\s/g, '');
  if (handle.length >= 5 && normalizeBusinessName(place.name).replace(/\s/g, '').includes(handle)) {
    score += 20;
  }
  return Math.min(100, score);
}

export interface PlaceMatchResult<T extends PlaceMatchCandidate> {
  /** Ficha com confiança suficiente para integrar automaticamente. */
  confident: T | null;
  /** Candidatas plausíveis para confirmação manual do operador. */
  candidates: T[];
}

/**
 * Confiante: melhor candidata com score >= 70 e margem clara sobre a
 * segunda (ou score >= 90). Sem isso, devolve até 3 candidatas com
 * score >= 20 para o operador escolher.
 */
export function pickGooglePlaceMatch<T extends PlaceMatchCandidate>(
  places: T[],
  hints: BusinessMatchHints
): PlaceMatchResult<T> {
  const scored = places
    .map((place) => ({ place, score: scorePlaceMatch(place, hints) }))
    .sort((a, b) => b.score - a.score);
  const best = scored[0];
  const second = scored[1];
  if (best && best.score >= 70 && (best.score >= 90 || !second || best.score - second.score >= 20)) {
    return { confident: best.place, candidates: [] };
  }
  return {
    confident: null,
    candidates: scored.filter((s) => s.score >= 20).slice(0, 3).map((s) => s.place),
  };
}
