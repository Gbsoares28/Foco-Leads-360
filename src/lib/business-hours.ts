// Horário de funcionamento nativo do minisite (bloco no topo).
// Fonte Google (Places: regularOpeningHours/currentOpeningHours + utcOffsetMinutes)
// ou manual (operador). A sincronização automática NUNCA sobrescreve edição
// manual ativa; sem dado confiável o status é ocultado (nada inventado).

export interface OpeningPeriod {
  /** 0=domingo … 6=sábado (formato Google Places). */
  openDay: number;
  openHour: number;
  openMinute: number;
  /** Ausente = aberto 24h a partir da abertura. */
  closeDay?: number;
  closeHour?: number;
  closeMinute?: number;
}

export interface BusinessHoursConfig {
  /** Mostrar no topo. Novos nascem ligados; desativar não apaga a configuração. */
  enabled?: boolean;
  source?: 'google' | 'manual';
  placeId?: string;
  periods?: OpeningPeriod[];
  weekdayDescriptions?: string[];
  /** Horários especiais (currentOpeningHours): descrições da semana corrente. */
  specialWeekdayDescriptions?: string[];
  specialDays?: string[]; // datas ISO yyyy-mm-dd com horário especial
  utcOffsetMinutes?: number | null;
  lastSyncedAt?: string;
  manualEditedAt?: string;
}

export const WEEKDAY_LABELS = [
  'Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira',
  'Quinta-feira', 'Sexta-feira', 'Sábado',
];
const WEEKDAY_PREFIXES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

function fmtTime(hour: number, minute: number): string {
  return minute === 0 ? `${hour}h` : `${hour}h${String(minute).padStart(2, '0')}`;
}

export function isUsableHours(config?: BusinessHoursConfig | null): boolean {
  if (!config) return false;
  return Boolean(
    (Array.isArray(config.periods) && config.periods.length > 0) ||
      (Array.isArray(config.weekdayDescriptions) && config.weekdayDescriptions.some((l) => l.trim()))
  );
}

/** Converte descrições "segunda-feira: 09:00 – 18:00, 19:00 – 23:00" em períodos. */
export function parseWeekdayDescriptionsToPeriods(lines?: string[] | null): OpeningPeriod[] {
  const periods: OpeningPeriod[] = [];
  for (const line of lines || []) {
    const lower = String(line || '').toLowerCase().trim();
    const day = WEEKDAY_PREFIXES.findIndex((p) => lower.startsWith(p));
    if (day < 0) continue;
    if (/fechado/.test(lower)) continue;
    if (/24\s*horas|aberto 24/.test(lower)) {
      periods.push({ openDay: day, openHour: 0, openMinute: 0 });
      continue;
    }
    const ranges = [...lower.matchAll(/(\d{1,2}):(\d{2})\s*[–—\-àa]+\s*(\d{1,2}):(\d{2})/g)];
    for (const m of ranges) {
      const openHour = Number(m[1]); const openMinute = Number(m[2]);
      const closeHour = Number(m[3]); const closeMinute = Number(m[4]);
      const overnight = closeHour * 60 + closeMinute <= openHour * 60 + openMinute;
      periods.push({
        openDay: day, openHour, openMinute,
        closeDay: overnight ? (day + 1) % 7 : day, closeHour, closeMinute,
      });
    }
  }
  return periods;
}

export function periodsToWeekdayDescriptions(periods?: OpeningPeriod[] | null): string[] {
  if (!periods?.length) return [];
  const order = [1, 2, 3, 4, 5, 6, 0];
  return order.map((day) => {
    const dayPeriods = periods.filter((p) => p.openDay === day);
    const label = WEEKDAY_LABELS[day].toLowerCase();
    if (!dayPeriods.length) return `${label}: Fechado`;
    if (dayPeriods.some((p) => p.closeDay === undefined)) return `${label}: Aberto 24 horas`;
    const ranges = dayPeriods
      .map((p) => `${String(p.openHour).padStart(2, '0')}:${String(p.openMinute).padStart(2, '0')} – ${String(p.closeHour ?? 0).padStart(2, '0')}:${String(p.closeMinute ?? 0).padStart(2, '0')}`)
      .join(', ');
    return `${label}: ${ranges}`;
  });
}

/**
 * Resolve a configuração exibível: theme.businessHours manda; sem ela,
 * minisite existente só ganha o bloco com vínculo/dado confiável (bloco
 * 'horarios' visível com descrições), respeitando exibição salva (bloco
 * oculto = não mostrar).
 */
export function resolveBusinessHours(
  theme: { businessHours?: BusinessHoursConfig; googlePlace?: { placeId?: string } } | null | undefined,
  blocks: Array<{ blockType: string; visible: boolean; content: Record<string, unknown> }> | undefined
): BusinessHoursConfig | null {
  const cfg = theme?.businessHours;
  if (cfg && (cfg.enabled !== undefined || isUsableHours(cfg))) {
    if (cfg.enabled === false) return { ...cfg, enabled: false };
    return { ...cfg, enabled: cfg.enabled ?? true };
  }
  const block = (blocks || []).find((b) => b.blockType === 'horarios');
  const descriptions = Array.isArray(block?.content?.weekdayDescriptions)
    ? (block!.content.weekdayDescriptions as string[]).filter((l) => String(l).trim())
    : [];
  if (!block || descriptions.length === 0) return null;
  return {
    enabled: block.visible !== false,
    source: theme?.googlePlace?.placeId ? 'google' : 'manual',
    placeId: theme?.googlePlace?.placeId || '',
    weekdayDescriptions: descriptions,
    periods: parseWeekdayDescriptionsToPeriods(descriptions),
  };
}

export interface HoursStatus {
  isOpen: boolean | null;
  /** "Aberto agora · até 23h" / "Fechado agora · abre às 9h" / "" sem dado. */
  label: string;
  todayLabel: string;
  isSpecialDay: boolean;
}

/** Data/hora local do estabelecimento a partir do offset do Google. */
export function localTimeAt(now: Date, utcOffsetMinutes?: number | null): { day: number; minutes: number; isoDate: string } {
  if (typeof utcOffsetMinutes !== 'number' || !Number.isFinite(utcOffsetMinutes)) {
    return {
      day: now.getDay(),
      minutes: now.getHours() * 60 + now.getMinutes(),
      isoDate: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
    };
  }
  const shifted = new Date(now.getTime() + utcOffsetMinutes * 60000);
  return {
    day: shifted.getUTCDay(),
    minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
    isoDate: shifted.toISOString().slice(0, 10),
  };
}

export function computeHoursStatus(
  config?: BusinessHoursConfig | null,
  now: Date = new Date()
): HoursStatus {
  const empty: HoursStatus = { isOpen: null, label: '', todayLabel: '', isSpecialDay: false };
  if (!config || config.enabled === false || !isUsableHours(config)) return empty;
  const local = localTimeAt(now, config.utcOffsetMinutes);
  const isSpecialDay = Boolean(config.specialDays?.includes(local.isoDate));

  // Dia especial: usa as descrições correntes (currentOpeningHours) do dia.
  let periods = Array.isArray(config.periods) && config.periods.length
    ? config.periods
    : parseWeekdayDescriptionsToPeriods(config.weekdayDescriptions);
  if (isSpecialDay && config.specialWeekdayDescriptions?.length) {
    const special = parseWeekdayDescriptionsToPeriods(config.specialWeekdayDescriptions);
    if (special.length) periods = special;
  }
  if (!periods.length) return empty;

  const todayPeriods = periods.filter((p) => p.openDay === local.day);
  const todayLabel = todayPeriods.length === 0
    ? 'Fechado hoje'
    : todayPeriods.some((p) => p.closeDay === undefined)
      ? 'Aberto 24h hoje'
      : `Hoje: ${todayPeriods.map((p) => `${fmtTime(p.openHour, p.openMinute)} às ${fmtTime(p.closeHour ?? 0, p.closeMinute ?? 0)}`).join(' e ')}`;

  // Intervalo de ontem que cruza a meia-noite e ainda está valendo.
  const yesterday = (local.day + 6) % 7;
  for (const p of periods.filter((x) => x.openDay === yesterday)) {
    if (p.closeDay === undefined) return { isOpen: true, label: 'Aberto 24h', todayLabel, isSpecialDay };
    if (p.closeDay === local.day) {
      const closeMin = (p.closeHour ?? 0) * 60 + (p.closeMinute ?? 0);
      if (local.minutes < closeMin) {
        return { isOpen: true, label: `Aberto agora · até ${fmtTime(p.closeHour ?? 0, p.closeMinute ?? 0)}`, todayLabel, isSpecialDay };
      }
    }
  }
  for (const p of todayPeriods) {
    if (p.closeDay === undefined) return { isOpen: true, label: 'Aberto 24h', todayLabel, isSpecialDay };
    const openMin = p.openHour * 60 + p.openMinute;
    const closeMin = (p.closeHour ?? 0) * 60 + (p.closeMinute ?? 0);
    const overnight = p.closeDay !== local.day;
    if (local.minutes >= openMin && (overnight || local.minutes < closeMin)) {
      return { isOpen: true, label: `Aberto agora · até ${fmtTime(p.closeHour ?? 0, p.closeMinute ?? 0)}`, todayLabel, isSpecialDay };
    }
  }
  const nextToday = todayPeriods
    .map((p) => p.openHour * 60 + p.openMinute)
    .filter((m) => m > local.minutes)
    .sort((a, b) => a - b)[0];
  const label = nextToday !== undefined
    ? `Fechado agora · abre às ${fmtTime(Math.floor(nextToday / 60), nextToday % 60)}`
    : 'Fechado agora';
  return { isOpen: false, label, todayLabel, isSpecialDay };
}

export interface GoogleHoursData {
  placeId?: string;
  periods?: OpeningPeriod[];
  weekdayDescriptions?: string[];
  specialWeekdayDescriptions?: string[];
  specialDays?: string[];
  utcOffsetMinutes?: number | null;
}

/**
 * Aplica dados do Google. Sem `force`, edição manual ativa é preservada
 * (retorna a config atual intacta). `enabled` salvo é sempre respeitado.
 */
export function applyGoogleHours(
  current: BusinessHoursConfig | null | undefined,
  google: GoogleHoursData,
  options: { force?: boolean; now?: Date } = {}
): { config: BusinessHoursConfig; applied: boolean } {
  const cur = current || {};
  if (cur.source === 'manual' && cur.manualEditedAt && !options.force) {
    return { config: cur, applied: false };
  }
  const periods = google.periods?.length
    ? google.periods
    : parseWeekdayDescriptionsToPeriods(google.weekdayDescriptions);
  const config: BusinessHoursConfig = {
    ...cur,
    enabled: cur.enabled ?? true,
    source: 'google',
    placeId: google.placeId || cur.placeId || '',
    periods,
    weekdayDescriptions: google.weekdayDescriptions?.length
      ? google.weekdayDescriptions
      : periodsToWeekdayDescriptions(periods),
    specialWeekdayDescriptions: google.specialWeekdayDescriptions || [],
    specialDays: google.specialDays || [],
    utcOffsetMinutes: google.utcOffsetMinutes ?? cur.utcOffsetMinutes ?? null,
    lastSyncedAt: (options.now || new Date()).toISOString(),
  };
  return { config, applied: true };
}

/** Config manual a partir das linhas editadas no editor. */
export function manualHoursConfig(
  current: BusinessHoursConfig | null | undefined,
  weekdayDescriptions: string[],
  now: Date = new Date()
): BusinessHoursConfig {
  const lines = weekdayDescriptions.map((l) => String(l).trim()).filter(Boolean);
  return {
    ...(current || {}),
    enabled: current?.enabled ?? true,
    source: 'manual',
    weekdayDescriptions: lines,
    periods: parseWeekdayDescriptionsToPeriods(lines),
    manualEditedAt: now.toISOString(),
  };
}

/** Sincronização periódica: só fonte Google vinculada e dado velho. */
export function hoursSyncDue(
  config: BusinessHoursConfig | null | undefined,
  now: Date = new Date(),
  maxAgeMs = 7 * 24 * 60 * 60 * 1000
): boolean {
  if (!config || config.source !== 'google' || !config.placeId) return false;
  if (!config.lastSyncedAt) return true;
  const last = Date.parse(config.lastSyncedAt);
  return !Number.isFinite(last) || now.getTime() - last >= maxAgeMs;
}
