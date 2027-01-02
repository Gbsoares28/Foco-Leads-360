/**
 * Pure helpers for the standard minisite layout (mobile-first, hero full
 * viewport, "Tudo num toque" tiles, carousels, schedule modal).
 * Kept framework-free so the rules are unit-testable and shared by the
 * renderer, builders and tests.
 */

// ---- Opening hours parsing (Google weekdayDescriptions, pt-BR) ----

export interface DaySchedule {
  /** JS day index: 0 = Sunday … 6 = Saturday. */
  dayIndex: number;
  /** Minutes from midnight for each open interval. */
  intervals: Array<{ open: number; close: number }>;
  is24h: boolean;
  isClosed: boolean;
  raw: string;
}

const WEEKDAY_PREFIXES: Array<{ dayIndex: number; prefixes: string[] }> = [
  { dayIndex: 1, prefixes: ['segunda'] },
  { dayIndex: 2, prefixes: ['terça', 'terca'] },
  { dayIndex: 3, prefixes: ['quarta'] },
  { dayIndex: 4, prefixes: ['quinta'] },
  { dayIndex: 5, prefixes: ['sexta'] },
  { dayIndex: 6, prefixes: ['sábado', 'sabado'] },
  { dayIndex: 0, prefixes: ['domingo'] },
];

function parseTimeToMinutes(raw: string): number | null {
  const match = raw.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*h?$/i);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = match[2] ? Number(match[2]) : 0;
  if (hours > 24 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/**
 * Parses Google Places weekdayDescriptions lines such as
 * "segunda-feira: 09:00 – 18:00", "sábado: 09:00 – 13:00, 14:00 – 18:00",
 * "domingo: Fechado" or "Aberto 24 horas".
 * Returns an empty array when nothing parseable is found (caller omits UI).
 */
export function parseWeekdaySchedules(
  weekdayDescriptions: string[] | undefined | null
): DaySchedule[] {
  if (!Array.isArray(weekdayDescriptions)) return [];
  const schedules: DaySchedule[] = [];
  for (const line of weekdayDescriptions) {
    const raw = String(line || '').trim();
    if (!raw) continue;
    const lower = raw.toLowerCase();
    const day = WEEKDAY_PREFIXES.find((entry) =>
      entry.prefixes.some((prefix) => lower.startsWith(prefix))
    );
    if (!day) continue;
    const colonIdx = raw.indexOf(':');
    const hoursPart = colonIdx >= 0 ? raw.slice(colonIdx + 1).trim() : raw;
    if (/fechado/i.test(hoursPart)) {
      schedules.push({ dayIndex: day.dayIndex, intervals: [], is24h: false, isClosed: true, raw });
      continue;
    }
    if (/24\s*horas/i.test(hoursPart)) {
      schedules.push({
        dayIndex: day.dayIndex,
        intervals: [{ open: 0, close: 24 * 60 }],
        is24h: true,
        isClosed: false,
        raw,
      });
      continue;
    }
    const intervals: DaySchedule['intervals'] = [];
    for (const part of hoursPart.split(',')) {
      const range = part.match(
        /(\d{1,2}(?::\d{2})?\s*h?)\s*(?:–|—|-|à|a)\s*(\d{1,2}(?::\d{2})?\s*h?)/i
      );
      if (!range) continue;
      const open = parseTimeToMinutes(range[1]);
      let close = parseTimeToMinutes(range[2]);
      if (open == null || close == null) continue;
      // Overnight ranges (e.g. 18:00 – 02:00) close after midnight.
      if (close <= open) close += 24 * 60;
      intervals.push({ open, close });
    }
    if (intervals.length > 0) {
      schedules.push({ dayIndex: day.dayIndex, intervals, is24h: false, isClosed: false, raw });
    }
  }
  return schedules;
}

export function formatMinutesLabel(minutes: number): string {
  const normalized = ((minutes % (24 * 60)) + 24 * 60) % (24 * 60);
  const hours = Math.floor(normalized / 60);
  const mins = normalized % 60;
  return mins === 0 ? `${hours}h` : `${hours}h${String(mins).padStart(2, '0')}`;
}

export interface OpenStatus {
  /** null when schedules are missing/unparseable — caller omits the pill. */
  isOpen: boolean | null;
  /** e.g. "Aberto agora · até 18h", "Aberto 24h" or "Fechado no momento". */
  label: string;
  closesAtMinutes: number | null;
}

/** Computes the live "Aberto agora" pill from weekday descriptions. */
export function computeOpenStatus(
  weekdayDescriptions: string[] | undefined | null,
  now: Date = new Date()
): OpenStatus {
  const schedules = parseWeekdaySchedules(weekdayDescriptions);
  if (schedules.length === 0) return { isOpen: null, label: '', closesAtMinutes: null };
  const today = schedules.find((s) => s.dayIndex === now.getDay());
  const yesterday = schedules.find((s) => s.dayIndex === (now.getDay() + 6) % 7);
  const minutesNow = now.getHours() * 60 + now.getMinutes();

  // Overnight interval that started yesterday and is still running.
  if (yesterday) {
    for (const interval of yesterday.intervals) {
      if (interval.close > 24 * 60 && minutesNow < interval.close - 24 * 60) {
        return {
          isOpen: true,
          label: `Aberto agora · até ${formatMinutesLabel(interval.close)}`,
          closesAtMinutes: interval.close - 24 * 60,
        };
      }
    }
  }
  if (!today || today.isClosed) {
    return { isOpen: false, label: 'Fechado no momento', closesAtMinutes: null };
  }
  if (today.is24h) return { isOpen: true, label: 'Aberto 24h', closesAtMinutes: null };
  for (const interval of today.intervals) {
    if (minutesNow >= interval.open && minutesNow < interval.close) {
      return {
        isOpen: true,
        label: `Aberto agora · até ${formatMinutesLabel(interval.close)}`,
        closesAtMinutes: interval.close,
      };
    }
  }
  return { isOpen: false, label: 'Fechado no momento', closesAtMinutes: null };
}

// ---- Schedule modal (day/time chips) ----

export interface ScheduleDayOption {
  /** ISO date yyyy-mm-dd (local). */
  isoDate: string;
  /** e.g. "Hoje", "Amanhã", "Sex". */
  label: string;
  /** e.g. "30/12". */
  dateLabel: string;
  /** Time chips "09:00" … generated from opening hours; empty = free text. */
  times: string[];
}

const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Builds the next `days` day options with hourly time chips derived from the
 * opening hours. Days without parseable hours get no chips (free-text time).
 * Past times for today are dropped.
 */
export function buildScheduleDayOptions(
  weekdayDescriptions: string[] | undefined | null,
  now: Date = new Date(),
  days = 7
): ScheduleDayOption[] {
  const schedules = parseWeekdaySchedules(weekdayDescriptions);
  const options: ScheduleDayOption[] = [];
  for (let offset = 0; offset < days; offset += 1) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const schedule = schedules.find((s) => s.dayIndex === date.getDay());
    const times: string[] = [];
    if (schedule && !schedule.isClosed) {
      for (const interval of schedule.intervals) {
        const start = Math.ceil(interval.open / 60) * 60;
        for (let t = start; t < Math.min(interval.close, 24 * 60); t += 60) {
          if (offset === 0 && t <= now.getHours() * 60 + now.getMinutes()) continue;
          const label = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
          if (!times.includes(label)) times.push(label);
        }
      }
    }
    options.push({
      isoDate: toIsoDate(date),
      label: offset === 0 ? 'Hoje' : offset === 1 ? 'Amanhã' : WEEKDAY_SHORT[date.getDay()],
      dateLabel: `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`,
      times,
    });
  }
  return options;
}

export function buildScheduleMessage(params: {
  brandName: string;
  customerName: string;
  dayLabel: string;
  dateLabel: string;
  timeLabel: string;
}): string {
  const brand = params.brandName.trim();
  const name = params.customerName.trim();
  const when = [params.dayLabel, params.dateLabel].filter(Boolean).join(' ');
  const time = params.timeLabel.trim();
  return `Olá! Meu nome é ${name}. Quero agendar um horário${brand ? ` na ${brand}` : ''} para ${when}${time ? ` às ${time}` : ''}. Pode confirmar, por favor?`;
}

/**
 * Appends/replaces the `text` parameter on a validated WhatsApp URL while
 * preserving the exact destination (host, number and other params).
 */
export function withWhatsappMessage(exactUrl: string, message: string): string {
  try {
    const parsed = new URL(exactUrl);
    parsed.searchParams.set('text', message);
    return parsed.toString();
  } catch {
    return exactUrl;
  }
}

// ---- Hero title / CTA / display font by segment ----

/** Splits the brand name into up to two display lines (second line accent). */
export function splitBrandTitle(title: string): { first: string; second: string } {
  const clean = String(title || '').trim().replace(/\s+/g, ' ');
  if (!clean) return { first: '', second: '' };
  const words = clean.split(' ');
  if (words.length === 1) return { first: clean, second: '' };
  if (words.length === 2) return { first: words[0], second: words[1] };
  // Balance the two lines by character count.
  let bestSplit = 1;
  let bestDiff = Number.POSITIVE_INFINITY;
  for (let i = 1; i < words.length; i += 1) {
    const left = words.slice(0, i).join(' ').length;
    const right = words.slice(i).join(' ').length;
    const diff = Math.abs(left - right);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestSplit = i;
    }
  }
  return {
    first: words.slice(0, bestSplit).join(' '),
    second: words.slice(bestSplit).join(' '),
  };
}

const SCHEDULE_SEGMENTS =
  /barbearia|sal[aã]o|beleza|est[eé]tica|tatuagem|tattoo|cl[ií]nica|consult[oó]rio|odonto|sa[uú]de|pet|banho|tosa|veterin[aá]ri|academia|studio|est[uú]dio/i;
const QUOTE_SEGMENTS =
  /automotiv|oficina|insulfilm|detail|lavagem|car\s*wash|funilaria|mec[aâ]nic|reforma|constru|marcenaria|serralheria|vidraçaria|vidracaria/i;

/**
 * Primary CTA label: by default the button speaks to the business by name
 * ("Falar com o Gabriel", "Falar com a Cavet"). Segments that clearly run on
 * quotes keep "Pedir orçamento".
 */
export function primaryCtaLabelFor(
  categoryOrTemplate: string,
  businessName = ''
): string {
  const value = String(categoryOrTemplate || '');
  if (QUOTE_SEGMENTS.test(value)) return 'Pedir orçamento';
  if (businessName.trim()) return talkToBusinessLabel(businessName, value);
  if (SCHEDULE_SEGMENTS.test(value)) return 'Agendar horário';
  return 'Falar com a marca';
}

// ---- Padrões de texto dos minisites (botões e seções) ----
// Regras definidas pelo operador: o botão principal fala com o negócio pelo
// nome ("Falar com o Gabriel", "Falar com a Cavet"), a galeria segue o padrão
// "Galeria / Do nosso perfil", e os subtítulos de serviços/vídeos valorizam e
// contextualizam a marca em vez de descrever a mecânica da página.

export const GALLERY_SECTION_TITLE = 'Do nosso perfil';
export const GALLERY_SECTION_SUBTITLE = 'Registros recentes publicados pela marca.';

/** Subtítulos genéricos antigos: substituídos na renderização (edições manuais diferentes são preservadas). */
export const LEGACY_VIDEOS_SUBTITLE =
  'Vídeos reais do perfil, rodando sozinhos, sem som, em loop.';
export const LEGACY_SERVICES_SUBTITLE =
  'Direto do perfil: o que a marca faz e mostra no dia a dia.';
/** Título genérico antigo da seção de vídeos: substituído na renderização. */
export const LEGACY_VIDEOS_TITLE = 'O trabalho em movimento';

function normalizeWord(word: string): string {
  return word
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Nome usado no botão "Falar com…": corta descritores após "/" ou "|"
 * ("Gabriel Soares / Adestrador de cães e gatos" → "Gabriel Soares") e, para
 * profissionais pessoa física, usa só o primeiro nome ("Gabriel").
 */
export function talkNameForBusiness(rawName: string, category = ''): string {
  const clean = String(rawName || '')
    .split(/\s*[/|]\s*/)[0]
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';
  const personSegment =
    /adestrador|treinador|consultor|psic[oó]log|terapeut|fot[oó]graf|personal|professor|instrutor|veterin[aá]ri[oa]\b|dentista|m[eé]dic[oa]\b/i.test(
      `${clean} ${category}`
    );
  const words = clean.split(' ');
  if (personSegment && words.length >= 2 && words.length <= 3) {
    // Só encurta quando o nome parece nome de pessoa (sem palavras de negócio).
    const businessWords =
      /pet|shop|clinica|cl[ií]nica|studio|estudio|est[uú]dio|salao|sal[aã]o|loja|centro|instituto|academia|escola|hotel|hospital|mercado|restaurante/i;
    if (!businessWords.test(clean)) return words[0];
  }
  return clean;
}

const FEMININE_FIRST_WORDS = new Set([
  'academia', 'barbearia', 'clinica', 'confeitaria', 'creche', 'escola',
  'estetica', 'farmacia', 'funilaria', 'loja', 'marcenaria', 'oficina',
  'padaria', 'papelaria', 'perfumaria', 'pizzaria', 'serralheria',
  'vidracaria', 'cavet', 'petz', 'cobasi',
]);
const MASCULINE_FIRST_WORDS = new Set([
  'atelie', 'centro', 'colegio', 'consultorio', 'espaco', 'estudio',
  'hospital', 'hotel', 'instituto', 'mercado', 'nosso', 'pet', 'restaurante',
  'salao', 'studio',
]);

/** Artigo definido (o/a/os/as) inferido do nome do negócio, com fallback "o". */
export function articleForBusinessName(rawName: string): 'o' | 'a' | 'os' | 'as' {
  const clean = String(rawName || '').trim();
  if (!clean) return 'o';
  const words = clean.split(/\s+/).map(normalizeWord).filter(Boolean);
  if (words.length === 0) return 'o';
  const first = words[0];
  if (first === 'o' || first === 'a' || first === 'os' || first === 'as') {
    return first;
  }
  if (first === 'nossa') return 'a';
  if (first === 'nossos') return 'os';
  if (first === 'nossas') return 'as';
  if (FEMININE_FIRST_WORDS.has(first)) return 'a';
  if (MASCULINE_FIRST_WORDS.has(first)) return 'o';
  // Plural evidente na primeira palavra ("Irmãos…", "Amigas…").
  if (/oes$|aes$/.test(first)) return 'os';
  if (/as$/.test(first) && first.length > 3) return 'as';
  if (/os$/.test(first) && first.length > 3) return 'os';
  // Terminações femininas comuns em pt-BR.
  if (/(cao|dade|gem|tude|ice|ez)$/.test(first)) return 'a';
  if (/a$/.test(first)) return 'a';
  return 'o';
}

/**
 * Rótulo padrão do botão principal: "Falar com o/a [negócio]".
 * Não duplica artigo quando o nome já começa com um ("A Cavet" → "Falar com a Cavet").
 */
export function talkToBusinessLabel(rawName: string, category = ''): string {
  const name = talkNameForBusiness(rawName, category);
  if (!name) return 'Falar com a marca';
  const firstWord = normalizeWord(name.split(/\s+/)[0]);
  if (['o', 'a', 'os', 'as'].includes(firstWord)) {
    return `Falar com ${firstWord} ${name.split(/\s+/).slice(1).join(' ')}`.trim();
  }
  return `Falar com ${articleForBusinessName(name)} ${name}`;
}

const SHORT_NAME_STOP_WORDS = new Set([
  'pet', 'shop', 'petshop', 'clinica', 'veterinaria', 'veterinario', 'salao',
  'barbearia', 'estetica', 'loja', 'centro', 'instituto', 'academia', 'escola',
  'hotel', 'hospital', 'mercado', 'restaurante', 'studio', 'estudio', 'atelie',
  'rj', 'sp', 'mg', 'ba', 'pr', 'rs', 'sc', 'go', 'df', 'pe', 'ce', 'pa',
]);

/**
 * Nome curto automático para botões/tiles: corta descritores de ramo e
 * localização do fim do nome ("Animal Ville RJ Pet Shop Vila Isabel" →
 * "Animal Ville"). Nunca devolve vazio se houver nome.
 */
export function shortBusinessName(rawName: string, category = ''): string {
  const talk = talkNameForBusiness(rawName, category);
  if (!talk) return '';
  const words = talk.split(/\s+/).filter(Boolean);
  if (words.length <= 2) return talk;
  const categoryWords = new Set(
    String(category || '').split(/\s+/).map(normalizeWord).filter(Boolean)
  );
  let cut = words.length;
  for (let i = 1; i < words.length; i += 1) {
    const w = normalizeWord(words[i]);
    if (SHORT_NAME_STOP_WORDS.has(w) || categoryWords.has(w)) {
      cut = i;
      break;
    }
  }
  const short = words.slice(0, Math.max(1, cut)).join(' ');
  return short.length >= 3 ? short : talk;
}

export interface ButtonLabelsOverride {
  primary?: string;
  fixedPrimary?: string;
  whatsapp?: string;
  fixedWhatsapp?: string;
  instagram?: string;
}

/**
 * Resolve os textos dos botões: edição manual do operador vence; vazio usa o
 * padrão automático (nome curto no botão principal e na barra fixa, para não
 * deformar a pílula com nomes longos).
 */
export function resolveButtonLabels(params: {
  businessName: string;
  category?: string;
  shortName?: string;
  overrides?: ButtonLabelsOverride | null;
  whatsappOnlyContact?: boolean;
  storedWhatsappLabel?: string;
}): { primary: string; fixedPrimary: string; whatsapp: string; fixedWhatsapp: string; instagram: string } {
  const short =
    String(params.shortName || '').trim() ||
    shortBusinessName(params.businessName, params.category || '');
  const autoPrimary = params.whatsappOnlyContact
    ? 'Falar pelo WhatsApp'
    : primaryCtaLabelFor(params.category || '', short || params.businessName);
  const storedWhatsapp = String(params.storedWhatsappLabel || '').trim();
  const autoWhatsapp =
    storedWhatsapp && storedWhatsapp !== 'WhatsApp' ? storedWhatsapp : 'Chamar no WhatsApp';
  const pick = (value: string | undefined, fallback: string) =>
    String(value || '').trim() || fallback;
  const primary = pick(params.overrides?.primary, autoPrimary);
  return {
    primary,
    fixedPrimary: pick(params.overrides?.fixedPrimary, primary),
    whatsapp: pick(params.overrides?.whatsapp, autoWhatsapp),
    fixedWhatsapp: pick(params.overrides?.fixedWhatsapp, 'WhatsApp'),
    instagram: pick(params.overrides?.instagram, 'Ver Instagram'),
  };
}

/**
 * Aplica a seleção manual de mídia de uma seção: devolve os itens do acervo
 * nas URLs/ordem escolhidas. `undefined` = sem seleção manual (automático).
 */
export function applyMediaSelection<T extends { url: string }>(
  pool: T[],
  selectedUrls: string[] | undefined
): T[] | null {
  if (!Array.isArray(selectedUrls)) return null;
  const byUrl = new Map(pool.map((item) => [item.url, item]));
  const out: T[] = [];
  const seen = new Set<string>();
  for (const url of selectedUrls) {
    const item = byUrl.get(url);
    if (item && !seen.has(url)) {
      seen.add(url);
      out.push(item);
    }
  }
  return out;
}

function contractedArticle(name: string): string {
  const article = articleForBusinessName(name);
  return article === 'a' ? 'da' : article === 'as' ? 'das' : article === 'os' ? 'dos' : 'do';
}

function hashCode(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

/**
 * Frase que valoriza a marca para a seção de vídeos, gerada do nome/categoria
 * do negócio (varia entre marcas, sem inventar fatos).
 */
export function brandValuePhrase(params: {
  name: string;
  category?: string;
}): string {
  const name = talkNameForBusiness(params.name, params.category || '') || 'nossa marca';
  const de = contractedArticle(name);
  const category = String(params.category || '').trim().toLowerCase();
  const variants = [
    `Veja de perto o cuidado, a dedicação e a experiência que fazem parte do dia a dia ${de} ${name}.`,
    `Conheça de perto o trabalho e o carinho que marcam cada atendimento ${de} ${name}.`,
    `Momentos reais que mostram a qualidade e o compromisso ${de} ${name} com cada cliente.`,
    `É assim, de perto e com verdade, que ${articleForBusinessName(name)} ${name} cuida de quem confia no seu trabalho.`,
  ];
  if (category && !/^(empresa|negocio|negócio|loja)$/.test(category)) {
    variants.push(
      `Referência em ${category}: veja de perto o padrão de cuidado e atendimento ${de} ${name}.`
    );
  }
  return variants[hashCode(name.toLowerCase()) % variants.length];
}

/**
 * Frase que contextualiza o negócio para a seção de serviços, a partir da
 * descrição/bio quando existe, senão da categoria. Sem inventar fatos.
 */
export function businessContextPhrase(params: {
  name: string;
  category?: string;
  description?: string;
}): string {
  const name = talkNameForBusiness(params.name, params.category || '');
  const description = String(params.description || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (description.length >= 30) {
    const firstSentence = description.split(/(?<=[.!?])\s+/)[0].trim();
    const phrase = firstSentence.length <= 150 ? firstSentence : `${firstSentence.slice(0, 147).trim()}…`;
    return /[.!?…]$/.test(phrase) ? phrase : `${phrase}.`;
  }
  const category = String(params.category || '').trim();
  if (name && category) {
    return `${name}: ${category.charAt(0).toLowerCase()}${category.slice(1)} com atendimento próximo, cuidado em cada detalhe e compromisso com cada cliente.`;
  }
  if (name) {
    return `Conheça os serviços e o cuidado que ${articleForBusinessName(name)} ${name} oferece a cada cliente, com atenção em cada detalhe.`;
  }
  return 'Serviços pensados para atender você com cuidado, qualidade e atenção em cada detalhe.';
}

/** Resolve o subtítulo da seção de vídeos trocando só o texto genérico antigo/vazio. */
export function resolveVideosSubtitle(
  stored: string,
  params: { name: string; category?: string }
): string {
  const clean = String(stored || '').trim();
  if (!clean || clean === LEGACY_VIDEOS_SUBTITLE) return brandValuePhrase(params);
  return clean;
}

/**
 * Título da seção de vídeos valorizando diretamente o trabalho da empresa,
 * gerado do nome/categoria/nicho (varia entre marcas, sem inventar fatos).
 */
export function brandVideosTitle(params: { name: string; category?: string }): string {
  const name = talkNameForBusiness(params.name, params.category || '');
  const category = String(params.category || '').trim().toLowerCase();
  if (!name) return 'Qualidade que se vê de perto';
  const de = contractedArticle(name);
  const variants = [
    `O cuidado ${de} ${name} de perto`,
    `Qualidade e dedicação em cada atendimento ${de} ${name}`,
    `Veja o padrão de trabalho ${de} ${name}`,
    `${name}: compromisso e carinho em cada detalhe`,
  ];
  if (category && !/^(empresa|negocio|negócio|loja)$/.test(category)) {
    variants.push(`Referência em ${category}: o trabalho ${de} ${name} de perto`);
  }
  return variants[hashCode(`videos:${name.toLowerCase()}`) % variants.length];
}

/** Resolve o título da seção de vídeos trocando só o genérico antigo/vazio. */
export function resolveVideosTitle(
  stored: string,
  params: { name: string; category?: string }
): string {
  const clean = String(stored || '').trim();
  if (!clean || clean === LEGACY_VIDEOS_TITLE) return brandVideosTitle(params);
  return clean;
}

/** Resolve o subtítulo da seção de serviços trocando só o texto genérico antigo/vazio. */
export function resolveServicesSubtitle(
  stored: string,
  params: { name: string; category?: string; description?: string }
): string {
  const clean = String(stored || '').trim();
  if (!clean || clean === LEGACY_SERVICES_SUBTITLE) return businessContextPhrase(params);
  return clean;
}

const AI_MEDIA_TERMS =
  /\b(ia|inteligencia artificial|gerado por|gerada por|imagem gerada|arte digital|ilustracao|render|midjourney|dall-?e|chatgpt|gemini)\b/;
const HUMAN_MEDIA_TERMS =
  /\b(equipe|cliente|clientes|atendimento|bastidores|rosto|pessoa|tutor|tutora|aluno|aluna|familia|nosso time|quem somos|dia a dia)\b/;

/**
 * Prioriza mídia real do perfil com gente de verdade e empurra conteúdo
 * sinalizado como IA/ilustração para o fim. Heurística por legenda/título —
 * não há detecção facial: a ordem original é preservada dentro de cada grupo.
 */
export function prioritizeRealProfileMedia<T extends { caption?: string }>(
  items: T[]
): T[] {
  const score = (item: T): number => {
    const text = String(item.caption || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '');
    if (AI_MEDIA_TERMS.test(text)) return 2;
    if (HUMAN_MEDIA_TERMS.test(text)) return 0;
    return 1;
  };
  return items
    .map((item, index) => ({ item, index, score: score(item) }))
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .map(({ item }) => item);
}


export interface DisplayFont {
  family: string;
  cssStack: string;
  /** Google Fonts family parameter, when the font is web-loaded. */
  googleFamily?: string;
  weight: number;
  letterSpacing: string;
  textTransform: 'none' | 'uppercase';
}

const SERIF_SEGMENTS = /beleza|sal[aã]o|est[eé]tica|spa|moda|joalheria|perfumaria|confeitaria/i;
const CONDENSED_SEGMENTS =
  /automotiv|oficina|insulfilm|detail|lavagem|car\s*wash|tatuagem|tattoo|barbearia|academia|funilaria|mec[aâ]nic/i;
const ROUNDED_SEGMENTS = /pet|banho|tosa|veterin[aá]ri|crian|infantil|escola|creche/i;

/** Display font family by segment, using fonts loaded by the app shell. */
export function displayFontForSegment(categoryOrTemplate: string): DisplayFont {
  const value = String(categoryOrTemplate || '');
  if (SERIF_SEGMENTS.test(value) && !CONDENSED_SEGMENTS.test(value)) {
    return {
      family: 'Playfair Display',
      cssStack: "'Playfair Display', Georgia, 'Times New Roman', serif",
      googleFamily: 'Playfair+Display:wght@600;700;800',
      weight: 700,
      letterSpacing: '-0.01em',
      textTransform: 'none',
    };
  }
  if (CONDENSED_SEGMENTS.test(value)) {
    return {
      family: 'Oswald',
      cssStack: "'Oswald', 'Plus Jakarta Sans', system-ui, sans-serif",
      googleFamily: 'Oswald:wght@500;600;700',
      weight: 600,
      letterSpacing: '0.01em',
      textTransform: 'uppercase',
    };
  }
  if (ROUNDED_SEGMENTS.test(value)) {
    return {
      family: 'Nunito',
      cssStack: "'Nunito', 'Plus Jakarta Sans', system-ui, sans-serif",
      googleFamily: 'Nunito:wght@700;800;900',
      weight: 900,
      letterSpacing: '-0.01em',
      textTransform: 'none',
    };
  }
  return {
    family: 'Plus Jakarta Sans',
    cssStack: "'Plus Jakarta Sans', system-ui, sans-serif",
    googleFamily: 'Plus+Jakarta+Sans:wght@700;800',
    weight: 800,
    letterSpacing: '-0.02em',
    textTransform: 'none',
  };
}

// ---- "Tudo num toque" tiles ----

export type QuickTileKind =
  | 'whatsapp'
  | 'instagram'
  | 'directions'
  | 'reviews'
  | 'hours'
  | 'services'
  | 'videos'
  | 'gallery'
  | 'tiktok'
  | 'youtube'
  | 'facebook'
  | 'linkedin'
  | 'threads'
  | 'x'
  | 'pinterest'
  | 'spotify'
  | 'kwai'
  | 'pix'
  | 'qrcode';

export interface QuickTile {
  kind: QuickTileKind;
  label: string;
  /** Small line under the label (phone, @handle, address, rating, hours…). */
  sublabel: string;
  /** Internal anchor (#id) or validated external URL. */
  href: string;
  external: boolean;
  imageUrl: string;
}

// ---- Nicho do negócio → ícone/tema dos tiles ----
// O ícone é o elemento dominante do tile de ação; o tile de Serviços usa um
// símbolo do ramo (patinha, tesoura, máquina de tatuagem, carro…) para a
// grade nascer customizada por nicho, sem depender de arte gerada por IA.

export type BusinessNiche =
  | 'pet'
  | 'barbearia'
  | 'beleza'
  | 'tatuagem'
  | 'automotivo'
  | 'saude'
  | 'alimentacao'
  | 'fitness'
  | 'educacao'
  | 'casa'
  | 'moda'
  | 'infantil'
  | 'juridico'
  | 'generico';

const NICHE_PATTERNS: Array<{ niche: BusinessNiche; pattern: RegExp }> = [
  { niche: 'tatuagem', pattern: /tatuagem|tattoo|piercing/i },
  { niche: 'barbearia', pattern: /barbearia|barber/i },
  {
    niche: 'pet',
    pattern:
      /pet|banho\s*e\s*tosa|tosa|veterin[aá]ri|adestr|treinador\s+de\s+(c[aã]es|animais)|creche\s+(pet|canina)|hotel\s*pet/i,
  },
  {
    niche: 'automotivo',
    pattern:
      /automotiv|oficina|insulfilm|detail|lavagem|car\s*wash|funilaria|mec[aâ]nic|borracharia|auto\s*(pe[cç]as|center|el[eé]trica)|pel[ií]cula|ppf|vitrifica/i,
  },
  {
    niche: 'beleza',
    pattern:
      /beleza|sal[aã]o|est[eé]tica|spa|manicure|pedicure|unha|sobrancelha|c[ií]lios|maquiagem|depila|cosm[eé]tic|perfumaria|massag/i,
  },
  {
    niche: 'saude',
    pattern:
      /cl[ií]nica|consult[oó]rio|odonto|dentista|m[eé]dic|sa[uú]de|psic[oó]log|terapeut|fisioterap|nutri|farm[aá]cia|hospital/i,
  },
  {
    niche: 'alimentacao',
    pattern:
      /restaurante|pizzaria|lanche|hamburg|caf[eé]|padaria|confeitaria|a[cç]a[ií]|sorveteria|bar\b|boteco|marmita|delivery|comida|gourmet/i,
  },
  { niche: 'fitness', pattern: /academia|fitness|crossfit|pilates|yoga|personal|muscula/i },
  {
    niche: 'educacao',
    pattern: /escola|curso|aula|ensino|educa|idioma|refor[cç]o|professor|instrutor/i,
  },
  {
    niche: 'casa',
    pattern:
      /reforma|constru|marcenaria|serralheria|vidraçaria|vidracaria|pintura|eletricista|encanador|imobili[aá]ri|arquitet|m[oó]veis|decora/i,
  },
  { niche: 'moda', pattern: /moda|roupa|boutique|joalheria|semijoia|cal[cç]ado|loja\s+de/i },
  { niche: 'infantil', pattern: /infantil|crian|creche|ber[cç][aá]rio|kids/i },
  { niche: 'juridico', pattern: /advog|jur[ií]dic|contabil|cont[aá]bil|escrit[oó]rio/i },
];

/** Nicho inferido de categoria/template/nome; 'generico' quando nada casa. */
export function nicheForBusiness(categoryOrTemplate: string, businessName = ''): BusinessNiche {
  const value = `${categoryOrTemplate || ''} ${businessName || ''}`;
  for (const entry of NICHE_PATTERNS) {
    if (entry.pattern.test(value)) return entry.niche;
  }
  return 'generico';
}

export type TileIconKey =
  | 'whatsapp'
  | 'instagram'
  | 'pin'
  | 'stars'
  | 'clock'
  | 'clapper'
  | 'camera'
  | 'paw'
  | 'scissors'
  | 'sparkles'
  | 'tattoo'
  | 'car'
  | 'health'
  | 'food'
  | 'fitness'
  | 'education'
  | 'home'
  | 'fashion'
  | 'kids'
  | 'scale'
  | 'tiktok'
  | 'youtube'
  | 'facebook'
  | 'linkedin'
  | 'threads'
  | 'x'
  | 'pinterest'
  | 'spotify'
  | 'kwai'
  | 'pix'
  | 'qrcode'
  | 'calendar'
  | 'phone'
  | 'mail'
  | 'globe'
  | 'image'
  | 'play'
  | 'heart'
  | 'gift'
  | 'tag'
  | 'shopping'
  | 'menu'
  | 'generic';

const NICHE_SERVICE_ICON: Record<BusinessNiche, TileIconKey> = {
  pet: 'paw',
  barbearia: 'scissors',
  beleza: 'sparkles',
  tatuagem: 'tattoo',
  automotivo: 'car',
  saude: 'health',
  alimentacao: 'food',
  fitness: 'fitness',
  educacao: 'education',
  casa: 'home',
  moda: 'fashion',
  infantil: 'kids',
  juridico: 'scale',
  generico: 'generic',
};

/** Ícone dominante de cada tile; Serviços segue o nicho do negócio. */
export function tileIconKeyFor(kind: QuickTileKind, niche: BusinessNiche): TileIconKey {
  switch (kind) {
    case 'whatsapp':
      return 'whatsapp';
    case 'instagram':
      return 'instagram';
    case 'directions':
      return 'pin';
    case 'reviews':
      return 'stars';
    case 'hours':
      return 'clock';
    case 'videos':
      return 'clapper';
    case 'gallery':
      return 'camera';
    case 'services':
      return NICHE_SERVICE_ICON[niche];
    default:
      return kind as TileIconKey;
  }
}

/** Rótulo do tile de serviços por nicho ("Trabalhos" na tatuagem, como nos exemplos). */
export function servicesTileLabel(niche: BusinessNiche): string {
  return niche === 'tatuagem' ? 'Trabalhos' : 'Serviços';
}

/**
 * Paleta viva de cada ícone de tile: disco em gradiente saturado + ícone
 * branco, no mesmo nível de evidência das logos de WhatsApp/Instagram —
 * nunca contorno apagado na cor clara do tema (ilegível sobre o fundo).
 * As cores são fixas por significado (pin vermelho, estrela dourada…) para
 * garantir contraste em qualquer paleta de negócio.
 */
export const TILE_ICON_PALETTE: Record<TileIconKey, { from: string; to: string; glow: string }> = {
  whatsapp: { from: '#2FE07A', to: '#128C4B', glow: 'rgba(37,211,102,0.55)' },
  instagram: { from: '#FEDA75', to: '#962FBF', glow: 'rgba(214,41,118,0.55)' },
  pin: { from: '#FF6B5E', to: '#D92D20', glow: 'rgba(240,68,56,0.55)' },
  stars: { from: '#FFC94D', to: '#F79009', glow: 'rgba(247,144,9,0.55)' },
  clock: { from: '#38BDF8', to: '#0369A1', glow: 'rgba(2,132,199,0.55)' },
  clapper: { from: '#A78BFA', to: '#6D28D9', glow: 'rgba(124,58,237,0.55)' },
  camera: { from: '#FB7185', to: '#E11D48', glow: 'rgba(225,29,72,0.55)' },
  paw: { from: '#FB923C', to: '#EA580C', glow: 'rgba(234,88,12,0.55)' },
  scissors: { from: '#2DD4BF', to: '#0F766E', glow: 'rgba(13,148,136,0.55)' },
  sparkles: { from: '#F472B6', to: '#C026D3', glow: 'rgba(192,38,211,0.55)' },
  tattoo: { from: '#F43F5E', to: '#881337', glow: 'rgba(190,18,60,0.55)' },
  car: { from: '#60A5FA', to: '#1D4ED8', glow: 'rgba(37,99,235,0.55)' },
  health: { from: '#34D399', to: '#047857', glow: 'rgba(5,150,105,0.55)' },
  food: { from: '#FBBF24', to: '#D97706', glow: 'rgba(217,119,6,0.55)' },
  fitness: { from: '#A3E635', to: '#4D7C0F', glow: 'rgba(101,163,13,0.55)' },
  education: { from: '#818CF8', to: '#4338CA', glow: 'rgba(79,70,229,0.55)' },
  home: { from: '#F59E0B', to: '#B45309', glow: 'rgba(217,119,6,0.55)' },
  fashion: { from: '#E879F9', to: '#A21CAF', glow: 'rgba(162,28,175,0.55)' },
  kids: { from: '#FACC15', to: '#F97316', glow: 'rgba(249,115,22,0.55)' },
  scale: { from: '#94A3B8', to: '#334155', glow: 'rgba(71,85,105,0.55)' },
  tiktok: { from: '#25F4EE', to: '#FE2C55', glow: 'rgba(254,44,85,0.55)' },
  youtube: { from: '#FF4E45', to: '#C81E1E', glow: 'rgba(255,0,0,0.5)' },
  facebook: { from: '#2D9CDB', to: '#1877F2', glow: 'rgba(24,119,242,0.55)' },
  linkedin: { from: '#38BDF8', to: '#0A66C2', glow: 'rgba(10,102,194,0.55)' },
  threads: { from: '#6B7280', to: '#111827', glow: 'rgba(17,24,39,0.55)' },
  x: { from: '#4B5563', to: '#000000', glow: 'rgba(0,0,0,0.55)' },
  pinterest: { from: '#FF5A5F', to: '#BD081C', glow: 'rgba(230,0,35,0.55)' },
  spotify: { from: '#2FE07A', to: '#1DB954', glow: 'rgba(29,185,84,0.55)' },
  kwai: { from: '#FFB03A', to: '#FF5A00', glow: 'rgba(255,90,0,0.55)' },
  pix: { from: '#2DD4BF', to: '#0F766E', glow: 'rgba(50,188,173,0.6)' },
  qrcode: { from: '#818CF8', to: '#4338CA', glow: 'rgba(99,102,241,0.55)' },
  calendar: { from: '#FB923C', to: '#EA580C', glow: 'rgba(234,88,12,0.55)' },
  phone: { from: '#34D399', to: '#047857', glow: 'rgba(5,150,105,0.55)' },
  mail: { from: '#60A5FA', to: '#1D4ED8', glow: 'rgba(37,99,235,0.55)' },
  globe: { from: '#38BDF8', to: '#0369A1', glow: 'rgba(2,132,199,0.55)' },
  image: { from: '#FB7185', to: '#E11D48', glow: 'rgba(225,29,72,0.55)' },
  play: { from: '#A78BFA', to: '#6D28D9', glow: 'rgba(124,58,237,0.55)' },
  heart: { from: '#F472B6', to: '#DB2777', glow: 'rgba(219,39,119,0.55)' },
  gift: { from: '#FACC15', to: '#F97316', glow: 'rgba(249,115,22,0.55)' },
  tag: { from: '#2DD4BF', to: '#0F766E', glow: 'rgba(13,148,136,0.55)' },
  shopping: { from: '#FBBF24', to: '#D97706', glow: 'rgba(217,119,6,0.55)' },
  menu: { from: '#FB923C', to: '#C2410C', glow: 'rgba(194,65,12,0.55)' },
  generic: { from: '#38BDF8', to: '#7C3AED', glow: 'rgba(99,102,241,0.55)' },
};

export function tileIconPalette(key: TileIconKey): { from: string; to: string; glow: string } {
  return TILE_ICON_PALETTE[key] || TILE_ICON_PALETTE.generic;
}

/**
 * Distribui os vídeos do perfil entre a seção Serviços e a seção Vídeos do
 * perfil SEM repetir o mesmo vídeo nas duas. Serviços recebe até um vídeo
 * por card; o restante vai para Vídeos do perfil. Fallback quando há poucos
 * vídeos: com 1 só, ele fica em Vídeos do perfil (Serviços usa foto); com
 * 2+, reserva ao menos 1 para Vídeos do perfil e os cards de serviço sem
 * vídeo usam foto — nunca repete se houver alternativa.
 */
export function distributeProfileVideos<T extends { url: string }>(
  videos: T[],
  serviceCount: number
): { serviceVideos: T[]; profileVideos: T[] } {
  const seen = new Set<string>();
  const unique = videos.filter((v) => {
    if (!v?.url || seen.has(v.url)) return false;
    seen.add(v.url);
    return true;
  });
  if (unique.length <= 1 || serviceCount <= 0) {
    return { serviceVideos: [], profileVideos: unique };
  }
  const serviceTake = Math.min(serviceCount, unique.length - 1);
  return {
    serviceVideos: unique.slice(0, serviceTake),
    profileVideos: unique.slice(serviceTake),
  };
}

/**
 * Vídeos de Serviços × Vídeos do perfil respeitando a seleção manual do
 * operador quando existir (sem repetir entre as seções: o que foi escolhido
 * para uma seção sai da outra). Sem seleção, distribuição automática.
 *
 * Seleção manual em UMA seção não esvazia a outra: a seção automática é
 * preenchida com o restante do acervo. O vídeo da capa só sai da
 * distribuição automática — se o operador selecioná-lo manualmente, a
 * seleção dele vence e o vídeo aparece na seção escolhida.
 */
export function resolveSectionVideos<T extends { url: string }>(
  pool: T[],
  serviceCount: number,
  selection?: { videos?: string[]; services?: string[] } | null,
  coverVideoUrl?: string
): { serviceVideos: T[]; profileVideos: T[] } {
  const manualServices = applyMediaSelection(pool, selection?.services);
  const manualProfile = applyMediaSelection(pool, selection?.videos);
  const autoPool = coverVideoUrl ? pool.filter((v) => v.url !== coverVideoUrl) : pool;
  if (!manualServices && !manualProfile) {
    return distributeProfileVideos(autoPool, serviceCount);
  }
  if (manualServices && manualProfile) {
    const usedByServices = new Set(manualServices.map((v) => v.url));
    return {
      serviceVideos: manualServices,
      profileVideos: manualProfile.filter((v) => !usedByServices.has(v.url)),
    };
  }
  if (manualServices) {
    const usedByServices = new Set(manualServices.map((v) => v.url));
    return {
      serviceVideos: manualServices,
      profileVideos: autoPool.filter((v) => !usedByServices.has(v.url)),
    };
  }
  // Só Vídeos do perfil é manual: Serviços (automático) usa o restante do
  // acervo, um vídeo por card, sem repetir os escolhidos para o perfil.
  const usedByProfile = new Set((manualProfile as T[]).map((v) => v.url));
  const remaining = autoPool.filter((v) => !usedByProfile.has(v.url));
  return {
    serviceVideos: serviceCount > 0 ? remaining.slice(0, serviceCount) : [],
    profileVideos: manualProfile as T[],
  };
}

export interface MinisiteMediaBlockLike {
  blockType: string;
  visible?: boolean;
  content?: Record<string, unknown> | null;
}

export interface MinisiteMediaPoolItem {
  url: string;
  posterUrl?: string;
  caption?: string;
  permalink?: string;
  originUri?: string;
}

export interface MinisiteMediaSelection {
  videos?: string[];
  gallery?: string[];
  services?: string[];
}

/**
 * Acervo de mídia do minisite — FONTE ÚNICA para o seletor do editor e para
 * a renderização pública. Editor e site publicado precisam enxergar o mesmo
 * acervo, na mesma ordem (priorização de rosto humano real incluída), senão
 * a seleção mostrada no editor não é a que vai ao ar.
 */
export function buildMinisiteMediaPools(params: {
  blocks?: MinisiteMediaBlockLike[] | null;
  mediaPool?: {
    images?: MinisiteMediaPoolItem[];
    videos?: MinisiteMediaPoolItem[];
  } | null;
}): { videoPool: MinisiteMediaPoolItem[]; imagePool: MinisiteMediaPoolItem[] } {
  const visible = (params.blocks || []).filter((b) => b && b.visible !== false);
  const fromBlocks = (blockType: string, key: string): MinisiteMediaPoolItem[] =>
    visible
      .filter((b) => b.blockType === blockType)
      .flatMap((b) =>
        Array.isArray(b.content?.[key]) ? (b.content[key] as MinisiteMediaPoolItem[]) : []
      );
  const dedupe = (items: MinisiteMediaPoolItem[]) =>
    items.filter(
      (item, idx, arr) =>
        item && typeof item.url === 'string' && item.url && arr.findIndex((x) => x.url === item.url) === idx
    );
  const videoPool = prioritizeRealProfileMedia(
    dedupe([...fromBlocks('videos', 'videos'), ...(params.mediaPool?.videos || [])])
  );
  const imagePool = prioritizeRealProfileMedia(
    dedupe([
      ...fromBlocks('galeria', 'images'),
      ...(params.mediaPool?.images || []),
      // Capas dos vídeos também são opções de foto (o editor já oferecia;
      // a renderização precisa conhecê-las para respeitar a seleção).
      ...videoPool
        .filter((v) => v.posterUrl)
        .map((v) => ({
          url: v.posterUrl as string,
          caption: v.caption || '',
          originUri: v.permalink || v.originUri || '',
        })),
    ])
  );
  return { videoPool, imagePool };
}

/** Teto de exibição das seções automáticas (seleção manual não é cortada). */
export const AUTO_MEDIA_SECTION_LIMIT = 12;

/**
 * Mídia final das três seções — mesma função no editor (para mostrar o que
 * está selecionado/automático) e na renderização pública (para exibir).
 * Seleção manual é respeitada exatamente, na ordem escolhida e sem corte;
 * seção automática usa a distribuição padrão com teto de exibição.
 */
export function resolveMinisiteMedia(params: {
  videoPool: MinisiteMediaPoolItem[];
  imagePool: MinisiteMediaPoolItem[];
  serviceCount: number;
  selection?: MinisiteMediaSelection | null;
  coverVideoUrl?: string;
}): {
  serviceVideos: MinisiteMediaPoolItem[];
  profileVideos: MinisiteMediaPoolItem[];
  galleryImages: MinisiteMediaPoolItem[];
} {
  const { serviceVideos, profileVideos } = resolveSectionVideos(
    params.videoPool,
    params.serviceCount,
    params.selection,
    params.coverVideoUrl
  );
  const manualGallery = applyMediaSelection(params.imagePool, params.selection?.gallery);
  return {
    serviceVideos,
    profileVideos: Array.isArray(params.selection?.videos)
      ? profileVideos
      : profileVideos.slice(0, AUTO_MEDIA_SECTION_LIMIT),
    galleryImages: manualGallery ?? params.imagePool.slice(0, AUTO_MEDIA_SECTION_LIMIT),
  };
}

/**
 * Mescla o acervo recém-importado do perfil (últimos posts) com o acervo já
 * salvo no minisite, sem perder mídia selecionada manualmente: itens novos
 * vêm primeiro (ordem do perfil), itens antigos não repetidos ficam depois
 * — selecionados têm prioridade de permanência quando o teto aperta.
 * O casamento é por permalink (a URL baixada muda a cada importação).
 */
export function mergeMediaPool<T extends { url: string; permalink?: string; originUri?: string }>(
  current: T[],
  refreshed: T[],
  selectedUrls: string[] = [],
  limit = 50
): T[] {
  const keyOf = (item: T) => item.permalink || item.originUri || item.url;
  const refreshedKeys = new Set(refreshed.map(keyOf));
  const selected = new Set(selectedUrls);
  const keptOld = current.filter((item) => !refreshedKeys.has(keyOf(item)));
  const merged = [
    ...refreshed,
    ...keptOld.filter((item) => selected.has(item.url)),
    ...keptOld.filter((item) => !selected.has(item.url)),
  ].filter((item, idx, arr) => item.url && arr.findIndex((x) => x.url === item.url) === idx);
  if (merged.length <= limit) return merged;
  // Teto: corta do fim, mas nunca um item selecionado manualmente.
  const head = merged.slice(0, limit);
  const overflowSelected = merged.slice(limit).filter((item) => selected.has(item.url));
  return [...head, ...overflowSelected];
}

/**
 * Derives the quick-action tiles. A tile only exists when it has a real
 * destination/data; the grid adapts to however many remain (max 6).
 */
export function buildQuickTiles(params: {
  whatsappHref: string | null;
  instagramUrl: string;
  directionsUrl: string;
  reviewsUrl: string;
  hasRating: boolean;
  hasHours: boolean;
  hasServices: boolean;
  hasVideos: boolean;
  hasGallery: boolean;
  images: string[];
  sublabels?: Partial<Record<QuickTileKind, string>>;
  servicesLabel?: string;
  /** Redes detectadas/informadas (TikTok, YouTube, Facebook…). */
  socialLinks?: Array<{ platform: string; url: string; handle?: string }>;
  /** Tile Pix (abre o QR Pix) e tile QR Code (destino dinâmico). */
  hasPix?: boolean;
  qrHref?: string;
  qrLabel?: string;
  /** Textos editados pelo operador (vencem o padrão automático). */
  labels?: Record<string, string>;
  hidden?: string[];
  /**
   * Subtexto editado pelo operador por tile: chave presente vence o
   * automático — inclusive '' (tile sem subtexto, controle total).
   */
  sublabelOverrides?: Record<string, string>;
}): QuickTile[] {
  const socialLabel: Record<string, string> = {
    tiktok: 'TikTok', youtube: 'YouTube', facebook: 'Facebook',
    linkedin: 'LinkedIn', threads: 'Threads', x: 'X',
    pinterest: 'Pinterest', spotify: 'Spotify', kwai: 'Kwai',
  };
  const socialTiles = (params.socialLinks || [])
    .filter((l) => l.platform !== 'instagram' && socialLabel[l.platform] && /^https?:\/\//i.test(l.url))
    .map((l) => ({
      kind: l.platform as QuickTileKind,
      label: socialLabel[l.platform],
      href: l.url,
      external: true,
      handle: l.handle || '',
    }));
  const candidates: Array<(Omit<QuickTile, 'imageUrl' | 'sublabel'> & { handle?: string }) | null> = [
    params.whatsappHref
      ? { kind: 'whatsapp', label: 'WhatsApp', href: params.whatsappHref, external: true }
      : null,
    params.instagramUrl
      ? { kind: 'instagram', label: 'Instagram', href: params.instagramUrl, external: true }
      : null,
    params.hasServices
      ? { kind: 'services', label: params.servicesLabel?.trim() || 'Serviços', href: '#servicos', external: false }
      : null,
    params.hasVideos
      ? { kind: 'videos', label: 'Vídeos', href: '#videos', external: false }
      : null,
    params.hasGallery
      ? { kind: 'gallery', label: 'Fotos', href: '#galeria', external: false }
      : null,
    ...socialTiles,
    params.hasPix
      ? { kind: 'pix', label: 'Pix', href: '#pix', external: false }
      : null,
    params.qrHref
      ? { kind: 'qrcode', label: params.qrLabel?.trim() || 'QR Code', href: params.qrHref, external: true }
      : null,
    params.directionsUrl
      ? { kind: 'directions', label: 'Como chegar', href: params.directionsUrl, external: true }
      : null,
    params.hasRating && params.reviewsUrl
      ? { kind: 'reviews', label: 'Avaliações', href: '#avaliacoes', external: false }
      : null,
    params.hasHours
      ? { kind: 'hours', label: 'Horários', href: '#horarios', external: false }
      : null,
  ];
  const hidden = new Set(params.hidden || []);
  const seen = new Set<string>();
  const tiles = (candidates.filter(Boolean) as Array<Omit<QuickTile, 'imageUrl' | 'sublabel'> & { handle?: string }>)
    .filter((t) => !hidden.has(t.kind) && !seen.has(t.kind) && seen.add(t.kind));
  // Grade completa: até 9 tiles (3x3) sem esconder redes/Pix detectados.
  return tiles.slice(0, 9).map((tile, idx) => ({
    kind: tile.kind,
    label: String(params.labels?.[tile.kind] || '').trim() || tile.label,
    href: tile.href,
    external: tile.external,
    sublabel:
      params.sublabelOverrides &&
      Object.prototype.hasOwnProperty.call(params.sublabelOverrides, tile.kind)
        ? String(params.sublabelOverrides[tile.kind] ?? '')
        : String(params.sublabels?.[tile.kind] || tile.handle || '').trim(),
    imageUrl: params.images.length > 0 ? params.images[idx % params.images.length] : '',
  }));
}

/** Canonical section order of the standard layout (for tests/reporting). */
export const STANDARD_SECTION_ORDER = [
  'hero',
  'tudo-num-toque',
  'avaliacoes-google',
  'servicos',
  'videos',
  'galeria',
  'sobre',
  'horarios-local',
  'extras',
  'rodape',
] as const;

// ---- Avaliações do Google: seleção e controle da média ----
// O operador escolhe quais avaliações aparecem e se a média geral (ex.:
// "4,6") é exibida. Seleção ausente = todas; presente = só as marcadas.

export interface ReviewLike {
  authorName?: string;
  reviewUri?: string;
  relativeTime?: string;
  text?: string;
  rating?: number;
}

/** Chave estável de uma avaliação importada (para seleção individual). */
export function googleReviewKey(review: ReviewLike): string {
  if (review.reviewUri) return review.reviewUri;
  return [review.authorName || '', review.relativeTime || '', String(review.text || '').slice(0, 80)]
    .join('|')
    .trim();
}

/**
 * Avaliações exibidas: sem seleção salva, todas; com seleção (mesmo vazia),
 * só as marcadas, na ordem importada. Chaves antigas que não existem mais
 * são ignoradas.
 */
export function selectGoogleReviews<T extends ReviewLike>(
  reviews: T[] | undefined | null,
  selectedKeys: string[] | undefined | null,
  onlyFiveStars?: boolean
): T[] {
  const all = Array.isArray(reviews) ? reviews : [];
  // Padrão do Gabriel: só avaliações 5 estrelas; outras só se ele habilitar
  // (onlyFiveStars === false no editor). Nunca negativa automaticamente.
  const list = onlyFiveStars === false ? all : all.filter((r) => Number((r as { rating?: number }).rating) >= 5);
  if (!Array.isArray(selectedKeys)) return list;
  const wanted = new Set(selectedKeys);
  return list.filter((rev) => wanted.has(googleReviewKey(rev)));
}

/** Só 5 estrelas salvo se o operador habilitar mostrar as demais. */
export function onlyFiveStars(content: Record<string, unknown> | undefined | null): boolean {
  return content?.onlyFiveStars !== false;
}

/** A média geral aparece salvo se o operador desligar explicitamente. */
export function showRatingAverage(content: Record<string, unknown> | undefined | null): boolean {
  return content?.showRatingAverage !== false;
}
