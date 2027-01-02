// Adaptador Zernio (coexistência) para o WhatsApp autônomo LinkFoco.
// Envelope v2: { id, type, apiVersion: 2, createdAt, data: { object, sender,
// conversation, account } }; v1 legado: { id, event, data: {...} }.
// Docs: https://docs.zernio.com/webhooks e /webhooks/inbox/message-received
// Segredos só nos Secrets do backend: ZERNIO_API_KEY (envio),
// ZERNIO_WEBHOOK_SECRET (assinatura, opcional até existir) e
// ZERNIO_LINKFOCO_ACCOUNT_ID (filtro da conta, opcional até conectar).
import crypto from 'crypto';

export const ZERNIO_WEBHOOK_URL = 'https://linkfoco.vercel.app/api/webhooks/zernio';
export const ZERNIO_SEND_URL = 'https://api.zernio.com/v2/messages';
export const ZERNIO_ACCOUNTS_URL = 'https://api.zernio.com/v2/accounts?limit=50';
export const ZERNIO_SECRET_NAMES = [
  'ZERNIO_API_KEY', 'ZERNIO_WEBHOOK_SECRET', 'ZERNIO_LINKFOCO_ACCOUNT_ID',
] as const;
// Número do adestramento (atendente n8n/Zernio): esta rota NUNCA responde a ele.
export const ADIESTRAMENTO_PHONE = '5521965107060';
export const LINKFOCO_PHONE = '5521966916592';

const digits = (v: unknown) => String(v ?? '').replace(/\D/g, '');
const obj = (v: unknown): Record<string, unknown> =>
  (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});

export interface ZernioInbound {
  eventId: string;
  messageId: string;
  conversationId: string;
  accountId: string;
  from: string;
  text: string;
  type: string;
  contactName: string;
}

export type ZernioParseResult =
  | { kind: 'inbound'; message: ZernioInbound }
  | { kind: 'ignore'; reason: string };

// Filtra só a conta do número LinkFoco e ignora echo/próprias: a IA nunca
// responde a si mesma nem ao número do adestramento por esta rota.
export function parseZernioWebhook(
  body: Record<string, unknown>,
  opts: { linkfocoAccountId?: string } = {},
): ZernioParseResult {
  const eventType = String(body.type || body.event || '').trim();
  if (body.test === true) return { kind: 'ignore', reason: 'Evento de teste do Zernio.' };
  if (eventType !== 'message.received') {
    return { kind: 'ignore', reason: `Evento ${eventType || 'sem tipo'} não é mensagem recebida.` };
  }
  const data = obj(body.data);
  const object = obj(data.object ?? data.message ?? data);
  const sender = obj(data.sender);
  const conversation = obj(data.conversation);
  const account = obj(data.account);
  const platform = String(object.platform || account.platform || 'whatsapp').toLowerCase();
  if (platform !== 'whatsapp') return { kind: 'ignore', reason: `Plataforma ${platform} fora desta rota.` };
  const direction = String(object.direction || 'incoming').toLowerCase();
  if (direction !== 'incoming') {
    return { kind: 'ignore', reason: 'Mensagem própria/echo (outgoing): IA não responde a si mesma.' };
  }
  const accountId = String(object.accountId || account.id || '');
  const expected = String(opts.linkfocoAccountId || '').trim();
  if (expected && accountId !== expected) {
    return { kind: 'ignore', reason: 'Conta Zernio diferente da conta LinkFoco configurada.' };
  }
  // Trava dura: conta/número do adestramento nunca passa, mesmo sem filtro.
  const accountPhone = digits(account.username || account.displayName || object.accountPhoneNumber);
  if (accountPhone === ADIESTRAMENTO_PHONE) {
    return { kind: 'ignore', reason: 'Número do adestramento: rota LinkFoco não responde.' };
  }
  const from = digits(sender.phoneNumber || object.senderPhoneNumber || conversation.participantId || object.senderId);
  if (!from) return { kind: 'ignore', reason: 'Mensagem sem telefone do remetente.' };
  if (from === LINKFOCO_PHONE || from === ADIESTRAMENTO_PHONE) {
    return { kind: 'ignore', reason: 'Remetente é número próprio (LinkFoco/adestramento).' };
  }
  const attachments = Array.isArray(object.attachments) ? object.attachments as Array<Record<string, unknown>> : [];
  const text = String(object.message ?? object.text ?? '').trim();
  return {
    kind: 'inbound',
    message: {
      eventId: String(body.id || ''),
      messageId: String(object.id || data.zernioMessageId || body.id || ''),
      conversationId: String(object.conversationId || conversation.id || ''),
      accountId,
      from,
      text,
      type: text ? 'text' : String(attachments[0]?.type || 'media'),
      contactName: String(sender.name || object.senderName || ''),
    },
  };
}

// Assinatura: v2 Standard Webhooks (webhook-id/timestamp/signature, segredo
// whsec_ em base64) ou v1 X-Zernio-Signature (hex HMAC do corpo cru).
// Sem segredo configurado, aceita (opcional até existir); com segredo, exige.
export function verifyZernioSignature(params: {
  secret: string;
  rawBody: Buffer;
  headers: Record<string, string | string[] | undefined>;
  nowSeconds?: number;
}): { ok: boolean; reason: string } {
  const secret = String(params.secret || '').trim();
  if (!secret) return { ok: true, reason: 'Sem ZERNIO_WEBHOOK_SECRET: assinatura não exigida ainda.' };
  const header = (name: string) => String(params.headers[name] ?? '').trim();
  const standard = header('webhook-signature');
  if (standard) {
    const id = header('webhook-id');
    const timestamp = header('webhook-timestamp');
    const now = params.nowSeconds ?? Math.floor(Date.now() / 1000);
    if (!id || !timestamp || Math.abs(now - Number(timestamp)) > 300) {
      return { ok: false, reason: 'Assinatura Zernio fora da janela de 5 minutos.' };
    }
    const key = secret.startsWith('whsec_')
      ? Buffer.from(secret.slice('whsec_'.length), 'base64')
      : Buffer.from(secret, 'utf8');
    const expected = crypto.createHmac('sha256', key)
      .update(`${id}.${timestamp}.`).update(params.rawBody).digest();
    const ok = standard.split(' ').some((part) => {
      const received = Buffer.from(part.replace(/^v1,/, ''), 'base64');
      return received.length === expected.length && crypto.timingSafeEqual(received, expected);
    });
    return { ok, reason: ok ? 'Assinatura Standard Webhooks válida.' : 'Assinatura Zernio inválida.' };
  }
  const legacy = header('x-zernio-signature');
  if (legacy) {
    const expected = crypto.createHmac('sha256', secret).update(params.rawBody).digest('hex');
    const a = Buffer.from(legacy.toLowerCase()); const b = Buffer.from(expected);
    const ok = a.length === b.length && crypto.timingSafeEqual(a, b);
    return { ok, reason: ok ? 'Assinatura v1 válida.' : 'Assinatura Zernio inválida.' };
  }
  return { ok: false, reason: 'Webhook sem assinatura com segredo configurado.' };
}

export function buildZernioSendPayload(params: {
  conversationId: string; accountId?: string; to?: string; text: string;
}): Record<string, unknown> {
  const message = params.text.slice(0, 4000);
  if (params.conversationId) return { conversationId: params.conversationId, message };
  return { accountId: params.accountId || '', to: `+${digits(params.to)}`, message };
}

// Localiza a conta LinkFoco na lista de contas do Zernio (GET /v2/accounts)
// e diz se ela está conectada. Tolerante aos formatos data[]/accounts[].
export function findZernioAccount(data: unknown, accountId: string): {
  found: boolean; connected: boolean; displayName: string; phone: string;
} {
  const root = obj(data);
  const list = (Array.isArray(data) ? data
    : Array.isArray(root.data) ? root.data
    : Array.isArray(root.accounts) ? root.accounts : []) as Array<Record<string, unknown>>;
  const wanted = String(accountId || '').trim();
  const account = list.find((a) => String(a.id || a._id || a.accountId || '') === wanted)
    || list.find((a) => digits(a.username || a.phoneNumber || a.displayName) === LINKFOCO_PHONE);
  if (!account) return { found: false, connected: false, displayName: '', phone: '' };
  const status = String(account.status || account.connectionStatus || '').toLowerCase();
  return {
    found: true,
    connected: status === 'connected' || status === 'active' || account.connected === true || status === '',
    displayName: String(account.displayName || account.name || account.username || ''),
    phone: digits(account.phoneNumber || account.username || ''),
  };
}
