import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  businesses, minisites, opportunities, qrCodes,
  opsAgents, opsContracts, opsConversations, opsEditRequests, opsEvents, opsFollowUps,
  opsLeadScores, opsMeetings, opsMessages, opsNotifications,
  opsOrders, opsSalesKnowledge, opsSalesLearnings, opsSalesSimulations,
  opsSettings, opsTasks, opsVoiceExamples,
} from './schema.ts';
import { AGENT_DEFINITIONS, DEFAULT_AUTONOMY, DEFAULT_COMMERCIAL_SHEET, DEFAULT_CRITERIA } from '../lib/central-operacoes.ts';
import { DEFAULT_AGENDA, displayAgentName } from '../lib/central-integracoes.ts';
import {
  computeSalesDashboard, normalizeFollowUpConfig, normalizeSalesAutonomy,
} from '../lib/sales-operations.ts';
import {
  defaultKnowledgeEntries, voiceStyleProfile,
  type KnowledgeEntry, type VoiceExample,
} from '../lib/sales-knowledge.ts';

type Row = {
  id: number; isDemo: boolean; businessId: number | null; agentKey: string | null;
  status: string | null; payload: Record<string, unknown>;
  createdAt: Date; updatedAt: Date;
};

export interface CentralRecord extends Record<string, unknown> {
  id: number; isDemo: boolean; businessId: number | null;
  agentKey: string | null; status: string | null;
  createdAt: string; updatedAt: string;
}

function flatten(row: Row): CentralRecord {
  return {
    ...row.payload,
    id: row.id, isDemo: row.isDemo, businessId: row.businessId,
    agentKey: row.agentKey, status: row.status,
    createdAt: row.createdAt?.toISOString?.() || String(row.createdAt),
    updatedAt: row.updatedAt?.toISOString?.() || String(row.updatedAt),
  };
}

const TABLES = {
  agents: opsAgents, tasks: opsTasks, events: opsEvents,
  contracts: opsContracts, orders: opsOrders, meetings: opsMeetings,
  notifications: opsNotifications, settings: opsSettings,
  conversations: opsConversations, messages: opsMessages,
  editRequests: opsEditRequests, followUps: opsFollowUps,
  salesLearnings: opsSalesLearnings, leadScores: opsLeadScores,
  salesKnowledge: opsSalesKnowledge, voiceExamples: opsVoiceExamples,
  salesSimulations: opsSalesSimulations,
} as const;
export type CentralTable = keyof typeof TABLES;

export async function listCentral(table: CentralTable, isDemo: boolean): Promise<CentralRecord[]> {
  const rows = await db.select().from(TABLES[table] as never)
    .where(eq((TABLES[table] as typeof opsAgents).isDemo, isDemo))
    .orderBy(desc((TABLES[table] as typeof opsAgents).id)) as Row[];
  return rows.map(flatten);
}

export async function insertCentral(
  table: CentralTable,
  params: { isDemo: boolean; businessId?: number | null; agentKey?: string | null; status?: string | null; payload: Record<string, unknown> },
): Promise<CentralRecord> {
  const [row] = await db.insert(TABLES[table] as never).values({
    isDemo: params.isDemo,
    businessId: params.businessId ?? null,
    agentKey: params.agentKey ?? null,
    status: params.status ?? null,
    payload: params.payload,
  } as never).returning() as Row[];
  return flatten(row);
}

export async function updateCentral(
  table: CentralTable, id: number, isDemo: boolean,
  patch: { status?: string | null; agentKey?: string | null; businessId?: number | null; payload?: Record<string, unknown> },
): Promise<CentralRecord | null> {
  const existing = await getCentral(table, id, isDemo);
  if (!existing) return null;
  const { id: _id, isDemo: _d, businessId: _b, agentKey: _a, status: _s, createdAt: _c, updatedAt: _u, ...oldPayload } = existing;
  const [row] = await db.update(TABLES[table] as never).set({
    ...(patch.status !== undefined ? { status: patch.status } : {}),
    ...(patch.agentKey !== undefined ? { agentKey: patch.agentKey } : {}),
    ...(patch.businessId !== undefined ? { businessId: patch.businessId } : {}),
    payload: { ...oldPayload, ...(patch.payload || {}) },
    updatedAt: new Date(),
  } as never).where(and(
    eq((TABLES[table] as typeof opsAgents).id, id),
    eq((TABLES[table] as typeof opsAgents).isDemo, isDemo),
  )).returning() as Row[];
  return row ? flatten(row) : null;
}

export async function getCentral(table: CentralTable, id: number, isDemo: boolean): Promise<CentralRecord | null> {
  const rows = await db.select().from(TABLES[table] as never).where(and(
    eq((TABLES[table] as typeof opsAgents).id, id),
    eq((TABLES[table] as typeof opsAgents).isDemo, isDemo),
  )).limit(1) as Row[];
  return rows[0] ? flatten(rows[0]) : null;
}

export async function logCentralEvent(params: {
  isDemo: boolean; businessId?: number | null; agentKey?: string | null;
  action: string; result: string; fromAgent?: string | null; toAgent?: string | null;
  stage?: string | null; metadata?: Record<string, unknown>;
}) {
  return insertCentral('events', {
    isDemo: params.isDemo, businessId: params.businessId ?? null,
    agentKey: params.agentKey ?? null, status: params.stage ?? null,
    payload: {
      action: params.action, result: params.result,
      fromAgent: params.fromAgent ?? null, toAgent: params.toAgent ?? null,
      stage: params.stage ?? null, ...(params.metadata || {}),
    },
  });
}

export async function ensureCentralSeed(isDemo: boolean) {
  const agents = await listCentral('agents', isDemo);
  if (!agents.length) {
    for (const def of AGENT_DEFINITIONS) {
      await insertCentral('agents', {
        isDemo, agentKey: def.key, status: 'disponivel',
        payload: {
          name: def.defaultName, role: def.role, desk: def.desk, color: def.color,
          permissions: def.permissions, instructions: def.defaultInstructions,
          paused: false, currentTask: '', businessName: '', lastResult: '', nextStep: '',
        },
      });
    }
  }
  // Nome atual do agente de publicação é Luiz (com Z): corrige o cadastro
  // antigo sem tocar em função/permissões/histórico. Renomear pelo painel
  // para outro nome continua valendo.
  const luiz = agents.find((a) => a.agentKey === 'luis');
  if (luiz && String(luiz.name || '') === 'Luis') {
    await updateCentral('agents', luiz.id, isDemo, { payload: { name: 'Luiz' } });
  }
  const settings = await listCentral('settings', isDemo);
  if (!settings.length) {
    await insertCentral('settings', {
      isDemo, status: 'ativo',
      payload: {
        criteria: DEFAULT_CRITERIA,
        commercialSheet: DEFAULT_COMMERCIAL_SHEET,
        renewalLeadDays: 7,
        autonomy: DEFAULT_AUTONOMY,
        scheduler: { enabled: true, lastRunAt: null, lastResult: '' },
        agenda: DEFAULT_AGENDA,
        whatsappAi: { enabled: true },
        salesAutonomy: { globalMode: null, perStage: {}, decidedAt: null, decidedBy: '' },
        followUp: { enabled: true, intervalHours: [4, 24, 72], maxAttempts: 3, sendStartHour: 9, sendEndHour: 20, authorizedTemplate: '' },
      },
    });
  }
  if (isDemo) {
    const events = await listCentral('events', true);
    if (!events.length) {
      await logCentralEvent({
        isDemo: true, agentKey: 'arthur', stage: 'pesquisa',
        action: 'Demonstração identificada',
        result: 'Dados de demonstração isolados da base real. Delegue uma tarefa a um agente para testar o fluxo.',
      });
    }
  }
}

export async function getCentralState(isDemo: boolean) {
  await ensureCentralSeed(isDemo);
  const [agents, tasks, events, contracts, orders, meetings, notifications, settingsRows, conversations, messages, editRequests, followUps, salesLearnings, leadScores, salesKnowledgeRows, voiceExamples, salesSimulations] = await Promise.all([
    listCentral('agents', isDemo), listCentral('tasks', isDemo),
    listCentral('events', isDemo), listCentral('contracts', isDemo),
    listCentral('orders', isDemo), listCentral('meetings', isDemo),
    listCentral('notifications', isDemo), listCentral('settings', isDemo),
    listCentral('conversations', isDemo).catch(() => []),
    listCentral('messages', isDemo).catch(() => []),
    // Tabelas do Sprint 2: antes do provisionamento, lista vazia sem quebrar.
    listCentral('editRequests', isDemo).catch(() => []),
    listCentral('followUps', isDemo).catch(() => []),
    listCentral('salesLearnings', isDemo).catch(() => []),
    listCentral('leadScores', isDemo).catch(() => []),
    // Tabelas do Sprint 3: antes do provisionamento, lista vazia e a
    // base usa só as fontes semente do código, sem quebrar o painel.
    listCentral('salesKnowledge', isDemo).catch(() => []),
    listCentral('voiceExamples', isDemo).catch(() => []),
    listCentral('salesSimulations', isDemo).catch(() => []),
  ]);
  // Base de conhecimento: entradas do painel mais as fontes semente
  // (regras, catálogo, checkout, documentação e scripts). No conflito
  // de tópico, a busca resolve pela prioridade de fontes.
  const storedKnowledge = salesKnowledgeRows.map((row) => ({
    ...(row as Record<string, unknown>),
    id: String(row.id),
    entryId: String(row.id),
    status: String((row as Record<string, unknown>).entryStatus || row.status || 'ativo'),
  })) as unknown as KnowledgeEntry[];
  const salesKnowledge = [...storedKnowledge, ...defaultKnowledgeEntries()];
  const businessRows = await db.select().from(businesses)
    .where(eq(businesses.isDemo, isDemo)).orderBy(asc(businesses.name)).limit(500);
  const minisiteRows = await db.select({
    id: minisites.id, businessId: minisites.businessId, title: minisites.title,
    slug: minisites.slug, status: minisites.status, publishedAt: minisites.publishedAt,
  }).from(minisites).where(eq(minisites.isDemo, isDemo)).limit(500);
  const opportunityRows = await db.select().from(opportunities)
    .where(eq(opportunities.isDemo, isDemo)).limit(500);
  const qrRows = await db.select({
    id: qrCodes.id, businessId: qrCodes.businessId, minisiteId: qrCodes.minisiteId,
    label: qrCodes.label, destinationUrl: qrCodes.destinationUrl,
    scansCount: qrCodes.scansCount, active: qrCodes.active,
  }).from(qrCodes).where(eq(qrCodes.isDemo, isDemo)).limit(500).catch(() => []);
  const settings = settingsRows[0] || null;
  return {
    agents: agents.map((a) => ({ ...a, name: displayAgentName(String(a.agentKey), String(a.name || '')) })).sort((a, b) =>
      AGENT_DEFINITIONS.findIndex((d) => d.key === a.agentKey) -
      AGENT_DEFINITIONS.findIndex((d) => d.key === b.agentKey)),
    tasks, events: events.slice(0, 300), contracts, orders, meetings, notifications,
    conversations, messages: messages.slice(0, 300),
    editRequests, followUps, salesLearnings, leadScores: leadScores.slice(0, 300),
    salesKnowledge,
    salesKnowledgeStored: salesKnowledgeRows,
    voiceExamples,
    voiceProfile: voiceStyleProfile(voiceExamples as unknown as VoiceExample[]),
    salesSimulations: salesSimulations.slice(0, 100),
    qrCodes: qrRows,
    salesAutonomy: normalizeSalesAutonomy(settings?.salesAutonomy),
    followUpConfig: normalizeFollowUpConfig(settings?.followUp),
    salesDashboard: computeSalesDashboard({
      conversations, messages, contracts, orders, events, editRequests, followUps,
    }),
    settings,
    businesses: businessRows,
    minisites: minisiteRows,
    opportunities: opportunityRows.filter((o) => !o.deletedAt),
  };
}

export async function createBusinessIfNew(params: {
  isDemo: boolean; name: string; category?: string; city?: string;
  neighborhood?: string; whatsapp?: string; phone?: string; instagram?: string; website?: string;
}) {
  const rows = await db.select().from(businesses).where(eq(businesses.isDemo, params.isDemo)).limit(500);
  const digits = (v?: string | null) => String(v || '').replace(/\D/g, '');
  const existing = rows.find((b) =>
    (digits(params.whatsapp || params.phone) && digits(b.whatsapp || b.phone) === digits(params.whatsapp || params.phone)) ||
    b.name.trim().toLowerCase() === params.name.trim().toLowerCase());
  if (existing) return { business: existing, duplicate: true };
  const [created] = await db.insert(businesses).values({
    name: params.name, category: params.category || 'Comércio local',
    city: params.city || '', neighborhood: params.neighborhood || '',
    whatsapp: params.whatsapp || '', phone: params.phone || params.whatsapp || '',
    instagram: params.instagram || '', website: params.website || '',
    isDemo: params.isDemo,
  }).returning();
  return { business: created, duplicate: false };
}
