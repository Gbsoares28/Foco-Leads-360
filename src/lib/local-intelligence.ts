// LinkFoco Local Intelligence — motor puro e auditável (sem IA decidindo nota).
// Reaproveita google-health (saúde da ficha) e plans (catálogo/valores reais).
// Regra de ouro: dado indisponível = "nao_verificavel", nunca ausência inventada.
import { analyzeGoogleHealth, type GoogleHealthInput, type GoogleHealthItem } from './google-health.ts';
import { PLANS } from './plans.ts';

export const clamp100 = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
export const norm = (s?: string | null) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
export const digits = (s?: string | null) => String(s || '').replace(/\D/g, '');
export function domainOf(url?: string | null): string {
  const raw = String(url || '').trim();
  if (!raw || !raw.includes('.')) return '';
  try { return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.replace(/^www\./, '').toLowerCase(); }
  catch { return ''; }
}

/* ---------- Avaliações 5 estrelas (pedido imediato A) ---------- */
export interface ReviewLike { rating?: number; authorName?: string; relativeTime?: string; text?: string }
/** Padrão: só 5 estrelas. `onlyFiveStars === false` (ele habilitou) mostra as demais. */
export function filterReviewsByStars<T extends ReviewLike>(reviews: T[] | null | undefined, onlyFiveStars?: boolean): T[] {
  const list = Array.isArray(reviews) ? reviews : [];
  if (onlyFiveStars === false) return list;
  return list.filter((r) => Number(r.rating) >= 5);
}
export const onlyFiveStarsEnabled = (content?: Record<string, unknown> | null) => content?.onlyFiveStars !== false;

/* ---------- Discovery: filtros + dedupe ---------- */
export interface DiscoveryBusiness {
  id?: number; name: string; category?: string; city?: string; neighborhood?: string; state?: string;
  address?: string; phone?: string; whatsapp?: string; website?: string; instagram?: string;
  googlePlaceId?: string | null; rating?: number | null; userRatingCount?: number | null;
  opportunityScore?: number | null; services?: string[];
}
export interface DiscoveryFilters {
  city?: string; neighborhood?: string; segment?: string; keyword?: string;
  minRating?: number; maxRating?: number; minReviews?: number; maxReviews?: number;
  hasWebsite?: boolean; hasInstagram?: boolean; hasContact?: boolean;
  minScore?: number; service?: string;
}
export function applyDiscoveryFilters<T extends DiscoveryBusiness>(list: T[], f: DiscoveryFilters): T[] {
  return list.filter((b) => {
    if (f.city && !norm(b.city).includes(norm(f.city))) return false;
    if (f.neighborhood && !norm(b.neighborhood).includes(norm(f.neighborhood))) return false;
    if (f.segment && !norm(b.category).includes(norm(f.segment))) return false;
    if (f.keyword && !norm(`${b.name} ${b.category} ${b.address}`).includes(norm(f.keyword))) return false;
    if (f.minRating != null && (b.rating == null || b.rating < f.minRating)) return false;
    if (f.maxRating != null && (b.rating == null || b.rating > f.maxRating)) return false;
    if (f.minReviews != null && (b.userRatingCount ?? 0) < f.minReviews) return false;
    if (f.maxReviews != null && (b.userRatingCount ?? 0) > f.maxReviews) return false;
    if (f.hasWebsite != null && Boolean(b.website?.trim()) !== f.hasWebsite) return false;
    if (f.hasInstagram != null && Boolean(b.instagram?.trim()) !== f.hasInstagram) return false;
    if (f.hasContact != null && Boolean(digits(b.whatsapp || b.phone)) !== f.hasContact) return false;
    if (f.minScore != null && (b.opportunityScore ?? -1) < f.minScore) return false;
    if (f.service && !(b.services || []).some((s) => norm(s).includes(norm(f.service)))) return false;
    return true;
  });
}
/** Chaves de dedupe em ordem de força; filial legítima = mesmo nome, endereço/telefone diferentes. */
export function dedupeKeys(b: DiscoveryBusiness): string[] {
  const keys: string[] = [];
  if (b.googlePlaceId) keys.push(`place:${b.googlePlaceId}`);
  const phone = digits(b.whatsapp || b.phone); if (phone.length >= 10) keys.push(`phone:${phone}`);
  const dom = domainOf(b.website); if (dom && !/instagram|facebook|wa\.me|linktr/.test(dom)) keys.push(`domain:${dom}`);
  if (b.name && b.address) keys.push(`nameaddr:${norm(b.name)}|${norm(b.address)}`);
  return keys;
}
export function findDuplicate<T extends DiscoveryBusiness>(candidate: DiscoveryBusiness, existing: T[]): { match: T; key: string } | null {
  const mine = new Set(dedupeKeys(candidate));
  for (const e of existing) for (const k of dedupeKeys(e)) if (mine.has(k)) return { match: e, key: k };
  return null;
}

/* ---------- Audit: saúde com pesos editáveis + problemas classificados ---------- */
export interface HealthWeights { informacoes: number; categoriasServicos: number; avaliacoes: number; fotos: number; publicacoes: number; consistencia: number; presencaDigital: number; geografica: number }
export const DEFAULT_HEALTH_WEIGHTS: HealthWeights = { informacoes: 15, categoriasServicos: 15, avaliacoes: 20, fotos: 10, publicacoes: 10, consistencia: 10, presencaDigital: 10, geografica: 10 };
export type ProblemPriority = 'critico' | 'alta' | 'media' | 'baixa' | 'oportunidade' | 'conforme' | 'nao_aplicavel' | 'nao_verificavel';
export interface AuditProblem {
  id: string; label: string; priority: ProblemPriority; evidence: string; source: string;
  impact: string; seoImpact: string; recommendation: string; service: string;
  complexity: 'baixa' | 'media' | 'alta'; confidence: number; // 0-100
}
const priorityOf = (s: GoogleHealthItem['status']): ProblemPriority =>
  s === 'critico' ? 'critico' : s === 'atencao' ? 'alta' : s === 'ok' ? 'conforme' : 'nao_verificavel';

export interface SiteAuditInput { url?: string; reachable?: boolean; https?: boolean; title?: string; metaDescription?: string; h1Count?: number; hasSchemaLocalBusiness?: boolean; hasWhatsappCta?: boolean; hasViewport?: boolean; brokenLinks?: number }
export function auditWebsite(site: SiteAuditInput): AuditProblem[] {
  const p: AuditProblem[] = [];
  const add = (x: AuditProblem) => p.push(x);
  if (!site.url) {
    add({ id: 'site-ausente', label: 'Sem site próprio', priority: 'critico', evidence: 'Nenhum site informado na ficha/cadastro.', source: 'Google Places + cadastro', impact: 'Cliente que pesquisa não encontra página própria para converter.', seoImpact: 'Sem página para ranquear nas buscas locais.', recommendation: 'Criar minisite LinkFoco com WhatsApp, horários, rota e avaliações.', service: 'Minisite LinkFoco', complexity: 'baixa', confidence: 90 });
    return p;
  }
  if (site.reachable === false) add({ id: 'site-fora', label: 'Site inacessível', priority: 'critico', evidence: `Não foi possível carregar ${site.url} na verificação do servidor.`, source: 'Verificação HTTP do servidor', impact: 'Visita perdida e impressão de empresa fechada.', seoImpact: 'Página fora do ar perde posições.', recommendation: 'Restaurar o site ou publicar minisite LinkFoco como página oficial.', service: 'Minisite LinkFoco', complexity: 'media', confidence: 85 });
  if (site.https === false) add({ id: 'site-https', label: 'Sem HTTPS', priority: 'alta', evidence: 'URL sem certificado HTTPS.', source: 'Verificação HTTP do servidor', impact: 'Navegador marca como não seguro.', seoImpact: 'HTTPS é sinal de qualidade para o Google.', recommendation: 'Ativar certificado ou migrar para página segura.', service: 'SEO técnico', complexity: 'media', confidence: 95 });
  if (site.reachable && !site.title) add({ id: 'site-title', label: 'Sem título SEO', priority: 'media', evidence: 'Página sem <title> detectável.', source: 'HTML público do site', impact: 'Resultado de busca sem chamada clara.', seoImpact: 'Título é um dos principais sinais de relevância.', recommendation: 'Título com serviço + bairro/cidade.', service: 'SEO técnico', complexity: 'baixa', confidence: 90 });
  if (site.reachable && !site.metaDescription) add({ id: 'site-meta', label: 'Sem meta description', priority: 'media', evidence: 'Página sem meta description detectável.', source: 'HTML público do site', impact: 'Resumo do Google gerado automaticamente, menos clique.', seoImpact: 'Influencia a taxa de clique no resultado.', recommendation: 'Descrição com serviço, região e chamada para WhatsApp.', service: 'SEO técnico', complexity: 'baixa', confidence: 90 });
  if (site.reachable && (site.h1Count ?? 0) === 0) add({ id: 'site-h1', label: 'Sem H1', priority: 'baixa', evidence: 'Nenhum título H1 detectável.', source: 'HTML público do site', impact: 'Leitura da página menos clara.', seoImpact: 'Hierarquia de títulos ajuda o Google a entender o tema.', recommendation: 'Um H1 com o serviço principal e a região.', service: 'SEO técnico', complexity: 'baixa', confidence: 85 });
  if (site.reachable && !site.hasSchemaLocalBusiness) add({ id: 'site-schema', label: 'Sem dados estruturados LocalBusiness', priority: 'media', evidence: 'Schema LocalBusiness não detectado no HTML.', source: 'HTML público do site', impact: 'Google entende menos os dados da empresa.', seoImpact: 'Dados estruturados reforçam presença local.', recommendation: 'Adicionar schema com nome, endereço, telefone e horários.', service: 'SEO local', complexity: 'media', confidence: 85 });
  if (site.reachable && !site.hasWhatsappCta) add({ id: 'site-cta', label: 'Sem botão de WhatsApp', priority: 'alta', evidence: 'Nenhum link wa.me/WhatsApp detectado na página.', source: 'HTML público do site', impact: 'Visitante interessado não chama na hora.', seoImpact: 'Conversão é o objetivo da visita local.', recommendation: 'Botão fixo de WhatsApp com mensagem pronta.', service: 'Otimização de canais comerciais', complexity: 'baixa', confidence: 85 });
  if (site.reachable && !site.hasViewport) add({ id: 'site-mobile', label: 'Sem viewport mobile', priority: 'alta', evidence: 'Meta viewport não detectada.', source: 'HTML público do site', impact: 'Página pode abrir quebrada no celular.', seoImpact: 'Experiência mobile influencia o ranking local.', recommendation: 'Layout responsivo pensado para celular.', service: 'Desenvolvimento de site', complexity: 'media', confidence: 85 });
  if (!p.length) add({ id: 'site-ok', label: 'Site com base técnica presente', priority: 'conforme', evidence: 'HTTPS, título, descrição e CTA detectados.', source: 'HTML público do site', impact: 'Base pronta para converter.', seoImpact: 'Sinais básicos presentes.', recommendation: 'Manter atualizado e medir cliques.', service: 'SEO local', complexity: 'baixa', confidence: 80 });
  return p;
}

export interface SocialAuditInput { instagram?: string; bio?: string; bioLink?: string; followers?: number | null; postsCount?: number | null; lastPostDaysAgo?: number | null }
export function auditSocial(s: SocialAuditInput): { problems: AuditProblem[]; activityIndex: number | null; estimated: boolean } {
  const p: AuditProblem[] = [];
  if (!s.instagram) {
    p.push({ id: 'ig-ausente', label: 'Instagram não identificado', priority: 'nao_verificavel', evidence: 'Nenhum @ confirmado no cadastro/ficha.', source: 'Cadastro + Google Places', impact: 'Sem prova social fácil para o cliente conferir.', seoImpact: 'Perfil social reforça a marca nas buscas.', recommendation: 'Confirmar o @ oficial e vincular ao minisite.', service: 'Gestão de redes sociais', complexity: 'baixa', confidence: 60 });
    return { problems: p, activityIndex: null, estimated: true };
  }
  const link = String(s.bioLink || '');
  if (!link) p.push({ id: 'ig-sem-link', label: 'Bio sem link', priority: 'alta', evidence: 'Link da bio não identificado nos dados importados.', source: 'Dados importados do Instagram (estimativa)', impact: 'Quem visita o perfil não tem para onde clicar.', seoImpact: 'Link próprio concentra cliques e pedidos.', recommendation: 'Colocar o minisite LinkFoco no link da bio.', service: 'Minisite LinkFoco', complexity: 'baixa', confidence: 70 });
  else if (/wa\.me|api\.whatsapp/.test(link)) p.push({ id: 'ig-so-whatsapp', label: 'Bio só com WhatsApp', priority: 'media', evidence: 'Link da bio aponta direto para o WhatsApp.', source: 'Dados importados do Instagram (estimativa)', impact: 'Sem página com serviços, horários e avaliações antes da conversa.', seoImpact: 'Minisite aparece no Google; link de WhatsApp, não.', recommendation: 'Trocar por minisite com WhatsApp dentro dele.', service: 'Minisite LinkFoco', complexity: 'baixa', confidence: 80 });
  let activityIndex: number | null = null;
  if (s.lastPostDaysAgo != null) {
    activityIndex = clamp100(100 - Math.min(90, s.lastPostDaysAgo * 2));
    if (s.lastPostDaysAgo > 30) p.push({ id: 'ig-inativo', label: 'Instagram parado', priority: 'alta', evidence: `Última publicação há cerca de ${s.lastPostDaysAgo} dias (estimativa dos dados importados).`, source: 'Dados importados do Instagram (estimativa)', impact: 'Perfil parado passa impressão de empresa fechada.', seoImpact: 'Atividade social reforça confiança local.', recommendation: 'Calendário de conteúdo com serviços e provas sociais.', service: 'Gestão de redes sociais', complexity: 'media', confidence: 65 });
  }
  if (!p.length) p.push({ id: 'ig-ok', label: 'Presença social ativa', priority: 'conforme', evidence: 'Perfil identificado com link e atividade recente (estimativa).', source: 'Dados importados do Instagram (estimativa)', impact: 'Prova social trabalhando a favor.', seoImpact: 'Marca consistente entre Google e Instagram.', recommendation: 'Manter ritmo e direcionar para o minisite.', service: 'Gestão de redes sociais', complexity: 'baixa', confidence: 65 });
  return { problems: p, activityIndex, estimated: true };
}

export interface FullAuditInput extends GoogleHealthInput {
  websiteAudit?: SiteAuditInput; social?: SocialAuditInput; weights?: Partial<HealthWeights>;
  hasInstagram?: boolean; hasWhatsapp?: boolean;
}
export function runFullAudit(input: FullAuditInput) {
  const health = analyzeGoogleHealth(input);
  const w: HealthWeights = { ...DEFAULT_HEALTH_WEIGHTS, ...(input.weights || {}) };
  const totalW = Object.values(w).reduce((a, b) => a + b, 0) || 100;
  const siteProblems = auditWebsite(input.websiteAudit || { url: input.website });
  const social = auditSocial(input.social || { instagram: input.hasInstagram ? '@confirmado' : '' });
  const problems: AuditProblem[] = [
    ...health.items.map((i) => ({
      id: i.id, label: i.label, priority: priorityOf(i.status), evidence: i.evidence,
      source: 'Google Places API (ficha pública)', impact: i.impact, seoImpact: i.impact,
      recommendation: i.recommendation, service: serviceForProblem(i.id),
      complexity: 'baixa' as const, confidence: i.status === 'nao_verificavel' ? 40 : 90,
    })),
    ...siteProblems, ...social.problems,
  ];
  // Saúde ponderada: ficha (google-health) + site + social, pesos editáveis.
  const siteScore = siteProblems.some((x) => x.priority === 'critico') ? 20
    : clamp100(100 - siteProblems.filter((x) => x.priority !== 'conforme').length * 18);
  const socialScore = social.activityIndex ?? (input.hasInstagram ? 60 : 30);
  const healthScore = clamp100(
    (health.score * (w.informacoes + w.categoriasServicos + w.avaliacoes + w.fotos + w.publicacoes + w.consistencia + w.geografica)
      + siteScore * w.presencaDigital * 0.6 + socialScore * w.presencaDigital * 0.4) / totalW
  );
  const verifiable = problems.filter((x) => x.priority !== 'nao_verificavel').length;
  const confidence = problems.length ? clamp100((verifiable / problems.length) * 100) : 0;
  return { healthScore, fichaScore: health.score, siteScore, socialScore, confidence, problems, weights: w, grade: health.gradeLabel };
}
export function serviceForProblem(id: string): string {
  if (/site|https|title|meta|h1/.test(id)) return 'Minisite LinkFoco / SEO técnico';
  if (/schema|geo|mapa|categoria/.test(id)) return 'SEO local';
  if (/nota|avaliac|review/.test(id)) return 'Gestão de reputação';
  if (/ig|instagram|social|foto|publicac/.test(id)) return 'Gestão de redes sociais';
  if (/telefone|whatsapp|contato/.test(id)) return 'Otimização de canais comerciais';
  return 'Otimização de perfil (Google Meu Negócio)';
}

/* ---------- Score de oportunidade explicável ---------- */
export interface ScoreWeights { seoLocal: number; site: number; concorrentes: number; compatibilidade: number; avaliacoes: number; social: number; informacoes: number; contato: number }
export const DEFAULT_SCORE_WEIGHTS: ScoreWeights = { seoLocal: 20, site: 15, concorrentes: 15, compatibilidade: 15, avaliacoes: 10, social: 10, informacoes: 10, contato: 5 };
export interface ScoreCriterion { id: keyof ScoreWeights; label: string; weight: number; earned: number; evidence: string }
export interface OpportunityInput {
  healthScore: number; siteScore: number; socialScore: number;
  rating?: number | null; userRatingCount?: number | null; competitorReviews?: number | null;
  hasWebsite?: boolean; hasInstagram?: boolean; hasContact?: boolean; hasWhatsapp?: boolean;
  infoCompleteness?: number; // 0-100
  weights?: Partial<ScoreWeights>;
}
export function opportunityScore(input: OpportunityInput) {
  const w: ScoreWeights = { ...DEFAULT_SCORE_WEIGHTS, ...(input.weights || {}) };
  const total = Object.values(w).reduce((a, b) => a + b, 0) || 100;
  const gap = input.competitorReviews && input.userRatingCount != null
    ? clamp100(((input.competitorReviews - input.userRatingCount) / Math.max(1, input.competitorReviews)) * 100) : 40;
  const criteria: ScoreCriterion[] = [
    { id: 'seoLocal', label: 'Deficiência de SEO local', weight: w.seoLocal, earned: clamp100(100 - input.healthScore), evidence: `Saúde digital ${input.healthScore}/100` },
    { id: 'site', label: 'Problemas no site', weight: w.site, earned: input.hasWebsite ? clamp100(100 - input.siteScore) : 100, evidence: input.hasWebsite ? `Nota do site ${input.siteScore}/100` : 'Sem site próprio' },
    { id: 'concorrentes', label: 'Desvantagem perante concorrentes', weight: w.concorrentes, earned: gap, evidence: input.competitorReviews ? `Líder local com ${input.competitorReviews} avaliações` : 'Sem líder local medido (valor neutro)' },
    { id: 'compatibilidade', label: 'Compatibilidade com serviços LinkFoco', weight: w.compatibilidade, earned: !input.hasWebsite ? 100 : input.siteScore < 60 ? 80 : 45, evidence: !input.hasWebsite ? 'Precisa de página própria' : 'Site existe; otimização possível' },
    { id: 'avaliacoes', label: 'Gestão de avaliações', weight: w.avaliacoes, earned: input.rating == null ? 90 : input.rating < 4.3 ? 80 : (input.userRatingCount ?? 0) < 30 ? 65 : 30, evidence: input.rating == null ? 'Sem nota no Google' : `${input.rating}★ · ${input.userRatingCount ?? 0} avaliações` },
    { id: 'social', label: 'Redes sociais', weight: w.social, earned: input.hasInstagram ? clamp100(100 - input.socialScore) : 85, evidence: input.hasInstagram ? `Atividade social ${input.socialScore}/100 (estimativa)` : 'Instagram não identificado' },
    { id: 'informacoes', label: 'Informações incompletas', weight: w.informacoes, earned: clamp100(100 - (input.infoCompleteness ?? 60)), evidence: `Completude ${input.infoCompleteness ?? 60}/100` },
    { id: 'contato', label: 'Contato comercial disponível', weight: w.contato, earned: input.hasWhatsapp ? 100 : input.hasContact ? 70 : 10, evidence: input.hasWhatsapp ? 'WhatsApp público' : input.hasContact ? 'Telefone público' : 'Sem contato público' },
  ];
  const score = clamp100(criteria.reduce((sum, c) => sum + (c.earned * c.weight) / total, 0));
  const label = score >= 90 ? 'Oportunidade prioritária' : score >= 80 ? 'Oportunidade muito alta' : score >= 70 ? 'Oportunidade alta'
    : score >= 60 ? 'Oportunidade moderada' : score >= 40 ? 'Oportunidade baixa' : 'Baixa compatibilidade comercial';
  return {
    score, label, criteria, weights: w,
    notes: {
      saude: input.healthScore, oportunidade: score,
      compatibilidade: criteria[3].earned, contactabilidade: criteria[7].earned,
      competitivo: clamp100(100 - gap),
    },
    disclaimer: 'Nota de oportunidade não é probabilidade de contratação.',
  };
}

/* ---------- Serviços recomendados (catálogo real: planos LinkFoco) ---------- */
export function recommendServices(problems: AuditProblem[]) {
  const seen = new Map<string, { service: string; problem: string; evidence: string; priority: ProblemPriority; plan: string; priceLabel: string }>();
  for (const p of problems) {
    if (p.priority === 'conforme' || p.priority === 'nao_verificavel' || p.priority === 'nao_aplicavel') continue;
    if (seen.has(p.service)) continue;
    const plan = /minisite|site/i.test(p.service) ? PLANS[1] : PLANS[0];
    seen.set(p.service, { service: p.service, problem: p.label, evidence: p.evidence, priority: p.priority, plan: plan.label, priceLabel: `${plan.priceLabel}/mês` });
  }
  return [...seen.values()];
}

/* ---------- GeoGrid (estimativa rotulada) ---------- */
export interface GeoPoint { row: number; col: number; lat: number; lng: number; position: number | null; competitors: string[] }
export function buildGeoGrid(center: { lat: number; lng: number }, size: 3 | 5 | 7 | 9 | 11, radiusKm: number) {
  const stepKm = size > 1 ? (radiusKm * 2) / (size - 1) : 0;
  const latStep = stepKm / 111; const lngStep = stepKm / (111 * Math.cos((center.lat * Math.PI) / 180) || 1);
  const points: Array<{ row: number; col: number; lat: number; lng: number }> = [];
  const half = (size - 1) / 2;
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++)
    points.push({ row: r, col: c, lat: center.lat + (half - r) * latStep, lng: center.lng + (c - half) * lngStep });
  return points;
}
export function geoIndicators(points: GeoPoint[], depth = 20) {
  const found = points.filter((p) => p.position != null).map((p) => p.position as number);
  const total = points.length || 1;
  const avg = found.length ? found.reduce((a, b) => a + b, 0) / found.length : null;
  const sorted = [...found].sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
  const pct = (n: number) => Math.round((n / total) * 100);
  // ATRP: não encontrado conta como depth+1. SoLV: pontos no Top 3 / total.
  const atrp = points.reduce((s, p) => s + (p.position ?? depth + 1), 0) / total;
  return {
    average: avg != null ? Math.round(avg * 10) / 10 : null, median,
    best: found.length ? Math.min(...found) : null, worst: found.length ? Math.max(...found) : null,
    top3: pct(found.filter((x) => x <= 3).length), top10: pct(found.filter((x) => x <= 10).length),
    top20: pct(found.filter((x) => x <= 20).length), absent: pct(total - found.length),
    coverage: pct(found.length), arp: avg != null ? Math.round(avg * 10) / 10 : null,
    atrp: Math.round(atrp * 10) / 10, solv: pct(found.filter((x) => x <= 3).length),
    visibilityIndex: clamp100(100 - ((atrp - 1) / depth) * 100),
    formulas: 'ARP = média das posições encontradas. ATRP = média contando não encontrado como profundidade+1. SoLV = % de pontos no Top 3. Cobertura = % de pontos onde a empresa apareceu.',
    estimate: true as const,
    disclaimer: 'Estimativa pela ordem de retorno da Google Places API em cada ponto, não é a posição real do Google Maps.',
  };
}
export const geoColor = (pos: number | null) => pos == null ? '#dc2626' : pos === 1 ? '#166534' : pos <= 3 ? '#22c55e' : pos <= 10 ? '#eab308' : pos <= 20 ? '#f97316' : '#dc2626';

/* ---------- Spy / SWOT ---------- */
export interface CompetitorRow { name: string; rating: number | null; reviews: number | null; hasWebsite: boolean; hasInstagram: boolean; hasContact: boolean }
export function buildSwot(me: CompetitorRow, competitors: CompetitorRow[]) {
  const avgReviews = competitors.length ? competitors.reduce((s, c) => s + (c.reviews ?? 0), 0) / competitors.length : 0;
  const strengths: string[] = []; const weaknesses: string[] = []; const opportunities: string[] = []; const threats: string[] = [];
  if ((me.rating ?? 0) >= 4.5) strengths.push(`Nota ${me.rating}★ acima da média local`);
  if ((me.reviews ?? 0) >= avgReviews && avgReviews > 0) strengths.push('Volume de avaliações competitivo');
  if (me.hasWebsite) strengths.push('Site próprio presente');
  if (!me.hasWebsite) weaknesses.push('Sem site próprio para converter buscas');
  if ((me.reviews ?? 0) < avgReviews) weaknesses.push(`Menos avaliações que a média dos concorrentes (${Math.round(avgReviews)})`);
  if (!me.hasInstagram) weaknesses.push('Instagram não identificado');
  if (!me.hasContact) weaknesses.push('Contato comercial pouco visível');
  if (competitors.some((c) => !c.hasWebsite)) opportunities.push('Concorrentes sem site: espaço para aparecer primeiro com página própria');
  if (competitors.some((c) => (c.rating ?? 5) < 4.3)) opportunities.push('Concorrentes com nota baixa: reputação pode virar diferencial');
  opportunities.push('Minisite + ficha otimizada para capturar buscas do bairro');
  const leader = [...competitors].sort((a, b) => (b.reviews ?? 0) - (a.reviews ?? 0))[0];
  if (leader && (leader.reviews ?? 0) > (me.reviews ?? 0) * 2) threats.push(`${leader.name} concentra avaliações na região`);
  if (competitors.filter((c) => c.hasWebsite).length >= 3) threats.push('Vários concorrentes já têm site próprio');
  return { strengths, weaknesses, opportunities, threats, note: 'SWOT fundamentada nos dados coletados; correlação não é causa comprovada de posicionamento.' };
}

/* ---------- Reputation / Content / Protect ---------- */
export function reviewReplySuggestion(review: ReviewLike & { authorName?: string }, businessName: string): string {
  const first = String(review.authorName || '').split(' ')[0];
  if (Number(review.rating) >= 4)
    return `${first ? `${first}, ` : ''}muito obrigado pela avaliação! Ficamos felizes com a sua experiência na ${businessName}. Volte sempre, vai ser um prazer atender você de novo.`;
  return `${first ? `${first}, ` : ''}obrigado por contar sua experiência. Sentimos muito pelo ocorrido e queremos resolver. Chama a gente no WhatsApp para entendermos o caso e corrigirmos. Equipe ${businessName}`;
}
export function contentIdeas(businessName: string, category: string, city: string): Array<{ title: string; body: string; channel: string }> {
  const seg = category || 'negócio local'; const place = city ? ` em ${city}` : '';
  return [
    { title: `Conheça a ${businessName}`, body: `Você já conhece a ${businessName}${place}? Atendimento próximo, qualidade e facilidade para falar com a gente pelo WhatsApp. Toque no link e confira horários, rota e avaliações.`, channel: 'google' },
    { title: 'Dúvida frequente', body: `Uma dúvida comum de quem procura ${seg}${place}: como funciona o atendimento? Chama no WhatsApp que explicamos tudo, sem compromisso.`, channel: 'instagram' },
    { title: 'Peça pelo WhatsApp', body: `Precisa de ${seg}${place} hoje? Fale com a ${businessName} pelo WhatsApp e confirme horário e disponibilidade em minutos.`, channel: 'google' },
    { title: 'Avaliação de cliente', body: `Quem conhece, recomenda. Confira as avaliações da ${businessName} e venha conhecer nosso atendimento${place}.`, channel: 'instagram' },
  ];
}
export interface SnapshotDiff { field: string; before: string; after: string }
export function diffSnapshot(before: Record<string, unknown>, after: Record<string, unknown>): SnapshotDiff[] {
  const fields = ['name', 'category', 'address', 'phone', 'whatsapp', 'website', 'instagram', 'rating', 'userRatingCount'];
  return fields.filter((f) => String(before[f] ?? '') !== String(after[f] ?? ''))
    .map((f) => ({ field: f, before: String(before[f] ?? '—'), after: String(after[f] ?? '—') }));
}

/* ---------- Reports / Propostas / Abordagem ---------- */
export interface ReportInput {
  businessName: string; category?: string; city?: string; healthScore: number; opportunity: number;
  confidence: number; problems: AuditProblem[]; services: ReturnType<typeof recommendServices>;
  competitors?: CompetitorRow[]; geoDisclaimer?: string;
}
export const PLAN_SALES = [
  { pixLabel: 'R$ 33,16/mês no Pix (5% OFF)', benefits: ['1 página comercial, até 10 blocos', 'Botões de WhatsApp, rota, horário e redes sociais', 'Avaliação no Google, Pix e Wi-Fi incluídos', 'QR Code estático pronto para impressão', 'Hospedagem, SSL e manutenção técnica incluídos', 'Assinatura discreta LinkFoco'] },
  { pixLabel: 'R$ 56,91/mês no Pix (5% OFF)', benefits: ['1 página comercial, até 20 blocos', 'Catálogo com até 10 produtos ou serviços, com pedido no WhatsApp', 'Formulário de contato e sem assinatura LinkFoco no rodapé', '2 QR Codes dinâmicos ativos incluídos', '1 solicitação simples de edição por mês pela equipe', 'Hospedagem, SSL e manutenção técnica incluídos'] },
  { pixLabel: 'R$ 94,91/mês no Pix (5% OFF)', benefits: ['1 página comercial, até 35 blocos', 'Catálogo com até 30 produtos ou serviços, com pedido no WhatsApp', 'Formulário de contato e sem assinatura LinkFoco no rodapé', '5 QR Codes dinâmicos ativos incluídos', '3 solicitações simples de edição por mês pela equipe', 'Hospedagem, SSL e manutenção técnica incluídos'] },
];
export function buildReportText(r: ReportInput): string {
  const lines = [
    `Oi, tudo bem? Aqui é o Gabriel Soares, de Rio de Janeiro 🙂`,
    '',
    `Preparei um diagnóstico rápido da ${r.businessName}${r.city ? `, aí em ${r.city}` : ''}. Hoje a saúde digital está em ${r.healthScore} de 100.`,
    '',
    'O que mais vale ajustar:',
    ...r.problems.filter((p) => p.priority !== 'conforme').map((p) => `${p.label}: ${p.evidence} Como resolvemos: ${p.recommendation}`),
    '',
    'O que eu recomendo pra vocês:',
    ...r.services.map((s) => `${s.service}, no plano ${s.plan} por ${s.priceLabel}. Resolve: ${s.problem}.`),
  ];
  if (r.competitors?.length) lines.push('', 'Olhando os concorrentes da região:', ...r.competitors.map((c) => `${c.name}: nota ${c.rating ?? 'sem nota'}, ${c.reviews ?? 0} avaliações, site ${c.hasWebsite ? 'sim' : 'não'}.`));
  lines.push('', 'Os planos da LinkFoco começam em R$ 34,90 por mês, com 5% de desconto no Pix ou até 12x no cartão. Hospedagem, SSL e manutenção técnica já estão incluídos.',
    '', 'Posso montar uma prévia sem compromisso pra você ver como ficaria?',
    '', 'Gabriel Soares, LinkFoco, um produto da Feed em Foco 360. WhatsApp (21) 96691-6592, @feedemfoco360.');
  return lines.join('\n');
}
export function buildProposals(r: ReportInput) {
  return PLANS.map((plan, i) => ({
    tier: ['Essencial', 'Intermediária', 'Completa'][i], planId: plan.id, planLabel: plan.label,
    priceLabel: `${plan.priceLabel}/mês`, pixLabel: PLAN_SALES[i].pixLabel,
    annualLabel: `R$ ${(plan.priceCents * 10 / 100).toFixed(2).replace('.', ',')}/ano no anual, que sai por 10 meses`,
    benefits: PLAN_SALES[i].benefits,
    text: [
      `Oi, tudo bem? Aqui é o Gabriel Soares, de Rio de Janeiro 🙂`,
      '',
      `Montei a proposta ${['Essencial', 'Intermediária', 'Completa'][i]} pra ${r.businessName}, no plano ${plan.label} por ${plan.priceLabel} por mês (${PLAN_SALES[i].pixLabel}, ou até 12x no cartão). No anual sai por 10 meses.`,
      `No diagnóstico, a saúde digital ficou em ${r.healthScore} de 100. Os pontos que mais pesam hoje: ${r.problems.filter((p) => ['critico', 'alta'].includes(p.priority)).slice(0, 3).map((p) => p.label.toLowerCase()).join(', ') || 'oportunidades de melhoria que identifiquei na análise'}.`,
      `Nesse plano entra: ${PLAN_SALES[i].benefits.join('; ')}.`,
      'Se fizer sentido pra você, eu já monto uma prévia sem compromisso pra você ver como ficaria antes de decidir.',
      '',
      'Gabriel Soares, LinkFoco. WhatsApp (21) 96691-6592.',
    ].join('\n'),
  }));
}
export function buildApproachText(r: ReportInput): string {
  const top = r.problems.find((p) => p.priority === 'critico') || r.problems.find((p) => p.priority === 'alta');
  const semSite = r.problems.some((p) => /site/i.test(p.label) && p.priority !== 'conforme');
  const lines = [
    'Oi, tudo bem? Aqui é o Gabriel Soares, de Rio de Janeiro 🙂',
    '',
    semSite
      ? `Vi o perfil da ${r.businessName} e notei que hoje quem procura vocês no Google ou no Instagram cai direto no WhatsApp ou fica sem uma página completa pra conhecer. Isso funciona pra quem já decidiu chamar, mas quem ainda está conhecendo não vê serviços, fotos, avaliações nem endereço antes de decidir, e muita gente desiste no caminho.`
      : `Dei uma olhada na presença digital da ${r.businessName}${top ? ` e vi um ponto que vale ajustar: ${top.label.toLowerCase()}. ${top.evidence}` : ' e preparei um diagnóstico rápido com o que dá pra melhorar'}.`,
    'Eu monto uma página simples e bonita pra colocar nesse link, reunindo tudo num lugar só, com botão direto pro seu WhatsApp. Os planos começam em R$ 34,90 por mês, com hospedagem, SSL e manutenção incluídos.',
    '',
    'Posso montar uma prévia sem compromisso pra você ver como ficaria?',
  ];
  return lines.join('\n');
}

/* Sem teto artificial de uso: análises e GeoGrid livres para o operador. */
