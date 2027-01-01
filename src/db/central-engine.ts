// Motor autônomo da Central de Operações: tarefa delegada EXECUTA.
// Arthur pesquisa de verdade (Google Places), qualifica, cadastra no CRM e
// repassa: Aurora prepara a abordagem (envio manual wa.me, nunca automático),
// Jocélia cria o minisite rascunho sozinha a partir da pesquisa, Monique deixa
// a proposta pronta. Publicação continua travada (aceite + versão aprovada +
// pagamento) e opt-out é respeitado. Erro numa empresa não trava as demais.
import {
  getCentralState, insertCentral, listCentral, logCentralEvent, updateCentral,
  type CentralRecord,
} from './central-repositories.ts';
import {
  agentAutonomyOn, agentDefinition, buildApproach, normalizeAutonomy,
  parseResearchTask, qualifyResearchResult,
  type AgentKey, type AutonomySettings, type QualificationCriteria,
} from '../lib/central-operacoes.ts';
import { createBusinessRecord, createMinisiteRecord } from './repositories.ts';
import { createCrmLead } from './crm-repositories.ts';
import { searchPlacesProspecting, type ProspectingLeadResult } from '../lib/google-places.ts';
import {
  buildGoogleGalleryImages, buildMinisiteBlocksFromGooglePlace,
  buildPlacePhotoProxyUrl, extractCleanBrandTitle, formatOpenBadgeText,
  resolveImportedLogoImage,
} from '../lib/minisite-builder.ts';
import { applyGoogleHours } from '../lib/business-hours.ts';
import { generateSectionTexts } from '../lib/section-texts.ts';
import {
  enforceThemePaletteContrast, getDefaultPaletteForTemplate,
} from '../lib/minisite-types.ts';

const str = (v: unknown, max = 2000) => String(v ?? '').trim().slice(0, max);
const digits = (v: unknown) => String(v || '').replace(/\D/g, '');

// Limite de custo: no máximo 6 pesquisas autônomas a cada 10 minutos por base.
const researchRuns: Record<string, number[]> = {};
export function researchRateLimitOk(isDemo: boolean): boolean {
  const key = isDemo ? 'demo' : 'prod';
  const now = Date.now();
  researchRuns[key] = (researchRuns[key] || []).filter((t) => now - t < 10 * 60 * 1000);
  if (researchRuns[key].length >= 6) return false;
  researchRuns[key].push(now);
  return true;
}

async function setAgent(isDemo: boolean, key: AgentKey, patch: Record<string, unknown>, status?: string) {
  const agents = await listCentral('agents', isDemo);
  const agent = agents.find((a) => a.agentKey === key);
  if (!agent || agent.paused === true) return;
  await updateCentral('agents', agent.id, isDemo, {
    status: status ?? String(agent.status || 'disponivel'), payload: patch,
  });
}

async function agentPaused(isDemo: boolean, key: AgentKey): Promise<boolean> {
  const agents = await listCentral('agents', isDemo);
  return agents.find((a) => a.agentKey === key)?.paused === true;
}

interface PipelineResult {
  businessId: number; name: string; qualified: boolean; need: string;
  evidence: string[]; duplicate: boolean; approachReady: boolean;
  waLink: string; minisiteSlug: string; previewUrl: string; error: string;
}

// Jocélia cria o minisite rascunho a partir dos dados públicos da pesquisa,
// pelos mesmos padrões do criador atual. Nunca publica oficialmente.
async function createDraftMinisite(params: {
  isDemo: boolean; actorId: number | null; businessId: number;
  place: ProspectingLeadResult;
}): Promise<{ slug: string; previewUrl: string }> {
  const { place } = params;
  const finalName = extractCleanBrandTitle(place.name) || place.name;
  const category = place.category || 'Empresa local';
  const whatsapp = place.whatsappCandidate || '';
  const phone = place.phone || '';
  const coverImageProxy = place.photos.length
    ? buildPlacePhotoProxyUrl(place.placeId, 0, 1080, place.photos[0].photoName) : '';
  const galleryImages = buildGoogleGalleryImages(place, 8);
  const templateId = 'modelo_generico';
  const palette = getDefaultPaletteForTemplate(templateId).theme;
  const theme = {
    ...enforceThemePaletteContrast({ ...palette }),
    buttonStyle: 'solid', buttonRadius: 'full', heroStyle: 'card',
    fontFamily: 'Plus Jakarta Sans',
    brandAnalysisSummary: 'Página criada automaticamente pela Jocélia a partir da pesquisa do Arthur (dados públicos do Google). Revisar antes de publicar.',
    coverImage: coverImageProxy, coverVideo: '',
    logoImage: resolveImportedLogoImage({ placeId: place.placeId, photos: place.photos }),
    fixedWhatsappButton: Boolean(whatsapp || phone),
    showOpenBadge: place.openNow != null,
    openBadgeText: formatOpenBadgeText(place.openNow, place.weekdayDescriptions),
    businessHours: applyGoogleHours(null, {
      placeId: place.placeId, periods: place.openingPeriods,
      weekdayDescriptions: place.weekdayDescriptions,
      specialWeekdayDescriptions: place.specialWeekdayDescriptions,
      specialDays: place.specialDays, utcOffsetMinutes: place.utcOffsetMinutes,
    }).config,
    googlePlace: {
      placeId: place.placeId, name: place.name, rating: place.rating,
      userRatingCount: place.userRatingCount,
      reviewsUri: place.reviewsUri || place.googleMapsUri, source: 'google_places',
    },
    sectionTexts: generateSectionTexts({
      name: finalName, category, description: place.description,
      neighborhood: place.neighborhood, city: place.city,
    }),
    photoAttribution: place.photos[0]?.authorAttributions?.[0] || null,
    placePhotosUri: place.photosUri || place.googleMapsUri || '',
  };
  const blocks = buildMinisiteBlocksFromGooglePlace({
    finalName, heroTitle: finalName,
    heroSubtitle: (place.description || `${category}${place.city ? ` em ${place.city}` : ''}`).slice(0, 180),
    coverImageProxy,
    firstPhotoAttr: place.photos[0]?.authorAttributions?.[0] || null,
    finalPhone: phone, finalWhatsapp: whatsapp,
    finalAddress: place.formattedAddress || place.shortAddress,
    finalInstagram: '', confirmedWebsite: place.website,
    resolvedMapsUrl: place.googleMapsUri,
    bodyText: place.description || '', category, placeData: place,
    galleryImages, aiStructured: null,
  });
  const minisite = await createMinisiteRecord({
    businessId: params.businessId, title: finalName,
    status: params.isDemo ? 'demonstracao' : 'rascunho',
    templateId, theme,
    seo: { title: `${finalName} | LinkFoco`, description: finalName, noIndex: true },
    blocks, isDemo: params.isDemo, actorId: params.actorId,
  });
  return { slug: minisite.slug, previewUrl: `https://linkfoco.vercel.app/demo/${minisite.slug}` };
}

// Repasses automáticos de uma empresa qualificada: Aurora → Jocélia → Monique.
async function pipelineQualified(params: {
  isDemo: boolean; actorId: number | null; autonomy: AutonomySettings;
  business: { id: number; name: string; whatsapp?: string | null; phone?: string | null };
  place: ProspectingLeadResult | null; need: string; evidence: string[];
  minisiteBudget: { remaining: number };
}): Promise<Partial<PipelineResult>> {
  const { isDemo, business, autonomy } = params;
  const out: Partial<PipelineResult> = { approachReady: false, waLink: '', minisiteSlug: '', previewUrl: '' };
  const state = await getCentralState(isDemo);

  // Aurora: abordagem preparada (envio manual), opt-out respeitado.
  if (autonomy.autoApproach && agentAutonomyOn(autonomy, 'aurora') && !(await agentPaused(isDemo, 'aurora'))) {
    const optedOut = state.events.some((e) => e.businessId === business.id && e.action === 'Opt-out registrado');
    const already = state.tasks.some((t) => t.businessId === business.id && t.agentKey === 'aurora');
    if (!optedOut && !already) {
      const message = buildApproach({ businessName: business.name, need: params.need, evidence: params.evidence });
      const d = digits(business.whatsapp || business.phone);
      const waLink = d ? `https://wa.me/${d.startsWith('55') ? d : `55${d}`}?text=${encodeURIComponent(message)}` : '';
      await insertCentral('tasks', { isDemo, businessId: business.id, agentKey: 'aurora', status: 'aguardando_resposta',
        payload: { title: `Abordagem para ${business.name}`, businessName: business.name, message, waLink, channel: 'WhatsApp manual (wa.me) — sem envio automático', automatic: true } });
      await logCentralEvent({ isDemo, businessId: business.id, agentKey: 'aurora', fromAgent: 'arthur', toAgent: 'aurora', stage: 'abordagem',
        action: 'Abordagem preparada automaticamente (envio manual)',
        result: waLink ? 'Mensagem pronta com link wa.me; nenhum envio automático foi feito.' : 'Sem WhatsApp cadastrado; mensagem pronta para o canal disponível.',
        metadata: { message } });
      await setAgent(isDemo, 'aurora', { currentTask: `Abordagem pronta: ${business.name}`, businessName: business.name, nextStep: 'Enviar pelo wa.me e registrar a resposta', lastResult: message.slice(0, 300) }, 'aguardando_resposta');
      out.approachReady = true; out.waLink = waLink;
    }
  }

  // Jocélia: cria o minisite rascunho sozinha (prévia privada).
  const existingMinisite = state.minisites.find((m) => m.businessId === business.id);
  if (existingMinisite) {
    out.minisiteSlug = existingMinisite.slug;
    out.previewUrl = `https://linkfoco.vercel.app/demo/${existingMinisite.slug}`;
  } else if (autonomy.autoCreateMinisite && agentAutonomyOn(autonomy, 'jocelia')
    && params.place && params.minisiteBudget.remaining > 0 && !(await agentPaused(isDemo, 'jocelia'))) {
    params.minisiteBudget.remaining -= 1;
    await setAgent(isDemo, 'jocelia', { currentTask: `Criando página de ${business.name}`, businessName: business.name, nextStep: 'Gerar prévia privada' }, 'executando');
    const created = await createDraftMinisite({ isDemo, actorId: params.actorId, businessId: business.id, place: params.place });
    out.minisiteSlug = created.slug; out.previewUrl = created.previewUrl;
    await logCentralEvent({ isDemo, businessId: business.id, agentKey: 'jocelia', fromAgent: 'aurora', toAgent: 'jocelia', stage: 'producao',
      action: 'Minisite criado automaticamente (rascunho)',
      result: `${business.name}: página criada pela Jocélia a partir da pesquisa. Prévia privada: ${created.previewUrl}. Publicação oficial continua travada até aceite + versão aprovada + pagamento.`,
      metadata: { minisiteSlug: created.slug, previewUrl: created.previewUrl } });
    await setAgent(isDemo, 'jocelia', { lastResult: `Prévia criada: ${created.previewUrl}`, nextStep: 'Aguardando aprovação do cliente', currentTask: '' }, 'aguardando_resposta');
  }

  // Monique: proposta pronta com a ficha comercial.
  if (autonomy.autoProposal && agentAutonomyOn(autonomy, 'monique') && !(await agentPaused(isDemo, 'monique'))) {
    const already = state.events.some((e) => e.businessId === business.id && e.action === 'Proposta preparada automaticamente');
    if (!already) {
      const sheet = (state.settings?.commercialSheet || {}) as Record<string, string>;
      await logCentralEvent({ isDemo, businessId: business.id, agentKey: 'monique', fromAgent: 'jocelia', toAgent: 'monique', stage: 'atendimento',
        action: 'Proposta preparada automaticamente',
        result: `${business.name}: ficha pronta para o fechamento. ${str(sheet.plansText, 300)} ${out.previewUrl ? `Prévia para mostrar: ${out.previewUrl}.` : ''} Aguardando resposta do lead; aceite registra contrato (Alice), cobrança (Priscila) e publicação (Luiz).` });
      await setAgent(isDemo, 'monique', { currentTask: `Proposta pronta: ${business.name}`, businessName: business.name, nextStep: 'Aguardando resposta do lead' }, 'aguardando_resposta');
    }
  }
  return out;
}

function demoPlaces(spec: { niche: string; neighborhood: string; city: string }): ProspectingLeadResult[] {
  const base = {
    category: spec.niche, primaryType: '', types: [], description: 'Empresa de demonstração identificada.',
    formattedAddress: `${spec.neighborhood || 'Centro'}, ${spec.city}`, shortAddress: spec.neighborhood || spec.city,
    city: spec.city, neighborhood: spec.neighborhood, state: 'RJ', phone: '21999990000',
    internationalPhone: '', whatsappCandidate: '21999990000', website: '',
    googleMapsUri: '', directionsUri: '', reviewsUri: '', writeReviewUri: '', photosUri: '', placeUri: '',
    rating: 4.8, userRatingCount: 120, reviews: [], weekdayDescriptions: [], openingPeriods: [],
    specialWeekdayDescriptions: [], specialDays: [], utcOffsetMinutes: -180, openNow: true,
    businessStatus: 'OPERATIONAL', location: null, photos: [],
    leadScore: 80, hasWebsite: false, competitorName: '', competitorReviews: 0, gapReviews: 0,
    opportunityReasons: ['Sem site próprio cadastrado', 'Demonstração — dado sintético identificado'],
  };
  return [
    { ...base, placeId: 'demo-1', name: `${spec.niche} Aurora (demonstração)` },
    { ...base, placeId: 'demo-2', name: `${spec.niche} Central (demonstração)`, website: 'https://exemplo.com.br', leadScore: 30, opportunityReasons: ['Já tem site próprio'] },
  ] as ProspectingLeadResult[];
}

export async function runResearchTask(params: {
  isDemo: boolean; actorId: number | null; task: CentralRecord;
}): Promise<{ summary: string; results: PipelineResult[] }> {
  const { isDemo, task } = params;
  const state = await getCentralState(isDemo);
  const autonomy = normalizeAutonomy(state.settings?.autonomy);
  const criteria = (state.settings?.criteria || { regions: [], segments: [], needs: [] }) as QualificationCriteria;
  const spec = parseResearchTask(String(task.title), { city: autonomy.city, state: autonomy.state });

  await setAgent(isDemo, 'arthur', { currentTask: String(task.title), nextStep: `Pesquisando ${spec.niche}${spec.neighborhood ? ` em ${spec.neighborhood}` : ''}, ${spec.city}` }, 'executando');

  let places: ProspectingLeadResult[];
  if (isDemo) {
    places = demoPlaces(spec);
  } else {
    if (!researchRateLimitOk(isDemo)) {
      throw new Error('Limite de pesquisas autônomas atingido (6 a cada 10 minutos). Tente novamente em instantes.');
    }
    const found = await searchPlacesProspecting({
      country: 'BR', state: spec.state, city: spec.city,
      niche: spec.niche, neighborhoods: spec.neighborhood ? [spec.neighborhood] : [],
    });
    places = found.results;
  }

  const limited = places.slice(0, autonomy.maxPerSearch);
  const results: PipelineResult[] = [];
  const minisiteBudget = { remaining: autonomy.maxMinisitesPerRun };
  let qualifiedCount = 0;

  for (const place of limited) {
    const q = qualifyResearchResult({
      website: place.website, whatsapp: place.whatsappCandidate, phone: place.phone,
      leadScore: place.leadScore, opportunityReasons: place.opportunityReasons,
    }, criteria);
    const result: PipelineResult = {
      businessId: 0, name: place.name, qualified: q.qualified, need: q.need,
      evidence: q.evidence, duplicate: false, approachReady: false,
      waLink: '', minisiteSlug: '', previewUrl: '', error: '',
    };
    try {
      // Dedupe contra a base (place_id, telefone ou nome).
      const fresh = await getCentralState(isDemo);
      const existing = fresh.businesses.find((b) =>
        (place.placeId && b.googlePlaceId === place.placeId)
        || (digits(place.whatsappCandidate || place.phone) && digits(b.whatsapp || b.phone) === digits(place.whatsappCandidate || place.phone))
        || b.name.trim().toLowerCase() === place.name.trim().toLowerCase());
      let business: { id: number; name: string; whatsapp?: string | null; phone?: string | null };
      if (existing) {
        business = existing; result.duplicate = true;
      } else {
        business = await createBusinessRecord({
          name: place.name, category: place.category || spec.niche,
          city: place.city || spec.city, neighborhood: place.neighborhood || spec.neighborhood,
          state: place.state || spec.state, address: place.formattedAddress,
          phone: place.phone, whatsapp: place.whatsappCandidate,
          website: place.website, instagram: '',
          googleMapsUrl: place.googleMapsUri, googlePlaceId: place.placeId || undefined,
          sourceMetadata: {
            origin: 'central_arthur_pesquisa', taskId: task.id, taskTitle: String(task.title),
            rating: place.rating, userRatingCount: place.userRatingCount,
            leadScore: place.leadScore, evidence: q.evidence, need: q.need,
          },
          isDemo, actorId: params.actorId,
        });
      }
      result.businessId = business.id;

      await logCentralEvent({ isDemo, businessId: business.id, agentKey: 'arthur',
        stage: q.qualified ? 'qualificado' : 'pesquisa',
        action: result.duplicate ? 'Empresa já estava na base (dedupe)' : 'Empresa pesquisada e analisada',
        result: `${place.name}: ${q.qualified ? 'qualificada' : 'não qualificada pelos critérios'} — ${q.evidence.join('; ')} (fonte: Google Places, busca "${spec.niche}${spec.neighborhood ? ` em ${spec.neighborhood}` : ''}, ${spec.city}")` });

      if (q.qualified) {
        qualifiedCount += 1;
        // Oportunidade no CRM (uma por empresa).
        const hasOpportunity = fresh.opportunities.some((o) => o.businessId === business.id && !o.deletedAt);
        if (!hasOpportunity) {
          await createCrmLead({
            businessId: business.id, stage: 'novo', leadScore: place.leadScore,
            serviceName: 'Minisite LinkFoco',
            notes: `Qualificada pelo Arthur na Central. Necessidade: ${q.need}. Evidências: ${q.evidence.join('; ')}`,
            isDemo, actorId: params.actorId,
          });
        }
        const piped = await pipelineQualified({
          isDemo, actorId: params.actorId, autonomy,
          business, place, need: q.need, evidence: q.evidence, minisiteBudget,
        });
        Object.assign(result, piped);
      }
    } catch (error) {
      result.error = error instanceof Error ? error.message.slice(0, 300) : 'Erro ao processar a empresa.';
      await logCentralEvent({ isDemo, businessId: result.businessId || null, agentKey: 'arthur', stage: 'pesquisa',
        action: 'Erro ao processar empresa da pesquisa',
        result: `${place.name}: ${result.error} As demais empresas continuam sendo processadas.` }).catch(() => undefined);
    }
    results.push(result);
  }

  const created = results.filter((r) => r.minisiteSlug).length;
  const summary = `Pesquisa concluída: ${places.length} encontrada(s), ${limited.length} analisada(s), ${qualifiedCount} qualificada(s) e repassada(s) para Aurora/Jocélia/Monique, ${created} com página/prévia pronta.`;
  await setAgent(isDemo, 'arthur', {
    currentTask: '', lastResult: summary,
    nextStep: qualifiedCount ? 'Aurora/Jocélia/Monique com as empresas qualificadas' : 'Ajustar critérios ou delegar nova pesquisa',
  }, 'concluido');
  await logCentralEvent({ isDemo, agentKey: 'arthur', stage: 'pesquisa',
    action: 'Pesquisa autônoma concluída', result: `${String(task.title)} — ${summary}` });
  return { summary, results };
}

// Executa uma tarefa delegada conforme a função do agente.
export async function executeTask(params: {
  isDemo: boolean; actorId: number | null; task: CentralRecord;
}): Promise<{ status: string; summary: string }> {
  const { isDemo, task } = params;
  const key = String(task.agentKey) as AgentKey;
  const state = await getCentralState(isDemo);
  const autonomy = normalizeAutonomy(state.settings?.autonomy);
  const agent = state.agents.find((a) => a.agentKey === key);

  if (agent?.paused === true || !agentAutonomyOn(autonomy, key)) {
    const reason = agent?.paused === true
      ? `${agent.name} está pausado; a tarefa aguarda a retomada.`
      : `Autonomia de ${agentDefinition(key)?.defaultName || key} desligada nas Configurações da Central.`;
    await updateCentral('tasks', task.id, isDemo, { status: 'bloqueada', payload: { result: reason, blockedReason: reason } });
    return { status: 'bloqueada', summary: reason };
  }

  await updateCentral('tasks', task.id, isDemo, { status: 'executando', payload: { startedAt: new Date().toISOString(), blockedReason: '' } });
  try {
    if (key === 'arthur') {
      const { summary, results } = await runResearchTask(params);
      await updateCentral('tasks', task.id, isDemo, { status: 'concluida',
        payload: { result: summary, results, finishedAt: new Date().toISOString() } });
      return { status: 'concluida', summary };
    }
    // Demais agentes: executa a etapa automática da empresa vinculada.
    const businessId = task.businessId;
    if (!businessId) {
      throw new Error('Vincule uma empresa à tarefa para o agente executar a etapa dela, ou delegue a pesquisa ao Arthur.');
    }
    const business = state.businesses.find((b) => b.id === businessId);
    if (!business) throw new Error('Empresa vinculada não encontrada.');
    const minisiteBudget = { remaining: autonomy.maxMinisitesPerRun };
    const piped = await pipelineQualified({
      isDemo, actorId: params.actorId, autonomy, business,
      place: null, need: 'sem site próprio', evidence: [], minisiteBudget,
    });
    const summary = `Etapa executada para ${business.name}: ${piped.approachReady ? 'abordagem pronta (Aurora); ' : ''}${piped.previewUrl ? `prévia ${piped.previewUrl}; ` : ''}proposta registrada (Monique). Publicação segue travada até aceite + versão aprovada + pagamento.`;
    await updateCentral('tasks', task.id, isDemo, { status: 'concluida',
      payload: { result: summary, finishedAt: new Date().toISOString() } });
    await setAgent(isDemo, key, { currentTask: '', lastResult: summary, nextStep: 'Disponível para nova tarefa' }, 'concluido');
    return { status: 'concluida', summary };
  } catch (error) {
    const reason = error instanceof Error ? error.message.slice(0, 400) : 'Erro ao executar a tarefa.';
    await updateCentral('tasks', task.id, isDemo, { status: 'bloqueada',
      payload: { result: reason, blockedReason: reason, finishedAt: new Date().toISOString() } });
    await setAgent(isDemo, key, { lastResult: reason, nextStep: 'Corrigir o motivo e clicar em Tentar de novo' }, 'bloqueado');
    await logCentralEvent({ isDemo, businessId: task.businessId, agentKey: key,
      action: 'Tarefa bloqueada', result: `${String(task.title)} — ${reason}` });
    return { status: 'bloqueada', summary: reason };
  }
}

// Processa pendentes (delegação, abertura da Central e agendador). Idempotente:
// tarefa concluída/bloqueada não reexecuta; lote limitado por custo.
export async function processPendingTasks(params: {
  isDemo: boolean; actorId: number | null; limit?: number; onlyTaskId?: number;
}): Promise<{ processed: number; summaries: string[] }> {
  const tasks = await listCentral('tasks', params.isDemo);
  const pending = tasks
    .filter((t) => t.status === 'pendente' && t.agentKey
      && ['arthur', 'aurora', 'monique', 'jocelia'].includes(String(t.agentKey))
      && (!params.onlyTaskId || t.id === params.onlyTaskId))
    .sort((a, b) => a.id - b.id)
    .slice(0, params.limit ?? 3);
  const summaries: string[] = [];
  for (const task of pending) {
    const r = await executeTask({ isDemo: params.isDemo, actorId: params.actorId, task });
    summaries.push(`${String(task.title)}: ${r.summary}`);
  }
  return { processed: pending.length, summaries };
}

// Vencimentos: Alice identifica e deixa a fila pronta (sem aviso externo).
export async function checkRenewals(isDemo: boolean): Promise<{ due: number }> {
  const state = await getCentralState(isDemo);
  const leadDays = Number(state.settings?.renewalLeadDays) || 7;
  const now = Date.now();
  let due = 0;
  for (const c of state.contracts) {
    if (c.status === 'cancelado' || !c.firstPaidAt || !c.nextDueAt) continue;
    const dueAt = new Date(String(c.nextDueAt)).getTime();
    if (dueAt - now > leadDays * 24 * 60 * 60 * 1000) continue;
    due += 1;
    const already = state.events.some((e) => e.businessId === c.businessId
      && e.action === 'Vencimento identificado pela Alice'
      && String(e.result || '').includes(String(c.nextDueAt).slice(0, 10)));
    if (!already) {
      await logCentralEvent({ isDemo, businessId: c.businessId, agentKey: 'alice', stage: 'renovacao',
        action: 'Vencimento identificado pela Alice',
        result: `${c.businessName}: ${c.planLabel} ${c.periodicity} vence em ${String(c.nextDueAt).slice(0, 10)}. Fila de Renovações pronta; acione "Preparar cobrança" para a Priscila. Sem lembrete externo.` });
    }
  }
  if (due) await setAgent(isDemo, 'alice', { lastResult: `${due} vencimento(s) na fila de renovações`, nextStep: 'Aguardando "Preparar cobrança"' }, 'executando');
  return { due };
}
