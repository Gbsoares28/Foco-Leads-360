// Integrações da Central: InfinitePay, WhatsApp Cloud API e agenda própria.
// Funções puras (sem rede/banco) — testáveis e reutilizadas pelo servidor.

export function displayAgentName(agentKey: string, storedName?: string): string {
  const name = String(storedName || '').trim();
  if (agentKey === 'luis' && (!name || name === 'Luis')) return 'Luiz';
  return name || (agentKey === 'luis' ? 'Luiz' : agentKey);
}

// ---------- InfinitePay Checkout Integrado ----------
export const INFINITEPAY_LINKS_URL = 'https://api.checkout.infinitepay.io/links';
export const INFINITEPAY_CHECK_URL = 'https://api.checkout.infinitepay.io/payment_check';
export const PIX_DISCOUNT_PERCENT = 5;

export function normalizeInfinitepayHandle(raw: string): string {
  return String(raw || '').trim().replace(/^\$/, '').replace(/[^a-zA-Z0-9._-]/g, '');
}

export function pixExpectedCents(amountCents: number): number {
  return Math.round(amountCents * (1 - PIX_DISCOUNT_PERCENT / 100));
}

export function buildInfinitepayCheckoutPayload(params: {
  handle: string; orderNsu: string; description: string; amountCents: number;
  webhookUrl: string; redirectUrl: string;
  customer?: { name?: string; phone?: string; email?: string };
}): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    handle: params.handle,
    order_nsu: params.orderNsu,
    items: [{ description: params.description.slice(0, 120), price: params.amountCents, quantity: 1 }],
    webhook_url: params.webhookUrl,
    redirect_url: params.redirectUrl,
  };
  const customer: Record<string, string> = {};
  if (params.customer?.name) customer.name = params.customer.name.slice(0, 80);
  if (params.customer?.email) customer.email = params.customer.email.slice(0, 120);
  const phone = String(params.customer?.phone || '').replace(/\D/g, '');
  if (phone) customer.phone_number = phone.startsWith('55') ? `+${phone}` : `+55${phone}`;
  if (Object.keys(customer).length) payload.customer = customer;
  return payload;
}

export interface InfinitepayCheck {
  ok: boolean; paid: boolean; amount?: number; paidAmount?: number;
  captureMethod?: string; installments?: number; receiptUrl?: string;
}

export function parseInfinitepayCheck(data: Record<string, unknown>): InfinitepayCheck {
  const successOk = typeof data.success === 'boolean' ? data.success : true;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
  return {
    ok: successOk,
    paid: successOk && data.paid === true,
    amount: num(data.amount),
    paidAmount: num(data.paid_amount),
    captureMethod: typeof data.capture_method === 'string' ? data.capture_method : undefined,
    installments: num(data.installments),
    receiptUrl: typeof data.receipt_url === 'string' ? data.receipt_url : undefined,
  };
}

// Valor válido: cartão = preço cheio; Pix pode vir com 5% de desconto da
// conta. Qualquer outro valor é divergência e vai para revisão.
export function validateInfinitepayAmount(orderAmountCents: number, check: InfinitepayCheck):
  { valid: boolean; reason: string } {
  if (!check.ok) return { valid: false, reason: 'Consulta oficial à InfinitePay não confirmou o pagamento.' };
  if (!check.paid) return { valid: false, reason: 'Pagamento ainda não aprovado na InfinitePay.' };
  const paid = check.paidAmount ?? check.amount;
  if (typeof paid !== 'number') return { valid: false, reason: 'Resposta oficial sem valor; mantido para revisão.' };
  const isPix = /pix/i.test(check.captureMethod || '');
  const expected = isPix ? pixExpectedCents(orderAmountCents) : orderAmountCents;
  if (paid >= expected && paid <= orderAmountCents) return { valid: true, reason: '' };
  return {
    valid: false,
    reason: `Valor pago (${paid} centavos) diverge do pedido (${orderAmountCents} centavos${isPix ? `, Pix esperado ${expected}` : ''}); enviado para revisão.`,
  };
}

export function parseInfinitepayWebhook(body: Record<string, unknown>): {
  orderNsu: string; transactionNsu: string; slug: string; event: string;
} {
  const s = (v: unknown) => String(v ?? '').trim().slice(0, 160);
  return {
    orderNsu: s(body.order_nsu),
    transactionNsu: s(body.transaction_nsu),
    slug: s(body.invoice_slug ?? body.slug),
    event: s(body.event ?? body.status ?? body.type).toLowerCase(),
  };
}

// ---------- WhatsApp Business Platform (Cloud API) ----------
export interface WhatsAppInbound {
  wamid: string; from: string; type: string; text: string; timestamp: string;
  phoneNumberId: string; contactName: string;
}

export function parseWhatsAppWebhook(body: Record<string, unknown>): {
  messages: WhatsAppInbound[];
  statuses: Array<{ wamid: string; status: string; recipient: string }>;
} {
  const messages: WhatsAppInbound[] = [];
  const statuses: Array<{ wamid: string; status: string; recipient: string }> = [];
  const entries = Array.isArray(body.entry) ? body.entry : [];
  for (const entry of entries as Array<Record<string, unknown>>) {
    const changes = Array.isArray(entry.changes) ? entry.changes : [];
    for (const change of changes as Array<Record<string, unknown>>) {
      const value = (change.value || {}) as Record<string, unknown>;
      const metadata = (value.metadata || {}) as Record<string, unknown>;
      const contacts = (Array.isArray(value.contacts) ? value.contacts : []) as Array<Record<string, unknown>>;
      const nameByWaId = new Map(contacts.map((c) => [
        String(c.wa_id || ''),
        String(((c.profile || {}) as Record<string, unknown>).name || ''),
      ]));
      for (const raw of (Array.isArray(value.messages) ? value.messages : []) as Array<Record<string, unknown>>) {
        const type = String(raw.type || 'text');
        const textObj = (raw.text || {}) as Record<string, unknown>;
        const button = (raw.button || {}) as Record<string, unknown>;
        const interactive = (raw.interactive || {}) as Record<string, unknown>;
        const reply = ((interactive.button_reply || interactive.list_reply || {}) as Record<string, unknown>);
        messages.push({
          wamid: String(raw.id || ''),
          from: String(raw.from || '').replace(/\D/g, ''),
          type,
          text: String(textObj.body || button.text || reply.title || '').trim(),
          timestamp: String(raw.timestamp || ''),
          phoneNumberId: String(metadata.phone_number_id || ''),
          contactName: nameByWaId.get(String(raw.from || '')) || '',
        });
      }
      for (const raw of (Array.isArray(value.statuses) ? value.statuses : []) as Array<Record<string, unknown>>) {
        statuses.push({
          wamid: String(raw.id || ''),
          status: String(raw.status || ''),
          recipient: String(raw.recipient_id || '').replace(/\D/g, ''),
        });
      }
    }
  }
  return { messages, statuses };
}

const OPT_OUT = /^(parar|pare|sair|cancelar( (o )?envio| as mensagens)?|n[aã]o quero( mais)?( receber)?|remover|descadastrar|stop|unsubscribe)\b/i;
export function isOptOutMessage(text: string): boolean {
  return OPT_OUT.test(String(text || '').trim());
}

export type ConversationIntent =
  | 'optout' | 'preco' | 'previa' | 'agendar' | 'aceite' | 'pagamento' | 'humano' | 'geral';

export function detectIntent(text: string): ConversationIntent {
  const t = String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (isOptOutMessage(text)) return 'optout';
  if (/\b(humano|atendente|pessoa|falar com (o )?gabriel|responsavel)\b/.test(t)) return 'humano';
  if (/\b(aceito|fechado|quero contratar|vamos fechar|pode fechar|contratar)\b/.test(t)) return 'aceite';
  if (/\b(pagar|pagamento|pix|cartao|link de pagamento|boleto)\b/.test(t)) return 'pagamento';
  if (/\b(reuniao|agendar|agenda|horario|marcar|conversa online|videochamada)\b/.test(t)) return 'agendar';
  if (/\b(previa|demonstracao|ver (a )?pagina|ver (o )?site|exemplo)\b/.test(t)) return 'previa';
  if (/\b(preco|valor|quanto custa|plano|planos|mensalidade)\b/.test(t)) return 'preco';
  return 'geral';
}

export const INTENT_AGENT: Record<ConversationIntent, string> = {
  optout: 'aurora', preco: 'monique', previa: 'monique', agendar: 'ana-clara',
  aceite: 'monique', pagamento: 'priscila', humano: 'monique', geral: 'monique',
};

export function whatsappWindowOpen(lastInboundAt: string | null | undefined, now = new Date()): boolean {
  if (!lastInboundAt) return false;
  return now.getTime() - new Date(lastInboundAt).getTime() < 24 * 60 * 60 * 1000;
}

// ---------- Agenda própria da plataforma ----------
export interface AgendaSettings {
  timezone: string;
  weekdays: number[]; // 0=domingo ... 6=sábado (horário de Brasília)
  startHour: number;
  endHour: number;
  slotMinutes: number;
  bufferMinutes: number;
}

export const DEFAULT_AGENDA: AgendaSettings = {
  timezone: 'America/Sao_Paulo',
  weekdays: [1, 2, 3, 4, 5, 6],
  startHour: 9,
  endHour: 18,
  slotMinutes: 60,
  bufferMinutes: 15,
};

export function normalizeAgenda(value: unknown): AgendaSettings {
  const v = (value && typeof value === 'object' ? value : {}) as Partial<AgendaSettings>;
  const clamp = (n: unknown, min: number, max: number, fallback: number) => {
    const num = Number(n);
    return Number.isFinite(num) ? Math.max(min, Math.min(max, Math.round(num))) : fallback;
  };
  const weekdays = Array.isArray(v.weekdays)
    ? [...new Set(v.weekdays.map(Number).filter((d) => d >= 0 && d <= 6))]
    : DEFAULT_AGENDA.weekdays;
  const startHour = clamp(v.startHour, 0, 23, DEFAULT_AGENDA.startHour);
  const endHour = Math.max(startHour + 1, clamp(v.endHour, 1, 24, DEFAULT_AGENDA.endHour));
  return {
    timezone: 'America/Sao_Paulo',
    weekdays: weekdays.length ? weekdays : DEFAULT_AGENDA.weekdays,
    startHour,
    endHour,
    slotMinutes: clamp(v.slotMinutes, 15, 240, DEFAULT_AGENDA.slotMinutes),
    bufferMinutes: clamp(v.bufferMinutes, 0, 120, DEFAULT_AGENDA.bufferMinutes),
  };
}

// Brasília é UTC-3 o ano todo (sem horário de verão desde 2019).
const BRT_OFFSET_MS = 3 * 60 * 60 * 1000;

export function agendaSlots(params: {
  agenda: AgendaSettings;
  busy: Array<{ startsAt: string; durationMinutes?: number }>;
  from?: Date;
  days?: number;
  limit?: number;
}): string[] {
  const agenda = normalizeAgenda(params.agenda);
  const from = params.from || new Date();
  const days = params.days ?? 7;
  const limit = params.limit ?? 6;
  const busyRanges = params.busy
    .map((b) => {
      const start = new Date(b.startsAt).getTime();
      return { start, end: start + (b.durationMinutes || agenda.slotMinutes) * 60000 };
    })
    .filter((b) => Number.isFinite(b.start));
  const slots: string[] = [];
  // Dia civil em Brasília: desloca para UTC-3 e lê os componentes em UTC.
  const base = new Date(from.getTime() - BRT_OFFSET_MS);
  for (let d = 0; d <= days && slots.length < limit; d++) {
    const day = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + d));
    if (!agenda.weekdays.includes(day.getUTCDay())) continue;
    for (
      let minutes = agenda.startHour * 60;
      minutes + agenda.slotMinutes <= agenda.endHour * 60 && slots.length < limit;
      minutes += agenda.slotMinutes + agenda.bufferMinutes
    ) {
      const startUtc = Date.UTC(
        day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(),
        Math.floor(minutes / 60), minutes % 60,
      ) + BRT_OFFSET_MS;
      if (startUtc <= from.getTime() + 30 * 60000) continue;
      const endUtc = startUtc + agenda.slotMinutes * 60000;
      if (busyRanges.some((b) => startUtc < b.end && endUtc > b.start)) continue;
      slots.push(new Date(startUtc).toISOString());
    }
  }
  return slots;
}

export function meetingConflicts(params: {
  startsAt: string; durationMinutes: number;
  existing: Array<{ startsAt: string; durationMinutes?: number; status?: string }>;
}): boolean {
  const start = new Date(params.startsAt).getTime();
  const end = start + params.durationMinutes * 60000;
  return params.existing.some((m) => {
    if (m.status && m.status !== 'confirmada') return false;
    const s = new Date(m.startsAt).getTime();
    const e = s + (m.durationMinutes || 60) * 60000;
    return start < e && end > s;
  });
}

export function formatSlotBR(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  });
}

// ---------- Configuração guiada do WhatsApp autônomo ----------
// Status real por etapa a partir da presença dos Secrets no backend
// (só nomes, nunca valores). Nada é simulado como conectado.
export const WHATSAPP_WEBHOOK_URL = 'https://linkfoco.vercel.app/api/webhooks/whatsapp';
export const WHATSAPP_SECRET_NAMES = [
  'WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID',
  'WHATSAPP_VERIFY_TOKEN', 'WHATSAPP_APP_SECRET',
] as const;

export interface WhatsAppSetupStep {
  id: string;
  title: string;
  status: 'concluida' | 'pendente' | 'acao_gabriel';
  detail: string;
}

export function whatsappSetupSteps(present: Record<string, boolean>, opts: { messageTestDone?: boolean } = {}): WhatsAppSetupStep[] {
  const zernioReady = Boolean(present.ZERNIO_API_KEY && present.ZERNIO_LINKFOCO_ACCOUNT_ID);
  const webhookReady = Boolean(present.ZERNIO_WEBHOOK_SECRET);
  return [
    {
      id: 'zernio-coexistencia',
      title: '1. Coexistência no Zernio (número real no app)',
      status: zernioReady ? 'concluida' : 'acao_gabriel',
      detail: 'Decisão: número real (21) 96691-6592 em coexistência pelo Zernio, mantendo o aplicativo WhatsApp Business e o histórico. No Zernio (login gabrieltreinadordeanimais@gmail.com), conecte o número como terceira conta (US$ 6/mês, cartão antes de ligar) pelo fluxo de coexistência, com o celular do número à mão e compartilhamento de histórico ativado. Não mexa nas contas do Instagram nem do WhatsApp do adestramento.',
    },
    {
      id: 'secrets',
      title: '2. Credenciais nos Secrets do backend',
      status: zernioReady ? 'concluida' : 'pendente',
      detail: zernioReady
        ? 'ZERNIO_API_KEY e ZERNIO_LINKFOCO_ACCOUNT_ID estão nos Secrets do backend (AI Studio). Nenhum segredo fica no navegador.'
        : 'Criar nos Secrets do backend (AI Studio), nunca no navegador: ZERNIO_API_KEY (chave da API do Zernio) e ZERNIO_LINKFOCO_ACCOUNT_ID (ID da conta do número LinkFoco no Zernio, usado para a IA responder só nesse número e nunca no do adestramento).',
    },
    {
      id: 'webhook',
      title: '3. Webhook do Zernio para o LinkFoco',
      status: webhookReady ? 'concluida' : 'pendente',
      detail: `No Zernio, crie um webhook novo apontando para https://linkfoco.vercel.app/api/webhooks/zernio, filtrado só pela conta do número LinkFoco, evento message.received. Guarde o segredo de assinatura como ZERNIO_WEBHOOK_SECRET nos Secrets do backend: com ele, o backend valida cada entrega; sem ele, a rota aceita mas sem essa trava. Não altere o webhook do atendente do adestramento.`,
    },
    {
      id: 'teste-conexao',
      title: '4. Teste de conexão',
      status: opts.messageTestDone ? 'concluida' : 'pendente',
      detail: opts.messageTestDone
        ? 'Teste concluído: já há mensagem recebida e respondida pela IA registrada na aba WhatsApp com IA.'
        : 'Envie uma mensagem de outro celular para o (21) 96691-6592 e veja a IA responder na aba WhatsApp com IA, dentro da janela de 24h, com pausa quando você assume. Mensagens que você enviar pelo aplicativo não disparam a IA. Esta etapa conclui sozinha quando a primeira resposta for registrada.',
    },
    {
      id: 'numero-real',
      title: '5. Número real (21) 96691-6592',
      status: zernioReady ? 'concluida' : 'acao_gabriel',
      detail: 'O número (21) 96691-6592 continua no aplicativo WhatsApp Business (coexistência): abra o app pelo menos a cada 14 dias para manter a ligação. Fora da janela de 24h, só modelo aprovado; dentro da janela a IA conversa sem modelo. O número de teste da Meta já validou o motor e segue como reserva.',
    },
  ];
}
