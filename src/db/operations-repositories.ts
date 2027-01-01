import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  businesses,
  clients,
  financialEntries,
  minisites,
  opportunities,
  profiles,
  projects,
  proposals,
  tasks,
} from './schema.ts';

// Tabelas operacionais já previstas no schema; garante existência em
// produção sem tocar em dados.
// Causa do erro em produção (2026-12-30): os cinco CREATE TABLE iam numa
// única chamada parametrizada — o driver pg recusa múltiplos comandos numa
// prepared statement ("cannot insert multiple commands...") — e a coluna
// estava escrita `due-date` (hífen) em vez de `due_date`. Agora cada
// comando roda separado, na ordem das dependências, e colunas que faltem
// em tabelas já criadas parcialmente são acrescentadas.
const OPERATIONS_DDL = [
  `CREATE TABLE IF NOT EXISTS public.clients (
      id serial PRIMARY KEY,
      business_id integer NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
      status text NOT NULL DEFAULT 'ativo',
      is_demo boolean NOT NULL DEFAULT false,
      created_at timestamp NOT NULL DEFAULT now()
    )`,
  `CREATE TABLE IF NOT EXISTS public.tasks (
      id serial PRIMARY KEY,
      opportunity_id integer REFERENCES public.opportunities(id) ON DELETE CASCADE,
      business_id integer REFERENCES public.businesses(id) ON DELETE CASCADE,
      assigned_to integer REFERENCES public.profiles(id) ON DELETE SET NULL,
      title text NOT NULL,
      due_at timestamp,
      status text NOT NULL DEFAULT 'pendente',
      is_demo boolean NOT NULL DEFAULT false,
      created_at timestamp NOT NULL DEFAULT now()
    )`,
  `CREATE TABLE IF NOT EXISTS public.proposals (
      id serial PRIMARY KEY,
      opportunity_id integer REFERENCES public.opportunities(id) ON DELETE CASCADE,
      business_id integer REFERENCES public.businesses(id) ON DELETE CASCADE,
      content jsonb NOT NULL DEFAULT '{}'::jsonb,
      total_value integer NOT NULL DEFAULT 0,
      status text NOT NULL DEFAULT 'rascunho',
      is_demo boolean NOT NULL DEFAULT false,
      created_at timestamp NOT NULL DEFAULT now()
    )`,
  `CREATE TABLE IF NOT EXISTS public.projects (
      id serial PRIMARY KEY,
      client_id integer NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
      name text NOT NULL,
      status text NOT NULL DEFAULT 'em_andamento',
      is_demo boolean NOT NULL DEFAULT false,
      created_at timestamp NOT NULL DEFAULT now()
    )`,
  `CREATE TABLE IF NOT EXISTS public.financial_entries (
      id serial PRIMARY KEY,
      client_id integer REFERENCES public.clients(id) ON DELETE CASCADE,
      description text NOT NULL,
      amount integer NOT NULL DEFAULT 0,
      due_date timestamp,
      paid_at timestamp,
      status text NOT NULL DEFAULT 'pendente',
      is_demo boolean NOT NULL DEFAULT false,
      created_at timestamp NOT NULL DEFAULT now()
    )`,
  // Reparo idempotente para instalações parciais/antigas.
  `ALTER TABLE public.financial_entries ADD COLUMN IF NOT EXISTS due_date timestamp`,
  `ALTER TABLE public.financial_entries ADD COLUMN IF NOT EXISTS paid_at timestamp`,
  `ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS due_at timestamp`,
  `ALTER TABLE public.proposals ADD COLUMN IF NOT EXISTS content jsonb NOT NULL DEFAULT '{}'::jsonb`,
];
let ensured = false;
let ensuring: Promise<void> | null = null;
export let operationsTablesBlocked = '';
const OPERATIONS_TABLES = ['clients', 'tasks', 'proposals', 'projects', 'financial_entries'];
export async function ensureOperationsTables() {
  if (ensured) return;
  if (!ensuring) {
    ensuring = (async () => {
      // As tabelas estão no schema e são provisionadas pelo drizzle-kit
      // (SQL_ADMIN_*). O runtime (SQL_USER) NÃO tem permissão de DDL:
      // rodar CREATE/ALTER aqui derrubava todas as abas operacionais com
      // "problema interno no banco de dados" (mesma causa do erro social).
      // Primeiro conferir o que existe; DDL só se faltar tabela, e falha
      // de permissão vira bloqueio sinalizado, não erro total da aba.
      try {
        const result = await db.execute(sql`
          select table_name from information_schema.tables
          where table_schema = 'public' and table_name in ('clients','tasks','proposals','projects','financial_entries')
        `);
        const found = new Set(((result as { rows?: Array<Record<string, unknown>> }).rows || []).map((r) => String(r.table_name)));
        if (OPERATIONS_TABLES.every((t) => found.has(t))) {
          ensured = true;
          operationsTablesBlocked = '';
          return;
        }
        for (const statement of OPERATIONS_DDL) {
          await db.execute(sql.raw(statement));
        }
        ensured = true;
        operationsTablesBlocked = '';
      } catch (error) {
        operationsTablesBlocked = 'Tabelas operacionais aguardando provisionamento no backend (republicar no AI Studio).';
        console.error('[operacoes] ensure bloqueado', error instanceof Error ? error.message.slice(0, 200) : error);
        ensured = true; // não repetir DDL a cada abertura de aba (Fluxos travava em "Carregando...")
      }
    })().finally(() => { ensuring = null; });
  }
  await ensuring;
}

async function safeRows<T>(query: Promise<T[]>): Promise<T[]> {
  try { return await query; } catch { return []; }
}

export async function listOperations(isDemo: boolean) {
  await ensureOperationsTables();
  const [proposalRows, taskRows, clientRows, projectRows, financialRows, businessRows, minisiteRows, leadRows, profileRows] =
    await Promise.all([
      safeRows(db.select().from(proposals).where(eq(proposals.isDemo, isDemo)).orderBy(desc(proposals.createdAt)).limit(200)),
      safeRows(db.select().from(tasks).where(eq(tasks.isDemo, isDemo)).orderBy(asc(tasks.dueAt), desc(tasks.createdAt)).limit(300)),
      safeRows(db.select().from(clients).where(eq(clients.isDemo, isDemo)).orderBy(desc(clients.createdAt)).limit(200)),
      safeRows(db.select().from(projects).where(eq(projects.isDemo, isDemo)).orderBy(desc(projects.createdAt)).limit(200)),
      safeRows(db.select().from(financialEntries).where(eq(financialEntries.isDemo, isDemo)).orderBy(asc(financialEntries.dueDate)).limit(300)),
      safeRows(db.select().from(businesses).where(eq(businesses.isDemo, isDemo)).orderBy(desc(businesses.createdAt)).limit(300)),
      safeRows(db.select().from(minisites).where(eq(minisites.isDemo, isDemo)).orderBy(desc(minisites.createdAt)).limit(300)),
      safeRows(db.select().from(opportunities).where(eq(opportunities.isDemo, isDemo)).orderBy(desc(opportunities.updatedAt)).limit(300)),
      safeRows(db.select({ id: profiles.id, name: profiles.fullName, email: profiles.email, role: profiles.role, active: profiles.active }).from(profiles).limit(100)),
    ]);
  return {
    proposals: proposalRows,
    tasks: taskRows,
    clients: clientRows,
    projects: projectRows,
    financialEntries: financialRows,
    businesses: businessRows,
    minisites: minisiteRows.map((m) => ({
      id: m.id, title: m.title, slug: m.slug, status: m.status,
      businessId: m.businessId, viewsCount: m.viewsCount, updatedAt: m.updatedAt,
    })),
    leads: leadRows,
    team: profileRows,
    blocked: operationsTablesBlocked,
  };
}

export async function createOperation(entity: string, data: Record<string, unknown>, isDemo: boolean) {
  await ensureOperationsTables();
  switch (entity) {
    case 'propostas': {
      const [row] = await db.insert(proposals).values({
        businessId: (data.businessId as number) || null,
        content: (data.content as Record<string, unknown>) || {},
        totalValue: Number(data.totalValue) || 0,
        status: String(data.status || 'rascunho'),
        isDemo,
      }).returning();
      return row;
    }
    case 'tarefas': {
      if (!String(data.title || '').trim()) throw new Error('Informe o título do compromisso/tarefa.');
      const [row] = await db.insert(tasks).values({
        businessId: (data.businessId as number) || null,
        opportunityId: (data.opportunityId as number) || null,
        title: String(data.title || 'Tarefa'),
        dueAt: data.dueAt ? new Date(String(data.dueAt)) : null,
        status: String(data.status || 'pendente'),
        isDemo,
      }).returning();
      return row;
    }
    case 'clientes': {
      if (!Number(data.businessId)) throw new Error('Selecione a empresa para converter em cliente.');
      const existing = await db.select().from(clients)
        .where(eq(clients.businessId, Number(data.businessId))).limit(5);
      const sameScope = existing.find((c) => c.isDemo === isDemo);
      if (sameScope) return sameScope;
      const [row] = await db.insert(clients).values({
        businessId: Number(data.businessId),
        status: String(data.status || 'ativo'),
        isDemo,
      }).returning();
      return row;
    }
    case 'projetos': {
      if (!Number(data.clientId)) throw new Error('Selecione o cliente do projeto (cadastre em Clientes antes).');
      if (!String(data.name || '').trim()) throw new Error('Informe o nome do projeto.');
      const [row] = await db.insert(projects).values({
        clientId: Number(data.clientId),
        name: String(data.name || 'Projeto'),
        status: String(data.status || 'em_andamento'),
        isDemo,
      }).returning();
      return row;
    }
    case 'cobrancas': {
      if (!String(data.description || '').trim()) throw new Error('Informe a descrição da cobrança.');
      if (Number(data.amount) < 0) throw new Error('Valor da cobrança não pode ser negativo.');
      const [row] = await db.insert(financialEntries).values({
        clientId: (data.clientId as number) || null,
        description: String(data.description || 'Cobrança'),
        amount: Number(data.amount) || 0,
        dueDate: data.dueDate ? new Date(String(data.dueDate)) : null,
        status: String(data.status || 'pendente'),
        isDemo,
      }).returning();
      return row;
    }
    default:
      return null;
  }
}

export async function updateOperation(entity: string, id: number, data: Record<string, unknown>, isDemo?: boolean) {
  await ensureOperationsTables();
  const patch: Record<string, unknown> = {};
  if (typeof data.status === 'string') patch.status = data.status;
  if (entity === 'propostas') {
    if (data.content) patch.content = data.content;
    if (data.totalValue !== undefined) patch.totalValue = Number(data.totalValue) || 0;
    const [row] = await db.update(proposals).set(patch).where(isDemo === undefined ? eq(proposals.id, id) : and(eq(proposals.id, id), eq(proposals.isDemo, isDemo))).returning();
    return row || null;
  }
  if (entity === 'tarefas') {
    if (data.title) patch.title = String(data.title);
    if (data.dueAt !== undefined) patch.dueAt = data.dueAt ? new Date(String(data.dueAt)) : null;
    const [row] = await db.update(tasks).set(patch).where(isDemo === undefined ? eq(tasks.id, id) : and(eq(tasks.id, id), eq(tasks.isDemo, isDemo))).returning();
    return row || null;
  }
  if (entity === 'clientes') {
    const [row] = await db.update(clients).set(patch).where(isDemo === undefined ? eq(clients.id, id) : and(eq(clients.id, id), eq(clients.isDemo, isDemo))).returning();
    return row || null;
  }
  if (entity === 'projetos') {
    if (data.name) patch.name = String(data.name);
    const [row] = await db.update(projects).set(patch).where(isDemo === undefined ? eq(projects.id, id) : and(eq(projects.id, id), eq(projects.isDemo, isDemo))).returning();
    return row || null;
  }
  if (entity === 'cobrancas') {
    if (data.description) patch.description = String(data.description);
    if (data.amount !== undefined) patch.amount = Number(data.amount) || 0;
    if (data.dueDate !== undefined) patch.dueDate = data.dueDate ? new Date(String(data.dueDate)) : null;
    if (data.status === 'pago') patch.paidAt = new Date();
    const [row] = await db.update(financialEntries).set(patch).where(isDemo === undefined ? eq(financialEntries.id, id) : and(eq(financialEntries.id, id), eq(financialEntries.isDemo, isDemo))).returning();
    return row || null;
  }
  return null;
}

export async function deleteOperation(entity: string, id: number, isDemo?: boolean) {
  await ensureOperationsTables();
  const table = { propostas: proposals, tarefas: tasks, clientes: clients, projetos: projects, cobrancas: financialEntries }[entity];
  if (!table) return false;
  if (isDemo !== undefined) {
    const rows = await db.select().from(table).where(eq(table.id, id)).limit(1);
    if (!rows.length || rows[0].isDemo !== isDemo) return false;
  }
  const deleted = await db.delete(table).where(eq(table.id, id)).returning({ id: table.id });
  return deleted.length > 0;
}
