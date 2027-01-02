export type PlanId = 'essencial' | 'negocio' | 'pro';
export interface PlanFeatures {
  whatsappButtons: number; whatsappSectorNumbers: boolean;
  announcementBar: boolean; announcementAction: boolean;
  catalogBadges: 'none'|'preset'|'custom'; faqLimit: number;
  fixedAction: 'none'|'whatsapp'|'choice'; schedulingButtons: number;
  sharePreviewEditable: boolean; qrBranding: 'download'|'colors'|'colors-logo';
  catalogWhatsappOrder: boolean; contactForm: boolean; removeCredit: boolean;
  catalogLimit: number; qrDynamicLimit: number;
}
export interface PlanSalesCatalog {
  blocks: number; catalogProducts: number; contactForm: boolean;
  includedEditsPerMonth: number; extraEditCents: number;
  dynamicQrIncluded: number; dynamicQrAddonCents: number;
  /** Assinatura LinkFoco discreta no rodapé (Essencial tem; Negócio/Pro não). */
  footerSignature: boolean;
  salesBenefits: string[];
}
export interface PlanDefinition { id: PlanId; label: string; priceCents: number; priceLabel: string; features: PlanFeatures; benefits: string[]; sales: PlanSalesCatalog }
export const PLANS: PlanDefinition[] = [
 { id:'essencial', label:'Essencial', priceCents:3490, priceLabel:'R$ 34,90', features:{whatsappButtons:1,whatsappSectorNumbers:false,announcementBar:false,announcementAction:false,catalogBadges:'none',faqLimit:0,fixedAction:'none',schedulingButtons:0,sharePreviewEditable:false,qrBranding:'download',catalogWhatsappOrder:true,contactForm:true,removeCredit:false,catalogLimit:5,qrDynamicLimit:1}, benefits:['WhatsApp com 1 mensagem personalizada','Prévia com título e imagem do negócio','QR Code para baixar em PNG e SVG','Catálogo com pedido pelo WhatsApp','Formulário de contato'], sales:{blocks:10,catalogProducts:0,contactForm:false,includedEditsPerMonth:0,extraEditCents:2900,dynamicQrIncluded:0,dynamicQrAddonCents:990,footerSignature:true,salesBenefits:['1 página comercial, até 10 blocos','Botões de WhatsApp, rota, horário e redes sociais','Avaliação no Google, Pix e Wi-Fi incluídos','QR Code estático pronto para impressão','Hospedagem, SSL e manutenção técnica incluídos','Assinatura discreta LinkFoco no rodapé']} },
 { id:'negocio', label:'Negócio', priceCents:5990, priceLabel:'R$ 59,90', features:{whatsappButtons:3,whatsappSectorNumbers:false,announcementBar:true,announcementAction:false,catalogBadges:'preset',faqLimit:5,fixedAction:'whatsapp',schedulingButtons:1,sharePreviewEditable:true,qrBranding:'colors',catalogWhatsappOrder:true,contactForm:true,removeCredit:true,catalogLimit:10,qrDynamicLimit:2}, benefits:['Até 3 botões de WhatsApp com mensagens diferentes','Faixa de aviso editável no topo','Selos Novidade, Oferta e Mais pedido','Até 5 perguntas frequentes','Botão fixo de WhatsApp no celular','1 botão de agendamento','Prévia editável ao compartilhar','QR com cores da marca','Sem propaganda/crédito'], sales:{blocks:20,catalogProducts:10,contactForm:true,includedEditsPerMonth:1,extraEditCents:2900,dynamicQrIncluded:2,dynamicQrAddonCents:990,footerSignature:false,salesBenefits:['1 página comercial, até 20 blocos','Catálogo com até 10 produtos ou serviços, com pedido no WhatsApp','Formulário de contato e sem assinatura LinkFoco no rodapé','2 QR Codes dinâmicos ativos incluídos','1 solicitação simples de edição por mês pela equipe','Hospedagem, SSL e manutenção técnica incluídos']} },
 { id:'pro', label:'Pro', priceCents:9990, priceLabel:'R$ 99,90', features:{whatsappButtons:5,whatsappSectorNumbers:true,announcementBar:true,announcementAction:true,catalogBadges:'custom',faqLimit:15,fixedAction:'choice',schedulingButtons:3,sharePreviewEditable:true,qrBranding:'colors-logo',catalogWhatsappOrder:true,contactForm:true,removeCredit:true,catalogLimit:30,qrDynamicLimit:5}, benefits:['Até 5 botões de WhatsApp, com números por setor','Faixa de aviso com botão de ação','Selos com texto e cor personalizados','Até 15 perguntas frequentes','Botão fixo: WhatsApp, rota, catálogo ou agendamento','Até 3 botões de agendamento','Prévia editável ao compartilhar','QR com cores e logotipo','Sem propaganda/crédito'], sales:{blocks:35,catalogProducts:30,contactForm:true,includedEditsPerMonth:3,extraEditCents:2900,dynamicQrIncluded:5,dynamicQrAddonCents:990,footerSignature:false,salesBenefits:['1 página comercial, até 35 blocos','Catálogo com até 30 produtos ou serviços, com pedido no WhatsApp','Formulário de contato e sem assinatura LinkFoco no rodapé','5 QR Codes dinâmicos ativos incluídos','3 solicitações simples de edição por mês pela equipe','Hospedagem, SSL e manutenção técnica incluídos']} },
];
export function normalizePlanId(value: unknown): PlanId { return value==='negocio'||value==='pro' ? value : 'essencial'; }
export function planDefinition(value: unknown): PlanDefinition { return PLANS.find(p=>p.id===normalizePlanId(value))!; }
export function planFeatures(value: unknown): PlanFeatures { return planDefinition(value).features; }
export function clampToPlan<T>(items: T[]|undefined, limit: number): T[] { return Array.isArray(items) ? items.slice(0, Math.max(0,limit)) : []; }
export const PRESET_BADGES = ['Novidade','Oferta','Mais pedido'];
export function resolveBadge(plan: unknown, badge: unknown, customColor?: unknown) {
  const f=planFeatures(plan); if(f.catalogBadges==='none') return null;
  const text=String(badge||'').trim(); if(!text) return null;
  if(f.catalogBadges==='preset') return PRESET_BADGES.includes(text) ? {text,color:''} : null;
  return {text:text.slice(0,32), color:/^#[0-9a-fA-F]{6}$/.test(String(customColor||''))?String(customColor):''};
}
export interface TypographyRoleStyle { fontFamily?: string; sizeScale?: number; color?: string; weight?: number }
export const TYPOGRAPHY_ROLES = [
 ['heroTitle','Título principal (capa)'],['heroSubtitle','Subtítulo da capa'],['sectionTitle','Títulos das seções'],['sectionSubtitle','Subtítulos das seções'],['body','Textos e parágrafos'],['cardTitle','Títulos dos cartões/serviços'],['button','Botões'],['tileLabel','Palavra dos tiles'],['tileSublabel','Subtexto dos tiles'],['footer','Rodapé'],['credit','Crédito @feedemfoco360'],
] as const;
export type TypographyRole = typeof TYPOGRAPHY_ROLES[number][0];
export function safeTypographyStyle(v: TypographyRoleStyle|undefined): Required<TypographyRoleStyle> {
 return { fontFamily:String(v?.fontFamily||''), sizeScale:Math.min(2.5,Math.max(.5,Number(v?.sizeScale)||1)), color:/^#[0-9a-fA-F]{6}$/.test(String(v?.color||''))?String(v!.color):'', weight:Math.min(900,Math.max(300,Number(v?.weight)||0)) };
}
export function buildContactWhatsappMessage(input:{businessName?:string;service?:string;name?:string;phone?:string;message?:string;details?:Record<string,string>}) {
 const lines=[`Olá! Quero solicitar um orçamento${input.businessName?` com ${input.businessName}`:''}.`];
 if(input.service) lines.push(`Serviço: ${input.service}`);
 if(input.name) lines.push(`Nome: ${input.name}`);
 if(input.phone) lines.push(`Telefone para retorno: ${input.phone}`);
 for(const [k,v] of Object.entries(input.details||{})) if(v) lines.push(`${k}: ${v}`);
 if(input.message) lines.push(`Detalhes: ${input.message}`);
 return lines.join('\n');
}
export interface MetricEventInput { eventType?:string; target?:string; label?:string }
export function sanitizeMetricEvent(input:MetricEventInput) {
 const eventType=['click','view','form_submit','catalog_order'].includes(String(input.eventType))?String(input.eventType):'click';
 return {eventType,target:String(input.target||'site').slice(0,80),label:String(input.label||'').slice(0,160)};
}
export function summarizeMetrics(events:Array<{eventType:string;metadata?:Record<string,unknown>|null;createdAt?:string|Date}>, month?:string) {
 const filtered=month?events.filter(e=>String(e.createdAt||'').slice(0,7)===month):events;
 const byTarget:Record<string,{target:string;label:string;clicks:number}>={}; let views=0,clicks=0,forms=0,orders=0;
 for(const e of filtered){ if(e.eventType==='view'||e.eventType==='page_view')views++; if(e.eventType==='click')clicks++; if(e.eventType==='form_submit')forms++; if(e.eventType==='catalog_order')orders++;
  if(e.eventType==='click'||e.eventType==='catalog_order'||e.eventType==='form_submit'){const target=String(e.metadata?.target||'site');const label=String(e.metadata?.label||target);byTarget[target]??={target,label,clicks:0};byTarget[target].clicks++;}}
 return {views,clicks,forms,orders,total:filtered.length,byTarget:Object.values(byTarget).sort((a,b)=>b.clicks-a.clicks)};
}
export function metricsCsv(summary:ReturnType<typeof summarizeMetrics>, businessName:string, month:string) {
 const esc=(v:unknown)=>`"${String(v??'').replaceAll('"','""')}"`;
 return [['Empresa',businessName],['Mês',month],['Visualizações',summary.views],['Cliques',summary.clicks],['Formulários',summary.forms],['Pedidos pelo catálogo',summary.orders],[],['Botão/área','Cliques'],...summary.byTarget.map(r=>[r.label,r.clicks])].map(r=>r.map(esc).join(';')).join('\n');
}

// ---- Validação centralizada de limites ao gravar (servidor) ----
// O editor também limita, mas o servidor é a fonte da verdade: excedentes
// são cortados na gravação e reportados em `warnings` (nunca anunciamos
// recurso fora do plano no site publicado).
export interface PlanBlockLike { blockType: string; visible?: boolean; content: Record<string, unknown> }

export function enforcePlanLimits<T extends PlanBlockLike>(
  plan: unknown,
  theme: Record<string, unknown>,
  blocks: T[]
): { theme: Record<string, unknown>; blocks: T[]; warnings: string[] } {
  const f = planFeatures(plan);
  const warnings: string[] = [];
  const nextTheme = { ...theme };
  if (!f.announcementBar && nextTheme.announcement) {
    const ann = nextTheme.announcement as Record<string, unknown>;
    if (ann.text || ann.actionLabel || ann.actionUrl) warnings.push('Faixa de aviso é do plano Negócio/Pro e foi removida.');
    delete nextTheme.announcement;
  } else if (!f.announcementAction && nextTheme.announcement) {
    const ann = { ...(nextTheme.announcement as Record<string, unknown>) };
    if (ann.actionLabel || ann.actionUrl) warnings.push('Botão de ação do aviso é do plano Pro e foi removido.');
    delete ann.actionLabel; delete ann.actionUrl;
    nextTheme.announcement = ann;
  }
  if (f.fixedAction === 'none' && nextTheme.fixedAction) {
    warnings.push('Botão fixo no celular é do plano Negócio/Pro e foi removido.');
    delete nextTheme.fixedAction;
  } else if (f.fixedAction === 'whatsapp' && nextTheme.fixedAction) {
    const fa = nextTheme.fixedAction as Record<string, unknown>;
    if (fa.type && fa.type !== 'whatsapp') {
      warnings.push('No plano Negócio o botão fixo é o WhatsApp (escolha de ação é Pro).');
      nextTheme.fixedAction = { ...fa, type: 'whatsapp' };
    }
  }
  const clampList = (block: T, key: string, limit: number, label: string): T => {
    const list = Array.isArray(block.content?.[key]) ? (block.content[key] as unknown[]) : null;
    if (!list || list.length <= limit) return block;
    warnings.push(`${label}: limite do plano é ${limit}; excedentes removidos ao salvar.`);
    return { ...block, content: { ...block.content, [key]: list.slice(0, Math.max(0, limit)) } };
  };
  const nextBlocks = (blocks || []).map((block) => {
    switch (block.blockType) {
      case 'faq': return clampList(block, 'items', f.faqLimit, 'Perguntas frequentes');
      case 'catalogo': return clampList(block, 'items', f.catalogLimit, 'Catálogo/cardápio');
      case 'agendamento': return clampList(block, 'buttons', f.schedulingButtons, 'Botões de agendamento');
      case 'whatsapp_botoes': {
        const clamped = clampList(block, 'buttons', f.whatsappButtons, 'Botões de WhatsApp');
        if (!f.whatsappSectorNumbers && Array.isArray(clamped.content.buttons)) {
          const buttons = (clamped.content.buttons as Array<Record<string, unknown>>).map((b) => {
            if (!b.phone && !b.sector) return b;
            const { phone: _phone, sector: _sector, ...rest } = b;
            return rest;
          });
          if (JSON.stringify(buttons) !== JSON.stringify(clamped.content.buttons)) {
            warnings.push('Número por setor/profissional é do plano Pro e foi removido.');
          }
          return { ...clamped, content: { ...clamped.content, buttons } };
        }
        return clamped;
      }
      default: return block;
    }
  });
  return { theme: nextTheme, blocks: nextBlocks, warnings };
}

/** Mensagem única do catálogo com seleção múltipla e quantidades. */
export function buildCatalogOrderMessage(params: {
  businessName?: string;
  items: Array<{ name: string; price?: string; quantity: number }>;
}): string {
  const chosen = params.items.filter((i) => i.name.trim() && i.quantity > 0);
  const lines = [
    `Olá! Quero pedir${params.businessName ? ` na ${params.businessName}` : ''}:`,
    ...chosen.map((i) => `• ${i.quantity}x ${i.name.trim()}${i.price ? ` (${i.price})` : ''}`),
    'Pode confirmar disponibilidade e o total, por favor?',
  ];
  return lines.join('\n');
}

// ---- Catálogo oficial de vendas (fonte única, Sprint 1) ----
// Regras: anual = 10 meses; Pix = 5% de desconto, cumulativo com o anual;
// cartão em até 12x com juros da operadora (nunca "sem juros" e nunca
// parcela exata fora do checkout). Qualquer texto comercial, script ou
// resposta da IA lê preço daqui. Preço antigo não existe mais.
export const PLAN_CATALOG_VERSION = '2027-01-02-sprint1';
export const PIX_DISCOUNT_RATE = 0.05;
export const ANNUAL_MONTHS_CHARGED = 10;
export const CARD_MAX_INSTALLMENTS = 12;
export const OFFICIAL_PLANS_URL = 'https://agenciafeedemfoco360.vercel.app/#planos';

export type PlanPeriodicity = 'mensal' | 'anual';
export type PlanPaymentMethod = 'pix' | 'cartao';

export function formatBRLFromCents(cents: number): string {
  const value = Math.round(cents);
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const reais = Math.floor(abs / 100).toLocaleString('pt-BR');
  return `${sign}R$ ${reais},${String(abs % 100).padStart(2, '0')}`;
}

export interface PlanQuote {
  planId: PlanId; label: string; periodicity: PlanPeriodicity;
  monthlyCents: number; monthlyPixCents: number;
  annualCents: number; annualPixCents: number;
  /** Valor cobrado no período/método pedidos. */
  totalCents: number; totalLabel: string;
  cardNote: string;
}

export function planQuote(
  plan: unknown,
  periodicity: PlanPeriodicity = 'mensal',
  method: PlanPaymentMethod = 'cartao',
): PlanQuote {
  const def = planDefinition(plan);
  const monthlyCents = def.priceCents;
  const annualCents = monthlyCents * ANNUAL_MONTHS_CHARGED;
  const pix = (cents: number) => Math.round(cents * (1 - PIX_DISCOUNT_RATE));
  const base = periodicity === 'anual' ? annualCents : monthlyCents;
  const totalCents = method === 'pix' ? pix(base) : base;
  return {
    planId: def.id, label: def.label, periodicity,
    monthlyCents, monthlyPixCents: pix(monthlyCents),
    annualCents, annualPixCents: pix(annualCents),
    totalCents, totalLabel: formatBRLFromCents(totalCents),
    cardNote: `Cartão em até ${CARD_MAX_INSTALLMENTS}x com juros da operadora, calculados no checkout.`,
  };
}

export function planCatalogText(): string {
  return PLANS.map((p) => {
    const q = planQuote(p.id);
    return `${p.label}: ${formatBRLFromCents(q.monthlyCents)}/mês (${formatBRLFromCents(q.monthlyPixCents)} no Pix), ` +
      `anual ${formatBRLFromCents(q.annualCents)} (${formatBRLFromCents(q.annualPixCents)} no Pix), ` +
      `até ${p.sales.blocks} blocos, catálogo ${p.sales.catalogProducts > 0 ? `com até ${p.sales.catalogProducts} produtos` : 'não incluído'}, ` +
      `formulário ${p.sales.contactForm ? 'incluído' : 'não incluído'}, ` +
      `${p.sales.dynamicQrIncluded} QR dinâmico(s) incluído(s)${p.sales.dynamicQrIncluded === 0 ? ` (avulso ${formatBRLFromCents(p.sales.dynamicQrAddonCents)}/mês)` : ''}, ` +
      `${p.sales.includedEditsPerMonth} edição(ões) simples por mês incluída(s) (avulsa ${formatBRLFromCents(p.sales.extraEditCents)}), ` +
      `${p.sales.footerSignature ? 'com assinatura discreta LinkFoco no rodapé' : 'sem assinatura LinkFoco no rodapé'}.`;
  }).join('\n');
}

export interface PlanNeeds {
  blocks?: number;
  catalogProducts?: number;
  contactForm?: boolean;
  dynamicQr?: number;
  editsPerMonth?: number;
  /** Cliente não aceita a assinatura LinkFoco no rodapé. */
  wantsNoFooterSignature?: boolean;
}

export interface PlanCostBreakdown {
  planId: PlanId; label: string;
  baseMonthlyCents: number;
  extraEdits: number; extraEditsCents: number;
  extraDynamicQr: number; extraDynamicQrCents: number;
  totalMonthlyCents: number; totalMonthlyLabel: string;
  /** Limites duros que o plano não atende nem com avulso. */
  unmet: string[];
  meets: boolean;
}

/** Custo mensal real do plano para a necessidade, com avulsos somados. */
export function planMonthlyCost(plan: unknown, needs: PlanNeeds = {}): PlanCostBreakdown {
  const def = planDefinition(plan);
  const s = def.sales;
  const unmet: string[] = [];
  if ((needs.blocks || 0) > s.blocks) unmet.push(`blocos: precisa de ${needs.blocks}, plano permite ${s.blocks}`);
  if ((needs.catalogProducts || 0) > s.catalogProducts) {
    unmet.push(s.catalogProducts === 0
      ? 'catálogo: não incluído neste plano'
      : `catálogo: precisa de ${needs.catalogProducts} produtos, plano permite ${s.catalogProducts}`);
  }
  if (needs.contactForm && !s.contactForm) unmet.push('formulário de contato: não incluído neste plano');
  if (needs.wantsNoFooterSignature && s.footerSignature) unmet.push('assinatura LinkFoco no rodapé: este plano mantém a assinatura discreta');
  const extraEdits = Math.max(0, (needs.editsPerMonth || 0) - s.includedEditsPerMonth);
  const extraDynamicQr = Math.max(0, (needs.dynamicQr || 0) - s.dynamicQrIncluded);
  const extraEditsCents = extraEdits * s.extraEditCents;
  const extraDynamicQrCents = extraDynamicQr * s.dynamicQrAddonCents;
  const totalMonthlyCents = def.priceCents + extraEditsCents + extraDynamicQrCents;
  return {
    planId: def.id, label: def.label, baseMonthlyCents: def.priceCents,
    extraEdits, extraEditsCents, extraDynamicQr, extraDynamicQrCents,
    totalMonthlyCents, totalMonthlyLabel: formatBRLFromCents(totalMonthlyCents),
    unmet, meets: unmet.length === 0,
  };
}

export interface PlanRecommendation {
  planId: PlanId; label: string;
  cost: PlanCostBreakdown;
  alternatives: PlanCostBreakdown[];
  reasons: string[];
  /** Necessidade acima até do Pro: recomendação é o Pro com ressalva. */
  exceedsCatalog: boolean;
}

/** Plano mais econômico que atende, já somando avulsos de edição/QR. */
export function recommendPlan(needs: PlanNeeds = {}): PlanRecommendation {
  const alternatives = PLANS.map((p) => planMonthlyCost(p.id, needs));
  const meeting = alternatives.filter((a) => a.meets)
    .sort((a, b) => a.totalMonthlyCents - b.totalMonthlyCents);
  const chosen = meeting[0] || alternatives[alternatives.length - 1];
  const def = planDefinition(chosen.planId);
  const reasons: string[] = [];
  if (needs.blocks) reasons.push(`até ${def.sales.blocks} blocos cobrem os ${needs.blocks} pedidos`);
  if (needs.catalogProducts) reasons.push(`catálogo de até ${def.sales.catalogProducts} produtos cobre os ${needs.catalogProducts} pedidos`);
  if (needs.contactForm) reasons.push('formulário de contato incluído');
  if (needs.dynamicQr) reasons.push(`${def.sales.dynamicQrIncluded} QR dinâmico(s) incluído(s)${chosen.extraDynamicQr ? ` e ${chosen.extraDynamicQr} avulso(s)` : ''}`);
  if (needs.editsPerMonth) reasons.push(`${def.sales.includedEditsPerMonth} edição(ões) por mês incluída(s)${chosen.extraEdits ? ` e ${chosen.extraEdits} avulsa(s)` : ''}`);
  if (needs.wantsNoFooterSignature) reasons.push('sem assinatura LinkFoco no rodapé');
  if (!reasons.length) reasons.push('é o plano mais econômico para começar');
  const cheaperUnmet = alternatives.filter((a) => !a.meets && a.totalMonthlyCents < chosen.totalMonthlyCents);
  for (const alt of cheaperUnmet) {
    reasons.push(`${alt.label} sai mais barato, mas não atende: ${alt.unmet.join('; ')}`);
  }
  return {
    planId: chosen.planId, label: chosen.label, cost: chosen, alternatives,
    reasons, exceedsCatalog: meeting.length === 0,
  };
}

export interface UpgradeComparison {
  current: PlanCostBreakdown;
  recommended: PlanRecommendation;
  savingsCents: number;
  savingsLabel: string;
  worthUpgrading: boolean;
  explanation: string;
}

/**
 * Inteligência de upgrade: Essencial com 1 edição no mês sai
 * R$ 34,90 + R$ 29,00 = R$ 63,90, mais que o Negócio (R$ 59,90, economia
 * de R$ 4,00). Negócio precisando de 3 edições sai R$ 59,90 + 2 avulsas =
 * R$ 117,90, mais que o Pro (R$ 99,90, economia de R$ 18,00).
 */
export function upgradeComparison(currentPlan: unknown, needs: PlanNeeds = {}): UpgradeComparison {
  const current = planMonthlyCost(currentPlan, needs);
  const recommended = recommendPlan(needs);
  const savingsCents = current.totalMonthlyCents - recommended.cost.totalMonthlyCents;
  const worthUpgrading = recommended.planId !== current.planId
    && (!current.meets || savingsCents > 0);
  const explanation = worthUpgrading
    ? `No ${current.label} isso sai por ${current.totalMonthlyLabel}/mês${current.meets ? '' : ' e ainda não atende tudo'}. ` +
      `No ${recommended.label} sai por ${recommended.cost.totalMonthlyLabel}/mês` +
      `${savingsCents > 0 ? `, uma economia de ${formatBRLFromCents(savingsCents)}/mês` : ''}.`
    : `O ${current.label} já é a opção mais econômica para essa necessidade, por ${current.totalMonthlyLabel}/mês.`;
  return {
    current, recommended, savingsCents,
    savingsLabel: formatBRLFromCents(Math.max(0, savingsCents)),
    worthUpgrading, explanation,
  };
}

/** Todos os valores que um texto comercial pode citar sem inventar preço. */
export function allowedCatalogAmountsCents(): Set<number> {
  const allowed = new Set<number>();
  for (const plan of PLANS) {
    const q = planQuote(plan.id);
    [q.monthlyCents, q.monthlyPixCents, q.annualCents, q.annualPixCents,
      plan.sales.extraEditCents, plan.sales.dynamicQrAddonCents].forEach((v) => allowed.add(v));
    for (let edits = 0; edits <= 6; edits++) {
      for (let qr = 0; qr <= 6; qr++) {
        allowed.add(plan.priceCents + edits * plan.sales.extraEditCents + qr * plan.sales.dynamicQrAddonCents);
      }
    }
  }
  const totals = [...allowed];
  for (const a of totals) for (const b of totals) if (a > b) allowed.add(a - b);
  return allowed;
}
