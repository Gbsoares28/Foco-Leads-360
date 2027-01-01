/**
 * Busca de pessoas físicas (Social Selling) — motor puro e explicável.
 *
 * Alvo: pessoas comuns, de perfil aberto, que demonstrem interesse ou
 * necessidade ligada ao serviço procurado — para engajamento orgânico.
 * Este módulo NÃO busca nada na rede e NÃO raspa o Instagram: ele só
 * valida candidatos vindos de fontes autorizadas (pesquisa web pública
 * indexada com URL de fonte, @ informados pelo operador e leads já na
 * base), transforma cada um em lead com evidências e pontua com o motor
 * de Lead Scoring existente. A nota 0–100 é índice de potencial de
 * fechamento (prioridade), não probabilidade estatística.
 */
import {
  DEFAULT_MODEL,
  normalizeText,
  scoreLead,
  type LeadInput,
  type LeadScore,
  type ScoringModel,
  type ServiceProfile,
} from './social-intelligence.ts';

export interface PeopleSearchInput {
  /** Serviço ou segmento procurado (ex.: "adestramento de cães"). */
  service: string;
  /** Palavras que devem aparecer na bio/nome (ex.: "mãe de pet", "tutor"). */
  bioKeywords: string[];
  /** Hashtags de interesse, com ou sem #. */
  hashtags: string[];
  city?: string;
  neighborhood?: string;
  subNeighborhood?: string;
  /** @ informados manualmente pelo operador. */
  manualHandles: string[];
  /** Teto de resultados devolvidos (custo/tempo controlados). */
  limit: number;
}

export type PeopleCandidateOrigin = 'web_publica' | 'manual' | 'base_existente';

export interface PeopleCandidate {
  username: string;
  displayName: string;
  profileUrl: string;
  origin: PeopleCandidateOrigin;
  /** URL da página pública onde a evidência foi encontrada. */
  sourceUrl?: string;
  /** Trecho público indexado (bio/legenda) que justifica o resultado. */
  evidenceText?: string;
  bioText?: string;
  matchedBioKeywords: string[];
  matchedHashtags: string[];
  region?: string;
  /** Data da manifestação pública, quando a fonte informa. */
  dateISO?: string;
  /**
   * A fonte pública raramente confirma "pessoa física de perfil aberto";
   * sem confirmação, o cartão pede para confirmar ao abrir o perfil.
   */
  personCheck: 'confirmar_ao_abrir' | 'pessoa_provavel' | 'informado_pelo_operador';
}

export interface RankedPerson {
  candidate: PeopleCandidate;
  lead: LeadInput;
  /** Nota 0–100 de prioridade/potencial de fechar o serviço. */
  priorityScore: number;
  classification: LeadScore['classification'];
  confidenceScore: number;
  confidence: LeadScore['confidence'];
  insufficientData: boolean;
  bestServiceName: string | null;
  breakdown: LeadScore['breakdown'];
  explanation: string[];
  /** true quando já existe lead com o mesmo @ na base. */
  alreadyInBase: boolean;
}

export const PEOPLE_SEARCH_MAX_LIMIT = 30;
export const PEOPLE_SEARCH_DEFAULT_LIMIT = 20;

const USERNAME_RE = /^[a-z0-9._]{2,30}$/;

export function normalizeUsername(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let value = raw.trim().toLowerCase();
  const urlMatch = value.match(/instagram\.com\/([a-z0-9._]+)/);
  if (urlMatch) value = urlMatch[1];
  value = value.replace(/^@/, '').replace(/\/+$/, '');
  if (!USERNAME_RE.test(value)) return null;
  if (value.startsWith('.') || value.endsWith('.') || value.includes('..')) return null;
  return value;
}

export function normalizeHashtag(raw: string): string {
  return normalizeText(String(raw || '').replace(/^#+/, '').trim()).replace(/\s+/g, '');
}

function isHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function cleanText(value: unknown, max = 500): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** Palavras da bio presentes no texto (comparação sem acento/caixa). */
export function matchBioKeywords(text: string, keywords: string[]): string[] {
  const haystack = ` ${normalizeText(text)} `;
  return keywords.filter((keyword) => {
    const needle = normalizeText(keyword).trim();
    return needle.length >= 2 && haystack.includes(needle);
  });
}

/** Hashtags presentes no texto, devolvidas no formato #tag. */
export function matchHashtags(text: string, hashtags: string[]): string[] {
  const found = new Set(
    [...String(text || '').matchAll(/#([\p{L}\p{N}_]+)/gu)].map((m) => normalizeHashtag(m[1])),
  );
  return hashtags
    .map((tag) => normalizeHashtag(tag))
    .filter((tag) => tag && found.has(tag))
    .map((tag) => `#${tag}`);
}

/**
 * Valida um candidato vindo da pesquisa web pública. Sem @ válido, sem
 * URL de fonte http(s) ou sem evidência textual, descarta — resultado
 * sem fonte verificável não entra, para não inventar perfil nem bio.
 */
export function sanitizeWebCandidate(
  raw: unknown,
  input: PeopleSearchInput,
): PeopleCandidate | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  const username = normalizeUsername(
    item.username ?? item.handle ?? item.profileUrl ?? item.url,
  );
  if (!username) return null;
  const sourceUrl = cleanText(item.sourceUrl ?? item.source, 1000);
  if (!isHttpUrl(sourceUrl)) return null;
  const evidenceText = cleanText(item.evidenceText ?? item.evidence ?? item.snippet, 600);
  const bioText = cleanText(item.bioText ?? item.bio, 400);
  if (!evidenceText && !bioText) return null;
  const text = `${bioText} ${evidenceText}`;
  const declaredTags = Array.isArray(item.hashtags)
    ? item.hashtags.map((t) => `#${normalizeHashtag(String(t))}`).filter((t) => t.length > 1)
    : [];
  const dateRaw = cleanText(item.dateISO ?? item.date, 40);
  const dateISO = dateRaw && !Number.isNaN(Date.parse(dateRaw))
    ? new Date(dateRaw).toISOString()
    : undefined;
  return {
    username,
    displayName: cleanText(item.displayName ?? item.name, 120) || `@${username}`,
    profileUrl: `https://www.instagram.com/${username}/`,
    origin: 'web_publica',
    sourceUrl,
    evidenceText: evidenceText || undefined,
    bioText: bioText || undefined,
    matchedBioKeywords: matchBioKeywords(text, input.bioKeywords),
    matchedHashtags: [...new Set([...matchHashtags(text, input.hashtags), ...declaredTags])],
    region: cleanText(item.region ?? item.neighborhood ?? item.city, 120) || undefined,
    dateISO,
    personCheck: 'confirmar_ao_abrir',
  };
}

/** Candidato a partir de @ informado pelo operador (sem afirmar bio). */
export function manualCandidate(handle: string, input: PeopleSearchInput): PeopleCandidate | null {
  const username = normalizeUsername(handle);
  if (!username) return null;
  return {
    username,
    displayName: `@${username}`,
    profileUrl: `https://www.instagram.com/${username}/`,
    origin: 'manual',
    evidenceText: `Perfil informado manualmente para o serviço "${input.service}".`,
    matchedBioKeywords: [],
    matchedHashtags: [],
    region: input.neighborhood || input.city || undefined,
    personCheck: 'informado_pelo_operador',
  };
}

/** Serviço sintético da busca, para pontuar mesmo sem serviço cadastrado. */
export function serviceFromSearch(input: PeopleSearchInput): ServiceProfile {
  const regions = [input.subNeighborhood, input.neighborhood, input.city]
    .map((r) => (r || '').trim())
    .filter(Boolean);
  return {
    id: 'busca-pessoas',
    name: input.service.trim() || 'Serviço procurado',
    description: '',
    category: '',
    segment: input.service.trim(),
    audience: 'pessoas físicas',
    problems: [],
    needs: input.bioKeywords,
    keywords: [
      ...input.bioKeywords,
      ...input.hashtags.map((t) => normalizeHashtag(t)),
      input.service.trim(),
    ].filter(Boolean),
    negativeKeywords: [],
    regions,
    modality: 'presencial',
    objections: [],
    arguments: [],
  };
}

/** Transforma o candidato em lead com evidências datadas e com fonte. */
export function candidateToLead(
  candidate: PeopleCandidate,
  input: PeopleSearchInput,
  now: Date = new Date(),
): LeadInput {
  const dateISO = candidate.dateISO || now.toISOString();
  const evidences: LeadInput['evidences'] = [];
  if (candidate.bioText) {
    evidences.push({
      id: `bio-${candidate.username}`,
      type: 'other',
      text: `Bio pública indexada: ${candidate.bioText}`,
      dateISO,
      source: 'pesquisa_web_publica',
      url: candidate.sourceUrl,
      region: candidate.region,
      geoConfidence: candidate.region ? 'moderada' : undefined,
    });
  }
  if (candidate.evidenceText) {
    evidences.push({
      id: `ev-${candidate.username}`,
      type: candidate.origin === 'manual' ? 'manual' : 'mention',
      text: candidate.evidenceText,
      dateISO,
      source:
        candidate.origin === 'web_publica'
          ? 'pesquisa_web_publica'
          : candidate.origin === 'manual'
            ? 'informado_pelo_operador'
            : 'base_existente',
      url: candidate.sourceUrl,
      region: candidate.region,
      geoConfidence: candidate.region ? 'moderada' : undefined,
    });
  }
  if (candidate.matchedHashtags.length) {
    evidences.push({
      id: `tag-${candidate.username}`,
      type: 'other',
      text: `Hashtags de interesse encontradas: ${candidate.matchedHashtags.join(' ')}`,
      dateISO,
      source: 'pesquisa_web_publica',
      url: candidate.sourceUrl,
    });
  }
  return {
    id: `pessoa-${candidate.username}`,
    displayName: candidate.displayName,
    username: candidate.username,
    instagramUrl: candidate.profileUrl,
    region: candidate.region || input.neighborhood || input.city || undefined,
    evidences,
    stage: 'lead_encontrado',
    tags: ['busca_pessoas', ...candidate.matchedHashtags],
  };
}

/**
 * Pontua e ordena os candidatos pela nota 0–100 de prioridade.
 * Remove duplicados pelo @, quem está na lista de não-contatar e quem
 * já é cliente; marca quem já está na base em vez de duplicar.
 */
export function rankPeopleCandidates(params: {
  candidates: PeopleCandidate[];
  input: PeopleSearchInput;
  services?: ServiceProfile[];
  model?: ScoringModel;
  existingLeads?: LeadInput[];
  blockedUsernames?: string[];
  now?: Date;
}): RankedPerson[] {
  const { input } = params;
  const now = params.now ?? new Date();
  const model = params.model ?? DEFAULT_MODEL;
  const services = params.services?.length ? params.services : [serviceFromSearch(input)];
  const targetRegions = [input.subNeighborhood, input.neighborhood, input.city]
    .map((r) => (r || '').trim())
    .filter(Boolean);
  const blocked = new Set(
    (params.blockedUsernames || [])
      .map((u) => normalizeUsername(u))
      .filter((u): u is string => Boolean(u)),
  );
  const existingByUsername = new Map<string, LeadInput>();
  for (const lead of params.existingLeads || []) {
    const username = normalizeUsername(lead.username || '');
    if (username) existingByUsername.set(username, lead);
    if (username && (lead.doNotContact || lead.alreadyClient)) blocked.add(username);
  }

  const seen = new Set<string>();
  const ranked: RankedPerson[] = [];
  for (const candidate of params.candidates) {
    if (seen.has(candidate.username) || blocked.has(candidate.username)) continue;
    seen.add(candidate.username);
    const existing = existingByUsername.get(candidate.username);
    const lead = existing
      ? { ...existing, evidences: existing.evidences?.length ? existing.evidences : candidateToLead(candidate, input, now).evidences }
      : candidateToLead(candidate, input, now);
    const result = scoreLead(lead, services, model, targetRegions, { now });
    if (result.blocked) continue;
    ranked.push({
      candidate,
      lead,
      priorityScore: result.score,
      classification: result.classification,
      confidenceScore: result.confidenceScore,
      confidence: result.confidence,
      insufficientData: result.insufficientData,
      bestServiceName: result.bestService?.serviceName || input.service || null,
      breakdown: result.breakdown,
      explanation: result.explanation,
      alreadyInBase: Boolean(existing),
    });
  }
  const limit = Math.min(
    Math.max(1, input.limit || PEOPLE_SEARCH_DEFAULT_LIMIT),
    PEOPLE_SEARCH_MAX_LIMIT,
  );
  return ranked
    .sort((a, b) => b.priorityScore - a.priorityScore || b.confidenceScore - a.confidenceScore)
    .slice(0, limit);
}

/** Rótulo da nota para o cartão (prioridade, não promessa estatística). */
export function priorityLabel(classification: LeadScore['classification']): string {
  return {
    muito_quente: 'Muito quente',
    quente: 'Quente',
    morno: 'Morno',
    frio: 'Frio',
    baixa_prioridade: 'Baixa prioridade',
  }[classification];
}
