import { asc, desc, eq, sql } from 'drizzle-orm';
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
// produção (CREATE IF NOT EXISTS, sem tocar em dados).
let ensured = false;
export async function ensureOperationsTables() {
  if (ensured) return;
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS public.tasks (
      id serial PRIMARY KEY,
      opportunity_id integer REFERENCES public.opportunities(id) ON DELETE CASCADE,
      business_id integer REFERENCES public.businesses(id) ON DELETE CASCADE,
      assigned_to integer REFERENCES public.profiles(id) ON DELETE SET NULL,
      title text NOT NULL,
      due_at timestamp,
      status text NOT NULL DEFAULT 'pendente',
      is_demo boolean NOT NULL DEFAULT false,
      created_at timestamp NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS public.proposals (
      id serial PRIMARY KEY,
      opportunity_id integer REFERENCES public.opportunities(id) ON DELETE CASCADE,
      business_id integer REFERENCES public.businesses(id) ON DELETE CASCADE,
      content jsonb NOT NULL DEFAULT '{}'::jsonb,
      total_value integer NOT NULL DEFAULT 0,
      status text NOT NULL DEFAULT 'rascunho',
      is_demo boolean NOT NULL DEFAULT false,
      created_at timestamp NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS public.clients (
      id serial PRIMARY KEY,
      business_id integer NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
      status text NOT NULL DEFAULT 'ativo',
      is_demo boolean NOT NULL DEFAULT false,
      created_at timestamp NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS public.projects (
      id serial PRIMARY KEY,
      client_id integer NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
      name text NOT NULL,
      status text NOT NULL DEFAULT 'em_andamento',
      is_demo boolean NOT NULL DEFAULT false,
      created_at timestamp NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS public.financial_entries (
      id serial PRIMARY KEY,
      client_id integer REFERENCES public.clients(id) ON DELETE CASCADE,
      description text NOT NULL,
      amount integer NOT NULL DEFAULT 0,
      due_date timestamp,
      paid_at timestamp,
      status text NOT NULL DEFAULT 'pendente',
      is_demo boolean NOT NULL DEFAULT false,
      created_at timestamp NOT NULL DEFAULT now()
    );
  `);
  ensured = true;
}

export async function listOperations(isDemo: boolean) {
  await ensureOperationsTables();
  const [proposalRows, taskRows, clientRows, projectRows, financialRows, businessRows, minisiteRows, leadRows, profileRows] =
    await Promise.all([
      db.select().from(proposals).where(eq(proposals.isDemo, isDemo)).orderBy(desc(proposals.createdAt)).limit(200),
      db.select().from(tasks).where(eq(tasks.isDemo, isDemo)).orderBy(asc(tasks.dueAt), desc(tasks.createdAt)).limit(300),
      db.select().from(clients).where(eq(clients.isDemo, isDemo)).orderBy(desc(clients.createdAt)).limit(200),
      db.select().from(projects).where(eq(projects.isDemo, isDemo)).orderBy(desc(projects.createdAt)).limit(200),
      db.select().from(financialEntries).where(eq(financialEntries.isDemo, isDemo)).orderBy(asc(financialEntries.dueDate)).limit(300),
      db.select().from(businesses).where(eq(businesses.isDemo, isDemo)).orderBy(desc(businesses.createdAt)).limit(300),
      db.select().from(minisites).where(eq(minisites.isDemo, isDemo)).orderBy(desc(minisites.createdAt)).limit(300),
      db.select().from(opportunities).where(eq(opportunities.isDemo, isDemo)).orderBy(desc(opportunities.updatedAt)).limit(300),
      db.select({ id: profiles.id, name: profiles.fullName, email: profiles.email, role: profiles.role, active: profiles.active }).from(profiles).limit(100),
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
      const [row] = await db.insert(clients).values({
        businessId: Number(data.businessId),
        status: String(data.status || 'ativo'),
        isDemo,
      }).returning();
      return row;
    }
    case 'projetos': {
      const [row] = await db.insert(projects).values({
        clientId: Number(data.clientId),
        name: String(data.name || 'Projeto'),
        status: String(data.status || 'em_andamento'),
        isDemo,
      }).returning();
      return row;
    }
    case 'cobrancas': {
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

export async function updateOperation(entity: string, id: number, data: Record<string, unknown>) {
  await ensureOperationsTables();
  const patch: Record<string, unknown> = {};
  if (typeof data.status === 'string') patch.status = data.status;
  if (entity === 'propostas') {
    if (data.content) patch.content = data.content;
    if (data.totalValue !== undefined) patch.totalValue = Number(data.totalValue) || 0;
    const [row] = await db.update(proposals).set(patch).where(eq(proposals.id, id)).returning();
    return row || null;
  }
  if (entity === 'tarefas') {
    if (data.title) patch.title = String(data.title);
    if (data.dueAt !== undefined) patch.dueAt = data.dueAt ? new Date(String(data.dueAt)) : null;
    const [row] = await db.update(tasks).set(patch).where(eq(tasks.id, id)).returning();
    return row || null;
  }
  if (entity === 'clientes') {
    const [row] = await db.update(clients).set(patch).where(eq(clients.id, id)).returning();
    return row || null;
  }
  if (entity === 'projetos') {
    if (data.name) patch.name = String(data.name);
    const [row] = await db.update(projects).set(patch).where(eq(projects.id, id)).returning();
    return row || null;
  }
  if (entity === 'cobrancas') {
    if (data.description) patch.description = String(data.description);
    if (data.amount !== undefined) patch.amount = Number(data.amount) || 0;
    if (data.dueDate !== undefined) patch.dueDate = data.dueDate ? new Date(String(data.dueDate)) : null;
    if (data.status === 'pago') patch.paidAt = new Date();
    const [row] = await db.update(financialEntries).set(patch).where(eq(financialEntries.id, id)).returning();
    return row || null;
  }
  return null;
}

export async function deleteOperation(entity: string, id: number) {
  await ensureOperationsTables();
  const table = { propostas: proposals, tarefas: tasks, clientes: clients, projetos: projects, cobrancas: financialEntries }[entity];
  if (!table) return false;
  const deleted = await db.delete(table).where(eq(table.id, id)).returning({ id: table.id });
  return deleted.length > 0;
}
