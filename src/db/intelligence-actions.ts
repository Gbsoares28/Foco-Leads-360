// LinkFoco Local Intelligence — rotas do servidor.
// Reaproveita: Google Places (Buscar), google-health, empresas/CRM/propostas
// existentes e o mesmo Postgres. Sem custo novo; limites diários e cache de
// análise recente; conteúdo externo tratado como dado não confiável (nunca
// instrução para a IA — aqui nem há prompt com conteúdo externo).
import type express from 'express';
import { and, desc, eq, gte } from 'drizzle-orm';
import { db } from './index.ts';
import { businesses, intelligenceAnalyses, intelligenceContents, proposals } from './schema.ts';
import { createBusinessRecord, getBusinessById, listBusinesses, updateBusinessGoogleData } from './repositories.ts';
import { getPlaceDetailsById, searchPlacesByText, type GooglePlaceCandidate } from '../lib/google-places.ts';
import {
  INTELLIGENCE_LIMITS, applyDiscoveryFilters, buildApproachText, buildGeoGrid, buildProposals,
  buildReportText, buildSwot, contentIdeas, diffSnapshot, findDuplicate, geoIndicators,
  opportunityScore, recommendServices, reviewReplySuggestion, runFullAudit, usageStatus,
  type CompetitorRow, type SiteAuditInput,
} from '../lib/local-intelligence.ts';

interface Deps {
  requireAuth: express.RequestHandler;
  optionalAuthOrDemo: express.RequestHandler;
  safeServerError: (e: unknown, fallback: string) => string;
  fetchPublicPage: (url: string) => Promise<string>;
}
type Req = express.Request & { profile?: { id: number; role?: string }; isDemoSession?: boolean };
const str = (v: unknown, max = 500) => String(v ?? '').trim().slice(0, max);
const numOrNull = (v: unknown) => { const n = Number(v); return v == null || v === '' || !Number.isFinite(n) ? null : n; };

function siteAuditFromHtml(url: string, html: string): SiteAuditInput {
  if (!url) return { url: '' };
  if (!html) return { url, reachable: false, https: url.startsWith('https://') };
  const lower = html.toLowerCase();
  return {
    url, reachable: true, https: url.startsWith('https://'),
    title: (html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] || '').trim(),
    metaDescription: (html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)/i)?.[1] || '').trim(),
    h1Count: (lower.match(/<h1[\s>]/g) || []).length,
    hasSchemaLocalBusiness: /localbusiness/.test(lower),
    hasWhatsappCta: /wa\.me|api\.whatsapp|whatsapp/.test(lower),
    hasViewport: /name=["']viewport["']/.test(lower),
  };
}
const competitorRow = (p: GooglePlaceCandidate): CompetitorRow => ({
  name: p.name, rating: p.rating, reviews: p.userRatingCount,
  hasWebsite: Boolean(p.website), hasInstagram: false, hasContact: Boolean(p.phone || p.whatsappCandidate),
});

export function registerIntelligenceRoutes(app: express.Express, deps: Deps) {
  const scope = (req: Req) => (req.isDemoSession ? true : req.query.demo === 'true' || req.body?.isDemo === true);
  const fail = (res: express.Response, e: unknown, msg: string) =>
    res.status(500).json({ error: deps.safeServerError(e, msg) });

  async function usedToday(isDemo: boolean, kind?: string) {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const rows = await db.select().from(intelligenceAnalyses)
      .where(and(eq(intelligenceAnalyses.isDemo, isDemo), gte(intelligenceAnalyses.createdAt, start)));
    return kind ? rows.filter((r) => (r.payload as Record<string, unknown>)?.kind === kind).length : rows.length;
  }
  async function saveAnalysis(isDemo: boolean, businessId: number | null, kind: string, payload: Record<string, unknown>) {
    const [row] = await db.insert(intelligenceAnalyses)
      .values({ isDemo, businessId, agentKey: kind, status: 'concluida', payload: { kind, ...payload } })
      .returning();
    return row;
  }
  async function latestAnalysis(isDemo: boolean, businessId: number, kind: string) {
    const rows = await db.select().from(intelligenceAnalyses)
      .where(and(eq(intelligenceAnalyses.isDemo, isDemo), eq(intelligenceAnalyses.businessId, businessId)))
      .orderBy(desc(intelligenceAnalyses.createdAt)).limit(30);
    return rows.find((r) => (r.payload as Record<string, unknown>)?.kind === kind) || null;
  }

  // Visão geral: indicadores reais + consumo + histórico recente.
  app.get('/api/intelligence/overview', deps.optionalAuthOrDemo, async (req: Req, res) => {
    try {
      const isDemo = scope(req);
      const [biz, analyses] = await Promise.all([
        listBusinesses({ isDemo }),
        db.select().from(intelligenceAnalyses).where(eq(intelligenceAnalyses.isDemo, isDemo))
          .orderBy(desc(intelligenceAnalyses.createdAt)).limit(50),
      ]);
      const audits = analyses.filter((a) => (a.payload as any)?.kind === 'audit');
      const scores = audits.map((a) => Number((a.payload as any)?.opportunity?.score)).filter(Number.isFinite);
      res.json({
        isDemo,
        indicators: {
          businesses: biz.length,
          withoutWebsite: biz.filter((b) => !b.website).length,
          withoutInstagram: biz.filter((b) => !b.instagram).length,
          analyses: analyses.length,
          avgOpportunity: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
          priorityOpportunities: scores.filter((s) => s >= 80).length,
        },
        usage: {
          analyses: usageStatus(await usedToday(isDemo), INTELLIGENCE_LIMITS.dailyAnalyses),
          geogrids: usageStatus(await usedToday(isDemo, 'geogrid'), INTELLIGENCE_LIMITS.dailyGeoGrids),
          cacheHours: INTELLIGENCE_LIMITS.cacheHours,
        },
        dependencies: [
          { id: 'gbp-admin', label: 'Auditoria administrativa / responder avaliações / publicar no Google', status: 'dependente', detail: 'Exige Google Business Profile API com autorização do dono da ficha. Hoje: auditoria externa com dados públicos + sugestões para aprovação/publicação manual.' },
          { id: 'geogrid-real', label: 'Ranking real do Maps/Local Pack', status: 'dependente', detail: 'Sem fonte licenciada de SERP local; GeoGrid usa estimativa rotulada da Places API, nunca posição fictícia.' },
          { id: 'pagespeed', label: 'Core Web Vitals (PageSpeed)', status: 'parcial', detail: 'Auditoria de site usa HTML público real (HTTPS/título/meta/schema/CTA/mobile). Vitals exigem chave PageSpeed Insights.' },
        ],
        history: analyses.slice(0, 20).map((a) => ({ id: a.id, businessId: a.businessId, kind: (a.payload as any)?.kind, createdAt: a.createdAt, businessName: (a.payload as any)?.businessName || '' })),
      });
    } catch (e) { fail(res, e, 'Erro ao carregar o Local Intelligence. Se as tabelas novas ainda não foram provisionadas, republicar o backend no AI Studio.'); }
  });

  // Discovery: busca Places + filtros combinados + dedupe contra a base.
  app.post('/api/intelligence/discovery', deps.optionalAuthOrDemo, async (req: Req, res) => {
    try {
      const isDemo = scope(req);
      const f = (req.body?.filters || {}) as Record<string, unknown>;
      const query = str(req.body?.query, 200) || [f.segment, f.keyword, f.neighborhood, f.city].map((x) => str(x, 80)).filter(Boolean).join(' ');
      if (query.length < 2) return res.status(400).json({ error: 'Informe segmento/palavra-chave e cidade ou bairro.' });
      const places = await searchPlacesByText({ textQuery: query, pageSize: 20 });
      const existing = await listBusinesses({ isDemo });
      const radiusKm = numOrNull(f.radiusKm);
      const center = places.find((p) => p.location)?.location || null;
      const rows = places.map((p) => {
        const health = runFullAudit({ name: p.name, category: p.category, rating: p.rating, userRatingCount: p.userRatingCount, photosCount: p.photos?.length ?? null, weekdayDescriptions: p.weekdayDescriptions, phone: p.phone, whatsapp: p.whatsappCandidate, website: p.website, description: p.description, address: p.formattedAddress, businessStatus: p.businessStatus, googleMapsUrl: p.googleMapsUri, websiteAudit: { url: p.website }, hasInstagram: false });
        const opp = opportunityScore({ healthScore: health.healthScore, siteScore: health.siteScore, socialScore: health.socialScore, rating: p.rating, userRatingCount: p.userRatingCount, hasWebsite: Boolean(p.website), hasInstagram: false, hasContact: Boolean(p.phone), hasWhatsapp: Boolean(p.whatsappCandidate) });
        const dup = findDuplicate({ name: p.name, address: p.formattedAddress, phone: p.phone, whatsapp: p.whatsappCandidate, website: p.website, googlePlaceId: p.placeId }, existing as any);
        const distKm = center && p.location ? Math.round(Math.hypot((p.location.lat - center.lat) * 111, (p.location.lng - center.lng) * 100) * 10) / 10 : null;
        return {
          placeId: p.placeId, name: p.name, category: p.category, city: p.city, neighborhood: p.neighborhood, state: p.state,
          address: p.formattedAddress, phone: p.phone, whatsapp: p.whatsappCandidate, website: p.website, instagram: '',
          rating: p.rating, userRatingCount: p.userRatingCount, googleMapsUrl: p.googleMapsUri,
          healthScore: health.healthScore, opportunityScore: opp.score, opportunityLabel: opp.label,
          duplicateOf: dup ? { id: (dup.match as any).id, name: (dup.match as any).name, key: dup.key } : null,
          distanceKm: distKm, source: 'Google Places API', updatedAt: new Date().toISOString(),
        };
      });
      const filtered = applyDiscoveryFilters(rows as any, {
        city: str(f.city) || undefined, neighborhood: str(f.neighborhood) || undefined,
        segment: str(f.segment) || undefined, keyword: str(f.keyword) || undefined,
        minRating: numOrNull(f.minRating) ?? undefined, maxRating: numOrNull(f.maxRating) ?? undefined,
        minReviews: numOrNull(f.minReviews) ?? undefined, maxReviews: numOrNull(f.maxReviews) ?? undefined,
        hasWebsite: typeof f.hasWebsite === 'boolean' ? f.hasWebsite : undefined,
        hasInstagram: typeof f.hasInstagram === 'boolean' ? f.hasInstagram : undefined,
        hasContact: typeof f.hasContact === 'boolean' ? f.hasContact : undefined,
        minScore: numOrNull(f.minScore) ?? undefined, service: str(f.service) || undefined,
      }).filter((r: any) => radiusKm == null || r.distanceKm == null || r.distanceKm <= radiusKm);
      res.json({ results: filtered, totalFound: rows.length, query, note: 'Instagram não vem da Places API: confirme o @ na importação. Distância é aproximada a partir do primeiro resultado.' });
    } catch (e) { fail(res, e, 'Erro na prospecção inteligente.'); }
  });

  // Importar resultado: dedupe atualiza cadastro existente sem perder histórico.
  app.post('/api/intelligence/import', deps.requireAuth, async (req: Req, res) => {
    try {
      const isDemo = scope(req); const b = req.body?.business || {};
      const candidate = { name: str(b.name, 200), category: str(b.category, 120) || 'Negócio local', city: str(b.city, 80), neighborhood: str(b.neighborhood, 80), state: str(b.state, 40), address: str(b.address, 300), phone: str(b.phone, 40), whatsapp: str(b.whatsapp, 40), website: str(b.website, 300), instagram: str(b.instagram, 120), googlePlaceId: str(b.placeId, 300) || null, googleMapsUrl: str(b.googleMapsUrl, 500) };
      if (!candidate.name) return res.status(400).json({ error: 'Empresa sem nome.' });
      const existing = await listBusinesses({ isDemo });
      const dup = findDuplicate(candidate as any, existing as any);
      if (dup) {
        const updated = await updateBusinessGoogleData({ businessId: (dup.match as any).id, address: candidate.address, phone: candidate.phone, website: candidate.website, googleMapsUrl: candidate.googleMapsUrl, googlePlaceId: candidate.googlePlaceId || undefined, sourceMetadataPatch: { intelligenceImportAt: new Date().toISOString(), dedupeKey: dup.key } });
        return res.json({ business: updated, deduplicated: true, key: dup.key, message: 'Empresa já existia: cadastro atualizado, histórico preservado.' });
      }
      const created = await createBusinessRecord({ ...candidate, googlePlaceId: candidate.googlePlaceId || undefined, isDemo, actorId: req.profile?.id ?? null, sourceMetadata: { source: 'local-intelligence-discovery' } });
      res.status(201).json({ business: created, deduplicated: false });
    } catch (e) { fail(res, e, 'Erro ao importar empresa.'); }
  });

  // Análise completa da empresa: auditoria + score + spy + relatório/propostas.
  app.post('/api/intelligence/analyze', deps.optionalAuthOrDemo, async (req: Req, res) => {
    try {
      const isDemo = scope(req);
      const businessId = numOrNull(req.body?.businessId);
      const force = req.body?.force === true;
      if (!force && businessId) {
        const cached = await latestAnalysis(isDemo, businessId, 'audit');
        if (cached && Date.now() - new Date(cached.createdAt).getTime() < INTELLIGENCE_LIMITS.cacheHours * 3600_000)
          return res.json({ ...(cached.payload as object), cached: true, analysisId: cached.id });
      }
      if ((await usedToday(isDemo)) >= INTELLIGENCE_LIMITS.dailyAnalyses)
        return res.status(429).json({ error: `Limite diário de análises (${INTELLIGENCE_LIMITS.dailyAnalyses}) atingido. Análises recentes continuam disponíveis no histórico.` });

      let business: any = null;
      if (businessId) { business = await getBusinessById(businessId); if (!business || business.isDemo !== isDemo) return res.status(404).json({ error: 'Empresa não encontrada.' }); }
      let place: GooglePlaceCandidate | null = null;
      const placeId = str(req.body?.placeId, 300) || business?.googlePlaceId || '';
      if (placeId) place = await getPlaceDetailsById(placeId);
      else {
        const q = str(req.body?.query, 200) || (business ? [business.name, business.neighborhood, business.city].filter(Boolean).join(' ') : '');
        if (!q) return res.status(400).json({ error: 'Escolha uma empresa ou informe nome + cidade.' });
        const found = await searchPlacesByText({ textQuery: q, pageSize: 5 });
        if (!found.length) return res.status(404).json({ error: 'Nenhuma ficha encontrada no Google para essa busca.' });
        place = found[0];
      }
      const website = place.website || business?.website || '';
      let siteAudit: SiteAuditInput = { url: website };
      if (website) { try { siteAudit = siteAuditFromHtml(website, await deps.fetchPublicPage(website)); } catch { siteAudit = { url: website, reachable: false }; } }
      const audit = runFullAudit({
        name: place.name || business?.name, category: place.category || business?.category,
        rating: place.rating, userRatingCount: place.userRatingCount, photosCount: place.photos?.length ?? null,
        weekdayDescriptions: place.weekdayDescriptions, phone: place.phone || business?.phone,
        whatsapp: place.whatsappCandidate || business?.whatsapp, website, description: place.description,
        address: place.formattedAddress || business?.address, businessStatus: place.businessStatus,
        googleMapsUrl: place.googleMapsUri, websiteAudit: siteAudit,
        social: { instagram: business?.instagram || '' }, hasInstagram: Boolean(business?.instagram),
        weights: req.body?.healthWeights || undefined,
      });
      // Concorrentes do mesmo segmento/região (Spy).
      let competitors: CompetitorRow[] = [];
      try {
        const seg = (place.category || business?.category || '').split('·')[0].trim();
        const region = place.neighborhood || business?.neighborhood || place.city || business?.city || '';
        const found = await searchPlacesByText({ textQuery: `${seg} ${region}`.trim(), pageSize: 10 });
        competitors = found.filter((c) => c.placeId !== place!.placeId).slice(0, 6).map(competitorRow);
      } catch { competitors = []; }
      const leader = [...competitors].sort((a, b) => (b.reviews ?? 0) - (a.reviews ?? 0))[0];
      const infoFields = [place.phone || business?.phone, website, place.formattedAddress, place.weekdayDescriptions?.length, place.description, business?.instagram];
      const opportunity = opportunityScore({
        healthScore: audit.healthScore, siteScore: audit.siteScore, socialScore: audit.socialScore,
        rating: place.rating, userRatingCount: place.userRatingCount, competitorReviews: leader?.reviews ?? null,
        hasWebsite: Boolean(website), hasInstagram: Boolean(business?.instagram),
        hasContact: Boolean(place.phone || business?.phone), hasWhatsapp: Boolean(place.whatsappCandidate || business?.whatsapp),
        infoCompleteness: Math.round((infoFields.filter(Boolean).length / infoFields.length) * 100),
        weights: req.body?.scoreWeights || undefined,
      });
      const services = recommendServices(audit.problems);
      const me: CompetitorRow = { name: place.name, rating: place.rating, reviews: place.userRatingCount, hasWebsite: Boolean(website), hasInstagram: Boolean(business?.instagram), hasContact: Boolean(place.phone) };
      const reportInput = { businessName: place.name || business?.name, category: place.category || business?.category, city: place.city || business?.city, healthScore: audit.healthScore, opportunity: opportunity.score, confidence: audit.confidence, problems: audit.problems, services, competitors };
      // Protect: diff contra a análise anterior da mesma empresa.
      let changes: ReturnType<typeof diffSnapshot> = [];
      if (businessId) {
        const prev = await latestAnalysis(isDemo, businessId, 'audit');
        const prevSnap = (prev?.payload as any)?.snapshot;
        if (prevSnap) changes = diffSnapshot(prevSnap, { name: place.name, category: place.category, address: place.formattedAddress, phone: place.phone, whatsapp: place.whatsappCandidate, website, instagram: business?.instagram || '', rating: place.rating ?? '', userRatingCount: place.userRatingCount ?? '' });
      }
      const payload = {
        businessName: reportInput.businessName, businessId, cached: false,
        place: { placeId: place.placeId, name: place.name, category: place.category, address: place.formattedAddress, city: place.city, neighborhood: place.neighborhood, phone: place.phone, whatsapp: place.whatsappCandidate, website, instagram: business?.instagram || '', rating: place.rating, userRatingCount: place.userRatingCount, googleMapsUrl: place.googleMapsUri, location: place.location, reviews: place.reviews || [] },
        audit, opportunity, services, competitors, swot: buildSwot(me, competitors), changes,
        reportText: buildReportText(reportInput), proposals: buildProposals(reportInput),
        approachText: buildApproachText(reportInput),
        snapshot: { name: place.name, category: place.category, address: place.formattedAddress, phone: place.phone, whatsapp: place.whatsappCandidate, website, instagram: business?.instagram || '', rating: place.rating ?? '', userRatingCount: place.userRatingCount ?? '' },
        analyzedAt: new Date().toISOString(),
      };
      const saved = await saveAnalysis(isDemo, businessId, 'audit', payload as any);
      res.json({ ...payload, analysisId: saved.id });
    } catch (e) { fail(res, e, 'Erro ao analisar a empresa.'); }
  });

  // GeoGrid estimado (rotulado) com limites de consumo.
  app.post('/api/intelligence/geogrid', deps.optionalAuthOrDemo, async (req: Req, res) => {
    try {
      const isDemo = scope(req);
      if ((await usedToday(isDemo, 'geogrid')) >= INTELLIGENCE_LIMITS.dailyGeoGrids)
        return res.status(429).json({ error: `Limite diário de GeoGrid (${INTELLIGENCE_LIMITS.dailyGeoGrids}) atingido para controlar consumo da Places API.` });
      const businessId = numOrNull(req.body?.businessId);
      let business: any = businessId ? await getBusinessById(businessId) : null;
      const placeId = str(req.body?.placeId, 300) || business?.googlePlaceId || '';
      if (!placeId) return res.status(400).json({ error: 'Empresa sem ficha do Google vinculada (place_id) para o GeoGrid.' });
      const place = await getPlaceDetailsById(placeId);
      if (!place?.location) return res.status(422).json({ error: 'Ficha sem coordenadas públicas para montar a grade.' });
      const keyword = str(req.body?.keyword, 120) || place.category || place.name;
      const size = [3, 5, 7].includes(Number(req.body?.size)) ? (Number(req.body.size) as 3 | 5 | 7) : 5;
      const radiusKm = Math.min(10, Math.max(0.5, Number(req.body?.radiusKm) || 2));
      const grid = buildGeoGrid(place.location, size, radiusKm);
      const points = [];
      for (const pt of grid) {
        try {
          const found = await searchPlacesByText({ textQuery: keyword, coordinates: { lat: pt.lat, lng: pt.lng }, pageSize: 20 });
          const idx = found.findIndex((c) => c.placeId === placeId);
          points.push({ ...pt, position: idx >= 0 ? idx + 1 : null, competitors: found.slice(0, 3).map((c) => c.name) });
        } catch { points.push({ ...pt, position: null, competitors: [] }); }
      }
      const indicators = geoIndicators(points as any, 20);
      const payload = { businessName: place.name, businessId, keyword, size, radiusKm, center: place.location, points, indicators, analyzedAt: new Date().toISOString() };
      const saved = await saveAnalysis(isDemo, businessId, 'geogrid', payload as any);
      res.json({ ...payload, analysisId: saved.id, requestsUsed: points.length });
    } catch (e) { fail(res, e, 'Erro ao gerar o GeoGrid estimado.'); }
  });

  // Ficha única: empresa + análises + conteúdos + propostas (CRM existente).
  app.get('/api/intelligence/business/:id', deps.optionalAuthOrDemo, async (req: Req, res) => {
    try {
      const isDemo = scope(req); const id = Number(req.params.id);
      const business = await getBusinessById(id);
      if (!business || business.isDemo !== isDemo) return res.status(404).json({ error: 'Empresa não encontrada.' });
      const [analyses, contents, props] = await Promise.all([
        db.select().from(intelligenceAnalyses).where(and(eq(intelligenceAnalyses.isDemo, isDemo), eq(intelligenceAnalyses.businessId, id))).orderBy(desc(intelligenceAnalyses.createdAt)).limit(30),
        db.select().from(intelligenceContents).where(and(eq(intelligenceContents.isDemo, isDemo), eq(intelligenceContents.businessId, id))).orderBy(desc(intelligenceContents.createdAt)).limit(30),
        db.select().from(proposals).where(and(eq(proposals.isDemo, isDemo), eq(proposals.businessId, id))).orderBy(desc(proposals.createdAt)).limit(20),
      ]);
      res.json({ business, analyses: analyses.map((a) => ({ id: a.id, kind: (a.payload as any)?.kind, createdAt: a.createdAt, payload: a.payload })), contents, proposals: props });
    } catch (e) { fail(res, e, 'Erro ao carregar a ficha da empresa.'); }
  });

  // Conteúdo: gerar ideias (rascunho) ou salvar/editar; publicação manual sem integração.
  app.post('/api/intelligence/content', deps.requireAuth, async (req: Req, res) => {
    try {
      const isDemo = scope(req); const businessId = numOrNull(req.body?.businessId);
      if (req.body?.generate) {
        const business: any = businessId ? await getBusinessById(businessId) : null;
        const ideas = contentIdeas(business?.name || str(req.body?.businessName, 120) || 'Empresa', business?.category || '', business?.city || '');
        const rows = [];
        for (const idea of ideas) {
          const [row] = await db.insert(intelligenceContents).values({ isDemo, businessId, status: 'rascunho', payload: { ...idea, publishMode: 'manual', note: 'Sem integração autorizada de publicação: copie e publique manualmente.' } }).returning();
          rows.push(row);
        }
        return res.status(201).json({ contents: rows });
      }
      const [row] = await db.insert(intelligenceContents).values({
        isDemo, businessId, status: str(req.body?.status, 40) || 'rascunho',
        payload: { title: str(req.body?.title, 200), body: str(req.body?.body, 4000), channel: str(req.body?.channel, 40) || 'google', scheduledAt: str(req.body?.scheduledAt, 60), publishMode: 'manual' },
      }).returning();
      res.status(201).json({ content: row });
    } catch (e) { fail(res, e, 'Erro ao salvar conteúdo.'); }
  });
  app.patch('/api/intelligence/content/:id', deps.requireAuth, async (req: Req, res) => {
    try {
      const isDemo = scope(req);
      const [row] = await db.update(intelligenceContents)
        .set({ status: str(req.body?.status, 40) || 'rascunho', updatedAt: new Date() })
        .where(and(eq(intelligenceContents.id, Number(req.params.id)), eq(intelligenceContents.isDemo, isDemo))).returning();
      if (!row) return res.status(404).json({ error: 'Conteúdo não encontrado.' });
      res.json({ content: row });
    } catch (e) { fail(res, e, 'Erro ao atualizar conteúdo.'); }
  });

  // Proposta no CRM existente (sem segundo funil).
  app.post('/api/intelligence/proposal', deps.requireAuth, async (req: Req, res) => {
    try {
      const isDemo = scope(req); const businessId = numOrNull(req.body?.businessId);
      const [row] = await db.insert(proposals).values({
        businessId, isDemo, status: 'rascunho',
        totalValue: Math.round(Number(req.body?.totalValueCents) || 0),
        content: { tier: str(req.body?.tier, 60), planId: str(req.body?.planId, 40), text: str(req.body?.text, 8000), source: 'local-intelligence', createdAt: new Date().toISOString() },
      }).returning();
      res.status(201).json({ proposal: row, message: 'Proposta registrada no CRM (aba Propostas) como rascunho para sua revisão.' });
    } catch (e) { fail(res, e, 'Erro ao registrar proposta.'); }
  });

  // Sugestão de resposta a avaliação (aprovação humana; publicar exige GBP API).
  app.post('/api/intelligence/review-reply', deps.optionalAuthOrDemo, async (req: Req, res) => {
    const review = req.body?.review || {};
    res.json({
      suggestion: reviewReplySuggestion({ rating: Number(review.rating) || 5, authorName: str(review.authorName, 80), text: str(review.text, 1000) }, str(req.body?.businessName, 120) || 'nossa empresa'),
      publishMode: 'manual',
      note: 'Publicação automática exige Google Business Profile API autorizada pelo dono da ficha; copie a sugestão aprovada e publique na ficha.',
      sensitive: Number(review.rating) <= 2,
    });
  });
}
