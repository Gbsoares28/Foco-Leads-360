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

/** Primary CTA label by segment context. */
export function primaryCtaLabelFor(categoryOrTemplate: string): string {
  const value = String(categoryOrTemplate || '');
  if (QUOTE_SEGMENTS.test(value)) return 'Pedir orçamento';
  if (SCHEDULE_SEGMENTS.test(value)) return 'Agendar horário';
  return 'Falar com a marca';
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
  | 'gallery';

export interface QuickTile {
  kind: QuickTileKind;
  label: string;
  /** Internal anchor (#id) or validated external URL. */
  href: string;
  external: boolean;
  imageUrl: string;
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
}): QuickTile[] {
  const candidates: Array<Omit<QuickTile, 'imageUrl'> | null> = [
    params.whatsappHref
      ? { kind: 'whatsapp', label: 'WhatsApp', href: params.whatsappHref, external: true }
      : null,
    params.instagramUrl
      ? { kind: 'instagram', label: 'Instagram', href: params.instagramUrl, external: true }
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
    params.hasServices
      ? { kind: 'services', label: 'Serviços', href: '#servicos', external: false }
      : null,
    params.hasVideos
      ? { kind: 'videos', label: 'Vídeos', href: '#videos', external: false }
      : null,
    params.hasGallery
      ? { kind: 'gallery', label: 'Fotos', href: '#galeria', external: false }
      : null,
  ];
  const tiles = candidates.filter(Boolean) as Array<Omit<QuickTile, 'imageUrl'>>;
  return tiles.slice(0, 6).map((tile, idx) => ({
    ...tile,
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
