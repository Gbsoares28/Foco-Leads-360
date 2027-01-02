// Adaptador Zernio (coexistência) para o WhatsApp autônomo LinkFoco.
// Envelope v2: { id, type, apiVersion: 2, createdAt, data: { object, sender,
// conversation, account } }.
// Envelope v1 REAL (entrega de 2027-01-02): sem data/object, tudo no topo:
// { id, event: 'message.received', version: 1, timestamp,
//   message: { id, conversationId, platform, platformMessageId,
//     direction: 'incoming', text, sender: { id, name, phoneNumber },
//     metadata: { whatsapp: { from, to, phoneNumberId } } },
//   conversation: { id, accountId, participantId, participantName },
//   account: { id, accountId, platform, username, displayName, profileId } }.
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
  | { kind: 'inbound'; message: ZernioInbound; warning?: string }
  | { kind: 'ignore'; reason: string; accountId?: string; accountIds?: string[]; accountPhone?: string; from?: string };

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
  // Normaliza v1 (topo) e v2 (data.*): sem isso o v1 real caía com conta
  // vazia e era ignorado como "conta diferente" mesmo com Secret certo.
  const data = obj(body.data);
  const root = Object.keys(data).length ? data : body;
  const object = obj(root.object ?? root.message ?? root);
  const sender = obj(root.sender ?? object.sender);
  const conversation = obj(root.conversation ?? object.conversation);
  const account = obj(root.account ?? object.account);
  const waMeta = obj(obj(object.metadata).whatsapp);
  const platform = String(object.platform || account.platform || 'whatsapp').toLowerCase();
  if (platform !== 'whatsapp') return { kind: 'ignore', reason: `Plataforma ${platform} fora desta rota.` };
  const direction = String(object.direction || 'incoming').toLowerCase();
  if (direction !== 'incoming') {
    return { kind: 'ignore', reason: 'Mensagem própria/echo (outgoing): IA não responde a si mesma.' };
  }
  // Identificadores da conta em qualquer campo documentado: o payload v2
  // traz data.object.accountId E data.account.id, que podem divergir
  // (ex.: ID interno × ID mostrado em Connections). Aceita se QUALQUER
  // um bater com o Secret; antes só o primeiro era lido e a conta certa
  // era ignorada como "diferente" mesmo com o Secret correto.
  const cleanId = (v: unknown) => String(v ?? '').trim().replace(/^["']|["']$/g, '');
  const accountIds = [...new Set([
    object.accountId, account.id, root.accountId, conversation.accountId,
    object.account_id, account.accountId,
  ].map(cleanId).filter(Boolean))];
  const expected = cleanId(opts.linkfocoAccountId);
  const accountId = (expected && accountIds.includes(expected)) ? expected : (accountIds[0] || '');
  // Telefone da conta em TODOS os campos candidatos, sem parar no primeiro:
  // payload real traz account.username = "+55 21 96691-6592" e outro campo
  // (phoneNumber/displayName) pode trazer dígitos diferentes e esconder o
  // username se só o primeiro com 12+ dígitos for lido.
  const accountPhones = [...new Set([
    account.username, waMeta.to, account.phoneNumber, object.accountPhoneNumber,
    account.displayName, conversation.accountPhoneNumber, object.recipientPhoneNumber,
    root.accountPhoneNumber,
  ].map(digits).filter((d) => d.length >= 12))];
  const accountPhone = accountPhones.includes(LINKFOCO_PHONE)
    ? LINKFOCO_PHONE : (accountPhones[0] || '');
  // Trava dura: conta/número do adestramento nunca passa, mesmo sem filtro.
  if (accountPhones.includes(ADIESTRAMENTO_PHONE) && accountPhone !== LINKFOCO_PHONE) {
    return { kind: 'ignore', reason: 'Número do adestramento: rota LinkFoco não responde.', accountId, accountIds, accountPhone: ADIESTRAMENTO_PHONE };
  }
  // Aceitação definitiva pelo telefone da conta: se qualquer campo
  // (account.username inclusive) é o número LinkFoco, aceita
  // INDEPENDENTEMENTE do accountId/Secret (assinatura já validada antes).
  // Sem essa prova e sem ID batendo, continua ignorado.
  let warning: string | undefined;
  if (accountPhone === LINKFOCO_PHONE) {
    if (expected && !accountIds.includes(expected)) {
      warning = `Telefone da conta é o número LinkFoco: aceito mesmo com accountId divergente do Secret ZERNIO_LINKFOCO_ACCOUNT_ID. IDs recebidos: ${accountIds.join(', ') || 'nenhum'}.`;
    }
  } else if (expected && !accountIds.includes(expected)) {
    return { kind: 'ignore', reason: 'Conta Zernio diferente da conta LinkFoco configurada.', accountId, accountIds, accountPhone };
  }
  const from = digits(sender.phoneNumber || waMeta.from || object.senderPhoneNumber || conversation.participantId || object.senderId);
  if (!from) return { kind: 'ignore', reason: 'Mensagem sem telefone do remetente.', accountId, accountIds, accountPhone };
  if (from === LINKFOCO_PHONE || from === ADIESTRAMENTO_PHONE) {
    return { kind: 'ignore', reason: 'Remetente é número próprio (LinkFoco/adestramento).', accountId, from };
  }
  const attachments = Array.isArray(object.attachments) ? object.attachments as Array<Record<string, unknown>> : [];
  const text = String(object.message ?? object.text ?? '').trim();
  return {
    kind: 'inbound',
    warning,
    message: {
      eventId: String(body.id || ''),
      messageId: String(object.platformMessageId || object.id || root.zernioMessageId || body.id || ''),
      conversationId: String(object.conversationId || conversation.id || ''),
      accountId,
      from,
      text,
      type: text ? 'text' : String(attachments[0]?.type || 'media'),
      contactName: String(sender.name || object.senderName || conversation.participantName || ''),
    },
  };
}

// Assinatura: v2 Standard Webhooks (webhook-id/timestamp/signature) ou
// v1 X-Zernio-Signature (hex HMAC do corpo cru). Docs oficiais:
// segredo gerado é whsec_ + 32 bytes em base64 e a chave HMAC são os bytes
// decodificados; segredo próprio sem whsec_ é a chave como texto UTF-8.
// O exemplo oficial, porém, sempre decodifica base64 após tirar o prefixo,
// então aceitamos as derivações oficiais da MESMA chave (todas exigem o
// segredo): bytes base64 decodificados e texto UTF-8 integral. Isso cobre
// segredo de dashboard sem prefixo assinado pelos bytes decodificados, sem
// enfraquecer: sem o segredo, nenhuma derivação valida.
// Sem segredo configurado, aceita (opcional até existir); com segredo, exige.
function zernioKeyCandidates(secret: string): Buffer[] {
  const keys: Buffer[] = [];
  const add = (key: Buffer) => {
    if (key.length && !keys.some((k) => k.equals(key))) keys.push(key);
  };
  const stripped = secret.replace(/^whsec_/, '');
  if (/^[A-Za-z0-9+/]+={0,2}$/.test(stripped) && stripped.length % 4 === 0) {
    add(Buffer.from(stripped, 'base64'));
  }
  add(Buffer.from(secret, 'utf8'));
  return keys;
}

export function verifyZernioSignature(params: {
  secret: string;
  rawBody: Buffer;
  headers: Record<string, string | string[] | undefined>;
  nowSeconds?: number;
}): { ok: boolean; reason: string } {
  const secret = String(params.secret || '').trim();
  if (!secret) return { ok: true, reason: 'Sem ZERNIO_WEBHOOK_SECRET: assinatura não exigida ainda.' };
  const header = (name: string) => String(params.headers[name] ?? '').trim();
  const keys = zernioKeyCandidates(secret);
  const standard = header('webhook-signature');
  if (standard) {
    const id = header('webhook-id');
    const timestamp = header('webhook-timestamp');
    const now = params.nowSeconds ?? Math.floor(Date.now() / 1000);
    if (!id || !timestamp || Math.abs(now - Number(timestamp)) > 300) {
      return { ok: false, reason: 'Assinatura Zernio fora da janela de 5 minutos.' };
    }
    const receivedList = standard.split(' ')
      .map((part) => Buffer.from(part.replace(/^v1,/, ''), 'base64'));
    const ok = keys.some((key) => {
      const expected = crypto.createHmac('sha256', key)
        .update(`${id}.${timestamp}.`).update(params.rawBody).digest();
      return receivedList.some((received) =>
        received.length === expected.length && crypto.timingSafeEqual(received, expected));
    });
    if (ok) return { ok, reason: 'Assinatura Standard Webhooks válida.' };
    // Sem cair para o v1 se o header v2 veio: entrega v2 não traz X-Zernio-*.
    if (!header('x-zernio-signature')) {
      return { ok: false, reason: 'Assinatura Zernio inválida (Standard Webhooks).' };
    }
  }
  const legacy = header('x-zernio-signature');
  if (legacy) {
    const received = legacy.toLowerCase().replace(/^sha256=/, '');
    const ok = keys.some((key) => {
      const expected = crypto.createHmac('sha256', key).update(params.rawBody).digest('hex');
      const a = Buffer.from(received); const b = Buffer.from(expected);
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    });
    return { ok, reason: ok ? 'Assinatura v1 válida.' : 'Assinatura Zernio inválida (v1).' };
  }
  return { ok: false, reason: 'Webhook sem assinatura com segredo configurado.' };
}

export function buildZernioSendPayload(params: {
  conversationId: string; accountId?: string; to?: string; text: string;
}): Record<string, unknown> {
  const message = params.text.slice(0, 4000);
  // Docs v2 (docs.zernio.com): POST https://api.zernio.com/v2/messages,
  // Authorization: Bearer <chave>, Idempotency-Key obrigatória; responder
  // numa conversa usa conversationId + message (accountId opcional, mas
  // enviado quando conhecido para desambiguar a conta).
  if (params.conversationId) {
    return {
      conversationId: params.conversationId,
      ...(params.accountId ? { accountId: params.accountId } : {}),
      message,
    };
  }
  return { accountId: params.accountId || '', to: `+${digits(params.to)}`, message };
}

// Chave colada nos Secrets pode vir com aspas, espaços ou prefixo Bearer:
// qualquer um deles faz a API responder 401 sem a chave constar como usada.
export function sanitizeZernioApiKey(raw: string | undefined): string {
  return String(raw || '').trim().replace(/^["']|["']$/g, '').replace(/^Bearer\s+/i, '').trim();
}

export function buildZernioSendRequest(params: {
  apiKey: string; idempotencyKey: string;
  conversationId: string; accountId?: string; to?: string; text: string;
}): { url: string; method: string; headers: Record<string, string>; body: string } {
  return {
    url: ZERNIO_SEND_URL,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sanitizeZernioApiKey(params.apiKey)}`,
      'Idempotency-Key': params.idempotencyKey,
    },
    body: JSON.stringify(buildZernioSendPayload(params)),
  };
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
