import { sql, type SQL } from 'drizzle-orm';
import { db } from './index.ts';

// ---------------------------------------------------------------------------
// Social Selling — persistência própria (tabelas social_*).
//
// Desenho:
// - Cada entidade guarda o documento completo em `payload` (jsonb), para o
//   front evoluir campos sem migração a cada ajuste. Colunas relacionais só
//   para o que precisa de filtro/dedupe: is_demo, created_by e, em leads,
//   username/region/stage/score/do_not_contact (extraídas do payload).
// - Isolamento: is_demo separa Produção x Demonstração; created_by separa o
//   operador dono do registro. Registros com created_by NULL são
//   compartilhados (ex.: seeds/demonstração) e visíveis para a equipe no
//   mesmo is_demo. Blocklist e do_not_contact valem para todo o is_demo,
//   mesmo criados por outro operador: quem pediu para não ser contatado não
//   volta a ser lead porque outra pessoa importou a lista.
// - Nome de tabela NUNCA vem do cliente: a entidade passa pela whitelist
//   SOCIAL_TABLES e o identificador entra via sql.identifier; todos os
//   valores são parâmetros.
// - Tabelas criadas por ensure idempotente (mesmo padrão de
//   operations-repositories.ts): cada comando roda separado porque o driver
//   pg recusa múltiplos comandos numa prepared statement.
// ---------------------------------------------------------------------------

export const SOCIAL_ENTITIES = [
  'services',
  'leads',
  'campaigns',
  'searches',
  'library',
  'scoring-models',
  'blocklist',
  'notifications',
] as const;

export type SocialEntity = (typeof SOCIAL_ENTITIES)[number];

const SOCIAL_TABLES: Record<SocialEntity, string> = {
  services: 'social_services',
  leads: 'social_leads',
  campaigns: 'social_campaigns',
  searches: 'social_searches',
  library: 'social_library_items',
  'scoring-models': 'social_scoring_models',
  blocklist: 'social_blocklist',
  notifications: 'social_notifications',
};

export function isSocialEntity(value: unknown): value is SocialEntity {
  return typeof value === 'string' && (SOCIAL_ENTITIES as readonly string[]).includes(value);
}

export interface SocialScope {
  /** true = Demonstração, false = Produção, null = qualquer um (só por id). */
  isDemo: boolean | null;
  /** Perfil dono do registro; null enxerga apenas registros compartilhados. */
  createdBy: number | null;
}

export type SocialPayload = Record<string, unknown>;

export interface SocialRecord extends SocialPayload {
  id: number;
  isDemo: boolean;
  createdBy: number | null;
  payload: SocialPayload;
  createdAt: string;
  updatedAt: string;
  // Colunas relacionais de leads (presentes só em entity=leads).
  username?: string | null;
  region?: string | null;
  stage?: string | null;
  score?: number | null;
  doNotContact?: boolean;
}

const COMMON_COLUMNS = `
      id serial PRIMARY KEY,
      is_demo boolean NOT NULL DEFAULT false,
      created_by integer,
      payload jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamp NOT NULL DEFAULT now(),
      updated_at timestamp NOT NULL DEFAULT now()`;

// DDL de segurança (ambiente local/dev). Em produção as tabelas nascem do
// schema.ts (provisionamento com SQL_ADMIN_*): o usuário de runtime
// (SQL_USER) NÃO tem permissão de DDL — foi essa a causa do erro
// "problema interno no banco de dados" em 2027-01-01, com as tabelas
// social_* fora do schema e o ensure tentando criá-las a cada chamada.
// Por isso o ensure primeiro CONFERE o que já existe
// (information_schema) e só tenta DDL do que falta, um comando por vez
// (o padrão sequencial de operations-repositories.ts; DDL em paralelo na
// mesma tabela só gera contenção de lock no pool). Se faltar tabela e o
// DDL for recusado, o erro sobe com o código do Postgres no log do
// servidor para diagnóstico, sem vazar detalhe ao cliente.
export const SOCIAL_DDL_STATEMENTS: string[] = [
  ...Object.values(SOCIAL_TABLES).map(
    (table) => `CREATE TABLE IF NOT EXISTS public.${table} (${COMMON_COLUMNS}\n    )`,
  ),
  `ALTER TABLE public.social_leads ADD COLUMN IF NOT EXISTS username text`,
  `ALTER TABLE public.social_leads ADD COLUMN IF NOT EXISTS region text`,
  `ALTER TABLE public.social_leads ADD COLUMN IF NOT EXISTS stage text`,
  `ALTER TABLE public.social_leads ADD COLUMN IF NOT EXISTS score integer`,
  `ALTER TABLE public.social_leads ADD COLUMN IF NOT EXISTS do_not_contact boolean NOT NULL DEFAULT false`,
  ...Object.values(SOCIAL_TABLES).map(
    (table) =>
      `CREATE INDEX IF NOT EXISTS idx_${table}_scope ON public.${table} (is_demo, created_by, updated_at)`,
  ),
  `CREATE INDEX IF NOT EXISTS idx_social_leads_username ON public.social_leads (is_demo, username)`,
  `CREATE INDEX IF NOT EXISTS idx_social_leads_stage ON public.social_leads (is_demo, stage)`,
  `CREATE INDEX IF NOT EXISTS idx_social_leads_region ON public.social_leads (is_demo, region)`,
  `CREATE INDEX IF NOT EXISTS idx_social_leads_score ON public.social_leads (is_demo, score)`,
];

let ensured = false;
let ensuring: Promise<void> | null = null;

function pgErrorCode(error: unknown): string {
  const code = (error as { code?: unknown })?.code;
  return typeof code === 'string' ? code : 'sem-codigo';
}

async function existingSocialTables(): Promise<Set<string>> {
  const result = (await db.execute(
    sql`SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name LIKE 'social_%'`,
  )) as unknown as { rows?: Array<Record<string, unknown>> };
  return new Set((result.rows ?? []).map((row) => String(row.table_name)));
}

export async function ensureSocialTables(): Promise<void> {
  if (ensured) return;
  if (!ensuring) {
    ensuring = (async () => {
      const existing = await existingSocialTables();
      const missing = Object.values(SOCIAL_TABLES).filter((table) => !existing.has(table));
      if (missing.length === 0) {
        // Produção normal: schema já provisionou tudo; nenhum DDL tentado.
        ensured = true;
        return;
      }
      console.warn(
        `[social] tabelas ausentes (${missing.join(', ')}); tentando DDL de segurança. ` +
          'Em produção, o certo é o schema.ts provisionar via SQL_ADMIN.',
      );
      for (const statement of SOCIAL_DDL_STATEMENTS) {
        try {
          await db.execute(sql.raw(statement));
        } catch (error) {
          console.error(
            `[social] DDL recusado (codigo ${pgErrorCode(error)}): ${statement.split('\n')[0].slice(0, 120)}`,
          );
          throw error;
        }
      }
      ensured = true;
    })().finally(() => {
      ensuring = null;
    });
  }
  await ensuring;
}

// ---------------------------------------------------------------------------
// Helpers internos
// ---------------------------------------------------------------------------

type DbRow = Record<string, unknown>;

async function queryRows(query: SQL): Promise<DbRow[]> {
  const result = (await db.execute(query)) as unknown as { rows?: DbRow[] };
  return Array.isArray(result?.rows) ? result.rows : [];
}

function tableOf(entity: SocialEntity) {
  // Whitelist: o nome sai de SOCIAL_TABLES, nunca da requisição.
  return sql.identifier(SOCIAL_TABLES[entity]);
}

function scopeCondition(scope: SocialScope): SQL {
  const conditions: SQL[] = [];
  if (scope.isDemo !== null) conditions.push(sql`is_demo = ${scope.isDemo}`);
  if (scope.createdBy !== null) {
    conditions.push(sql`(created_by = ${scope.createdBy} OR created_by IS NULL)`);
  } else {
    conditions.push(sql`created_by IS NULL`);
  }
  return sql.join(conditions, sql` AND `);
}

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return typeof value === 'string' ? value : new Date(0).toISOString();
}

function mapRow(entity: SocialEntity, row: DbRow): SocialRecord {
  const payload =
    row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload)
      ? (row.payload as SocialPayload)
      : {};
  // Campos do payload também no topo (o front lê direto), mas as colunas
  // relacionais mandam: id/isDemo/createdBy/payload/datas nunca são
  // sobrescritos por algo que tenha vindo dentro do payload.
  const record: SocialRecord = {
    ...payload,
    id: Number(row.id),
    isDemo: Boolean(row.is_demo),
    createdBy: row.created_by === null || row.created_by === undefined ? null : Number(row.created_by),
    payload,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
  if (entity === 'leads') {
    record.username = typeof row.username === 'string' ? row.username : null;
    record.region = typeof row.region === 'string' ? row.region : null;
    record.stage = typeof row.stage === 'string' ? row.stage : null;
    record.score = row.score === null || row.score === undefined ? null : Number(row.score);
    record.doNotContact = Boolean(row.do_not_contact);
  }
  return record;
}

/**
 * Normaliza um @ de Instagram: aceita "@fulano", "fulano" e URL do perfil.
 * Retorna null quando não é um username plausível (1–30 chars [a-z0-9._]).
 */
export function normalizeSocialUsername(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let value = raw.trim().toLowerCase();
  if (!value) return null;
  const urlMatch = value.match(/instagram\.com\/([a-z0-9._]+)/);
  if (urlMatch) {
    // URL de post/reel/story não é perfil: /p/..., /reel/..., /stories/...
    const reserved = new Set([
      'p', 'reel', 'reels', 'stories', 'explore', 'accounts', 'direct', 'tv',
      'about', 'legal', 'privacy', 'terms', 'help', 'tags', 'location',
    ]);
    if (reserved.has(urlMatch[1])) return null;
    value = urlMatch[1];
  }
  value = value.replace(/^@+/, '').replace(/\/+$/, '').trim();
  if (!/^[a-z0-9._]{1,30}$/.test(value)) return null;
  if (value.startsWith('.') || value.endsWith('.') || value.includes('..')) return null;
  return value;
}

function textOrNull(value: unknown, maxLength = 200): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLength) : null;
}

interface LeadColumns {
  username: string | null;
  region: string | null;
  stage: string | null;
  score: number | null;
  doNotContact: boolean;
}

function extractLeadColumns(payload: SocialPayload): LeadColumns {
  // score pode vir como número ou como objeto de scoring ({ score: n }).
  const scoreValue =
    payload.score && typeof payload.score === 'object'
      ? (payload.score as Record<string, unknown>).score
      : (payload.score ?? payload.leadScore ?? payload.totalScore);
  const rawScore = Number(scoreValue);
  return {
    username: normalizeSocialUsername(
      payload.username ?? payload.handle ?? payload.instagramUsername ?? payload.instagramUrl ?? payload.instagram,
    ),
    region: textOrNull(payload.region ?? payload.city ?? payload.neighborhood, 120),
    stage: textOrNull(payload.stage ?? payload.status, 80),
    score: Number.isFinite(rawScore) ? Math.min(100, Math.max(0, Math.round(rawScore))) : null,
    doNotContact: payload.doNotContact === true || payload.do_not_contact === true,
  };
}

/** Mantém payload.username normalizado em leads/blocklist para o dedupe. */
function normalizedPayload(entity: SocialEntity, payload: SocialPayload): SocialPayload {
  if (entity !== 'leads' && entity !== 'blocklist') return payload;
  const username = normalizeSocialUsername(
    payload.username ?? payload.handle ?? payload.instagramUsername,
  );
  return username ? { ...payload, username } : payload;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

// ---------------------------------------------------------------------------
// CRUD genérico
// ---------------------------------------------------------------------------

export interface ListSocialParams {
  limit: number;
  offset: number;
  q?: string;
  stage?: string;
  region?: string;
  minScore?: number;
}

export async function listSocialRecords(
  entity: SocialEntity,
  scope: SocialScope & { isDemo: boolean },
  params: ListSocialParams,
): Promise<{ items: SocialRecord[]; total: number; limit: number; offset: number }> {
  await ensureSocialTables();
  const limit = Math.min(200, Math.max(1, Math.trunc(params.limit) || 50));
  const offset = Math.min(100_000, Math.max(0, Math.trunc(params.offset) || 0));
  const conditions: SQL[] = [scopeCondition(scope)];

  const q = params.q?.trim();
  if (q) {
    const pattern = `%${escapeLike(q)}%`;
    conditions.push(
      entity === 'leads'
        ? sql`(payload::text ILIKE ${pattern} OR username ILIKE ${pattern} OR region ILIKE ${pattern} OR stage ILIKE ${pattern})`
        : sql`payload::text ILIKE ${pattern}`,
    );
  }
  if (entity === 'leads') {
    if (params.stage?.trim()) conditions.push(sql`stage = ${params.stage.trim()}`);
    if (params.region?.trim()) conditions.push(sql`region ILIKE ${`%${escapeLike(params.region.trim())}%`}`);
    if (params.minScore !== undefined && Number.isFinite(params.minScore)) {
      conditions.push(sql`score >= ${Math.min(100, Math.max(0, Math.trunc(params.minScore)))}`);
    }
  }
  const where = sql.join(conditions, sql` AND `);

  const [countRows, rows] = await Promise.all([
    queryRows(sql`SELECT count(*)::int AS total FROM ${tableOf(entity)} WHERE ${where}`),
    queryRows(
      sql`SELECT * FROM ${tableOf(entity)} WHERE ${where}
          ORDER BY updated_at DESC, id DESC LIMIT ${limit} OFFSET ${offset}`,
    ),
  ]);
  return {
    items: rows.map((row) => mapRow(entity, row)),
    total: Number(countRows[0]?.total ?? 0),
    limit,
    offset,
  };
}

export async function getSocialRecord(
  entity: SocialEntity,
  scope: SocialScope,
  id: number,
): Promise<SocialRecord | null> {
  await ensureSocialTables();
  const rows = await queryRows(
    sql`SELECT * FROM ${tableOf(entity)} WHERE id = ${id} AND ${scopeCondition(scope)} LIMIT 1`,
  );
  return rows[0] ? mapRow(entity, rows[0]) : null;
}

export async function createSocialRecord(
  entity: SocialEntity,
  scope: SocialScope & { isDemo: boolean },
  rawPayload: SocialPayload,
): Promise<SocialRecord> {
  await ensureSocialTables();
  const payload = normalizedPayload(entity, rawPayload);
  const payloadJson = JSON.stringify(payload);
  let rows: DbRow[];
  if (entity === 'leads') {
    const lead = extractLeadColumns(payload);
    rows = await queryRows(
      sql`INSERT INTO ${tableOf(entity)}
            (is_demo, created_by, payload, username, region, stage, score, do_not_contact)
          VALUES (${scope.isDemo}, ${scope.createdBy}, ${payloadJson}::jsonb,
                  ${lead.username}, ${lead.region}, ${lead.stage}, ${lead.score}, ${lead.doNotContact})
          RETURNING *`,
    );
  } else {
    rows = await queryRows(
      sql`INSERT INTO ${tableOf(entity)} (is_demo, created_by, payload)
          VALUES (${scope.isDemo}, ${scope.createdBy}, ${payloadJson}::jsonb)
          RETURNING *`,
    );
  }
  return mapRow(entity, rows[0]);
}

/**
 * PATCH com merge raso no payload: campos enviados substituem, os demais
 * permanecem. Colunas relacionais de lead são reextraídas do payload final.
 * Registro compartilhado (created_by NULL) editado por um operador continua
 * compartilhado — o dono não muda numa edição.
 */
export async function updateSocialRecord(
  entity: SocialEntity,
  scope: SocialScope,
  id: number,
  patch: SocialPayload,
): Promise<SocialRecord | null> {
  await ensureSocialTables();
  const existing = await getSocialRecord(entity, scope, id);
  if (!existing) return null;
  const payload = normalizedPayload(entity, { ...existing.payload, ...patch });
  const payloadJson = JSON.stringify(payload);
  let rows: DbRow[];
  if (entity === 'leads') {
    const lead = extractLeadColumns(payload);
    rows = await queryRows(
      sql`UPDATE ${tableOf(entity)}
          SET payload = ${payloadJson}::jsonb, username = ${lead.username},
              region = ${lead.region}, stage = ${lead.stage}, score = ${lead.score},
              do_not_contact = ${lead.doNotContact}, updated_at = now()
          WHERE id = ${id} AND ${scopeCondition(scope)}
          RETURNING *`,
    );
  } else {
    rows = await queryRows(
      sql`UPDATE ${tableOf(entity)}
          SET payload = ${payloadJson}::jsonb, updated_at = now()
          WHERE id = ${id} AND ${scopeCondition(scope)}
          RETURNING *`,
    );
  }
  return rows[0] ? mapRow(entity, rows[0]) : null;
}

export async function deleteSocialRecord(
  entity: SocialEntity,
  scope: SocialScope,
  id: number,
): Promise<boolean> {
  await ensureSocialTables();
  const rows = await queryRows(
    sql`DELETE FROM ${tableOf(entity)} WHERE id = ${id} AND ${scopeCondition(scope)} RETURNING id`,
  );
  return rows.length > 0;
}

// ---------------------------------------------------------------------------
// Importação de leads (CSV já parseado em JSON ou lista manual)
// ---------------------------------------------------------------------------

export interface SocialImportSkipped {
  username: string | null;
  reason: 'invalid_username' | 'duplicate_in_batch' | 'duplicate' | 'blocklist' | 'do_not_contact' | 'error';
  existingId?: number;
}

export interface SocialImportResult {
  created: SocialRecord[];
  skipped: SocialImportSkipped[];
  counts: { received: number; created: number; skipped: number };
}

function inList(values: string[]): SQL {
  return sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  );
}

/**
 * Dedupe por username normalizado (no lote e contra leads do escopo),
 * respeita blocklist e do_not_contact de todo o is_demo e registra a origem
 * em payload.source/origin + importedAt. Lead novo já marcado
 * doNotContact entra marcado (preserva a supressão para importações
 * futuras); lead existente marcado nunca é recriado nem atualizado.
 */
export async function importSocialLeads(
  scope: SocialScope & { isDemo: boolean },
  items: SocialPayload[],
  source: string,
): Promise<SocialImportResult> {
  await ensureSocialTables();
  const skipped: SocialImportSkipped[] = [];
  const seenInBatch = new Set<string>();
  const candidates: Array<{ username: string; payload: SocialPayload }> = [];

  for (const item of items) {
    const username = normalizeSocialUsername(
      item.username ?? item.handle ?? item.instagramUsername ?? item.instagramUrl ?? item.instagram,
    );
    if (!username) {
      skipped.push({ username: null, reason: 'invalid_username' });
      continue;
    }
    if (seenInBatch.has(username)) {
      skipped.push({ username, reason: 'duplicate_in_batch' });
      continue;
    }
    seenInBatch.add(username);
    candidates.push({ username, payload: item });
  }

  const created: SocialRecord[] = [];
  if (candidates.length === 0) {
    return { created, skipped, counts: { received: items.length, created: 0, skipped: skipped.length } };
  }

  const usernames = candidates.map((c) => c.username);
  const usernameVariants = usernames.flatMap((u) => [u, `@${u}`]);
  const [blockRows, existingRows, suppressedRows] = await Promise.all([
    queryRows(
      sql`SELECT lower(coalesce(payload->>'username', payload->>'handle', '')) AS username
          FROM ${tableOf('blocklist')}
          WHERE is_demo = ${scope.isDemo}
            AND lower(coalesce(payload->>'username', payload->>'handle', '')) IN (${inList(usernameVariants)})`,
    ),
    queryRows(
      sql`SELECT id, username FROM ${tableOf('leads')}
          WHERE ${scopeCondition(scope)} AND username IN (${inList(usernames)})`,
    ),
    queryRows(
      sql`SELECT username FROM ${tableOf('leads')}
          WHERE is_demo = ${scope.isDemo} AND do_not_contact = true
            AND username IN (${inList(usernames)})`,
    ),
  ]);
  const blocked = new Set(
    blockRows
      .map((row) => normalizeSocialUsername(row.username))
      .filter((u): u is string => Boolean(u)),
  );
  const existingByUsername = new Map(
    existingRows.map((row) => [String(row.username), Number(row.id)]),
  );
  const suppressed = new Set(suppressedRows.map((row) => String(row.username)));

  const importedAt = new Date().toISOString();
  for (const candidate of candidates) {
    if (blocked.has(candidate.username)) {
      skipped.push({ username: candidate.username, reason: 'blocklist' });
      continue;
    }
    if (suppressed.has(candidate.username)) {
      skipped.push({ username: candidate.username, reason: 'do_not_contact' });
      continue;
    }
    const existingId = existingByUsername.get(candidate.username);
    if (existingId !== undefined) {
      skipped.push({ username: candidate.username, reason: 'duplicate', existingId });
      continue;
    }
    try {
      const payload: SocialPayload = {
        ...candidate.payload,
        username: candidate.username,
        source: textOrNull(candidate.payload.source, 80) ?? source,
        origin: textOrNull(candidate.payload.origin, 80) ?? source,
        importedAt,
      };
      created.push(await createSocialRecord('leads', scope, payload));
    } catch (error) {
      console.error('[social] falha ao importar lead:', error);
      skipped.push({ username: candidate.username, reason: 'error' });
    }
  }

  return {
    created,
    skipped,
    counts: { received: items.length, created: created.length, skipped: skipped.length },
  };
}

// ---------------------------------------------------------------------------
// Exportação (LGPD) e auditoria
// ---------------------------------------------------------------------------

const EXPORT_LIMIT = 5000;

export async function exportSocialScope(scope: SocialScope & { isDemo: boolean }) {
  const [leads, services, campaigns] = await Promise.all([
    listSocialRecords('leads', scope, { limit: 200, offset: 0 }),
    listSocialRecords('services', scope, { limit: 200, offset: 0 }),
    listSocialRecords('campaigns', scope, { limit: 200, offset: 0 }),
  ]);
  // listSocialRecords tem teto de página (200); para exportar, busca o
  // restante em páginas até EXPORT_LIMIT por entidade.
  async function collectAll(
    entity: SocialEntity,
    first: { items: SocialRecord[]; total: number },
  ): Promise<SocialRecord[]> {
    const all = [...first.items];
    while (all.length < Math.min(first.total, EXPORT_LIMIT)) {
      const page = await listSocialRecords(entity, scope, { limit: 200, offset: all.length });
      if (page.items.length === 0) break;
      all.push(...page.items);
    }
    return all;
  }
  const [allLeads, allServices, allCampaigns] = await Promise.all([
    collectAll('leads', leads),
    collectAll('services', services),
    collectAll('campaigns', campaigns),
  ]);
  return {
    exportedAt: new Date().toISOString(),
    isDemo: scope.isDemo,
    counts: {
      leads: leads.total,
      services: services.total,
      campaigns: campaigns.total,
    },
    truncated:
      leads.total > allLeads.length ||
      services.total > allServices.length ||
      campaigns.total > allCampaigns.length,
    exportLimitPerEntity: EXPORT_LIMIT,
    leads: allLeads,
    services: allServices,
    campaigns: allCampaigns,
  };
}

/**
 * Audit log no padrão existente (audit_logs). Nunca derruba a operação
 * principal e nunca grava payload/PII — só ação, entidade e contagens.
 */
export async function recordSocialAudit(params: {
  actorId: number | null;
  action: string;
  entity: string;
  entityId?: number | string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.execute(
      sql`INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
          VALUES (${params.actorId}, ${params.action}, ${`social_${params.entity}`},
                  ${String(params.entityId ?? '')},
                  ${JSON.stringify(params.metadata ?? {})}::jsonb)`,
    );
  } catch (error) {
    console.error('[social] audit log não registrado:', error);
  }
}
