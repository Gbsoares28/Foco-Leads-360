import { and, desc, eq, gte, lt } from 'drizzle-orm';
import { db } from './index.ts';
import { businesses, minisiteEvents, minisites } from './schema.ts';
import { sanitizeMetricEvent, summarizeMetrics } from '../lib/plans.ts';

export async function recordPublicMetric(slug: string, input: { eventType?: string; target?: string; label?: string }) {
  const [site] = await db.select({ id: minisites.id, status: minisites.status }).from(minisites).where(eq(minisites.slug, slug)).limit(1);
  if (!site || site.status !== 'publicado') return false;
  const event = sanitizeMetricEvent(input);
  await db.insert(minisiteEvents).values({ minisiteId: site.id, eventType: event.eventType, metadata: { target: event.target, label: event.label } });
  return true;
}
export async function getMinisiteMetrics(id: number, month: string) {
  const [site] = await db.select({ id: minisites.id, slug: minisites.slug, title: minisites.title, viewsCount: minisites.viewsCount, businessName: businesses.name })
    .from(minisites).leftJoin(businesses, eq(minisites.businessId, businesses.id)).where(eq(minisites.id, id)).limit(1);
  if (!site) return null;
  const validMonth = /^\d{4}-\d{2}$/.test(month) ? month : new Date().toISOString().slice(0, 7);
  const start = new Date(`${validMonth}-01T00:00:00.000Z`);
  const end = new Date(start); end.setUTCMonth(end.getUTCMonth() + 1);
  const events = await db.select().from(minisiteEvents)
    .where(and(eq(minisiteEvents.minisiteId, id), gte(minisiteEvents.createdAt, start), lt(minisiteEvents.createdAt, end)))
    .orderBy(desc(minisiteEvents.createdAt)).limit(20000);
  // Visualizações históricas anteriores às métricas por botão entram como
  // evento 'view' já gravado na abertura pública; viewsCount é o total geral.
  return { minisite: site, businessName: site.businessName || site.title, month: validMonth, summary: summarizeMetrics(events.map(e => ({ eventType: e.eventType, metadata: e.metadata as Record<string, unknown>, createdAt: e.createdAt })), validMonth), totalViewsAllTime: site.viewsCount };
}
