/**
 * Social Selling Intelligence — motor puro, determinístico e reutilizável
 * (front e back). Sem dependências, sem rede, sem IA: toda decisão é
 * explicável a partir das evidências passadas. Nunca inventa dado ausente:
 * ausência vira sinalização de insuficiência, não estimativa disfarçada.
 */

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

export type GeoConfidence = 'declarada' | 'alta' | 'moderada' | 'baixa' | 'desconhecida';

export type EvidenceType =
  | 'like'
  | 'follow'
  | 'comment'
  | 'story_reply'
  | 'dm'
  | 'save'
  | 'share'
  | 'profile_visit'
  | 'mention'
  | 'review'
  | 'manual'
  | 'other';

export interface Evidence {
  id: string;
  type: EvidenceType;
  text?: string;
  dateISO: string;
  source: string;
  url?: string;
  region?: string;
  geoConfidence?: GeoConfidence;
}

export type Modality = 'presencial' | 'online' | 'hibrido';

export interface ServiceProfile {
  id: string;
  name: string;
  description: string;
  category: string;
  segment: string;
  audience: string;
  problems: string[];
  needs: string[];
  keywords: string[];
  negativeKeywords: string[];
  regions: string[];
  modality: Modality;
  price?: number;
  salesUrl?: string;
  whatsappUrl?: string;
  objections: string[];
  arguments: string[];
  isDemo?: boolean;
}

export type LeadStage =
  | 'novo'
  | 'engajado'
  | 'conversa_iniciada'
  | 'qualificado'
  | 'proposta_enviada'
  | 'convertido'
  | 'cliente'
  | 'perdido';

export interface LeadInput {
  id: string;
  displayName: string;
  username?: string;
  instagramUrl?: string;
  /** Telefone opcional, usado só para deduplicação. */
  phone?: string;
  region?: string;
  evidences: Evidence[];
  relationship?: string;
  stage?: LeadStage | string;
  tags?: string[];
  lastContactAt?: string;
  contactCount?: number;
  doNotContact?: boolean;
  alreadyClient?: boolean;
  convertedValue?: number;
  proposalValue?: number;
  /** Modo Demonstração: dado sintético, nunca misturar com leads reais. */
  isDemo?: boolean;
  synthetic?: boolean;
}

export interface ScoringWeights {
  intencao: number;
  servico: number;
  geo: number;
  recencia: number;
  engajamento: number;
  necessidade: number;
  relacionamento: number;
  evidencias: number;
}

export interface DecayPoint {
  days: number;
  /** Percentual do sinal que resta naquele ponto (0-100). */
  percent: number;
}

export type DecayCurve = DecayPoint[];

export interface ScoringModel {
  id: string;
  name: string;
  weights: ScoringWeights;
  decayCurve: DecayCurve;
  version: number;
}

export type ManifestationCategory =
  | 'interesse_generico'
  | 'interesse_recorrente'
  | 'necessidade_declarada'
  | 'problema_relatado'
  | 'busca_orientacao'
  | 'busca_solucao'
  | 'pedido_recomendacao'
  | 'intencao_compra'
  | 'intencao_contratacao'
  | 'interesse_explicito_servico'
  | 'desinteresse';

export type LeadClassification =
  | 'muito_quente'
  | 'quente'
  | 'morno'
  | 'frio'
  | 'baixa_prioridade';

export interface ManifestationResult {
  category: ManifestationCategory;
  /** Relevância comercial 0-100 (curtida genérica ≈ 5; pedido explícito = 100). */
  relevance: number;
  confidence: number;
  matchedTerms: string[];
  problems: string[];
  problemLabels: string[];
  isNegative: boolean;
  explanation: string;
}

export interface GeoResult {
  score: number;
  confidence: GeoConfidence;
  matchedRegions: string[];
  excludedMatches: string[];
  evidences: string[];
  explanation: string;
}

export interface ServiceMatch {
  serviceId: string;
  serviceName: string;
  score: number;
  compatible: boolean;
  reasons: string[];
  matchedProblems: string[];
  matchedKeywords: string[];
  negativeHits: string[];
}

export interface CriterionBreakdown {
  score: number;
  weight: number;
  points: number;
  explanation: string;
}

export interface ScorePenalty {
  code: string;
  label: string;
  points: number;
}

export interface LeadScore {
  leadId: string;
  score: number;
  rawScore: number;
  classification: LeadClassification;
  confidence: 'alta' | 'media' | 'baixa';
  confidenceScore: number;
  insufficientData: boolean;
  insufficiencyReasons: string[];
  breakdown: Record<keyof ScoringWeights, CriterionBreakdown>;
  manifestations: Array<{ evidenceId: string; result: ManifestationResult }>;
  serviceMatches: ServiceMatch[];
  bestService: ServiceMatch | null;
  geo: GeoResult;
  signals: {
    recencyDays: number | null;
    frequency30d: number;
    velocityPerWeek: number;
    trend: 'acelerando' | 'estavel' | 'esfriando' | 'sem_dados';
    brandAffinity: number;
    contactFatigue: 'baixa' | 'media' | 'alta';
  };
  penalties: ScorePenalty[];
  blocked: boolean;
  explanation: string[];
  recommendedAction: string;
}

export interface ContentItem {
  id: string;
  title: string;
  topics: string[];
  problems?: string[];
  serviceIds?: string[];
  url?: string;
  format?: string;
}

// ---------------------------------------------------------------------------
// Normalização e léxico pt-BR
// ---------------------------------------------------------------------------

const ABBREVIATIONS: Record<string, string> = {
  'p/': 'para',
  qto: 'quanto',
  qt: 'quanto',
  vc: 'voce',
  vcs: 'voces',
  tbm: 'tambem',
  pq: 'porque',
  hj: 'hoje',
  msg: 'mensagem',
  obg: 'obrigado',
  pfv: 'por favor',
  pf: 'por favor',
  dms: 'demais',
  mt: 'muito',
  mto: 'muito',
  ta: 'esta',
  to: 'estou',
  ne: 'nao e',
  adestrdor: 'adestrador',
  adestramemto: 'adestramento',
  adestrameto: 'adestramento',
  adestador: 'adestrador',
  cachoro: 'cachorro',
  caxorro: 'cachorro',
  gatinho: 'gato',
  gatinha: 'gato',
  doguinho: 'cachorro',
  dog: 'cachorro',
  pet: 'cachorro',
};

/** Minúsculas, sem acentos, abreviações/erros comuns expandidos. */
export function normalizeText(text: string): string {
  let out = (text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  out = out.replace(/p\//g, 'para ');
  out = out.replace(/[a-z0-9]+/g, (word) => ABBREVIATIONS[word] ?? word);
  return out.replace(/\s+/g, ' ').trim();
}

export interface ProblemPattern {
  id: string;
  label: string;
  patterns: RegExp[];
  synonyms: string[];
}

export const PROBLEM_LEXICON: ProblemPattern[] = [
  {
    id: 'puxa_coleira',
    label: 'Puxa na coleira/guia no passeio',
    patterns: [/puxa(ndo)? (muito )?(na|a)? ?(coleira|guia)/, /(coleira|guia).{0,20}puxa/, /me arrasta (no|durante o) passeio/, /passeio (e|eh) (um )?(caos|terror|pesadelo)/],
    synonyms: ['puxa na coleira', 'puxa na guia', 'arrasta no passeio', 'passeio sem puxar'],
  },
  {
    id: 'reatividade_caes',
    label: 'Reatividade/latidos para outros cães',
    patterns: [/late (para|pra|pro) (outros )?(caes|cachorros)/, /reativ[oa]/, /avanca (em|para|nos) (outros )?(caes|cachorros|pessoas)/, /rosna (para|pra)/, /quer (atacar|morder) (outros|todo)/, /nao (pode|consegue) ver (outro )?(cao|cachorro)/],
    synonyms: ['late para outros cães', 'reatividade', 'avança em outros cães', 'reativo no passeio'],
  },
  {
    id: 'latidos_excessivos',
    label: 'Latidos excessivos',
    patterns: [/late (muito|demais|sem parar|o dia todo|a noite toda)/, /latindo (muito|sem parar|demais)/, /latido(s)? (excessivo|constante|incessante)/, /nao para de latir/],
    synonyms: ['late muito', 'latindo sem parar', 'latidos excessivos'],
  },
  {
    id: 'xixi_fora_lugar',
    label: 'Xixi/cocô fora do lugar',
    patterns: [/xixi (fora|no sofa|na cama|no tapete|pela casa|em todo)/, /(faz|fazendo) xixi (fora|no|na|pela)/, /urina(ndo)? fora/, /coco fora do lugar/, /marca (territorio|a casa|os moveis)/, /nao (usa|acerta) (o )?(tapete higienico|banheirinho|jornal)/],
    synonyms: ['xixi fora do lugar', 'faz xixi no sofá', 'marca território', 'não acerta o tapete higiênico'],
  },
  {
    id: 'destruicao_sozinho',
    label: 'Destrói/chora quando fica sozinho',
    patterns: [/destroi.{0,30}(sozinho|sozinha|quando (eu )?saio|em casa)/, /(quando|ao) fica(r)? sozinh[oa].{0,30}(destroi|chora|late|come)/, /ansiedade de separacao/, /come(u)? (o )?(sofa|movel|porta|chinelo|parede)/, /chora (muito )?(quando|ao) (eu )?(saio|sair)/, /nao (consegue|pode) ficar sozinh[oa]/],
    synonyms: ['destrói quando fica sozinho', 'ansiedade de separação', 'chora quando saio', 'come o sofá'],
  },
  {
    id: 'gatos_brigando',
    label: 'Gatos brigando / adaptação entre gatos',
    patterns: [/gatos? (brigando|brigam|se pegando|se atacando)/, /brig(a|ando) (com|entre) (o |os )?gatos?/, /nao (se )?aceita(m)? (o )?(novo )?gato/, /adaptacao (de|entre) gatos/, /gato (bate|ataca|persegue) (no|o) outro/],
    synonyms: ['gatos brigando', 'adaptação de gatos', 'gato não aceita o outro'],
  },
  {
    id: 'filhote_mordendo',
    label: 'Filhote mordendo / educação inicial',
    patterns: [/filhote (morde|mordendo|destroi|chora)/, /morde(ndo)? (minha |a )?(mao|pe|perna|roupa)/, /mordidinhas/, /filhote (novo|de \d+ meses)/],
    synonyms: ['filhote mordendo', 'morde a mão', 'educação de filhote'],
  },
  {
    id: 'pula_nas_pessoas',
    label: 'Pula nas pessoas/visitas',
    patterns: [/pula (em|nas|na) (todo mundo|pessoas|visitas|gente)/, /pulando (em|nas) (pessoas|visitas)/, /nao (consegue|para de) pular/],
    synonyms: ['pula nas visitas', 'pula em todo mundo'],
  },
  {
    id: 'medo_barulho',
    label: 'Medo de barulho/fogos/trovão',
    patterns: [/medo de (fogos|trovao|barulho|chuva|moto|aspirador)/, /se esconde (com|quando) (fogos|trovao|barulho)/, /treme (de medo|com fogos|com trovao)/, /(muito )?medros[oa]/],
    synonyms: ['medo de fogos', 'medo de trovão', 'se esconde com barulho'],
  },
  {
    id: 'agressividade',
    label: 'Agressividade/mordidas',
    patterns: [/ja mordeu/, /mordeu (meu|minha|o|a|uma|um)/, /agressiv[oa]/, /ataca (pessoas|visitas|criancas)/, /rosna (para|pra) (mim|gente|visita|crianca)/],
    synonyms: ['já mordeu', 'agressivo', 'ataca visitas'],
  },
  {
    id: 'nao_vem_quando_chama',
    label: 'Não vem quando chama / não obedece',
    patterns: [/nao vem quando (chama|chamo)/, /nao obedece/, /ignora (quando chamo|meus comandos)/, /so obedece (com|quando tem) (petisco|comida)/],
    synonyms: ['não vem quando chama', 'não obedece', 'ignora comandos'],
  },
  {
    id: 'foge_portao',
    label: 'Foge pelo portão/porta',
    patterns: [/foge (pelo|quando abre|da porta|do portao)/, /fugiu (de casa|pelo portao|pela porta)/, /escapa (quando|pela porta|pelo portao)/],
    synonyms: ['foge pelo portão', 'escapa pela porta'],
  },
  {
    id: 'arranha_moveis',
    label: 'Gato arranha móveis',
    patterns: [/arranha(ndo)? (o |os )?(sofa|moveis|cadeira)/, /arranhou (o sofa|os moveis)/],
    synonyms: ['arranha o sofá', 'arranha móveis'],
  },
  {
    id: 'guarda_recursos',
    label: 'Guarda comida/brinquedo',
    patterns: [/guarda (a )?(comida|racao|brinquedo|osso)/, /rosna (perto|quando chega perto) (da comida|do pote)/, /nao deixa (chegar perto|pegar) (a comida|o brinquedo|o pote)/],
    synonyms: ['guarda comida', 'rosna perto do pote'],
  },
];

export function detectProblems(text: string): ProblemPattern[] {
  const normalized = normalizeText(text);
  return PROBLEM_LEXICON.filter((p) => p.patterns.some((re) => re.test(normalized)));
}

// ---------------------------------------------------------------------------
// Classificação de manifestação
// ---------------------------------------------------------------------------

const RELEVANCE: Record<ManifestationCategory, number> = {
  desinteresse: 0,
  interesse_generico: 5,
  interesse_recorrente: 20,
  necessidade_declarada: 45,
  problema_relatado: 55,
  busca_orientacao: 65,
  busca_solucao: 75,
  pedido_recomendacao: 80,
  intencao_compra: 88,
  intencao_contratacao: 95,
  interesse_explicito_servico: 100,
};

interface Rule {
  category: ManifestationCategory;
  patterns: RegExp[];
  label: string;
}

/** Ordem = prioridade (a manifestação mais forte vence). */
const RULES: Rule[] = [
  {
    category: 'desinteresse',
    label: 'desinteresse explícito',
    patterns: [/nao (tenho|quero|preciso) (interesse|disso|desse servico)/, /sem interesse/, /pare de (me )?(mandar|enviar|chamar)/, /nao me (chama|mande|envie)/, /dispenso/, /ja (resolvi|contratei outro|tenho adestrador)/, /nao quero (adestramento|contratar|esse servico)/, /sai fora|me deixa em paz/],
  },
  {
    category: 'interesse_explicito_servico',
    label: 'solicitação explícita do serviço',
    patterns: [/quero (contratar )?(seu|o seu|teu) (adestramento|treinamento|servico|acompanhamento|clube|curso)/, /quero (comecar|iniciar) (as aulas|o adestramento|o treinamento|com voce)/, /quero fechar com voce/, /preciso (urgente|urgentemente) de (um )?(adestrador|treinador|comportamentalista)/, /quero (adestramento|treinamento) (domiciliar|em casa|presencial|online)/, /pode (me )?(passar|enviar) (o )?(link|contrato) (de|para) (contratar|fechar|comecar)/],
  },
  {
    category: 'intencao_contratacao',
    label: 'intenção de contratar profissional',
    patterns: [/quero contratar/, /vou contratar/, /preciso contratar/, /contratar (um |uma )?(adestrador|treinador|comportamentalista|profissional)/, /procuro (um |uma )?(adestrador|treinador|comportamentalista)/, /busco (um |uma )?(adestrador|treinador)/, /agendar (uma )?(aula|avaliacao|consulta|horario)/, /marcar (uma )?(aula|avaliacao|horario)/, /tem (horario|vaga|agenda) (para|pra|essa semana|na semana)/, /atende (na|no|em) (minha casa|domicilio|a domicilio)/],
  },
  {
    category: 'intencao_compra',
    label: 'intenção de compra/preço',
    patterns: [/quanto (custa|e|fica|sai)/, /qual (o |e o )?(valor|preco|investimento)/, /quero comprar/, /como (compro|faco para comprar|assino)/, /link (de|para) (compra|pagamento|assinar)/, /formas? de pagamento/, /parcela(m)? (em|no cartao)/, /aceita (pix|cartao)/, /preco (do|da|de)/],
  },
  {
    category: 'pedido_recomendacao',
    label: 'pedido de recomendação',
    patterns: [/alguem (conhece|indica|sabe)/, /(quem|me) indica/, /indicacao de (adestrador|treinador|profissional)/, /recomendacao de (adestrador|treinador)/, /conhecem (algum|um) (adestrador|treinador)/],
  },
  {
    category: 'busca_solucao',
    label: 'busca ativa de solução',
    patterns: [/como (resolvo|resolver|faco para (parar|resolver|corrigir|melhorar))/, /o que (eu )?faco para/, /preciso de ajuda (com|para|urgente)/, /alguem (me )?ajuda/, /tem (solucao|jeito) (para|pra)/, /nao sei (mais )?o que fazer/, /me ajuda (com|a)/],
  },
  {
    category: 'busca_orientacao',
    label: 'busca de orientação/dica',
    patterns: [/alguma dica/, /me da uma dica/, /orientacao (sobre|para|com)/, /como (ensino|ensinar|treino|treinar|acostumo|socializo)/, /tenho uma duvida/, /pode me (explicar|orientar|aconselhar)/, /o que voce (recomenda|acha|indica)/],
  },
  {
    category: 'necessidade_declarada',
    label: 'necessidade declarada',
    patterns: [/preciso (melhorar|treinar|educar|corrigir|mudar)/, /(meu|minha) (cachorro|cao|gato|filhote) precisa (aprender|melhorar|de)/, /precisamos (de ajuda|melhorar|treinar)/, /necessito/, /quero (melhorar|mudar|corrigir) (o comportamento|isso|esse comportamento)/],
  },
  {
    category: 'interesse_recorrente',
    label: 'interesse recorrente no conteúdo',
    patterns: [/sempre (acompanho|assisto|salvo|vejo)/, /acompanho (sempre|todos os dias|seu conteudo|voce)/, /salvo (todos|tudo|sempre)/, /assisto (todos|tudo|sempre)/, /adoro (seu|o seu) conteudo/, /seu conteudo (me ajuda|sempre me ajuda)/],
  },
  {
    category: 'interesse_generico',
    label: 'interação genérica',
    patterns: [/^(adorei|amei|curti|lindo|linda|fofo|fofa|top|parabens|muito bom|legal|show|perfeito|maravilhoso|❤️|😍|👏)+[!. ]*$/, /que (lindo|fofo|gracinha)/],
  },
];

export function classifyManifestation(text: string, evidenceType?: EvidenceType): ManifestationResult {
  const normalized = normalizeText(text ?? '');
  const problems = detectProblems(text ?? '');
  const base = {
    problems: problems.map((p) => p.id),
    problemLabels: problems.map((p) => p.label),
  };

  if (!normalized) {
    const category: ManifestationCategory =
      evidenceType === 'like' || evidenceType === 'follow' || evidenceType === 'profile_visit'
        ? 'interesse_generico'
        : 'interesse_generico';
    return {
      ...base,
      category,
      relevance: evidenceType === 'like' ? 5 : 8,
      confidence: 40,
      matchedTerms: [],
      isNegative: false,
      explanation: 'Sem texto: apenas interação registrada, relevância mínima e baixa confiança.',
    };
  }

  for (const rule of RULES) {
    const hit = rule.patterns.find((re) => re.test(normalized));
    if (hit) {
      // Problema relatado junto de busca de solução reforça, não rebaixa.
      const boost = problems.length > 0 && rule.category !== 'desinteresse' ? Math.min(5, problems.length * 2) : 0;
      return {
        ...base,
        category: rule.category,
        relevance: Math.min(100, RELEVANCE[rule.category] + (rule.category === 'interesse_explicito_servico' ? 0 : boost)),
        confidence: 90,
        matchedTerms: [normalized.match(hit)?.[0] ?? rule.label],
        isNegative: rule.category === 'desinteresse',
        explanation: `Texto indica ${rule.label}${problems.length ? `; problema detectado: ${base.problemLabels.join(', ')}` : ''}.`,
      };
    }
  }

  if (problems.length > 0) {
    return {
      ...base,
      category: 'problema_relatado',
      relevance: Math.min(70, RELEVANCE.problema_relatado + (problems.length - 1) * 5),
      confidence: 85,
      matchedTerms: problems.flatMap((p) => p.synonyms.slice(0, 1)),
      isNegative: false,
      explanation: `Relata problema concreto: ${base.problemLabels.join(', ')}, sem pedir solução explicitamente.`,
    };
  }

  if (/(adestrador|adestramento|treinamento|comportamentalista|clube petflow|petflow)/.test(normalized)) {
    return {
      ...base,
      category: 'interesse_recorrente',
      relevance: 30,
      confidence: 60,
      matchedTerms: ['menção ao serviço/profissional'],
      isNegative: false,
      explanation: 'Menciona o serviço/profissional, mas sem intenção declarada.',
    };
  }

  return {
    ...base,
    category: 'interesse_generico',
    relevance: 10,
    confidence: 50,
    matchedTerms: [],
    isNegative: false,
    explanation: 'Interação sem sinal comercial identificável no texto.',
  };
}

export function classifyEvidence(evidence: Evidence): ManifestationResult {
  return classifyManifestation(evidence.text ?? '', evidence.type);
}

// ---------------------------------------------------------------------------
// Regiões (RJ) e geoScore
// ---------------------------------------------------------------------------

export const KNOWN_REGIONS_RJ = [
  'Grande Tijuca',
  'Tijuca',
  'Vila Isabel',
  'Andaraí',
  'Grajaú',
  'Maracanã',
  'Praça da Bandeira',
  'Alto da Boa Vista',
  'Rio Comprido',
  'Zona Sul',
  'Leblon',
  'Ipanema',
  'Copacabana',
  'Botafogo',
  'Flamengo',
  'Laranjeiras',
  'Catete',
  'Barra da Tijuca',
  'Recreio dos Bandeirantes',
  'Jacarepaguá',
  'Freguesia (Jacarepaguá)',
  'Méier',
  'Zona Norte',
  'Centro',
  'Niterói',
] as const;

/** Hierarquia: região-mãe → bairros contidos. Barra da Tijuca NÃO é Tijuca. */
export const REGION_HIERARCHY: Record<string, string[]> = {
  'grande tijuca': ['tijuca', 'vila isabel', 'andarai', 'grajau', 'maracana', 'praca da bandeira', 'alto da boa vista', 'rio comprido'],
  'zona sul': ['leblon', 'ipanema', 'copacabana', 'botafogo', 'flamengo', 'laranjeiras', 'catete', 'gavea', 'jardim botanico', 'lagoa', 'humaita', 'urca'],
  jacarepagua: ['freguesia jacarepagua', 'taquara', 'tanque', 'curicica', 'cidade de deus'],
  'zona norte': ['meier', 'vila isabel', 'andarai', 'grajau', 'maracana', 'tijuca', 'engenho novo', 'cachambi', 'todos os santos'],
};

const REGION_ALIASES: Record<string, string> = {
  recreio: 'recreio dos bandeirantes',
  barra: 'barra da tijuca',
  freguesia: 'freguesia jacarepagua',
  'praca saens pena': 'tijuca',
  'saens pena': 'tijuca',
  'sao cristovao': 'sao cristovao',
};

export function normalizeRegion(region: string): string {
  const n = normalizeText(region).replace(/[()]/g, '').replace(/\s+/g, ' ').trim();
  return REGION_ALIASES[n] ?? n;
}

function regionMatches(candidate: string, target: string): boolean {
  const c = normalizeRegion(candidate);
  const t = normalizeRegion(target);
  if (c === t) return true;
  if ((REGION_HIERARCHY[t] ?? []).includes(c)) return true;
  if ((REGION_HIERARCHY[c] ?? []).includes(t)) return true;
  return false;
}

export interface RegionEvidence {
  region: string;
  confidence?: GeoConfidence;
  text?: string;
}

const VISIT_PATTERN = /(fui|passei|visitei|estive|de ferias|a passeio|so de passagem|trabalho (la|ai)|fui visitar)/;
const RESIDENCE_PATTERN = /(moro|resido|morando|sou d[aeo]|minha casa (e|fica)|vivo) (em|na|no|aqui)/;

function inferGeoConfidence(item: RegionEvidence, occurrences: number): GeoConfidence {
  if (item.confidence) return item.confidence;
  const text = normalizeText(item.text ?? '');
  if (text && RESIDENCE_PATTERN.test(text)) return 'declarada';
  if (text && VISIT_PATTERN.test(text)) return 'baixa';
  if (occurrences >= 2) return 'alta';
  return 'moderada';
}

const GEO_SCORE_BY_CONFIDENCE: Record<GeoConfidence, number> = {
  declarada: 100,
  alta: 90,
  moderada: 75,
  baixa: 35,
  desconhecida: 30,
};

/**
 * Compatibilidade geográfica 0-100 com confiança separada.
 * Visita/menção fraca não é residência: confiança baixa e score reduzido.
 * Sem região conhecida: score neutro-baixo (30) e confiança desconhecida —
 * ausência de dado não é incompatibilidade.
 */
export function geoScore(
  evidenceRegions: Array<string | RegionEvidence>,
  targetRegions: string[],
  excludedRegions: string[] = [],
): GeoResult {
  const items: RegionEvidence[] = (evidenceRegions ?? [])
    .map((r) => (typeof r === 'string' ? { region: r } : r))
    .filter((r) => r.region && r.region.trim());

  if (items.length === 0) {
    return {
      score: GEO_SCORE_BY_CONFIDENCE.desconhecida,
      confidence: 'desconhecida',
      matchedRegions: [],
      excludedMatches: [],
      evidences: [],
      explanation: 'Nenhuma evidência de região: compatibilidade desconhecida, não incompatível.',
    };
  }

  const counts = new Map<string, number>();
  for (const item of items) {
    const key = normalizeRegion(item.region);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const evidences: string[] = [];
  const matchedRegions: string[] = [];
  const excludedMatches: string[] = [];
  let bestScore = 0;
  let bestConfidence: GeoConfidence = 'desconhecida';
  let knownOutsideTarget = false;

  for (const item of items) {
    const confidence = inferGeoConfidence(item, counts.get(normalizeRegion(item.region)) ?? 1);
    const excluded = excludedRegions.some((ex) => regionMatches(item.region, ex));
    const matched = targetRegions.some((t) => regionMatches(item.region, t));
    evidences.push(`${item.region} (confiança ${confidence})`);
    if (excluded) {
      excludedMatches.push(item.region);
      continue;
    }
    if (matched) {
      matchedRegions.push(item.region);
      const score = GEO_SCORE_BY_CONFIDENCE[confidence];
      if (score > bestScore) {
        bestScore = score;
        bestConfidence = confidence;
      }
    } else if (confidence !== 'baixa') {
      knownOutsideTarget = true;
    }
  }

  if (excludedMatches.length > 0 && matchedRegions.length === 0) {
    return {
      score: 0,
      confidence: bestConfidence === 'desconhecida' ? 'moderada' : bestConfidence,
      matchedRegions,
      excludedMatches,
      evidences,
      explanation: `Região em lista de exclusão: ${excludedMatches.join(', ')}.`,
    };
  }

  if (matchedRegions.length > 0) {
    return {
      score: bestScore,
      confidence: bestConfidence,
      matchedRegions: [...new Set(matchedRegions)],
      excludedMatches,
      evidences,
      explanation:
        bestConfidence === 'baixa'
          ? `Menção fraca a ${matchedRegions[0]} (visita/passagem não comprova residência): score reduzido.`
          : `Região compatível (${[...new Set(matchedRegions)].join(', ')}) com confiança ${bestConfidence}.`,
    };
  }

  return {
    score: knownOutsideTarget ? 15 : 30,
    confidence: knownOutsideTarget ? 'moderada' : 'baixa',
    matchedRegions,
    excludedMatches,
    evidences,
    explanation: knownOutsideTarget
      ? `Região conhecida fora da área-alvo: ${evidences.join('; ')}.`
      : `Apenas menção fraca de região fora da área-alvo: ${evidences.join('; ')}; não comprova residência.`,
  };
}

// ---------------------------------------------------------------------------
// Decay temporal
// ---------------------------------------------------------------------------

export const DEFAULT_DECAY_CURVE: DecayCurve = [
  { days: 0, percent: 100 },
  { days: 7, percent: 90 },
  { days: 15, percent: 75 },
  { days: 30, percent: 55 },
  { days: 60, percent: 30 },
  { days: 90, percent: 15 },
  { days: 180, percent: 5 },
];

/** Fator 0-1 do sinal após `ageDays`, interpolado linearmente na curva. */
export function decayFactor(ageDays: number, curve: DecayCurve = DEFAULT_DECAY_CURVE): number {
  if (!Number.isFinite(ageDays) || ageDays <= 0) return 1;
  const points = [...curve].sort((a, b) => a.days - b.days);
  if (points.length === 0) return 1;
  if (ageDays <= points[0].days) return clamp01(points[0].percent / 100);
  for (let i = 1; i < points.length; i++) {
    if (ageDays <= points[i].days) {
      const prev = points[i - 1];
      const span = points[i].days - prev.days || 1;
      const t = (ageDays - prev.days) / span;
      return clamp01((prev.percent + t * (points[i].percent - prev.percent)) / 100);
    }
  }
  // Além do último ponto: extrapola o último trecho até zero.
  const last = points[points.length - 1];
  const prev = points[points.length - 2] ?? { days: 0, percent: 100 };
  const slope = (last.percent - prev.percent) / Math.max(1, last.days - prev.days);
  return clamp01((last.percent + slope * (ageDays - last.days)) / 100);
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

function clamp100(n: number): number {
  return Math.max(0, Math.min(100, n));
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function ageInDays(dateISO: string, now: Date = new Date()): number | null {
  const time = Date.parse(dateISO);
  if (!Number.isFinite(time)) return null;
  return Math.max(0, (now.getTime() - time) / 86_400_000);
}

// ---------------------------------------------------------------------------
// Pesos / modelo
// ---------------------------------------------------------------------------

export const DEFAULT_WEIGHTS: ScoringWeights = {
  intencao: 25,
  servico: 20,
  geo: 20,
  recencia: 10,
  engajamento: 10,
  necessidade: 5,
  relacionamento: 5,
  evidencias: 5,
};

export const DEFAULT_MODEL: ScoringModel = {
  id: 'modelo-padrao',
  name: 'Modelo padrão Social Selling',
  weights: { ...DEFAULT_WEIGHTS },
  decayCurve: DEFAULT_DECAY_CURVE.map((p) => ({ ...p })),
  version: 1,
};

export function validateWeights(weights: ScoringWeights): { valid: boolean; total: number; errors: string[] } {
  const errors: string[] = [];
  const entries = Object.entries(weights ?? {}) as Array<[keyof ScoringWeights, number]>;
  let total = 0;
  for (const key of Object.keys(DEFAULT_WEIGHTS) as Array<keyof ScoringWeights>) {
    const value = weights?.[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) errors.push(`Peso "${key}" ausente ou inválido.`);
    else if (value < 0) errors.push(`Peso "${key}" não pode ser negativo.`);
    else total += value;
  }
  if (entries.length === 0) errors.push('Nenhum peso informado.');
  if (Math.abs(total - 100) > 0.001) errors.push(`A soma dos pesos é ${round1(total)}; deve ser exatamente 100.`);
  return { valid: errors.length === 0, total: round1(total), errors };
}

/** Cópia profunda do modelo padrão (restaurar padrões). */
export function restoreDefaultModel(): ScoringModel {
  return {
    ...DEFAULT_MODEL,
    weights: { ...DEFAULT_MODEL.weights },
    decayCurve: DEFAULT_MODEL.decayCurve.map((p) => ({ ...p })),
  };
}

export const restoreModel = restoreDefaultModel;

function normalizedWeights(weights: ScoringWeights): ScoringWeights {
  const total = (Object.values(weights) as number[]).reduce((a, b) => a + Math.max(0, b || 0), 0);
  if (total <= 0) return { ...DEFAULT_WEIGHTS };
  const out = {} as ScoringWeights;
  for (const key of Object.keys(DEFAULT_WEIGHTS) as Array<keyof ScoringWeights>) {
    out[key] = (Math.max(0, weights[key] || 0) / total) * 100;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Matching de serviços
// ---------------------------------------------------------------------------

function phraseMatches(normalizedCorpus: string, phrase: string): boolean {
  const p = normalizeText(phrase);
  if (!p) return false;
  if (normalizedCorpus.includes(p)) return true;
  const tokens = p.split(' ').filter((t) => t.length > 2 && !['para', 'com', 'sem', 'dos', 'das', 'que'].includes(t));
  return tokens.length > 1 && tokens.every((t) => normalizedCorpus.includes(t));
}

export function matchServices(lead: LeadInput, services: ServiceProfile[]): ServiceMatch[] {
  const corpus = normalizeText(
    [...(lead.evidences ?? []).map((e) => e.text ?? ''), ...(lead.tags ?? [])].join(' . '),
  );
  const leadProblems = new Set((lead.evidences ?? []).flatMap((e) => detectProblems(e.text ?? '').map((p) => p.id)));

  return (services ?? [])
    .map((service) => {
      const reasons: string[] = [];
      const negativeHits = service.negativeKeywords.filter((k) => phraseMatches(corpus, k));
      const matchedProblems = service.problems.filter(
        (p) => leadProblems.has(p) || phraseMatches(corpus, p.replace(/_/g, ' ')),
      );
      const matchedKeywords = service.keywords.filter((k) => phraseMatches(corpus, k));
      const matchedNeeds = service.needs.filter((n) => phraseMatches(corpus, n));

      let score = corpus ? 5 : 0;
      if (matchedProblems.length) {
        score += Math.min(50, matchedProblems.length * 25);
        reasons.push(`Problema compatível: ${matchedProblems.join(', ')}.`);
      }
      if (matchedKeywords.length) {
        score += Math.min(30, matchedKeywords.length * 10);
        reasons.push(`Termos citados: ${matchedKeywords.slice(0, 4).join(', ')}.`);
      }
      if (matchedNeeds.length) {
        score += Math.min(16, matchedNeeds.length * 8);
        reasons.push(`Necessidade compatível: ${matchedNeeds.slice(0, 3).join(', ')}.`);
      }
      if (lead.region && service.regions.length > 0) {
        if (service.regions.some((r) => regionMatches(lead.region as string, r))) {
          score += 10;
          reasons.push(`Região do lead (${lead.region}) está na área do serviço.`);
        } else if (service.modality === 'presencial') {
          score -= 15;
          reasons.push(`Região do lead (${lead.region}) fora da área presencial do serviço.`);
        } else {
          reasons.push('Serviço online/híbrido: região não limita o atendimento.');
        }
      } else if (service.regions.length === 0 || service.modality === 'online') {
        score += 4;
        reasons.push('Serviço sem restrição regional relevante.');
      }
      if (negativeHits.length) {
        score -= 60;
        reasons.push(`Palavra negativa presente (${negativeHits.join(', ')}): compatibilidade rebaixada.`);
      }
      if (!corpus) reasons.push('Sem texto de evidência para avaliar compatibilidade.');

      const finalScore = Math.round(clamp100(score));
      return {
        serviceId: service.id,
        serviceName: service.name,
        score: negativeHits.length ? Math.min(finalScore, 15) : finalScore,
        compatible: negativeHits.length === 0 && finalScore >= 40,
        reasons,
        matchedProblems,
        matchedKeywords,
        negativeHits,
      };
    })
    .sort((a, b) => b.score - a.score);
}

// ---------------------------------------------------------------------------
// Lead Score
// ---------------------------------------------------------------------------

export function classifyScore(score: number): LeadClassification {
  if (score >= 85) return 'muito_quente';
  if (score >= 70) return 'quente';
  if (score >= 50) return 'morno';
  if (score >= 25) return 'frio';
  return 'baixa_prioridade';
}

export interface ScoreOptions {
  now?: Date;
  excludedRegions?: string[];
}

const ENGAGEMENT_POINTS: Record<EvidenceType, number> = {
  like: 2,
  follow: 5,
  profile_visit: 4,
  comment: 12,
  save: 14,
  share: 16,
  story_reply: 18,
  dm: 22,
  mention: 12,
  review: 15,
  manual: 10,
  other: 5,
};

function relationshipScore(lead: LeadInput): { score: number; explanation: string } {
  const rel = normalizeText(`${lead.relationship ?? ''} ${lead.stage ?? ''}`);
  if (lead.alreadyClient || /cliente|convertido/.test(rel)) return { score: 100, explanation: 'Já é cliente (relacionamento máximo; prospecção não se aplica).' };
  if (/proposta/.test(rel)) return { score: 85, explanation: 'Proposta já enviada.' };
  if (/qualificado|conversa|dm|whatsapp/.test(rel)) return { score: 70, explanation: 'Conversa já iniciada/lead qualificado.' };
  if (/engajado|interagiu|comentou/.test(rel)) return { score: 55, explanation: 'Já interagiu com o perfil.' };
  if (/seguidor|segue/.test(rel)) return { score: 40, explanation: 'Segue o perfil.' };
  if (rel.trim()) return { score: 30, explanation: `Relacionamento registrado: ${lead.relationship ?? lead.stage}.` };
  return { score: 15, explanation: 'Sem relacionamento registrado.' };
}

export function isBlocked(lead: LeadInput): {
  blocked: boolean;
  blockedForProspecting: boolean;
  reasons: string[];
} {
  const reasons: string[] = [];
  if (lead.doNotContact) reasons.push('Marcado como não contatar (opt-out).');
  const disinterest = (lead.evidences ?? []).some((e) => classifyEvidence(e).category === 'desinteresse');
  if (disinterest) reasons.push('Manifestou desinteresse explicitamente.');
  const blocked = reasons.length > 0;
  if (lead.alreadyClient) reasons.push('Já é cliente: fora da fila de prospecção.');
  return { blocked, blockedForProspecting: blocked || Boolean(lead.alreadyClient), reasons };
}

export function scoreLead(
  lead: LeadInput,
  services: ServiceProfile[],
  model: ScoringModel = DEFAULT_MODEL,
  targetRegions?: string[],
  options: ScoreOptions = {},
): LeadScore {
  const now = options.now ?? new Date();
  const evidences = [...(lead.evidences ?? [])].sort((a, b) => Date.parse(b.dateISO) - Date.parse(a.dateISO));
  const manifestations = evidences.map((e) => ({ evidenceId: e.id, result: classifyEvidence(e) }));
  const weightsCheck = validateWeights(model.weights);
  const weights = normalizedWeights(model.weights);

  const ages = evidences.map((e) => ageInDays(e.dateISO, now));
  const validAges = ages.filter((a): a is number => a !== null);
  const recencyDays = validAges.length ? Math.min(...validAges) : null;

  // Intenção: manifestação mais forte, levemente atenuada pela idade dela
  // (a recência tem critério próprio; intenção antiga não some, esfria).
  let intention = 0;
  let intentionExplanation = 'Nenhuma manifestação registrada.';
  manifestations.forEach((m, i) => {
    const age = ages[i];
    const attenuated = m.result.relevance * (age === null ? 0.7 : 0.7 + 0.3 * decayFactor(age, model.decayCurve));
    if (attenuated > intention) {
      intention = attenuated;
      intentionExplanation = `Manifestação mais forte: ${m.result.category.replace(/_/g, ' ')} (relevância ${m.result.relevance}). ${m.result.explanation}`;
    }
  });

  const serviceMatches = matchServices(lead, services ?? []);
  const bestService = serviceMatches[0] ?? null;

  const regionEvidences: RegionEvidence[] = evidences
    .filter((e) => e.region)
    .map((e) => ({ region: e.region as string, confidence: e.geoConfidence, text: e.text }));
  if (lead.region && !regionEvidences.some((r) => normalizeRegion(r.region) === normalizeRegion(lead.region as string))) {
    regionEvidences.push({ region: lead.region, confidence: 'moderada' });
  }
  const targets =
    targetRegions && targetRegions.length
      ? targetRegions
      : [...new Set((services ?? []).flatMap((s) => s.regions))];
  const geo: GeoResult = targets.length
    ? geoScore(regionEvidences, targets, options.excludedRegions ?? [])
    : {
        score: 50,
        confidence: regionEvidences.length ? 'moderada' : 'desconhecida',
        matchedRegions: [],
        excludedMatches: [],
        evidences: regionEvidences.map((r) => r.region),
        explanation: 'Sem regiões-alvo configuradas: geo neutro (50), sem premiar nem penalizar.',
      };

  const recency = recencyDays === null ? 0 : decayFactor(recencyDays, model.decayCurve) * 100;

  const engagementRaw = evidences.reduce((sum, e, i) => {
    const age = ages[i];
    const decay = age === null ? 0.5 : decayFactor(age, model.decayCurve);
    return sum + ENGAGEMENT_POINTS[e.type] * (0.4 + 0.6 * decay);
  }, 0);
  const engagement = clamp100(engagementRaw);

  const distinctProblems = new Set(manifestations.flatMap((m) => m.result.problems));
  const hasProblem = manifestations.some((m) => m.result.category === 'problema_relatado' || m.result.problems.length > 0);
  const hasNeed = manifestations.some((m) => m.result.category === 'necessidade_declarada');
  const need = hasProblem ? clamp100(70 + distinctProblems.size * 10) : hasNeed ? 60 : evidences.length ? 15 : 0;

  const relationship = relationshipScore(lead);

  const textEvidences = evidences.filter((e) => (e.text ?? '').trim().length > 0).length;
  const distinctTypes = new Set(evidences.map((e) => e.type)).size;
  const withUrl = evidences.filter((e) => e.url).length;
  const evidenceQuality = clamp100(
    Math.min(40, evidences.length * 10) +
      Math.min(30, textEvidences * 12) +
      Math.min(20, distinctTypes * 7) +
      Math.min(10, withUrl * 5),
  );

  const criteria: Record<keyof ScoringWeights, { score: number; explanation: string }> = {
    intencao: { score: clamp100(intention), explanation: intentionExplanation },
    servico: {
      score: bestService?.score ?? 0,
      explanation: bestService
        ? `Melhor compatibilidade: ${bestService.serviceName} (${bestService.score}/100). ${bestService.reasons.join(' ')}`
        : 'Nenhum serviço cadastrado para comparar.',
    },
    geo: { score: geo.score, explanation: geo.explanation },
    recencia: {
      score: recency,
      explanation:
        recencyDays === null
          ? 'Sem data de evidência válida.'
          : `Última evidência há ${Math.round(recencyDays)} dia(s); fator de decay ${round1(decayFactor(recencyDays, model.decayCurve) * 100)}%.`,
    },
    engajamento: {
      score: engagement,
      explanation: `${evidences.length} evidência(s) em ${distinctTypes} tipo(s) de interação, ponderadas por tipo e idade.`,
    },
    necessidade: {
      score: need,
      explanation: hasProblem
        ? `Problema concreto relatado (${[...distinctProblems].join(', ') || 'sem detalhe'}).`
        : hasNeed
          ? 'Necessidade declarada sem problema detalhado.'
          : 'Nenhuma necessidade/problema relatado nas evidências.',
    },
    relacionamento: relationship,
    evidencias: {
      score: evidenceQuality,
      explanation: `${evidences.length} evidência(s), ${textEvidences} com texto, ${withUrl} com link de origem.`,
    },
  };

  const breakdown = {} as Record<keyof ScoringWeights, CriterionBreakdown>;
  let rawScore = 0;
  for (const key of Object.keys(DEFAULT_WEIGHTS) as Array<keyof ScoringWeights>) {
    const points = (criteria[key].score * weights[key]) / 100;
    rawScore += points;
    breakdown[key] = {
      score: round1(criteria[key].score),
      weight: round1(weights[key]),
      points: round1(points),
      explanation: criteria[key].explanation,
    };
  }

  // Negative scoring
  const penalties: ScorePenalty[] = [];
  const blockedInfo = isBlocked(lead);
  if (lead.doNotContact) penalties.push({ code: 'nao_contatar', label: 'Não contatar (opt-out)', points: -100 });
  else if (manifestations.some((m) => m.result.category === 'desinteresse'))
    penalties.push({ code: 'desinteresse', label: 'Desinteresse manifestado', points: -40 });
  if (lead.alreadyClient) penalties.push({ code: 'ja_cliente', label: 'Já é cliente (fora de prospecção)', points: -35 });
  if (geo.excludedMatches.length > 0)
    penalties.push({ code: 'regiao_excluida', label: `Região excluída (${geo.excludedMatches.join(', ')})`, points: -25 });
  else if (geo.confidence !== 'desconhecida' && geo.score <= 15)
    penalties.push({ code: 'regiao_incompativel', label: 'Região fora da área de atendimento', points: -15 });
  if (recencyDays !== null && recencyDays > 180) penalties.push({ code: 'sinal_antigo', label: 'Sinal com mais de 180 dias', points: -25 });
  else if (recencyDays !== null && recencyDays > 90) penalties.push({ code: 'sinal_antigo', label: 'Sinal com mais de 90 dias', points: -15 });

  const contactCount = lead.contactCount ?? 0;
  const lastContactAge = lead.lastContactAt ? ageInDays(lead.lastContactAt, now) : null;
  const contactFatigue: LeadScore['signals']['contactFatigue'] =
    contactCount >= 5 || (contactCount >= 3 && lastContactAge !== null && lastContactAge < 7)
      ? 'alta'
      : contactCount >= 3 || (contactCount >= 2 && lastContactAge !== null && lastContactAge < 14)
        ? 'media'
        : 'baixa';
  if (contactFatigue === 'alta') penalties.push({ code: 'fadiga_contato', label: `Fadiga de contato (${contactCount} contatos)`, points: -10 });
  else if (contactFatigue === 'media') penalties.push({ code: 'fadiga_contato', label: `Contatos repetidos recentes (${contactCount})`, points: -5 });

  let score = clamp100(rawScore + penalties.reduce((a, p) => a + p.points, 0));
  if (lead.doNotContact) score = 0;
  if (lead.alreadyClient) score = Math.min(score, 20);
  score = Math.round(score);

  // Confiança independente do score
  const insufficiencyReasons: string[] = [];
  if (evidences.length === 0) insufficiencyReasons.push('Nenhuma evidência registrada.');
  else if (evidences.length < 2) insufficiencyReasons.push('Apenas uma evidência: sinal isolado.');
  if (textEvidences === 0 && evidences.length > 0) insufficiencyReasons.push('Evidências sem texto (só interações).');
  if (geo.confidence === 'desconhecida') insufficiencyReasons.push('Região desconhecida.');
  if (geo.confidence === 'baixa') insufficiencyReasons.push('Região apenas por menção fraca/visita.');
  if (recencyDays === null && evidences.length > 0) insufficiencyReasons.push('Evidências sem data válida.');
  if (!bestService) insufficiencyReasons.push('Nenhum serviço para comparar compatibilidade.');

  const confidenceScore = Math.round(
    clamp100(
      Math.min(35, evidences.length * 12) +
        Math.min(25, textEvidences * 12) +
        (geo.confidence === 'declarada' || geo.confidence === 'alta' ? 20 : geo.confidence === 'moderada' ? 12 : geo.confidence === 'baixa' ? 4 : 0) +
        Math.min(20, distinctTypes * 7),
    ),
  );
  const confidence: LeadScore['confidence'] = confidenceScore >= 70 ? 'alta' : confidenceScore >= 40 ? 'media' : 'baixa';

  // Velocity / frequency / brand affinity
  const last7 = validAges.filter((a) => a <= 7).length;
  const prev7 = validAges.filter((a) => a > 7 && a <= 14).length;
  const last30 = validAges.filter((a) => a <= 30).length;
  const brandMentions = evidences.filter((e) =>
    /(petflow|gabriel|seu conteudo|seu trabalho|suas aulas|seu adestramento)/.test(normalizeText(e.text ?? '')),
  ).length;
  const brandAffinity = clamp100(
    brandMentions * 25 +
      evidences.filter((e) => e.type === 'save' || e.type === 'share').length * 12 +
      evidences.filter((e) => e.type === 'follow').length * 10 +
      (manifestations.some((m) => m.result.category === 'interesse_recorrente') ? 20 : 0),
  );

  const classification = classifyScore(score);
  const explanation: string[] = [
    `Score ${score}/100 (${classification.replace(/_/g, ' ')}), confiança ${confidence} (${confidenceScore}/100).`,
    ...(Object.keys(breakdown) as Array<keyof ScoringWeights>).map(
      (key) => `${key}: ${breakdown[key].score}/100 × peso ${breakdown[key].weight} = ${breakdown[key].points} pts. ${breakdown[key].explanation}`,
    ),
    ...penalties.map((p) => `Penalidade: ${p.label} (${p.points} pts).`),
    ...insufficiencyReasons.map((r) => `Dados insuficientes: ${r}`),
  ];
  if (!weightsCheck.valid) {
    explanation.push(`Pesos do modelo não somam 100 (${weightsCheck.total}); foram normalizados proporcionalmente para o cálculo.`);
  }

  const recommendedAction = lead.doNotContact
    ? 'Não contatar: opt-out registrado.'
    : blockedInfo.blocked
      ? 'Não abordar: desinteresse manifestado; manter fora da fila.'
      : lead.alreadyClient
        ? 'Já é cliente: tratar como relacionamento, não como prospecção.'
        : classification === 'muito_quente'
          ? 'Contato humano prioritário, após revisão das evidências.'
          : classification === 'quente'
            ? 'Abordagem humana personalizada em breve, após revisão.'
            : classification === 'morno'
              ? 'Nutrir com conteúdo útil e aguardar novo sinal antes de abordar.'
              : 'Sem abordagem ativa agora; monitorar novos sinais dentro das regras da plataforma.';

  return {
    leadId: lead.id,
    score,
    rawScore: round1(rawScore),
    classification,
    confidence,
    confidenceScore,
    insufficientData: insufficiencyReasons.length > 0,
    insufficiencyReasons,
    breakdown,
    manifestations,
    serviceMatches,
    bestService,
    geo,
    signals: {
      recencyDays: recencyDays === null ? null : Math.round(recencyDays),
      frequency30d: last30,
      velocityPerWeek: last7,
      trend: validAges.length === 0 ? 'sem_dados' : last7 > prev7 ? 'acelerando' : last7 < prev7 ? 'esfriando' : 'estavel',
      brandAffinity: Math.round(brandAffinity),
      contactFatigue,
    },
    penalties,
    blocked: blockedInfo.blockedForProspecting,
    explanation,
    recommendedAction,
  };
}

/** Simula novos pesos sem aplicar: compara score antes/depois por lead. */
export function simulateWeights(
  leads: LeadInput[],
  services: ServiceProfile[],
  candidateWeights: ScoringWeights,
  baseModel: ScoringModel = DEFAULT_MODEL,
  targetRegions?: string[],
  options: ScoreOptions = {},
): {
  valid: boolean;
  total: number;
  errors: string[];
  results: Array<{
    leadId: string;
    before: number;
    after: number;
    delta: number;
    classificationBefore: LeadClassification;
    classificationAfter: LeadClassification;
  }>;
  summary: { averageBefore: number | null; averageAfter: number | null; changedClassification: number };
} {
  const check = validateWeights(candidateWeights);
  const candidateModel: ScoringModel = { ...baseModel, weights: candidateWeights };
  const results = (leads ?? []).map((lead) => {
    const before = scoreLead(lead, services, baseModel, targetRegions, options);
    const after = scoreLead(lead, services, candidateModel, targetRegions, options);
    return {
      leadId: lead.id,
      before: before.score,
      after: after.score,
      delta: after.score - before.score,
      classificationBefore: before.classification,
      classificationAfter: after.classification,
    };
  });
  const avg = (values: number[]) => (values.length ? round1(values.reduce((a, b) => a + b, 0) / values.length) : null);
  return {
    valid: check.valid,
    total: check.total,
    errors: check.errors,
    results,
    summary: {
      averageBefore: avg(results.map((r) => r.before)),
      averageAfter: avg(results.map((r) => r.after)),
      changedClassification: results.filter((r) => r.classificationBefore !== r.classificationAfter).length,
    },
  };
}

// ---------------------------------------------------------------------------
// Deduplicação
// ---------------------------------------------------------------------------

function normalizeUsername(username?: string, instagramUrl?: string): string {
  const raw = (username ?? '').trim() || (instagramUrl ?? '').trim();
  if (!raw) return '';
  const fromUrl = raw.match(/instagram\.com\/([^/?#]+)/i)?.[1];
  return normalizeText(fromUrl ?? raw).replace(/^@/, '').replace(/\s+/g, '');
}

function normalizePhone(phone?: string): string {
  const digits = (phone ?? '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-11) : '';
}

export function dedupeLeads(leads: LeadInput[]): {
  unique: LeadInput[];
  duplicates: Array<{ keptId: string; duplicateIds: string[]; reasons: string[] }>;
  removedCount: number;
} {
  const list = leads ?? [];
  const parent = list.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const union = (a: number, b: number) => {
    parent[find(a)] = find(b);
  };
  const reasonsByRoot = new Map<number, Set<string>>();

  const keysOf = (lead: LeadInput): Array<{ key: string; reason: string }> => {
    const keys: Array<{ key: string; reason: string }> = [];
    const username = normalizeUsername(lead.username, lead.instagramUrl);
    if (username) keys.push({ key: `user:${username}`, reason: `mesmo username (@${username})` });
    const phone = normalizePhone(lead.phone);
    if (phone) keys.push({ key: `phone:${phone}`, reason: 'mesmo telefone' });
    if (lead.displayName && lead.region) {
      keys.push({
        key: `name:${normalizeText(lead.displayName)}|${normalizeRegion(lead.region)}`,
        reason: 'mesmo nome e região',
      });
    }
    return keys;
  };

  const seen = new Map<string, number>();
  list.forEach((lead, i) => {
    for (const { key, reason } of keysOf(lead)) {
      const previous = seen.get(key);
      if (previous !== undefined) {
        union(previous, i);
        const root = find(i);
        if (!reasonsByRoot.has(root)) reasonsByRoot.set(root, new Set());
        reasonsByRoot.get(root)?.add(reason);
      } else {
        seen.set(key, i);
      }
    }
  });

  const groups = new Map<number, number[]>();
  list.forEach((_, i) => {
    const root = find(i);
    groups.set(root, [...(groups.get(root) ?? []), i]);
  });

  const unique: LeadInput[] = [];
  const duplicates: Array<{ keptId: string; duplicateIds: string[]; reasons: string[] }> = [];

  for (const [root, indexes] of groups) {
    const group = indexes.map((i) => list[i]);
    const kept = group.reduce((best, lead) => (lead.evidences.length > best.evidences.length ? lead : best), group[0]);
    if (group.length === 1) {
      unique.push(kept);
      continue;
    }
    const evidenceById = new Map<string, Evidence>();
    for (const lead of group) for (const e of lead.evidences) if (!evidenceById.has(e.id)) evidenceById.set(e.id, e);
    unique.push({
      ...kept,
      username: kept.username ?? group.find((l) => l.username)?.username,
      phone: kept.phone ?? group.find((l) => l.phone)?.phone,
      region: kept.region ?? group.find((l) => l.region)?.region,
      evidences: [...evidenceById.values()],
      tags: [...new Set(group.flatMap((l) => l.tags ?? []))],
      contactCount: Math.max(...group.map((l) => l.contactCount ?? 0)),
      doNotContact: group.some((l) => l.doNotContact),
      alreadyClient: group.some((l) => l.alreadyClient),
      lastContactAt: group.map((l) => l.lastContactAt).filter(Boolean).sort().at(-1),
    });
    duplicates.push({
      keptId: kept.id,
      duplicateIds: group.filter((l) => l.id !== kept.id).map((l) => l.id),
      reasons: [...(reasonsByRoot.get(root) ?? new Set(['identidade coincidente']))],
    });
  }

  return { unique, duplicates, removedCount: list.length - unique.length };
}

// ---------------------------------------------------------------------------
// Busca em linguagem natural (fallback determinístico, sem IA)
// ---------------------------------------------------------------------------

export interface NaturalSearchResult {
  original: string;
  regions: string[];
  expandedRegions: string[];
  problems: string[];
  problemLabels: string[];
  services: string[];
  keywords: string[];
  variations: string[];
  suggestedNegativeKeywords: string[];
  intention: ManifestationCategory;
  modality: Modality | null;
  audience: string | null;
  explanation: string[];
}

const SERVICE_TERMS: Array<{ serviceId: string; patterns: RegExp[] }> = [
  { serviceId: 'adestramento-domiciliar-caes', patterns: [/adestramento domiciliar/, /adestrador (em casa|a domicilio|domiciliar)/, /treinamento em casa/] },
  { serviceId: 'adestramento-domiciliar-gatos', patterns: [/adestramento (de|para) gatos/, /comportamento felino/, /gatos? em casa/] },
  { serviceId: 'consultoria-online', patterns: [/consultoria online/, /atendimento online/, /videochamada/, /por video/] },
  { serviceId: 'passeio-calmo', patterns: [/passeio calmo/, /passear sem puxar/, /puxa na (coleira|guia)/] },
  { serviceId: 'filhote-bem-educado', patterns: [/filhote/, /educacao (de|do) filhote/] },
  { serviceId: 'gatos-em-harmonia', patterns: [/gatos brigando/, /adaptacao de gatos/, /gatos em harmonia/] },
  { serviceId: 'reatividade-latidos', patterns: [/reativ/, /late para outros/, /latidos/] },
  { serviceId: 'ansiedade-separacao', patterns: [/ansiedade de separacao/, /fica sozinho/, /destroi/] },
  { serviceId: 'higiene-xixi', patterns: [/xixi fora/, /tapete higienico/] },
  { serviceId: 'clube-petflow-360', patterns: [/clube petflow/, /petflow 360/, /assinatura/] },
  { serviceId: 'treinamentos-online', patterns: [/treinamento(s)? online/, /curso online/, /aulas gravadas/] },
];

const STOPWORDS = new Set(
  'quero buscar procura procurando pessoas pessoa quem alguem com para pra que meu minha seu sua dos das uma uns umas por pelo pela sobre onde quando como mais muito ajuda preciso necessito encontrar achar mostrar listar traga traz encontre busque'.split(' '),
);

export function parseNaturalSearch(text: string): NaturalSearchResult {
  const original = text ?? '';
  let normalized = normalizeText(original);
  const explanation: string[] = [];

  // Regiões: mais longas primeiro (Barra da Tijuca antes de Tijuca).
  const regions: string[] = [];
  const regionCandidates = [...KNOWN_REGIONS_RJ, 'Recreio', 'Barra', 'Freguesia', 'Saens Peña']
    .sort((a, b) => b.length - a.length);
  for (const candidate of regionCandidates) {
    const needle = normalizeText(candidate);
    const idx = normalized.indexOf(needle);
    if (idx >= 0) {
      const canonical =
        candidate === 'Recreio'
          ? 'Recreio dos Bandeirantes'
          : candidate === 'Barra'
            ? 'Barra da Tijuca'
            : candidate === 'Freguesia'
              ? 'Freguesia (Jacarepaguá)'
              : candidate === 'Saens Peña'
                ? 'Tijuca'
                : candidate;
      if (!regions.includes(canonical)) regions.push(canonical);
      normalized = `${normalized.slice(0, idx)} ${normalized.slice(idx + needle.length)}`;
    }
  }
  const expandedRegions = [
    ...new Set(
      regions.flatMap((r) => {
        const children = REGION_HIERARCHY[normalizeRegion(r)] ?? [];
        return [r, ...children.map((c) => KNOWN_REGIONS_RJ.find((k) => normalizeRegion(k) === c) ?? c)];
      }),
    ),
  ];
  if (regions.length) explanation.push(`Regiões identificadas: ${regions.join(', ')}.`);

  const problems = detectProblems(original);
  if (problems.length) explanation.push(`Problemas identificados: ${problems.map((p) => p.label).join(', ')}.`);

  const services = SERVICE_TERMS.filter((s) => s.patterns.some((re) => re.test(normalizeText(original)))).map(
    (s) => s.serviceId,
  );
  if (services.length) explanation.push(`Serviços relacionados: ${services.join(', ')}.`);

  const intention = classifyManifestation(original).category;
  explanation.push(`Intenção interpretada: ${intention.replace(/_/g, ' ')}.`);

  const modality: Modality | null = /online|videochamada|por video|remoto/.test(normalizeText(original))
    ? 'online'
    : /domiciliar|em casa|presencial|a domicilio/.test(normalizeText(original))
      ? 'presencial'
      : null;

  const audience = /\bgatos?\b/.test(normalizeText(original))
    ? 'tutores de gatos'
    : /\b(caes|cachorro|filhote)\b/.test(normalizeText(original))
      ? 'tutores de cães'
      : null;

  const keywords = [
    ...new Set(
      normalizeText(original)
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length > 3 && !STOPWORDS.has(w)),
    ),
  ].slice(0, 12);

  const variations = [
    ...new Set([
      ...problems.flatMap((p) => p.synonyms),
      ...(services.length ? ['adestrador', 'adestramento', 'treinador de cães', 'comportamentalista'] : []),
      ...regions.map((r) => `adestrador ${r}`),
    ]),
  ].slice(0, 20);

  const suggestedNegativeKeywords = [
    'grátis',
    'emprego',
    'vaga de adestrador',
    'curso para adestrador',
    'veterinário',
    'hotelzinho',
    'creche para cães',
    'adoção',
    'comprar filhote',
    'raça para vender',
  ];

  return {
    original,
    regions,
    expandedRegions,
    problems: problems.map((p) => p.id),
    problemLabels: problems.map((p) => p.label),
    services,
    keywords,
    variations,
    suggestedNegativeKeywords,
    intention,
    modality,
    audience,
    explanation,
  };
}

// ---------------------------------------------------------------------------
// Demonstração (dados sintéticos, claramente identificados)
// ---------------------------------------------------------------------------

const GRANDE_TIJUCA = ['Grande Tijuca', 'Tijuca', 'Vila Isabel', 'Andaraí', 'Grajaú', 'Maracanã'];
const PRESENCIAL_RJ = [...GRANDE_TIJUCA, 'Zona Sul', 'Niterói'];

function demoService(partial: Omit<ServiceProfile, 'isDemo' | 'objections' | 'arguments'> & Partial<ServiceProfile>): ServiceProfile {
  return {
    objections: ['Preço', 'Falta de tempo para treinar', 'Dúvida se funciona para o pet dele'],
    arguments: ['Método sem força ou trauma, baseado em neurociência', 'Acompanhamento entre as aulas', 'Plano feito para a rotina da família'],
    ...partial,
    isDemo: true,
  };
}

export const DEMO_SERVICES: ServiceProfile[] = [
  demoService({
    id: 'adestramento-domiciliar-caes', name: 'Adestramento domiciliar para cães',
    description: 'Aulas presenciais na casa do tutor para comportamento e obediência de cães.',
    category: 'Presencial', segment: 'Cães', audience: 'Tutores de cães',
    problems: ['puxa_coleira', 'reatividade_caes', 'latidos_excessivos', 'pula_nas_pessoas', 'nao_vem_quando_chama', 'foge_portao', 'agressividade', 'medo_barulho', 'guarda_recursos'],
    needs: ['cachorro calmo em casa', 'obediência no dia a dia', 'passeio tranquilo'],
    keywords: ['adestrador', 'adestramento domiciliar', 'adestramento em casa', 'treinador de cães', 'aula em casa'],
    negativeKeywords: ['emprego', 'curso para adestrador', 'hotelzinho', 'creche'],
    regions: PRESENCIAL_RJ, modality: 'presencial',
  }),
  demoService({
    id: 'adestramento-domiciliar-gatos', name: 'Adestramento domiciliar para gatos',
    description: 'Aulas presenciais para comportamento felino e convivência em casa.',
    category: 'Presencial', segment: 'Gatos', audience: 'Tutores de gatos',
    problems: ['gatos_brigando', 'xixi_fora_lugar', 'arranha_moveis', 'agressividade'],
    needs: ['gatos convivendo bem', 'rotina felina equilibrada'],
    keywords: ['adestrador de gatos', 'comportamento felino', 'adestramento de gatos'],
    negativeKeywords: ['emprego', 'banho e tosa'],
    regions: PRESENCIAL_RJ, modality: 'presencial',
  }),
  demoService({
    id: 'consultoria-online', name: 'Consultoria comportamental online',
    description: 'Consulta por videochamada para cães e gatos, com plano de treino.',
    category: 'Online', segment: 'Cães e gatos', audience: 'Tutores em qualquer cidade',
    problems: ['destruicao_sozinho', 'latidos_excessivos', 'xixi_fora_lugar', 'medo_barulho', 'gatos_brigando', 'filhote_mordendo'],
    needs: ['orientação sem sair de casa', 'plano de treino personalizado'],
    keywords: ['consultoria online', 'atendimento online', 'videochamada', 'comportamentalista online'],
    negativeKeywords: ['emprego', 'grátis'],
    regions: [], modality: 'online',
  }),
  demoService({
    id: 'passeio-calmo', name: 'Treinamento Passeio Calmo',
    description: 'Treinamento online para passeios sem puxar na guia e com menos reatividade.',
    category: 'Treinamento online', segment: 'Cães', audience: 'Tutores de cães que puxam no passeio',
    problems: ['puxa_coleira', 'reatividade_caes'],
    needs: ['passeio sem puxar', 'passeio tranquilo'],
    keywords: ['passeio calmo', 'puxa na coleira', 'puxa na guia', 'passear sem puxar'],
    negativeKeywords: ['coleira para comprar', 'guia retrátil'],
    regions: [], modality: 'online',
  }),
  demoService({
    id: 'filhote-bem-educado', name: 'Treinamento Filhote Bem-Educado',
    description: 'Educação inicial do filhote: mordidas, xixi, socialização e rotina.',
    category: 'Treinamento online', segment: 'Filhotes', audience: 'Tutores de filhotes',
    problems: ['filhote_mordendo', 'xixi_fora_lugar', 'destruicao_sozinho'],
    needs: ['educar o filhote', 'filhote calmo em casa'],
    keywords: ['filhote', 'educação de filhote', 'filhote mordendo'],
    negativeKeywords: ['comprar filhote', 'filhote para vender', 'adoção'],
    regions: [], modality: 'online',
  }),
  demoService({
    id: 'gatos-em-harmonia', name: 'Treinamento Gatos em Harmonia',
    description: 'Adaptação e convivência entre gatos da mesma casa.',
    category: 'Treinamento online', segment: 'Gatos', audience: 'Tutores de mais de um gato',
    problems: ['gatos_brigando', 'xixi_fora_lugar', 'arranha_moveis'],
    needs: ['gatos convivendo bem', 'adaptação de novo gato'],
    keywords: ['gatos brigando', 'adaptação de gatos', 'gatos em harmonia'],
    negativeKeywords: ['adoção', 'gato para doar'],
    regions: [], modality: 'online',
  }),
  demoService({
    id: 'reatividade-latidos', name: 'Programa Reatividade e Latidos',
    description: 'Acompanhamento para cães reativos e latidos excessivos.',
    category: 'Presencial', segment: 'Cães', audience: 'Tutores de cães reativos',
    problems: ['reatividade_caes', 'latidos_excessivos', 'agressividade'],
    needs: ['cachorro calmo perto de outros cães', 'menos latidos'],
    keywords: ['reatividade', 'late para outros cães', 'latidos excessivos', 'cachorro reativo'],
    negativeKeywords: ['coleira antilatido', 'choque'],
    regions: PRESENCIAL_RJ, modality: 'hibrido',
  }),
  demoService({
    id: 'ansiedade-separacao', name: 'Programa Ansiedade de Separação',
    description: 'Plano gradual para o pet ficar sozinho sem destruir nem chorar.',
    category: 'Híbrido', segment: 'Cães e gatos', audience: 'Tutores que trabalham fora',
    problems: ['destruicao_sozinho', 'latidos_excessivos'],
    needs: ['ficar sozinho tranquilo', 'parar de destruir a casa'],
    keywords: ['ansiedade de separação', 'destrói quando fica sozinho', 'chora quando saio'],
    negativeKeywords: ['hotelzinho', 'creche'],
    regions: PRESENCIAL_RJ, modality: 'hibrido',
  }),
  demoService({
    id: 'higiene-xixi', name: 'Programa Higiene e Xixi no Lugar Certo',
    description: 'Ensino do local certo para xixi/cocô de cães e gatos.',
    category: 'Online', segment: 'Cães e gatos', audience: 'Tutores com problema de higiene em casa',
    problems: ['xixi_fora_lugar'],
    needs: ['xixi no lugar certo', 'usar o tapete higiênico'],
    keywords: ['xixi fora do lugar', 'tapete higiênico', 'marca território'],
    negativeKeywords: ['tapete para comprar', 'fralda'],
    regions: [], modality: 'online',
  }),
  demoService({
    id: 'socializacao', name: 'Socialização guiada',
    description: 'Socialização segura com pessoas, cães e ambientes novos.',
    category: 'Presencial', segment: 'Cães', audience: 'Tutores de cães medrosos ou filhotes',
    problems: ['medo_barulho', 'reatividade_caes', 'filhote_mordendo'],
    needs: ['cachorro confiante', 'conviver com outros cães'],
    keywords: ['socialização', 'cachorro medroso', 'medo de barulho'],
    negativeKeywords: ['creche', 'parcão'],
    regions: PRESENCIAL_RJ, modality: 'presencial',
  }),
  demoService({
    id: 'obediencia-basica', name: 'Obediência básica e comandos',
    description: 'Comandos essenciais: vem, senta, fica, deita e foco no tutor.',
    category: 'Presencial', segment: 'Cães', audience: 'Tutores de cães',
    problems: ['nao_vem_quando_chama', 'pula_nas_pessoas', 'foge_portao'],
    needs: ['obediência no dia a dia', 'vir quando chama'],
    keywords: ['obediência', 'comandos', 'não obedece', 'vem quando chama'],
    negativeKeywords: ['emprego'],
    regions: PRESENCIAL_RJ, modality: 'presencial',
  }),
  demoService({
    id: 'clube-petflow-360', name: 'Clube PetFlow 360',
    description: 'Assinatura com biblioteca de protocolos, vídeos e acompanhamento no PetFlow Smart.',
    category: 'Assinatura', segment: 'Cães e gatos', audience: 'Tutores que querem treinar em casa',
    problems: ['puxa_coleira', 'latidos_excessivos', 'xixi_fora_lugar', 'destruicao_sozinho', 'gatos_brigando'],
    needs: ['treinar em casa com orientação', 'protocolos passo a passo'],
    keywords: ['clube petflow', 'petflow 360', 'assinatura', 'protocolos'],
    negativeKeywords: ['grátis', 'pirata'],
    regions: [], modality: 'online',
  }),
  demoService({
    id: 'treinamentos-online', name: 'Treinamentos individuais online (PetFlow)',
    description: 'Treinamentos gravados individuais com acesso vitalício.',
    category: 'Treinamento online', segment: 'Cães e gatos', audience: 'Tutores autodidatas',
    problems: ['puxa_coleira', 'filhote_mordendo', 'gatos_brigando'],
    needs: ['aprender no meu ritmo', 'treino em casa'],
    keywords: ['treinamento online', 'curso online', 'aulas gravadas'],
    negativeKeywords: ['grátis', 'pirata'],
    regions: [], modality: 'online',
  }),
];

function daysAgoISO(days: number, now: Date): string {
  return new Date(now.getTime() - days * 86_400_000).toISOString();
}

/** Leads 100% sintéticos para o modo Demonstração (isDemo/synthetic). */
export function createDemoLeads(now: Date = new Date()): LeadInput[] {
  const demo = { isDemo: true, synthetic: true } as const;
  const ev = (
    id: string,
    type: EvidenceType,
    daysAgo: number,
    text?: string,
    region?: string,
    geoConfidence?: GeoConfidence,
  ): Evidence => ({
    id,
    type,
    text,
    dateISO: daysAgoISO(daysAgo, now),
    source: 'demo_sintetico',
    region,
    geoConfidence,
  });

  return [
    {
      ...demo, id: 'demo-lead-1', displayName: 'Exemplo fictício 1 — tutora na Tijuca',
      username: 'exemplo1.demo', region: 'Tijuca', relationship: 'seguidor', stage: 'conversa_iniciada',
      evidences: [
        ev('demo-1a', 'comment', 2, 'Meu cachorro puxa na coleira e late pra outros cães, moro na Tijuca. Quero contratar seu adestramento domiciliar, como começo?', 'Tijuca', 'declarada'),
        ev('demo-1b', 'save', 3, undefined, 'Tijuca', 'moderada'),
        ev('demo-1c', 'dm', 1, 'Quanto custa e tem horário essa semana? Moro perto da Saens Peña.', 'Tijuca', 'declarada'),
      ],
    },
    {
      ...demo, id: 'demo-lead-2', displayName: 'Exemplo fictício 2 — tutor em Vila Isabel',
      username: 'exemplo2.demo', region: 'Vila Isabel', relationship: 'seguidor',
      evidences: [
        ev('demo-2a', 'comment', 4, 'Alguém conhece um adestrador em Vila Isabel? Meu filhote morde minha mão o tempo todo.', 'Vila Isabel', 'declarada'),
        ev('demo-2b', 'story_reply', 2, 'Preciso de ajuda com o xixi fora do lugar dele.', 'Vila Isabel', 'moderada'),
      ],
    },
    {
      ...demo, id: 'demo-lead-3', displayName: 'Exemplo fictício 3 — tutora de gatos no Grajaú',
      username: 'exemplo3.demo', region: 'Grajaú',
      evidences: [
        ev('demo-3a', 'comment', 6, 'Meus gatos brigando toda noite aqui no Grajaú, alguma dica?', 'Grajaú', 'moderada'),
        ev('demo-3b', 'like', 5),
      ],
    },
    {
      ...demo, id: 'demo-lead-4', displayName: 'Exemplo fictício 4 — destruição no Maracanã',
      username: 'exemplo4.demo', region: 'Maracanã',
      evidences: [
        ev('demo-4a', 'comment', 10, 'Ele destrói tudo quando fica sozinho, já comeu o sofá. Como resolvo?', 'Maracanã', 'moderada'),
      ],
    },
    {
      ...demo, id: 'demo-lead-5', displayName: 'Exemplo fictício 5 — só curtiu',
      username: 'exemplo5.demo',
      evidences: [ev('demo-5a', 'like', 1), ev('demo-5b', 'comment', 1, 'Que fofo! 😍')],
    },
    {
      ...demo, id: 'demo-lead-6', displayName: 'Exemplo fictício 6 — sinal antigo na Barra',
      username: 'exemplo6.demo', region: 'Barra da Tijuca',
      evidences: [
        ev('demo-6a', 'comment', 150, 'Procuro adestrador, meu cachorro late muito. Moro na Barra da Tijuca.', 'Barra da Tijuca', 'declarada'),
      ],
    },
    {
      ...demo, id: 'demo-lead-7', displayName: 'Exemplo fictício 7 — desinteresse',
      username: 'exemplo7.demo', region: 'Andaraí', doNotContact: false,
      evidences: [ev('demo-7a', 'dm', 3, 'Não tenho interesse, pare de mandar mensagem por favor.', 'Andaraí', 'moderada')],
    },
    {
      ...demo, id: 'demo-lead-8', displayName: 'Exemplo fictício 8 — visita à Tijuca',
      username: 'exemplo8.demo',
      evidences: [
        ev('demo-8a', 'comment', 5, 'Fui passear na Tijuca no fim de semana e vi seu post, meu cachorro puxa na guia também.', 'Tijuca', 'baixa'),
      ],
    },
  ];
}

export const DEMO_LEADS: LeadInput[] = createDemoLeads();

// ---------------------------------------------------------------------------
// Agregações, dashboard, aprendizado, conteúdo e abordagem
// ---------------------------------------------------------------------------

export interface RegionAggregate {
  region: string;
  leadCount: number;
  /** Média do Lead Score quando serviços são passados; senão, proxy de intenção/recência. */
  averageScore: number;
  scoreIsProxy: boolean;
  hotCount: number;
  blockedCount: number;
  topProblems: Array<{ problem: string; count: number }>;
  opportunityScore: number;
}

export function aggregateByRegion(
  leads: LeadInput[],
  services: ServiceProfile[] = [],
  model: ScoringModel = DEFAULT_MODEL,
  targetRegions?: string[],
  options: ScoreOptions = {},
): RegionAggregate[] {
  const now = options.now ?? new Date();
  const groups = new Map<string, LeadInput[]>();
  for (const lead of leads ?? []) {
    const region = lead.region ?? lead.evidences.find((e) => e.region)?.region ?? 'Sem região identificada';
    groups.set(region, [...(groups.get(region) ?? []), lead]);
  }

  return [...groups.entries()]
    .map(([region, group]) => {
      const scores = group.map((lead) => {
        if (services.length) return scoreLead(lead, services, model, targetRegions, options).score;
        const best = Math.max(0, ...lead.evidences.map((e) => classifyEvidence(e).relevance));
        const age = Math.min(...lead.evidences.map((e) => ageInDays(e.dateISO, now) ?? 999));
        return Math.round(best * 0.7 + decayFactor(age, model.decayCurve) * 30);
      });
      const problemCounts = new Map<string, number>();
      for (const lead of group)
        for (const e of lead.evidences)
          for (const p of detectProblems(e.text ?? '')) problemCounts.set(p.id, (problemCounts.get(p.id) ?? 0) + 1);
      const averageScore = scores.length ? round1(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
      const hotCount = scores.filter((s) => s >= 70).length;
      return {
        region,
        leadCount: group.length,
        averageScore,
        scoreIsProxy: services.length === 0,
        hotCount,
        blockedCount: group.filter((l) => isBlocked(l).blockedForProspecting).length,
        topProblems: [...problemCounts.entries()]
          .map(([problem, count]) => ({ problem, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 5),
        opportunityScore: Math.round(clamp100(averageScore * 0.7 + Math.min(30, hotCount * 10))),
      };
    })
    .sort((a, b) => b.opportunityScore - a.opportunityScore);
}

/**
 * Estatísticas só dos dados passados. Sem serviços, não há Lead Score:
 * campos de score retornam null em vez de número inventado.
 */
export function dashboardStats(
  leads: LeadInput[],
  services: ServiceProfile[] = [],
  model: ScoringModel = DEFAULT_MODEL,
  targetRegions?: string[],
  options: ScoreOptions = {},
): {
  totalLeads: number;
  demoLeads: number;
  blocked: number;
  alreadyClients: number;
  averageScore: number | null;
  byClassification: Record<LeadClassification, number> | null;
  insufficientData: number | null;
  byRegion: RegionAggregate[];
  convertedCount: number;
  conversionRate: number | null;
  convertedValueTotal: number | null;
  pipelineValueTotal: number | null;
} {
  const list = leads ?? [];
  const scored = services.length ? list.map((l) => scoreLead(l, services, model, targetRegions, options)) : null;
  const byClassification = scored
    ? scored.reduce(
        (acc, s) => ({ ...acc, [s.classification]: acc[s.classification] + 1 }),
        { muito_quente: 0, quente: 0, morno: 0, frio: 0, baixa_prioridade: 0 } as Record<LeadClassification, number>,
      )
    : null;
  const converted = list.filter((l) => (l.convertedValue ?? 0) > 0 || l.stage === 'convertido' || l.stage === 'cliente');
  const withConvertedValue = list.filter((l) => typeof l.convertedValue === 'number');
  const withProposalValue = list.filter((l) => typeof l.proposalValue === 'number');

  return {
    totalLeads: list.length,
    demoLeads: list.filter((l) => l.isDemo || l.synthetic).length,
    blocked: list.filter((l) => isBlocked(l).blocked).length,
    alreadyClients: list.filter((l) => l.alreadyClient).length,
    averageScore: scored && scored.length ? round1(scored.reduce((a, s) => a + s.score, 0) / scored.length) : null,
    byClassification,
    insufficientData: scored ? scored.filter((s) => s.insufficientData).length : null,
    byRegion: aggregateByRegion(list, services, model, targetRegions, options),
    convertedCount: converted.length,
    conversionRate: list.length ? round1((converted.length / list.length) * 100) : null,
    convertedValueTotal: withConvertedValue.length
      ? round1(withConvertedValue.reduce((a, l) => a + (l.convertedValue ?? 0), 0))
      : null,
    pipelineValueTotal: withProposalValue.length
      ? round1(withProposalValue.reduce((a, l) => a + (l.proposalValue ?? 0), 0))
      : null,
  };
}

/**
 * Sugestões de ajuste de pesos a partir de conversões reais passadas.
 * Apenas sugestão: nunca aplica; exige aprovação do administrador.
 */
export function learningInsights(
  leads: LeadInput[],
  services: ServiceProfile[] = [],
  model: ScoringModel = DEFAULT_MODEL,
  targetRegions?: string[],
  options: ScoreOptions = {},
): {
  sufficient: boolean;
  requiresAdminApproval: true;
  applied: false;
  convertedCount: number;
  totalLeads: number;
  suggestedWeights: ScoringWeights | null;
  rationale: string[];
} {
  const list = leads ?? [];
  const converted = list.filter((l) => (l.convertedValue ?? 0) > 0 || l.stage === 'convertido' || l.stage === 'cliente');
  const base = { requiresAdminApproval: true as const, applied: false as const, convertedCount: converted.length, totalLeads: list.length };

  if (!services.length) {
    return { ...base, sufficient: false, suggestedWeights: null, rationale: ['Sem serviços cadastrados não há breakdown para comparar convertidos e não convertidos.'] };
  }
  if (converted.length < 5 || list.length < 10) {
    return {
      ...base,
      sufficient: false,
      suggestedWeights: null,
      rationale: [`Amostra insuficiente (${converted.length} convertidos de ${list.length} leads; mínimo sugerido: 5 convertidos e 10 leads). Nenhum ajuste proposto.`],
    };
  }

  const scoredConverted = converted.map((l) => scoreLead(l, services, model, targetRegions, options));
  const scoredOthers = list
    .filter((l) => !converted.includes(l))
    .map((l) => scoreLead(l, services, model, targetRegions, options));

  const avgCriterion = (scores: LeadScore[], key: keyof ScoringWeights) =>
    scores.length ? scores.reduce((a, s) => a + s.breakdown[key].score, 0) / scores.length : 0;

  const suggested = { ...model.weights };
  const rationale: string[] = [];
  for (const key of Object.keys(DEFAULT_WEIGHTS) as Array<keyof ScoringWeights>) {
    const diff = avgCriterion(scoredConverted, key) - avgCriterion(scoredOthers, key);
    if (Math.abs(diff) >= 15) {
      const delta = diff > 0 ? 3 : -3;
      suggested[key] = Math.max(0, suggested[key] + delta);
      rationale.push(
        `Critério "${key}" ${diff > 0 ? 'mais alto' : 'mais baixo'} nos convertidos (diferença média de ${Math.round(Math.abs(diff))} pts): sugestão ${delta > 0 ? '+3' : '-3'} no peso.`,
      );
    }
  }
  if (!rationale.length) {
    return { ...base, sufficient: true, suggestedWeights: null, rationale: ['Nenhum critério se destacou nos convertidos; manter os pesos atuais.'] };
  }
  // Renormaliza para somar 100 mantendo a direção dos ajustes.
  const normalized = normalizedWeights(suggested);
  const rounded = {} as ScoringWeights;
  let running = 0;
  const keys = Object.keys(DEFAULT_WEIGHTS) as Array<keyof ScoringWeights>;
  keys.forEach((key, i) => {
    if (i === keys.length - 1) rounded[key] = round1(100 - running);
    else {
      rounded[key] = Math.round(normalized[key]);
      running += rounded[key];
    }
  });
  rationale.push('Sugestão apenas: aplicar somente após aprovação do administrador e simulação com simulateWeights.');
  return { ...base, sufficient: true, suggestedWeights: rounded, rationale };
}

export function recommendContent(
  lead: LeadInput,
  library: ContentItem[],
  services: ServiceProfile[] = [],
): Array<{ content: ContentItem; score: number; reasons: string[] }> {
  const problems = new Set(lead.evidences.flatMap((e) => detectProblems(e.text ?? '').map((p) => p.id)));
  const corpus = normalizeText(lead.evidences.map((e) => e.text ?? '').join(' . '));
  const bestServiceId = services.length ? matchServices(lead, services)[0]?.serviceId : undefined;

  return (library ?? [])
    .map((content) => {
      const reasons: string[] = [];
      let score = 0;
      const matchedProblems = (content.problems ?? []).filter((p) => problems.has(p));
      if (matchedProblems.length) {
        score += Math.min(60, matchedProblems.length * 30);
        reasons.push(`Trata do problema relatado: ${matchedProblems.join(', ')}.`);
      }
      const matchedTopics = content.topics.filter((t) => phraseMatches(corpus, t));
      if (matchedTopics.length) {
        score += Math.min(30, matchedTopics.length * 12);
        reasons.push(`Tema citado pelo lead: ${matchedTopics.slice(0, 3).join(', ')}.`);
      }
      if (bestServiceId && (content.serviceIds ?? []).includes(bestServiceId)) {
        score += 20;
        reasons.push('Relacionado ao serviço mais compatível com o lead.');
      }
      return { content, score: Math.round(clamp100(score)), reasons };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score);
}

export type ApproachTone = 'consultivo' | 'direto' | 'educativo' | 'empatico';

/**
 * Sugestão determinística de abordagem. Sem impressão de monitoramento
 * (nunca "vi que você comentou..."), sem preço inventado, revisão humana
 * obrigatória antes de enviar.
 */
export function suggestApproach(
  lead: LeadInput,
  service: ServiceProfile,
  tone: ApproachTone = 'consultivo',
): { message: string; tone: ApproachTone; requiresHumanReview: true; basedOn: string[]; guardrails: string[] } {
  const problems = lead.evidences.flatMap((e) => detectProblems(e.text ?? ''));
  const problemLabel = problems[0]?.label.toLowerCase();
  const firstName = lead.isDemo || lead.synthetic ? '' : (lead.displayName ?? '').trim().split(/\s+/)[0];
  const greeting = firstName && !/exemplo|ficticio/i.test(normalizeText(firstName)) ? `Olá, ${firstName}!` : 'Olá!';
  const regionPart = lead.region ? ` Atendo ${lead.region} e região.` : '';
  const basedOn: string[] = [];
  if (problemLabel) basedOn.push(`problema relatado: ${problemLabel}`);
  if (lead.region) basedOn.push(`região conhecida: ${lead.region}`);
  basedOn.push(`serviço sugerido: ${service.name}`);

  const problemSentence = problemLabel
    ? `Muita gente me procura justamente por ${problemLabel}, e dá pra melhorar bastante com um plano feito pra rotina da casa.`
    : 'Trabalho com comportamento de cães e gatos de forma personalizada, sem força ou trauma.';

  const byTone: Record<ApproachTone, string> = {
    consultivo: `${greeting} Sou o Gabriel, treinador de cães e gatos. ${problemSentence}${regionPart} Se fizer sentido pra você, posso te explicar como funciona o ${service.name.toLowerCase()} e tirar suas dúvidas, sem compromisso. Como está a rotina dele hoje?`,
    direto: `${greeting} Sou o Gabriel, treinador de cães e gatos.${regionPart} O ${service.name} foi feito pra esse tipo de situação. Quer que eu te passe como funciona e os próximos passos?`,
    educativo: `${greeting} Sou o Gabriel, treinador de cães e gatos. ${problemSentence} Antes de qualquer contratação, vale entender a causa do comportamento: é isso que muda o resultado. Se quiser, te conto por onde eu começaria no seu caso.`,
    empatico: `${greeting} Sou o Gabriel, treinador de cães e gatos. Sei que ${problemLabel ?? 'lidar com o comportamento do pet'} desgasta a rotina da casa inteira, e você não precisa resolver isso sozinho(a).${regionPart} Quando quiser, conversamos com calma sobre o ${service.name.toLowerCase()}.`,
  };

  return {
    message: byTone[tone],
    tone,
    requiresHumanReview: true,
    basedOn,
    guardrails: [
      'Revisão humana obrigatória antes de enviar.',
      'Não mencionar monitoramento de comentários/curtidas.',
      'Não prometer horário sem checar a agenda.',
      'Preço só se constar no cadastro do serviço; caso contrário, direcionar para a página de planos.',
      'Respeitar opt-out e limites da plataforma.',
    ],
  };
}
