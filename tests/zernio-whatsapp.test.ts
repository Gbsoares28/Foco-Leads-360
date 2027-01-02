import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  buildZernioSendPayload, buildZernioSendRequest, parseZernioWebhook,
  sanitizeZernioApiKey, verifyZernioSignature, ZERNIO_SEND_URL, ZERNIO_WEBHOOK_URL,
} from '../src/lib/zernio-whatsapp.ts';
import { whatsappSetupSteps } from '../src/lib/central-integracoes.ts';

const inbound = (over: Record<string, unknown> = {}) => ({
  id: 'evt_1', type: 'message.received', apiVersion: 2,
  createdAt: '2027-01-02T05:30:00.000Z',
  data: {
    object: {
      id: 'wamid.1', conversationId: 'conv1', accountId: 'acc-linkfoco',
      platform: 'whatsapp', direction: 'incoming', message: 'Oi, quero a prévia',
      senderPhoneNumber: '+55 21 99999-0000', senderName: 'Cliente',
      ...(over.object as object || {}),
    },
    sender: { id: 's1', name: 'Cliente', phoneNumber: '5521999990000' },
    conversation: { id: 'conv1', participantId: '5521999990000' },
    account: { id: 'acc-linkfoco', platform: 'whatsapp', username: '5521966916592', ...(over.account as object || {}) },
  },
  ...over.body as object || {},
});

test('zernio: envelope v2 vira mensagem do motor', () => {
  const r = parseZernioWebhook(inbound(), { linkfocoAccountId: 'acc-linkfoco' });
  assert.equal(r.kind, 'inbound');
  if (r.kind === 'inbound') {
    assert.equal(r.message.from, '5521999990000');
    assert.equal(r.message.text, 'Oi, quero a prévia');
    assert.equal(r.message.conversationId, 'conv1');
    assert.equal(r.message.messageId, 'wamid.1');
  }
});

test('zernio: echo/própria, outra conta, adestramento e teste são ignorados', () => {
  assert.equal(parseZernioWebhook(inbound({ object: { direction: 'outgoing' } })).kind, 'ignore');
  assert.equal(parseZernioWebhook({ ...inbound(), type: 'message.sent' }).kind, 'ignore');
  // accountId divergente, mas telefone da conta é o LinkFoco: aceita com aviso.
  assert.equal(parseZernioWebhook(inbound(), { linkfocoAccountId: 'outra-conta' }).kind, 'inbound');
  assert.equal(parseZernioWebhook(inbound({ account: { username: '5521965107060' } })).kind, 'ignore');
  assert.equal(parseZernioWebhook(inbound({ object: { senderPhoneNumber: '5521966916592' }, body: {} })).kind, 'inbound'); // sender.phoneNumber manda
  const own = inbound(); (own.data.sender as Record<string, unknown>).phoneNumber = '5521966916592';
  assert.equal(parseZernioWebhook(own).kind, 'ignore');
  assert.equal(parseZernioWebhook({ ...inbound(), test: true }).kind, 'ignore');
  assert.equal(parseZernioWebhook(inbound({ object: { platform: 'instagram' } })).kind, 'ignore');
});

test('zernio: assinatura Standard Webhooks e v1; sem segredo aceita', () => {
  const raw = Buffer.from(JSON.stringify(inbound()));
  assert.equal(verifyZernioSignature({ secret: '', rawBody: raw, headers: {} }).ok, true);
  const key = crypto.randomBytes(32);
  const secret = `whsec_${key.toString('base64')}`;
  const ts = '1798822800';
  const sig = crypto.createHmac('sha256', key).update(`evt_1.${ts}.`).update(raw).digest('base64');
  const headers = { 'webhook-id': 'evt_1', 'webhook-timestamp': ts, 'webhook-signature': `v1,${sig}` };
  assert.equal(verifyZernioSignature({ secret, rawBody: raw, headers, nowSeconds: Number(ts) }).ok, true);
  assert.equal(verifyZernioSignature({ secret, rawBody: Buffer.from('{}'), headers, nowSeconds: Number(ts) }).ok, false);
  assert.equal(verifyZernioSignature({ secret, rawBody: raw, headers: {}, nowSeconds: Number(ts) }).ok, false);
  const legacy = crypto.createHmac('sha256', 'segredo').update(raw).digest('hex');
  assert.equal(verifyZernioSignature({ secret: 'segredo', rawBody: raw, headers: { 'x-zernio-signature': legacy } }).ok, true);
  // Vetores do formato real: segredo de dashboard sem prefixo whsec_, mas
  // assinado pelos bytes base64 decodificados (exemplo oficial sempre
  // decodifica após tirar o prefixo).
  const bareSecret = key.toString('base64');
  assert.equal(verifyZernioSignature({ secret: bareSecret, rawBody: raw, headers, nowSeconds: Number(ts) }).ok, true);
  // Segredo próprio como texto UTF-8 integral (prosa oficial), com e sem whsec_.
  const utf8Sig = crypto.createHmac('sha256', Buffer.from(secret, 'utf8'))
    .update(`evt_1.${ts}.`).update(raw).digest('base64');
  assert.equal(verifyZernioSignature({
    secret, rawBody: raw, nowSeconds: Number(ts),
    headers: { 'webhook-id': 'evt_1', 'webhook-timestamp': ts, 'webhook-signature': `v1,${utf8Sig}` },
  }).ok, true);
  // v1 assinado pelos bytes decodificados do whsec_ também valida.
  const legacyDecoded = crypto.createHmac('sha256', key).update(raw).digest('hex');
  assert.equal(verifyZernioSignature({ secret, rawBody: raw, headers: { 'x-zernio-signature': legacyDecoded } }).ok, true);
  // Segredo divergente continua recusado em todas as derivações.
  const wrong = `whsec_${crypto.randomBytes(32).toString('base64')}`;
  assert.equal(verifyZernioSignature({ secret: wrong, rawBody: raw, headers, nowSeconds: Number(ts) }).ok, false);
  assert.equal(verifyZernioSignature({ secret: wrong, rawBody: raw, headers: { 'x-zernio-signature': legacyDecoded } }).ok, false);
});

test('zernio: payload de envio por conversa; guia coexistência', () => {
  assert.deepEqual(
    buildZernioSendPayload({ conversationId: 'conv1', to: '5521999990000', text: 'Oi' }),
    { conversationId: 'conv1', message: 'Oi' },
  );
  assert.equal(ZERNIO_WEBHOOK_URL, 'https://linkfoco.vercel.app/api/webhooks/zernio');
  const steps = whatsappSetupSteps({});
  assert.match(steps[0].detail, /coexistência pelo Zernio/);
  assert.match(steps.find((s) => s.id === 'webhook')?.detail || '', /api\/webhooks\/zernio/);
  assert.match(steps.find((s) => s.id === 'secrets')?.detail || '', /ZERNIO_API_KEY/);
  const done = whatsappSetupSteps({ ZERNIO_API_KEY: true, ZERNIO_LINKFOCO_ACCOUNT_ID: true, ZERNIO_WEBHOOK_SECRET: true });
  assert.equal(done.find((s) => s.id === 'numero-real')?.status, 'concluida');
});

test('zernio: rota registrada e envio sem credencial não simula', () => {
  const central = readFileSync(new URL('../src/db/central-pagamentos-whatsapp.ts', import.meta.url), 'utf8');
  assert.match(central, /app\.post\('\/api\/webhooks\/zernio'/);
  assert.match(central, /falta ZERNIO_API_KEY/);
  assert.match(central, /channel: 'zernio'/);
});

test('zernio: teste de conexão consulta conta Zernio, sem erro Meta; etapa 4 real', async () => {
  const { findZernioAccount } = await import('../src/lib/zernio-whatsapp.ts');
  const found = findZernioAccount({ data: [{ id: 'acc1', platform: 'whatsapp', status: 'connected', displayName: 'LinkFoco', phoneNumber: '5521966916592' }] }, 'acc1');
  assert.deepEqual(found, { found: true, connected: true, displayName: 'LinkFoco', phone: '5521966916592' });
  assert.equal(findZernioAccount({ data: [] }, 'acc1').found, false);
  assert.equal(findZernioAccount({ accounts: [{ id: 'acc2', status: 'disconnected' }] }, 'acc2').connected, false);
  const pendente = whatsappSetupSteps({ ZERNIO_API_KEY: true, ZERNIO_LINKFOCO_ACCOUNT_ID: true });
  assert.equal(pendente.find((s) => s.id === 'teste-conexao')?.status, 'pendente');
  assert.match(pendente.find((s) => s.id === 'teste-conexao')?.detail || '', /outro celular/);
  const done = whatsappSetupSteps({ ZERNIO_API_KEY: true, ZERNIO_LINKFOCO_ACCOUNT_ID: true }, { messageTestDone: true });
  assert.equal(done.find((s) => s.id === 'teste-conexao')?.status, 'concluida');
  const central = readFileSync(new URL('../src/db/central-pagamentos-whatsapp.ts', import.meta.url), 'utf8');
  assert.match(central, /ZERNIO_ACCOUNTS_URL/);
  assert.doesNotMatch(central, /Meta recusou a consulta/);
  assert.doesNotMatch(central, /código 190|HTTP 401/);
});

test('zernio: accountId divergente com telefone LinkFoco aceita com aviso; ignorado traz motivo', () => {
  const r = parseZernioWebhook(inbound(), { linkfocoAccountId: 'id-copiado-errado' });
  assert.equal(r.kind, 'inbound');
  if (r.kind === 'inbound') assert.match(r.warning || '', /ZERNIO_LINKFOCO_ACCOUNT_ID/);
  const outra = parseZernioWebhook(
    inbound({ account: { id: 'outra', username: '5521988887777' }, object: { accountId: 'outra' } }),
    { linkfocoAccountId: 'acc-linkfoco' },
  );
  assert.equal(outra.kind, 'ignore');
  if (outra.kind === 'ignore') assert.equal(outra.accountId, 'outra');
  const central = readFileSync(new URL('../src/db/central-pagamentos-whatsapp.ts', import.meta.url), 'utf8');
  assert.match(central, /Webhook Zernio ignorado/);
  assert.match(central, /Mensagem Zernio sem resposta da IA/);
  assert.match(central, /Processa ANTES do 200/);
});

test('zernio: accountId em qualquer campo documentado; username é nome', () => {
  // Payload realista: data.object.accountId interno difere do ID de
  // Connections (data.account.id = Secret) e username é o nome de exibição.
  const real = inbound({
    object: { accountId: 'id-interno-objeto' },
    account: { id: 'acc-linkfoco', username: 'Gabriel Soares — Feed em Foco 360', displayName: 'Gabriel Soares — Feed em Foco 360' },
  });
  const r = parseZernioWebhook(real, { linkfocoAccountId: 'acc-linkfoco' });
  assert.equal(r.kind, 'inbound');
  if (r.kind === 'inbound') assert.equal(r.message.accountId, 'acc-linkfoco');
  // Secret com aspas/espaços colados também casa.
  assert.equal(parseZernioWebhook(real, { linkfocoAccountId: ' "acc-linkfoco" ' }).kind, 'inbound');
  // Telefone da conta em phoneNumber aceita mesmo com IDs divergentes.
  const byPhone = inbound({
    object: { accountId: 'x' },
    account: { id: 'y', username: 'LinkFoco', phoneNumber: '+55 21 96691-6592' },
  });
  assert.equal(parseZernioWebhook(byPhone, { linkfocoAccountId: 'acc-linkfoco' }).kind, 'inbound');
  // Outra conta de verdade: ignorada registrando IDs e telefone recebidos.
  const outra = parseZernioWebhook(inbound({
    object: { accountId: 'id-a' },
    account: { id: 'id-b', username: 'Outra', phoneNumber: '5521988887777' },
  }), { linkfocoAccountId: 'acc-linkfoco' });
  assert.equal(outra.kind, 'ignore');
  if (outra.kind === 'ignore') {
    assert.deepEqual(outra.accountIds, ['id-a', 'id-b']);
    assert.equal(outra.accountPhone, '5521988887777');
  }
});

test('zernio: payload real 2027-01-02 aceita pelo username, qualquer Secret', () => {
  // Fato real: account.id/account.accountId = 6b388cafc322441c408f62aa,
  // account.username = +55 21 96691-6592, profileId diferente. Mesmo com
  // Secret divergente (ou phoneNumber divergente escondendo o username),
  // o telefone da conta manda.
  const real = {
    id: 'evt_real', type: 'message.received', apiVersion: 2,
    data: {
      object: {
        id: 'wamid.real', conversationId: 'conv-real', platform: 'whatsapp',
        direction: 'incoming', message: 'Oi', profileId: 'perfil-diferente',
      },
      sender: { id: 's-real', name: 'Cliente', phoneNumber: '5521999990000' },
      conversation: { id: 'conv-real', participantId: '5521999990000' },
      account: {
        id: '6b388cafc322441c408f62aa', accountId: '6b388cafc322441c408f62aa',
        platform: 'whatsapp', username: '+55 21 96691-6592',
        phoneNumber: '15556635076', profileId: 'perfil-diferente',
      },
    },
  };
  for (const secret of ['6b388cafc322441c408f62aa', 'outro-id-qualquer', '']) {
    const r = parseZernioWebhook(real, { linkfocoAccountId: secret });
    assert.equal(r.kind, 'inbound', `secret=${secret || 'vazio'}`);
  }
  // Trava do adestramento continua: username do adestramento ignora.
  const adestramento = structuredClone(real);
  adestramento.data.account.username = '+55 21 96510-7060';
  adestramento.data.account.phoneNumber = '5521965107060';
  assert.equal(parseZernioWebhook(adestramento, { linkfocoAccountId: '6b388cafc322441c408f62aa' }).kind, 'ignore');
  // IDs no título do evento ignorado, visíveis na lista da Central.
  const central = readFileSync(new URL('../src/db/central-pagamentos-whatsapp.ts', import.meta.url), 'utf8');
  assert.match(central, /Webhook Zernio ignorado\$\{parsed\.accountIds/);
});

test('zernio: payload v1 real no topo (sem data/object) vira inbound handled', () => {
  // Entrega real de 2027-01-02: version 1, tudo no topo. Remetente fictício.
  const v1 = {
    id: 'evt_v1', event: 'message.received', version: 1,
    timestamp: '2027-01-02T07:20:00.000Z',
    message: {
      id: 'msg_v1', conversationId: 'conv_v1', platform: 'whatsapp',
      platformMessageId: 'wamid.v1', direction: 'incoming',
      text: 'Oi, quero saber dos planos',
      sender: { id: 's_v1', name: 'Cliente Teste', phoneNumber: '5521999990000' },
      metadata: { whatsapp: { from: '5521999990000', to: '5521966916592', phoneNumberId: 'pn1' } },
    },
    conversation: {
      id: 'conv_v1', accountId: '6b388cafc322441c408f62aa',
      participantId: '5521999990000', participantName: 'Cliente Teste',
    },
    account: {
      id: '6b388cafc322441c408f62aa', accountId: '6b388cafc322441c408f62aa',
      platform: 'whatsapp', username: '+55 21 96691-6592',
      displayName: 'Gabriel Soares Feed em Foco 360', profileId: 'perfil-x',
    },
  };
  const r = parseZernioWebhook(v1, { linkfocoAccountId: '6b388cafc322441c408f62aa' });
  assert.equal(r.kind, 'inbound');
  if (r.kind === 'inbound') {
    assert.equal(r.message.from, '5521999990000');
    assert.equal(r.message.text, 'Oi, quero saber dos planos');
    assert.equal(r.message.conversationId, 'conv_v1');
    assert.equal(r.message.accountId, '6b388cafc322441c408f62aa');
    assert.equal(r.message.messageId, 'wamid.v1');
    assert.equal(r.message.contactName, 'Cliente Teste');
    assert.equal(r.message.type, 'text');
  }
  // Aceita também sem Secret (telefone da conta em username/metadata.to).
  assert.equal(parseZernioWebhook(v1).kind, 'inbound');
  // Outgoing v1 (echo/própria) continua ignorado.
  const out = structuredClone(v1); out.message.direction = 'outgoing';
  assert.equal(parseZernioWebhook(out).kind, 'ignore');
  // Trava do adestramento no v1: conta/to do adestramento ignora.
  const ad = structuredClone(v1);
  ad.account.username = '+55 21 96510-7060';
  ad.message.metadata.whatsapp.to = '5521965107060';
  assert.equal(parseZernioWebhook(ad, { linkfocoAccountId: '6b388cafc322441c408f62aa' }).kind, 'ignore');
  // Rota: inbound alimenta handleWhatsAppInbound (handled) e há resposta
  // gerada com fallback determinístico, nunca silêncio.
  const central = readFileSync(new URL('../src/db/central-pagamentos-whatsapp.ts', import.meta.url), 'utf8');
  assert.match(central, /handled: result\.handled/);
  assert.match(central, /Fallback determinístico quando a IA não responde/);
  assert.match(central, /sendZernioText/);
});

test('zernio: pedido de envio conforme docs v2 (Bearer + Idempotency-Key)', () => {
  const req = buildZernioSendRequest({
    apiKey: '  "Bearer chave-teste"  ', idempotencyKey: 'idem-1',
    conversationId: 'conv1', accountId: 'acc-linkfoco',
    to: '5521999990000', text: 'Oi, tudo bem?',
  });
  assert.equal(req.url, 'https://api.zernio.com/v2/messages');
  assert.equal(req.url, ZERNIO_SEND_URL);
  assert.equal(req.method, 'POST');
  assert.equal(req.headers.Authorization, 'Bearer chave-teste');
  assert.equal(req.headers['Idempotency-Key'], 'idem-1');
  assert.equal(req.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(req.body), {
    conversationId: 'conv1', accountId: 'acc-linkfoco', message: 'Oi, tudo bem?',
  });
  assert.equal(sanitizeZernioApiKey("'abc'"), 'abc');
  assert.equal(sanitizeZernioApiKey(undefined), '');
});
