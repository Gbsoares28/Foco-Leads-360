import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  agendaSlots, buildInfinitepayCheckoutPayload, detectIntent, displayAgentName,
  isOptOutMessage, meetingConflicts, normalizeAgenda, normalizeInfinitepayHandle,
  parseInfinitepayCheck, parseInfinitepayWebhook, parseWhatsAppWebhook,
  validateInfinitepayAmount, whatsappSetupSteps, whatsappWindowOpen, WHATSAPP_WEBHOOK_URL,
} from '../src/lib/central-integracoes.ts';
import { AGENT_DEFINITIONS } from '../src/lib/central-operacoes.ts';

test('agente de publicação é Luiz com Z (cadastro antigo corrigido, renome preservado)', () => {
  assert.equal(AGENT_DEFINITIONS.find((a) => a.key === 'luis')?.defaultName, 'Luiz');
  assert.equal(displayAgentName('luis', 'Luis'), 'Luiz');
  assert.equal(displayAgentName('luis', ''), 'Luiz');
  assert.equal(displayAgentName('luis', 'Luiz Fernando'), 'Luiz Fernando');
  assert.equal(displayAgentName('aurora', 'Aurora'), 'Aurora');
});

test('checkout InfinitePay: preço do servidor, webhook e handle normalizado', () => {
  assert.equal(normalizeInfinitepayHandle('$minha.loja'), 'minha.loja');
  const payload = buildInfinitepayCheckoutPayload({
    handle: 'minha.loja', orderNsu: 'lfc-pedido-1-x', description: 'LinkFoco Negócio',
    amountCents: 5990, webhookUrl: 'https://linkfoco.vercel.app/api/webhooks/infinitepay',
    redirectUrl: 'https://linkfoco.vercel.app/central-operacoes?pagamento=retorno',
    customer: { name: 'Pet Shop', phone: '21999990000' },
  });
  assert.equal(payload.handle, 'minha.loja');
  assert.deepEqual(payload.items, [{ description: 'LinkFoco Negócio', price: 5990, quantity: 1 }]);
  assert.equal(payload.webhook_url, 'https://linkfoco.vercel.app/api/webhooks/infinitepay');
  assert.equal((payload.customer as Record<string, string>).phone_number, '+5521999990000');
});

test('confirmação InfinitePay valida valor (Pix -5%, cartão cheio, divergência revisa)', () => {
  const pix = parseInfinitepayCheck({ success: true, paid: true, amount: 5990, paid_amount: 5691, capture_method: 'pix' });
  assert.equal(validateInfinitepayAmount(5990, pix).valid, true);
  const card = parseInfinitepayCheck({ success: true, paid: true, amount: 5990, paid_amount: 5990, capture_method: 'credit_card' });
  assert.equal(validateInfinitepayAmount(5990, card).valid, true);
  const wrong = parseInfinitepayCheck({ success: true, paid: true, amount: 100, paid_amount: 100, capture_method: 'pix' });
  assert.equal(validateInfinitepayAmount(5990, wrong).valid, false);
  const unpaid = parseInfinitepayCheck({ success: true, paid: false });
  assert.equal(validateInfinitepayAmount(5990, unpaid).valid, false);
  assert.deepEqual(
    parseInfinitepayWebhook({ order_nsu: 'a', transaction_nsu: 'b', invoice_slug: 'c', event: 'paid' }),
    { orderNsu: 'a', transactionNsu: 'b', slug: 'c', event: 'paid' },
  );
});

test('webhook WhatsApp: mensagens, status, opt-out, intenção e janela de 24h', () => {
  const parsed = parseWhatsAppWebhook({
    entry: [{ changes: [{ value: {
      metadata: { phone_number_id: '123' },
      contacts: [{ wa_id: '5521999990000', profile: { name: 'Pet Shop' } }],
      messages: [{ id: 'wamid.1', from: '5521999990000', type: 'text', timestamp: '1', text: { body: 'Quanto custa o plano?' } }],
      statuses: [{ id: 'wamid.0', status: 'delivered', recipient_id: '5521999990000' }],
    } }] }],
  });
  assert.equal(parsed.messages[0].text, 'Quanto custa o plano?');
  assert.equal(parsed.messages[0].contactName, 'Pet Shop');
  assert.equal(parsed.statuses[0].status, 'delivered');
  assert.equal(isOptOutMessage('parar'), true);
  assert.equal(isOptOutMessage('Não quero mais receber'), true);
  assert.equal(isOptOutMessage('quero saber o preço'), false);
  assert.equal(detectIntent('quanto custa?'), 'preco');
  assert.equal(detectIntent('aceito, pode fechar'), 'aceite');
  assert.equal(detectIntent('quero agendar uma reunião'), 'agendar');
  assert.equal(detectIntent('me manda o link de pagamento'), 'pagamento');
  assert.equal(whatsappWindowOpen(new Date().toISOString()), true);
  assert.equal(whatsappWindowOpen(new Date(Date.now() - 25 * 3600000).toISOString()), false);
});

test('agenda própria: horários em Brasília, sem conflito, sem Google Calendar', () => {
  const agenda = normalizeAgenda({ weekdays: [1, 2, 3, 4, 5], startHour: 9, endHour: 12, slotMinutes: 60, bufferMinutes: 0 });
  // Segunda 2027-01-04 08:00 BRT = 11:00 UTC
  const slots = agendaSlots({ agenda, busy: [], from: new Date('2027-01-04T11:00:00Z'), limit: 3 });
  assert.deepEqual(slots, ['2027-01-04T12:00:00.000Z', '2027-01-04T13:00:00.000Z', '2027-01-04T14:00:00.000Z']);
  const busy = agendaSlots({
    agenda, from: new Date('2027-01-04T11:00:00Z'), limit: 2,
    busy: [{ startsAt: '2027-01-04T12:00:00Z', durationMinutes: 60 }],
  });
  assert.equal(busy[0], '2027-01-04T13:00:00.000Z');
  assert.equal(meetingConflicts({
    startsAt: '2027-01-04T12:30:00Z', durationMinutes: 60,
    existing: [{ startsAt: '2027-01-04T12:00:00Z', durationMinutes: 60, status: 'confirmada' }],
  }), true);
  assert.equal(meetingConflicts({
    startsAt: '2027-01-04T13:00:00Z', durationMinutes: 60,
    existing: [{ startsAt: '2027-01-04T12:00:00Z', durationMinutes: 60, status: 'cancelada' }],
  }), false);
});

test('estrutura: tabelas no schema, webhooks registrados, sem erro de Google Calendar', () => {
  const schema = readFileSync(new URL('../src/db/schema.ts', import.meta.url), 'utf8');
  assert.match(schema, /ops_conversations/);
  assert.match(schema, /ops_messages/);
  const actions = readFileSync(new URL('../src/db/central-actions.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(actions, /Falta: Conta Google Calendar|Google Calendar não conectado/);
  assert.match(actions, /Agenda da plataforma/);
  const server = readFileSync(new URL('../server.ts', import.meta.url), 'utf8');
  assert.match(server, /registerCentralWebhookRoutes/);
  const module_ = readFileSync(new URL('../src/db/central-pagamentos-whatsapp.ts', import.meta.url), 'utf8');
  assert.match(module_, /\/api\/webhooks\/infinitepay/);
  assert.match(module_, /\/api\/webhooks\/whatsapp/);
  assert.match(module_, /x-hub-signature-256/);
  // Segredos nunca no front
  const view = readFileSync(new URL('../src/views/CentralOperacoesView.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(view, /WHATSAPP_ACCESS_TOKEN|INFINITEPAY_HANDLE|APP_SECRET/);
  assert.match(view, /WhatsApp com IA/);
  assert.match(view, /Pausar IA e assumir/);
});

test('cartões de minisites: abrir site/prévia e editar projeto sem vazar', () => {
  const view = readFileSync(new URL('../src/views/MinisitesView.tsx', import.meta.url), 'utf8');
  assert.match(view, /Abrir site/);
  assert.match(view, /Abrir prévia/);
  assert.match(view, /Editar projeto/);
  assert.match(view, /\/minisites\/\$\{item\.id\}\/editar/);
  assert.match(view, /whitespace-nowrap shrink-0/);
});

test('guia WhatsApp: status real por etapa, sem simular conectado', () => {
  const none = whatsappSetupSteps({});
  assert.equal(none.find((s) => s.id === 'app-meta')?.status, 'concluida');
  assert.equal(none.find((s) => s.id === 'numero-teste')?.status, 'acao_gabriel');
  assert.equal(none.find((s) => s.id === 'secrets')?.status, 'pendente');
  assert.match(none.find((s) => s.id === 'secrets')?.detail || '', /WHATSAPP_ACCESS_TOKEN/);
  assert.equal(none.find((s) => s.id === 'numero-real')?.status, 'acao_gabriel');
  assert.match(none.find((s) => s.id === 'numero-real')?.detail || '', /96691-6592/);
  assert.equal(WHATSAPP_WEBHOOK_URL, 'https://linkfoco.vercel.app/api/webhooks/whatsapp');

  const all = whatsappSetupSteps({
    WHATSAPP_ACCESS_TOKEN: true, WHATSAPP_PHONE_NUMBER_ID: true,
    WHATSAPP_VERIFY_TOKEN: true, WHATSAPP_APP_SECRET: true,
  });
  assert.equal(all.find((s) => s.id === 'secrets')?.status, 'concluida');
  assert.equal(all.find((s) => s.id === 'webhook')?.status, 'concluida');
  // Número real continua dependendo dele mesmo com credenciais presentes.
  assert.equal(all.find((s) => s.id === 'numero-real')?.status, 'acao_gabriel');
});

test('integrações: login da equipe conectado sem Firebase; WhatsApp com guia', () => {
  const server = readFileSync(new URL('../server.ts', import.meta.url), 'utf8');
  const central = readFileSync(new URL('../src/db/central-actions.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(server, /id: 'firebase', name: 'Firebase Auth'/);
  assert.match(server, /id: 'login-equipe'.*connected: true/);
  assert.match(central, /id: 'login-equipe'.*status: 'conectada'/);
  assert.match(server, /\/api\/integracoes\/whatsapp\/test/);
  assert.match(server, /setup: whatsappSetup\(\)/);
  assert.match(central, /setup: whatsappSetup\(\)/);
});
