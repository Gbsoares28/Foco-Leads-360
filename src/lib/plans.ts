export type PlanId = 'essencial' | 'negocio' | 'pro';
export interface PlanFeatures {
  whatsappButtons: number; whatsappSectorNumbers: boolean;
  announcementBar: boolean; announcementAction: boolean;
  catalogBadges: 'none'|'preset'|'custom'; faqLimit: number;
  fixedAction: 'none'|'whatsapp'|'choice'; schedulingButtons: number;
  sharePreviewEditable: boolean; qrBranding: 'download'|'colors'|'colors-logo';
  catalogWhatsappOrder: boolean; contactForm: boolean; removeCredit: boolean;
}
export interface PlanDefinition { id: PlanId; label: string; priceCents: number; priceLabel: string; features: PlanFeatures; benefits: string[] }
export const PLANS: PlanDefinition[] = [
 { id:'essencial', label:'Essencial', priceCents:3490, priceLabel:'R$ 34,90', features:{whatsappButtons:1,whatsappSectorNumbers:false,announcementBar:false,announcementAction:false,catalogBadges:'none',faqLimit:0,fixedAction:'none',schedulingButtons:0,sharePreviewEditable:false,qrBranding:'download',catalogWhatsappOrder:true,contactForm:true,removeCredit:false}, benefits:['WhatsApp com 1 mensagem personalizada','Prévia com título e imagem do negócio','QR Code para baixar em PNG e SVG','Catálogo com pedido pelo WhatsApp','Formulário de contato'] },
 { id:'negocio', label:'Negócio', priceCents:5990, priceLabel:'R$ 59,90', features:{whatsappButtons:3,whatsappSectorNumbers:false,announcementBar:true,announcementAction:false,catalogBadges:'preset',faqLimit:5,fixedAction:'whatsapp',schedulingButtons:1,sharePreviewEditable:true,qrBranding:'colors',catalogWhatsappOrder:true,contactForm:true,removeCredit:true}, benefits:['Até 3 botões de WhatsApp com mensagens diferentes','Faixa de aviso editável no topo','Selos Novidade, Oferta e Mais pedido','Até 5 perguntas frequentes','Botão fixo de WhatsApp no celular','1 botão de agendamento','Prévia editável ao compartilhar','QR com cores da marca','Sem propaganda/crédito'] },
 { id:'pro', label:'Pro', priceCents:9990, priceLabel:'R$ 99,90', features:{whatsappButtons:5,whatsappSectorNumbers:true,announcementBar:true,announcementAction:true,catalogBadges:'custom',faqLimit:15,fixedAction:'choice',schedulingButtons:3,sharePreviewEditable:true,qrBranding:'colors-logo',catalogWhatsappOrder:true,contactForm:true,removeCredit:true}, benefits:['Até 5 botões de WhatsApp, com números por setor','Faixa de aviso com botão de ação','Selos com texto e cor personalizados','Até 15 perguntas frequentes','Botão fixo: WhatsApp, rota, catálogo ou agendamento','Até 3 botões de agendamento','Prévia editável ao compartilhar','QR com cores e logotipo','Sem propaganda/crédito'] },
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
