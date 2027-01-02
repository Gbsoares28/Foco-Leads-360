// Smart Business Name + Smart Grammar (LinkFoco AI Sales Agent, Sprint 1).
// Nomes vindos do Google/Instagram costumam vir com termos de SEO e
// localização ("Pet Shop na Tijuca Dog Lândia"). Para conversar, usamos o
// nome de comunicação limpo, com artigo certo. Na dúvida, artigo nulo e
// tratamento neutro ("vocês"), nunca um artigo chutado.

export type BusinessArticle = 'o' | 'a' | null;

export interface SmartBusinessName {
  originalName: string;
  normalizedName: string;
  article: BusinessArticle;
  communicationName: string;
  /** "a Dog Lândia" / "o Pet do Toco"; sem artigo, só o nome. */
  communicationNameWithArticle: string;
  manualCorrection: boolean;
  confidence: number; // 0..1
  /** true quando a dúvida manda usar "vocês" em vez de artigo + nome. */
  neutral: boolean;
  removedTerms: string[];
  neighborhood: string;
}

export interface SmartBusinessNameInput {
  name?: string;
  category?: string;
  neighborhood?: string;
  city?: string;
  manualCorrection?: {
    normalizedName?: string;
    article?: BusinessArticle;
    communicationName?: string;
  } | null;
}

const norm = (v: unknown) =>
  String(v ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();

// Bairros/cidades que aparecem como cauda de SEO. Artigo do lugar quando
// existe ("na Tijuca", "no Méier"); sem artigo, só a preposição
// ("em Copacabana", "de Niterói").
export const PLACE_ARTICLES: Record<string, BusinessArticle> = {
  'tijuca': 'a', 'meier': 'o', 'copacabana': null, 'rio de janeiro': 'o',
  'niteroi': null, 'vila isabel': null, 'grajau': 'o', 'maracana': 'o',
  'andarai': 'o', 'praca da bandeira': 'a', 'alto da boa vista': 'o',
  'rio comprido': 'o', 'leblon': 'o', 'ipanema': null, 'botafogo': null,
  'flamengo': 'o', 'laranjeiras': null, 'barra da tijuca': 'a',
  'recreio dos bandeirantes': 'o', 'recreio': 'o', 'jacarepagua': null,
  'freguesia': 'a', 'centro': 'o', 'zona sul': 'a', 'zona norte': 'a',
  'grande tijuca': 'a', 'sao cristovao': null, 'engenho novo': 'o',
  'cachambi': 'o', 'del castilho': null, 'madureira': null,
  'campo grande': null, 'bangu': null, 'santa cruz': null,
  'lagoa': 'a', 'gavea': 'a', 'jardim botanico': 'o', 'humaita': null,
  'urca': 'a', 'catete': 'o', 'gloria': 'a', 'lapa': 'a',
  'sao conrado': null, 'camorim': null, 'vargem pequena': null,
  'vargem grande': null, 'taquara': 'a', 'pechincha': 'a',
};

const PLACES = Object.keys(PLACE_ARTICLES).sort((a, b) => b.length - a.length);

// Descritores de segmento (SEO), do mais longo para o mais curto.
const DESCRIPTORS: Array<{ pattern: string; article: BusinessArticle }> = [
  { pattern: 'centro de atendimento veterinario', article: 'a' },
  { pattern: 'clinica veterinaria', article: 'a' },
  { pattern: 'hospital veterinario', article: 'o' },
  { pattern: 'consultorio veterinario', article: 'o' },
  { pattern: 'centro veterinario', article: 'o' },
  { pattern: 'pet shop', article: 'o' },
  { pattern: 'petshop', article: 'o' },
  { pattern: 'banho e tosa', article: 'o' },
  { pattern: 'hotel para caes', article: 'o' },
  { pattern: 'hotel pet', article: 'o' },
  { pattern: 'creche para caes', article: 'a' },
  { pattern: 'creche pet', article: 'a' },
  { pattern: 'loja de racao', article: 'a' },
  { pattern: 'casa de racao', article: 'a' },
  { pattern: 'agropecuaria', article: 'a' },
  { pattern: 'veterinaria', article: 'a' },
  { pattern: 'veterinario', article: 'o' },
  { pattern: 'barbearia', article: 'a' },
  { pattern: 'salao de beleza', article: 'o' },
  { pattern: 'restaurante', article: 'o' },
  { pattern: 'pizzaria', article: 'a' },
  { pattern: 'hamburgueria', article: 'a' },
  { pattern: 'academia', article: 'a' },
  { pattern: 'farmacia', article: 'a' },
  { pattern: 'padaria', article: 'a' },
  { pattern: 'oficina', article: 'a' },
  { pattern: 'clinica', article: 'a' },
  { pattern: 'loja', article: 'a' },
  { pattern: 'studio', article: 'o' },
  { pattern: 'estudio', article: 'o' },
];

const PREP_ARTICLE: Record<string, Record<string, string>> = {
  de: { o: 'do', a: 'da' },
  em: { o: 'no', a: 'na' },
  para: { o: 'pro', a: 'pra' },
  por: { o: 'pelo', a: 'pela' },
  a: { o: 'ao', a: 'à' },
};

/** Contração preposição + artigo: de+a=da, em+o=no, para+a=pra, por+o=pelo. */
export function contractPreposition(prep: string, article: BusinessArticle): string {
  const p = norm(prep);
  if (!article) return p;
  return PREP_ARTICLE[p]?.[article] || `${p} ${article}`;
}

/** "na Tijuca", "no Méier", "em Copacabana", "do Rio de Janeiro", "de Niterói". */
export function placeWithPreposition(prep: string, place: string): string {
  const clean = String(place || '').trim();
  if (!clean) return '';
  const article = PLACE_ARTICLES[norm(clean)];
  if (article === undefined) return `${norm(prep)} ${clean}`;
  return `${contractPreposition(prep, article)} ${clean}`;
}

/** Artigo + nome já contraído com a preposição, ou "vocês" na dúvida. */
export function businessWithPreposition(
  prep: string,
  smart: Pick<SmartBusinessName, 'article' | 'communicationName' | 'neutral'>,
): string {
  if (smart.neutral || !smart.article) return 'vocês';
  return `${contractPreposition(prep, smart.article)} ${smart.communicationName}`;
}

function titleCaseWord(word: string): string {
  // Sigla toda em caixa alta vira nome legível: CAVET -> Cavet e
  // "NOSSO PET FAVORITO" -> "Nosso Pet Favorito". Siglas curtas de
  // lugar (RJ, SP, BR) e palavras com dígito ficam como estão.
  if (/^[A-ZÀ-Þ]{3,}$/.test(word) && !['RJ', 'SP', 'BR', 'QR'].includes(word)) {
    return word.charAt(0) + word.slice(1).toLowerCase();
  }
  return word;
}

function cleanDisplay(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
    .split(' ').map(titleCaseWord).join(' ')
    .replace(/^[-–—|:,;.]+|[-–—|:,;.]+$/g, '').trim();
}

interface SegmentResult {
  text: string;
  removed: string[];
  descriptorArticle: BusinessArticle;
  neighborhood: string;
}

// Remove descritor de segmento e cauda de localização de UM segmento,
// preservando o restante com a grafia original.
function stripSegment(segment: string, knownPlace: string): SegmentResult {
  const removed: string[] = [];
  let descriptorArticle: BusinessArticle = null;
  let neighborhood = '';
  let text = ` ${segment.trim()} `;
  const folded = () => norm(text);

  const removeSpan = (start: number, end: number, label: string) => {
    removed.push(label);
    text = `${text.slice(0, start)} ${text.slice(end)}`;
  };

  // Localização preposicionada em qualquer posição: "na Tijuca", "do Rio
  // de Janeiro", "em Copacabana", "de Niterói", "no Méier".
  for (const place of PLACES) {
    const re = new RegExp(`\\b(na|no|em|da|do|de|para|pra|pro)\\s+(${place.replace(/ /g, '\\s+')})\\b`, 'i');
    let match = folded().match(re);
    while (match && match.index !== undefined) {
      neighborhood = neighborhood || place;
      // Acha o trecho equivalente no texto com grafia original.
      const original = findFoldedSpan(text, match[0]);
      if (!original) break;
      removeSpan(original[0], original[1], match[0]);
      match = folded().match(re);
    }
  }
  if (knownPlace) {
    const place = norm(knownPlace);
    const re = new RegExp(`\\b(na|no|em|da|do|de)\\s+(${place.replace(/ /g, '\\s+')})\\b`, 'i');
    const match = folded().match(re);
    if (match) {
      const original = findFoldedSpan(text, match[0]);
      if (original) { removeSpan(original[0], original[1], match[0]); neighborhood = neighborhood || place; }
    }
  }

  // Descritor de segmento no início ou no fim do segmento.
  for (const descriptor of DESCRIPTORS) {
    const pat = descriptor.pattern.replace(/ /g, '\\s+');
    for (const re of [new RegExp(`^\\s*${pat}\\b`, 'i'), new RegExp(`\\b${pat}\\s*$`, 'i')]) {
      const match = folded().match(re);
      if (!match) continue;
      const original = findFoldedSpan(text, match[0].trim());
      if (!original) continue;
      // "Padaria do Zé": o descritor faz parte da marca quando o resto
      // começa com de/do/da. Remover deixaria "do Zé".
      const rest = norm(`${text.slice(0, original[0])} ${text.slice(original[1])}`);
      if (/^(de|do|da|dos|das|e)\b/.test(rest)) continue;
      descriptorArticle = descriptorArticle || descriptor.article;
      removeSpan(original[0], original[1], descriptor.pattern);
    }
  }

  // Bairro/cidade solto no fim: "Pet Shop Tijuca" (depois do descritor
  // sair, sobra "Tijuca") e "Nosso Pet Favorito Tijuca". Nunca remove se
  // for tudo o que resta nem se estiver no início da marca
  // ("Tijuca Vet" mantém Tijuca).
  for (const place of PLACES) {
    const f = folded();
    if (f === place) continue;
    if (f.endsWith(` ${place}`)) {
      const original = findFoldedSpan(text, place);
      if (original) {
        removeSpan(original[0], original[1], place);
        neighborhood = neighborhood || place;
      }
      break;
    }
  }

  return { text: cleanDisplay(text), removed, descriptorArticle, neighborhood };
}

// Localiza no texto original o trecho cujo "fold" é o alvo dobrado.
function findFoldedSpan(text: string, foldedTarget: string): [number, number] | null {
  const target = norm(foldedTarget);
  if (!target) return null;
  const words = [...text.matchAll(/\S+/g)];
  const targetWords = target.split(' ');
  for (let i = 0; i + targetWords.length <= words.length; i++) {
    const slice = words.slice(i, i + targetWords.length);
    if (norm(slice.map((w) => w[0]).join(' ')) === target) {
      const start = slice[0].index ?? 0;
      const last = slice[slice.length - 1];
      return [start, (last.index ?? 0) + last[0].length];
    }
  }
  return null;
}

const FEMININE_HEADS = new Set([
  'clinica', 'loja', 'casa', 'creche', 'farmacia', 'padaria', 'oficina',
  'academia', 'pizzaria', 'barbearia', 'landia', 'mania', 'cia',
]);
const MASCULINE_HEADS = new Set([
  'pet', 'dog', 'cat', 'centro', 'hospital', 'studio', 'estudio',
  'restaurante', 'salao', 'hotel', 'nosso', 'meu', 'seu', 'vet',
]);

function inferArticle(
  name: string,
  descriptorArticle: BusinessArticle,
): { article: BusinessArticle; confidence: number } {
  const words = norm(name).split(' ').filter(Boolean);
  if (!words.length) return { article: null, confidence: 0 };
  const first = words[0];
  const last = words[words.length - 1];
  if (first === 'a' || first === 'o') return { article: first, confidence: 0.95 };
  if (FEMININE_HEADS.has(first) || FEMININE_HEADS.has(last)) return { article: 'a', confidence: 0.9 };
  if (MASCULINE_HEADS.has(first)) return { article: 'o', confidence: 0.9 };
  // Nome terminado em "vet" vindo de clínica/atendimento: a Cavet.
  if (/vet$/.test(last) && descriptorArticle) return { article: descriptorArticle, confidence: 0.8 };
  if (last.endsWith('a') || last.endsWith('cao') || last.endsWith('dade') || last.endsWith('agem')) {
    return { article: 'a', confidence: 0.75 };
  }
  if (last.endsWith('o') || last.endsWith('or') || last.endsWith('eiro')) {
    return { article: 'o', confidence: 0.7 };
  }
  if (descriptorArticle) return { article: descriptorArticle, confidence: 0.6 };
  return { article: null, confidence: 0.35 };
}

export function smartBusinessName(input: SmartBusinessNameInput): SmartBusinessName {
  const originalName = String(input.name || '').trim();
  const manual = input.manualCorrection;
  if (manual && (manual.communicationName || manual.normalizedName)) {
    const communicationName = cleanDisplay(manual.communicationName || manual.normalizedName || originalName);
    const article = manual.article ?? null;
    return {
      originalName,
      normalizedName: cleanDisplay(manual.normalizedName || communicationName),
      article,
      communicationName,
      communicationNameWithArticle: article ? `${article} ${communicationName}` : communicationName,
      manualCorrection: true,
      confidence: 1,
      neutral: !article,
      removedTerms: [],
      neighborhood: String(input.neighborhood || ''),
    };
  }

  const knownPlace = String(input.neighborhood || input.city || '');
  const segments = originalName.split(/\s*[-–—|:]\s*/).filter(Boolean);
  const removedTerms: string[] = [];
  let descriptorArticle: BusinessArticle = null;
  let neighborhood = '';
  const cleaned = segments.map((segment) => {
    const result = stripSegment(segment, knownPlace);
    removedTerms.push(...result.removed);
    descriptorArticle = descriptorArticle || result.descriptorArticle;
    neighborhood = neighborhood || result.neighborhood;
    // Segmento que sobrou só com o lugar ("Pet Shop Tijuca" -> "Tijuca")
    // é cauda de SEO, não marca.
    if (result.text && PLACES.includes(norm(result.text))) {
      removedTerms.push(result.text);
      neighborhood = neighborhood || norm(result.text);
      return '';
    }
    return result.text;
  }).filter(Boolean);

  // Segmento que era só descritor/localização some; fica a marca. Se
  // sobrarem vários, o primeiro é a marca e os demais são descritores.
  let normalizedName = cleaned[0] || '';
  if (cleaned.length > 1) {
    removedTerms.push(...cleaned.slice(1));
  }
  if (!normalizedName) {
    // Nome era só SEO/localização: não inventa marca, usa o original e
    // trata de forma neutra.
    normalizedName = cleanDisplay(originalName);
    return {
      originalName, normalizedName, article: null,
      communicationName: normalizedName,
      communicationNameWithArticle: normalizedName,
      manualCorrection: false, confidence: 0.2, neutral: true,
      removedTerms, neighborhood,
    };
  }

  // Artigo já embutido no nome ("O Pet do Toco") sai do nome de
  // comunicação e vira o campo artigo.
  let embedded: BusinessArticle = null;
  const embeddedMatch = normalizedName.match(/^(o|a)\s+(.+)$/i);
  if (embeddedMatch && norm(normalizedName).split(' ').length > 2) {
    embedded = embeddedMatch[1].toLowerCase() as BusinessArticle;
    normalizedName = cleanDisplay(embeddedMatch[2]);
  }

  // A categoria cadastrada também diz o artigo do descritor: clínica
  // veterinária faz "a Cavet" mesmo sem descritor no nome.
  if (!descriptorArticle && input.category) {
    const category = norm(input.category);
    if (/\b(clinica|barbearia|padaria|farmacia|academia|loja|escola|pizzaria|hamburgueria)\b/.test(category)) {
      descriptorArticle = 'a';
    } else if (/\b(pet shop|restaurante|salao|mercado|hotel|estudio|studio|bar|cafe)\b/.test(category)) {
      descriptorArticle = 'o';
    }
  }
  const inferred = embedded
    ? { article: embedded, confidence: 0.95 }
    : inferArticle(normalizedName, descriptorArticle);
  const article = inferred.confidence >= 0.55 ? inferred.article : null;
  const confidence = Math.min(0.98, inferred.confidence + (removedTerms.length ? 0.02 : 0.05));

  return {
    originalName,
    normalizedName,
    article,
    communicationName: normalizedName,
    communicationNameWithArticle: article ? `${article} ${normalizedName}` : normalizedName,
    manualCorrection: false,
    confidence: Number(confidence.toFixed(2)),
    neutral: !article,
    removedTerms: [...new Set(removedTerms)],
    neighborhood,
  };
}
