// Sugestão de palavras da bio/nome e hashtags por ramo de atuação, para a
// busca de pessoas físicas interessadas no serviço.
//
// Regra central: termos de CLIENTE (o que a pessoa comum coloca na bio e
// nas hashtags dela), nunca termos de prestador/concorrente. Ex.: para
// adestramento, "mãe de pet / tutor" — não "adestrador / comportamentalista".
//
// Mapa local = fallback rápido e offline para nichos conhecidos. A IA
// (Gemini, no backend) cobre nichos fora do mapa; a resposta dela passa
// por sanitizePeopleTerms antes de chegar à tela.

export interface PeopleTerms {
  bioKeywords: string[];
  hashtags: string[];
}

interface NicheTerms extends PeopleTerms {
  /** Fragmentos (sem acento, minúsculos) que identificam o nicho. */
  match: string[];
}

const NICHES: NicheTerms[] = [
  {
    match: ['adestr', 'comportamento canino', 'comportamento felino', 'treinador de caes', 'treinador de animais'],
    bioKeywords: ['mãe de pet', 'pai de pet', 'tutor', 'tutora', 'cachorro', 'cão', 'gato', 'filhote', 'dog'],
    hashtags: ['#maedepet', '#paidepet', '#meucachorro', '#cachorro', '#filhote', '#passeiocomcachorro', '#adestramento', '#vidadecao'],
  },
  {
    match: ['pet shop', 'petshop', 'banho e tosa', 'veterinar', 'clinica veterinaria'],
    bioKeywords: ['mãe de pet', 'pai de pet', 'tutor', 'cachorro', 'gato', 'pet'],
    hashtags: ['#maedepet', '#paidepet', '#meucachorro', '#meugato', '#pet', '#banhoetosa'],
  },
  {
    match: ['dentista', 'odontolog', 'ortodont', 'implante dentario', 'clareamento'],
    bioKeywords: ['sorriso', 'noiva', 'noivo', 'formatura', 'aniversário'],
    hashtags: ['#sorriso', '#sorrisoperfeito', '#clareamentodental', '#lentesdecontatodental', '#harmonizacaofacial'],
  },
  {
    match: ['barbearia', 'barbeiro', 'corte masculino'],
    bioKeywords: ['barba', 'estilo', 'noivo', 'futebol'],
    hashtags: ['#barba', '#barbearia', '#cortedecabelo', '#degrade', '#barberlife'],
  },
  {
    match: ['salao de beleza', 'cabeleireir', 'manicure', 'unhas', 'maquiagem', 'sobrancelha', 'cilios', 'estetica'],
    bioKeywords: ['noiva', 'formatura', 'aniversário', 'autocuidado', 'beleza'],
    hashtags: ['#unhas', '#cabelo', '#maquiagem', '#sobrancelhas', '#cilios', '#autocuidado', '#beleza'],
  },
  {
    match: ['personal trainer', 'personal', 'musculacao', 'academia', 'crossfit', 'pilates', 'fisioterapia'],
    bioKeywords: ['treino', 'fitness', 'corrida', 'maratona', 'emagrecimento', 'saúde'],
    hashtags: ['#treino', '#fitness', '#academia', '#corrida', '#emagrecimento', '#vidasaudavel', '#musculacao'],
  },
  {
    match: ['nutricionista', 'nutricao', 'dieta'],
    bioKeywords: ['emagrecimento', 'saúde', 'treino', 'corrida', 'mãe'],
    hashtags: ['#emagrecimento', '#dieta', '#vidasaudavel', '#reeducacaoalimentar', '#nutricao'],
  },
  {
    match: ['psicolog', 'terapia', 'psicanalise'],
    bioKeywords: ['ansiedade', 'autoconhecimento', 'mãe', 'maternidade', 'saúde mental'],
    hashtags: ['#saudemental', '#ansiedade', '#autoconhecimento', '#terapia', '#bemestar'],
  },
  {
    match: ['restaurante', 'pizzaria', 'hamburgueria', 'lanchonete', 'comida', 'delivery', 'marmita', 'confeitaria', 'bolo'],
    bioKeywords: ['foodie', 'amante de comida', 'chef em casa', 'aniversário'],
    hashtags: ['#foodie', '#comida', '#instafood', '#delivery', '#ondecomer', '#gastronomia'],
  },
  {
    match: ['imobiliaria', 'imoveis', 'corretor', 'aluguel de imovel'],
    bioKeywords: ['noiva', 'noivo', 'casada', 'casado', 'família', 'primeiro apê'],
    hashtags: ['#primeiroape', '#apartamento', '#casanova', '#mudanca', '#imoveis'],
  },
  {
    match: ['fotograf', 'ensaio', 'casamento', 'festa infantil', 'decoracao de festa', 'buffet'],
    bioKeywords: ['noiva', 'noivo', 'gestante', 'mãe', 'aniversário', 'formatura'],
    hashtags: ['#noiva', '#casamento', '#gestante', '#aniversario', '#formatura', '#ensaiofotografico'],
  },
  {
    match: ['ingles', 'idiomas', 'aula particular', 'reforco escolar', 'professor particular'],
    bioKeywords: ['estudante', 'vestibular', 'concurseiro', 'concurseira', 'universitária'],
    hashtags: ['#estudos', '#vestibular', '#concurso', '#ingles', '#studygram'],
  },
  {
    match: ['advogad', 'advocacia', 'juridico'],
    bioKeywords: ['empresária', 'empresário', 'empreendedor', 'empreendedora', 'mãe'],
    hashtags: ['#empreendedorismo', '#pequenaempresa', '#negocios', '#direitos'],
  },
  {
    match: ['contabilidade', 'contador', 'mei'],
    bioKeywords: ['empreendedor', 'empreendedora', 'empresária', 'loja', 'autônoma'],
    hashtags: ['#empreendedorismo', '#mei', '#pequenaempresa', '#negocios'],
  },
  {
    match: ['tatuagem', 'tatuador', 'piercing'],
    bioKeywords: ['tattoo', 'tatuada', 'tatuado', 'arte'],
    hashtags: ['#tattoo', '#tatuagem', '#tatuada', '#ink'],
  },
  {
    match: ['oficina', 'mecanica', 'funilaria', 'auto center', 'pneus'],
    bioKeywords: ['carro', 'moto', 'motorista', 'uber', 'entregador'],
    hashtags: ['#carro', '#mecanica', '#meucarro', '#moto'],
  },
];

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}

/** Sugestão local imediata; null quando o nicho não está no mapa. */
export function suggestPeopleTermsLocal(service: string): PeopleTerms | null {
  const normalized = normalize(service);
  if (normalized.length < 3) return null;
  const niche = NICHES.find((n) => n.match.some((fragment) => normalized.includes(fragment)));
  if (!niche) return null;
  return { bioKeywords: [...niche.bioKeywords], hashtags: [...niche.hashtags] };
}

const MAX_BIO_KEYWORDS = 10;
const MAX_HASHTAGS = 10;

/**
 * Limpa termos vindos da IA ou de qualquer fonte externa: sem duplicados,
 * tamanhos sãos, hashtag sempre com # e sem espaços. Retorna null se não
 * sobrar nada utilizável.
 */
export function sanitizePeopleTerms(raw: unknown): PeopleTerms | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const cleanList = (value: unknown, max: number, hashtag: boolean): string[] => {
    if (!Array.isArray(value)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of value) {
      if (typeof item !== 'string') continue;
      let term = item.trim().replace(/\s+/g, ' ');
      if (hashtag) term = `#${term.replace(/^#+/, '').replace(/[\s#]/g, '')}`;
      if (term.length < 2 || term.length > 40) continue;
      const key = normalize(term);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(term);
      if (out.length >= max) break;
    }
    return out;
  };
  const bioKeywords = cleanList(source.bioKeywords, MAX_BIO_KEYWORDS, false);
  const hashtags = cleanList(source.hashtags, MAX_HASHTAGS, true);
  if (bioKeywords.length === 0 && hashtags.length === 0) return null;
  return { bioKeywords, hashtags };
}
