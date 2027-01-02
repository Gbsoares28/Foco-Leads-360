import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const USER_ROLES = [
  'administrador',
  'gestor_comercial',
  'consultor_comercial',
  'operacional',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const MINISITE_STATUSES = [
  'rascunho',
  'demonstracao',
  'publicado',
  'desativado',
] as const;

export type MinisiteStatus = (typeof MINISITE_STATUSES)[number];

export const profiles = pgTable('profiles', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull(),
  role: text('role').notNull().default('consultor_comercial'),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const businesses = pgTable(
  'businesses',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    category: text('category').notNull(),
    city: text('city').default(''),
    neighborhood: text('neighborhood').default(''),
    state: text('state').default(''),
    address: text('address').default(''),
    phone: text('phone').default(''),
    whatsapp: text('whatsapp').default(''),
    website: text('website').default(''),
    instagram: text('instagram').default(''),
    googlePlaceId: text('google_place_id'),
    googleMapsUrl: text('google_maps_url'),
    sourceMetadata: jsonb('source_metadata').$type<Record<string, unknown>>().default({}),
    isDemo: boolean('is_demo').notNull().default(false),
    // Exclusão lógica (individual e em massa): some das listas, minisite/QR preservados, desfazer restaura.
    deletedAt: timestamp('deleted_at'),
    createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_businesses_is_demo').on(table.isDemo),
    index('idx_businesses_google_place_id').on(table.googlePlaceId),
  ]
);

export const minisites = pgTable(
  'minisites',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    slug: text('slug').notNull().unique(),
    status: text('status').notNull().default('rascunho'),
    templateId: text('template_id').notNull().default('modelo_generico'),
    theme: jsonb('theme').$type<Record<string, unknown>>().notNull().default({}),
    seo: jsonb('seo').$type<Record<string, unknown>>().notNull().default({}),
    publishedSnapshot: jsonb('published_snapshot').$type<Record<string, unknown> | null>(),
    publishedAt: timestamp('published_at'),
    viewsCount: integer('views_count').notNull().default(0),
    isDemo: boolean('is_demo').notNull().default(false),
    createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    publicationAuthorizedAt: timestamp('publication_authorized_at'),
    publicationAuthorizedBy: integer('publication_authorized_by').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_minisites_slug').on(table.slug),
    index('idx_minisites_status').on(table.status),
    index('idx_minisites_is_demo').on(table.isDemo),
  ]
);

export const minisiteSlugAliases = pgTable(
  'minisite_slug_aliases',
  {
    id: serial('id').primaryKey(),
    minisiteId: integer('minisite_id')
      .references(() => minisites.id, { onDelete: 'cascade' })
      .notNull(),
    aliasSlug: text('alias_slug').notNull().unique(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_minisite_slug_aliases_alias_slug').on(table.aliasSlug),
    index('idx_minisite_slug_aliases_minisite_id').on(table.minisiteId),
  ]
);

export const minisiteBlocks = pgTable(
  'minisite_blocks',
  {
    id: serial('id').primaryKey(),
    minisiteId: integer('minisite_id')
      .references(() => minisites.id, { onDelete: 'cascade' })
      .notNull(),
    blockType: text('block_type').notNull(),
    position: integer('position').notNull().default(0),
    visible: boolean('visible').notNull().default(true),
    content: jsonb('content').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_minisite_blocks_minisite_id').on(table.minisiteId)]
);

export const minisiteVersions = pgTable('minisite_versions', {
  id: serial('id').primaryKey(),
  minisiteId: integer('minisite_id')
    .references(() => minisites.id, { onDelete: 'cascade' })
    .notNull(),
  version: integer('version').notNull().default(1),
  snapshot: jsonb('snapshot').$type<Record<string, unknown>>().notNull(),
  createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const minisiteEvents = pgTable('minisite_events', {
  id: serial('id').primaryKey(),
  minisiteId: integer('minisite_id')
    .references(() => minisites.id, { onDelete: 'cascade' })
    .notNull(),
  eventType: text('event_type').notNull(),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const generationJobs = pgTable('generation_jobs', {
  id: serial('id').primaryKey(),
  minisiteId: integer('minisite_id').references(() => minisites.id, { onDelete: 'set null' }),
  status: text('status').notNull().default('pending'),
  input: jsonb('input').$type<Record<string, unknown>>().notNull().default({}),
  result: jsonb('result').$type<Record<string, unknown>>(),
  attempts: integer('attempts').notNull().default(0),
  errorMessage: text('error_message'),
  createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
});

export const opportunities = pgTable('opportunities', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  minisiteId: integer('minisite_id').references(() => minisites.id, { onDelete: 'set null' }),
  assignedTo: integer('assigned_to').references(() => profiles.id, { onDelete: 'set null' }),
  stage: text('stage').notNull().default('novo'),
  estimatedValue: integer('estimated_value').notNull().default(0),
  serviceName: text('service_name').default(''),
  leadScore: integer('lead_score').notNull().default(0),
  competitorName: text('competitor_name').default(''),
  competitorReviews: integer('competitor_reviews').notNull().default(0),
  gapReviews: integer('gap_reviews').notNull().default(0),
  notes: text('notes').default(''),
  isDemo: boolean('is_demo').notNull().default(false),
  // Exclusão lógica do CRM: cartão sai do quadro, referências preservadas.
  deletedAt: timestamp('deleted_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const prospectingSearches = pgTable('prospecting_searches', {
  id: serial('id').primaryKey(),
  country: text('country').notNull().default('BR'),
  state: text('state').default(''),
  city: text('city').notNull(),
  niche: text('niche').notNull(),
  neighborhoods: text('neighborhoods').default(''),
  requestsUsed: integer('requests_used').notNull().default(1),
  resultsCount: integer('results_count').notNull().default(0),
  results: jsonb('results').$type<Array<Record<string, unknown>>>().notNull().default([]),
  isDemo: boolean('is_demo').notNull().default(false),
  createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const qrCodes = pgTable(
  'qr_codes',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(),
    label: text('label').notNull(),
    destinationType: text('destination_type').notNull().default('minisite'),
    destinationUrl: text('destination_url').notNull(),
    businessId: integer('business_id').references(() => businesses.id, { onDelete: 'set null' }),
    minisiteId: integer('minisite_id').references(() => minisites.id, { onDelete: 'set null' }),
    scansCount: integer('scans_count').notNull().default(0),
    active: boolean('active').notNull().default(true),
    isDemo: boolean('is_demo').notNull().default(false),
    createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_qr_codes_code').on(table.code)]
);

export const commercialScripts = pgTable('commercial_scripts', {
  id: serial('id').primaryKey(),
  stageKey: text('stage_key').notNull(),
  stageOrder: integer('stage_order').notNull().default(1),
  stageTitle: text('stage_title').notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  isDefault: boolean('is_default').notNull().default(false),
  createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const operatorSettings = pgTable('operator_settings', {
  id: serial('id').primaryKey(),
  profileId: integer('profile_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .unique(),
  operatorName: text('operator_name').default(''),
  operatorCity: text('operator_city').default(''),
  sitePriceLabel: text('site_price_label').default('planos a partir de R$ 34,90/mês'),
  platePriceLabel: text('plate_price_label').default('R$ 79,00'),
  baseDomain: text('base_domain').default('focoleads360.com.br'),
  whatsappConnected: boolean('whatsapp_connected').notNull().default(false),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const tasks = pgTable('tasks', {
  id: serial('id').primaryKey(),
  opportunityId: integer('opportunity_id').references(() => opportunities.id, {
    onDelete: 'cascade',
  }),
  businessId: integer('business_id').references(() => businesses.id, { onDelete: 'cascade' }),
  assignedTo: integer('assigned_to').references(() => profiles.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  dueAt: timestamp('due_at'),
  status: text('status').notNull().default('pendente'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const proposals = pgTable('proposals', {
  id: serial('id').primaryKey(),
  opportunityId: integer('opportunity_id').references(() => opportunities.id, {
    onDelete: 'cascade',
  }),
  businessId: integer('business_id').references(() => businesses.id, { onDelete: 'cascade' }),
  content: jsonb('content').$type<Record<string, unknown>>().notNull().default({}),
  totalValue: integer('total_value').notNull().default(0),
  status: text('status').notNull().default('rascunho'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const clients = pgTable('clients', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  status: text('status').notNull().default('ativo'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const projects = pgTable('projects', {
  id: serial('id').primaryKey(),
  clientId: integer('client_id')
    .references(() => clients.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  status: text('status').notNull().default('em_andamento'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const financialEntries = pgTable('financial_entries', {
  id: serial('id').primaryKey(),
  clientId: integer('client_id').references(() => clients.id, { onDelete: 'cascade' }),
  description: text('description').notNull(),
  amount: integer('amount').notNull().default(0),
  dueDate: timestamp('due_date'),
  paidAt: timestamp('paid_at'),
  status: text('status').notNull().default('pendente'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actorId: integer('actor_id').references(() => profiles.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_audit_logs_created_at').on(table.createdAt)]
);

export const mediaAssets = pgTable('media_assets', {
  id: serial('id').primaryKey(),
  filename: text('filename').notNull().unique(),
  mimeType: text('mime_type').notNull(),
  dataBase64: text('data_base64').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Social Selling Intelligence — tabelas próprias (documento em `payload`
// jsonb + colunas relacionais de filtro/dedupe). PRECISAM estar no schema:
// é dele que o banco de produção é provisionado/atualizado (drizzle-kit com
// SQL_ADMIN_*); o usuário de runtime (SQL_USER) não tem permissão de DDL,
// então criar tabela em tempo de execução falha em produção. O ensure em
// Tabelas preservadas após a remoção do Social Selling (2027-01-01):
// dados já gravados ficam no banco, sem interface nem rotas ativas.
const socialCommonColumns = {
  id: serial('id').primaryKey(),
  isDemo: boolean('is_demo').notNull().default(false),
  createdBy: integer('created_by'),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
};

export const socialServices = pgTable(
  'social_services',
  { ...socialCommonColumns },
  (table) => [index('idx_social_services_scope').on(table.isDemo, table.createdBy, table.updatedAt)],
);

export const socialLeads = pgTable(
  'social_leads',
  {
    ...socialCommonColumns,
    username: text('username'),
    region: text('region'),
    stage: text('stage'),
    score: integer('score'),
    doNotContact: boolean('do_not_contact').notNull().default(false),
  },
  (table) => [
    index('idx_social_leads_scope').on(table.isDemo, table.createdBy, table.updatedAt),
    index('idx_social_leads_username').on(table.isDemo, table.username),
    index('idx_social_leads_stage').on(table.isDemo, table.stage),
    index('idx_social_leads_region').on(table.isDemo, table.region),
    index('idx_social_leads_score').on(table.isDemo, table.score),
  ],
);

export const socialCampaigns = pgTable(
  'social_campaigns',
  { ...socialCommonColumns },
  (table) => [index('idx_social_campaigns_scope').on(table.isDemo, table.createdBy, table.updatedAt)],
);

export const socialSearches = pgTable(
  'social_searches',
  { ...socialCommonColumns },
  (table) => [index('idx_social_searches_scope').on(table.isDemo, table.createdBy, table.updatedAt)],
);

export const socialLibraryItems = pgTable(
  'social_library_items',
  { ...socialCommonColumns },
  (table) => [index('idx_social_library_items_scope').on(table.isDemo, table.createdBy, table.updatedAt)],
);

export const socialScoringModels = pgTable(
  'social_scoring_models',
  { ...socialCommonColumns },
  (table) => [index('idx_social_scoring_models_scope').on(table.isDemo, table.createdBy, table.updatedAt)],
);

export const socialBlocklist = pgTable(
  'social_blocklist',
  { ...socialCommonColumns },
  (table) => [index('idx_social_blocklist_scope').on(table.isDemo, table.createdBy, table.updatedAt)],
);

export const socialNotifications = pgTable(
  'social_notifications',
  { ...socialCommonColumns },
  (table) => [index('idx_social_notifications_scope').on(table.isDemo, table.createdBy, table.updatedAt)],
);

// Central de Operações do LinkFoco (oito agentes). Mesmo padrão das tabelas
// sociais: documento em `payload` jsonb + colunas de filtro. PRECISAM estar
// no schema — é dele que o banco de produção é provisionado (drizzle-kit
// com SQL_ADMIN_*); o runtime (SQL_USER) não cria tabela.
const centralCommonColumns = {
  id: serial('id').primaryKey(),
  isDemo: boolean('is_demo').notNull().default(false),
  businessId: integer('business_id'),
  agentKey: text('agent_key'),
  status: text('status'),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
};

export const opsAgents = pgTable('ops_agents', { ...centralCommonColumns },
  (t) => [index('idx_ops_agents_scope').on(t.isDemo, t.agentKey)]);
export const opsTasks = pgTable('ops_tasks', { ...centralCommonColumns },
  (t) => [index('idx_ops_tasks_scope').on(t.isDemo, t.agentKey, t.status)]);
export const opsEvents = pgTable('ops_events', { ...centralCommonColumns },
  (t) => [index('idx_ops_events_scope').on(t.isDemo, t.businessId, t.createdAt)]);
export const opsContracts = pgTable('ops_contracts', { ...centralCommonColumns },
  (t) => [index('idx_ops_contracts_scope').on(t.isDemo, t.businessId, t.status)]);
export const opsOrders = pgTable('ops_orders', { ...centralCommonColumns },
  (t) => [index('idx_ops_orders_scope').on(t.isDemo, t.businessId, t.status)]);
export const opsMeetings = pgTable('ops_meetings', { ...centralCommonColumns },
  (t) => [index('idx_ops_meetings_scope').on(t.isDemo, t.businessId, t.status)]);
export const opsNotifications = pgTable('ops_notifications', { ...centralCommonColumns },
  (t) => [index('idx_ops_notifications_scope').on(t.isDemo, t.createdAt)]);
export const opsSettings = pgTable('ops_settings', { ...centralCommonColumns },
  (t) => [index('idx_ops_settings_scope').on(t.isDemo)]);
// Conversas do WhatsApp da operação LinkFoco (IA autônoma) e histórico.
export const opsConversations = pgTable('ops_conversations', { ...centralCommonColumns },
  (t) => [index('idx_ops_conversations_scope').on(t.isDemo, t.businessId, t.status)]);
export const opsMessages = pgTable('ops_messages', { ...centralCommonColumns },
  (t) => [index('idx_ops_messages_scope').on(t.isDemo, t.businessId, t.createdAt)]);

// Agente Comercial IA (Sprint 2): solicitações de edição, follow-ups,
// aprendizados/correções do painel e histórico do lead score. Mesmo
// padrão payload jsonb; criadas só pelo provisionamento a partir daqui,
// nunca por DDL em runtime.
export const opsEditRequests = pgTable('ops_edit_requests', { ...centralCommonColumns },
  (t) => [index('idx_ops_edit_requests_scope').on(t.isDemo, t.businessId, t.status)]);
export const opsFollowUps = pgTable('ops_follow_ups', { ...centralCommonColumns },
  (t) => [index('idx_ops_follow_ups_scope').on(t.isDemo, t.businessId, t.status)]);
export const opsSalesLearnings = pgTable('ops_sales_learnings', { ...centralCommonColumns },
  (t) => [index('idx_ops_sales_learnings_scope').on(t.isDemo, t.businessId, t.createdAt)]);
export const opsLeadScores = pgTable('ops_lead_scores', { ...centralCommonColumns },
  (t) => [index('idx_ops_lead_scores_scope').on(t.isDemo, t.businessId, t.createdAt)]);

// Agente Comercial IA (Sprint 3): base de conhecimento editável,
// exemplos de voz e estilo e registro das simulações (sem envio real).
// Aprendizados reusam ops_sales_learnings. Mesmo padrão payload jsonb;
// criadas só pelo provisionamento a partir daqui, nunca por DDL em
// runtime. Antes do provisionamento o painel usa as fontes semente do
// código e as listas novas voltam vazias sem quebrar.
export const opsSalesKnowledge = pgTable('ops_sales_knowledge', { ...centralCommonColumns },
  (t) => [index('idx_ops_sales_knowledge_scope').on(t.isDemo, t.businessId, t.status)]);
export const opsVoiceExamples = pgTable('ops_voice_examples', { ...centralCommonColumns },
  (t) => [index('idx_ops_voice_examples_scope').on(t.isDemo, t.businessId, t.status)]);
export const opsSalesSimulations = pgTable('ops_sales_simulations', { ...centralCommonColumns },
  (t) => [index('idx_ops_sales_simulations_scope').on(t.isDemo, t.businessId, t.createdAt)]);

// LinkFoco Local Intelligence: análises (auditoria/score/geogrid/concorrentes/
// reputação/protect) e conteúdos, na mesma empresa (business_id) e mesmo
// padrão payload jsonb da Central. No schema para o provisionamento criar.
export const intelligenceAnalyses = pgTable('intelligence_analyses', { ...centralCommonColumns },
  (t) => [index('idx_intelligence_analyses_scope').on(t.isDemo, t.businessId, t.createdAt)]);
export const intelligenceContents = pgTable('intelligence_contents', { ...centralCommonColumns },
  (t) => [index('idx_intelligence_contents_scope').on(t.isDemo, t.businessId, t.status)]);

// Relations
export const businessesRelations = relations(businesses, ({ many, one }) => ({
  minisites: many(minisites),
  opportunities: many(opportunities),
  creator: one(profiles, {
    fields: [businesses.createdBy],
    references: [profiles.id],
  }),
}));

export const minisitesRelations = relations(minisites, ({ one, many }) => ({
  business: one(businesses, {
    fields: [minisites.businessId],
    references: [businesses.id],
  }),
  blocks: many(minisiteBlocks),
  versions: many(minisiteVersions),
  events: many(minisiteEvents),
  slugAliases: many(minisiteSlugAliases),
}));

export const minisiteSlugAliasesRelations = relations(minisiteSlugAliases, ({ one }) => ({
  minisite: one(minisites, {
    fields: [minisiteSlugAliases.minisiteId],
    references: [minisites.id],
  }),
}));

export const minisiteBlocksRelations = relations(minisiteBlocks, ({ one }) => ({
  minisite: one(minisites, {
    fields: [minisiteBlocks.minisiteId],
    references: [minisites.id],
  }),
}));
