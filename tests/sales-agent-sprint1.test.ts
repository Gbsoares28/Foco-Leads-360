import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  PLANS, planCatalogText, planMonthlyCost, planQuote, recommendPlan,
  upgradeComparison,
} from '../src/lib/plans.ts';
import {
  businessWithPreposition, contractPreposition, placeWithPreposition,
  smartBusinessName,
} from '../src/lib/smart-business-name.ts';
import {
  SALES_SCRIPTS, buildSalesFallbackReply, buildSalesPrompt,
  conversationStage, decideSalesReply, detectSalesIntents,
  mergeSalesMemory, nextBestAction, pickExpression, renderSalesScript,
  validateSalesReply,
} from '../src/lib/sales-agent.ts';
import { interpolateScriptVariables } from '../src/lib/default-scripts.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// ---------- Smart Business Name ----------
test('nome inteligente: exemplos oficiais do brief', () => {
  const dog = smartBusinessName({ name: 'Pet Shop na Tijuca Dog Lândia' });
  assert.equal(dog.communicationName, 'Dog Lândia');
  assert.equal(dog.article, 'a');
  assert.equal(dog.communicationNameWithArticle, 'a Dog Lândia');
  assert.equal(dog.originalName, 'Pet Shop na Tijuca Dog Lândia');
  assert.equal(dog.neighborhood, 'tijuca');

  const nosso = smartBusinessName({ name: 'Nosso Pet Favorito – Pet Shop Tijuca' });
  assert.equal(nosso.communicationName, 'Nosso Pet Favorito');
  assert.equal(nosso.article, 'o');

  const toco = smartBusinessName({ name: 'Pet Shop Pet do Toco' });
  assert.equal(toco.communicationNameWithArticle, 'o Pet do Toco');

  const cavet = smartBusinessName({ name: 'CAVET – Centro de Atendimento Veterinário Tijuca' });
  assert.equal(cavet.communicationNameWithArticle, 'a Cavet');

  const tijucaVet = smartBusinessName({ name: 'Clínica Veterinária Tijuca Vet' });
  assert.equal(tijucaVet.communicationName, 'Tijuca Vet');
  assert.ok(tijucaVet.article);
});

test('nome inteligente: dúvida vira neutro vocês e correção manual vence', () => {
  const duvida = smartBusinessName({ name: 'XYZ' });
  assert.equal(duvida.article, null);
  assert.equal(duvida.neutral, true);
  assert.equal(businessWithPreposition('de', duvida), 'vocês');

  const manual = smartBusinessName({
    name: 'Pet Shop na Tijuca Dog Lândia',
    manualCorrection: { communicationName: 'Dog Lândia da Tijuca', article: 'a' },
  });
  assert.equal(manual.manualCorrection, true);
  assert.equal(manual.confidence, 1);
  assert.equal(manual.communicationName, 'Dog Lândia da Tijuca');

  const soSeo = smartBusinessName({ name: 'Pet Shop' });
  assert.equal(soSeo.neutral, true);
});

test('gramática: contrações e lugares', () => {
  assert.equal(contractPreposition('de', 'a'), 'da');
  assert.equal(contractPreposition('de', 'o'), 'do');
  assert.equal(contractPreposition('em', 'a'), 'na');
  assert.equal(contractPreposition('em', 'o'), 'no');
  assert.equal(contractPreposition('para', 'a'), 'pra');
  assert.equal(contractPreposition('para', 'o'), 'pro');
  assert.equal(contractPreposition('por', 'a'), 'pela');
  assert.equal(contractPreposition('por', 'o'), 'pelo');
  assert.equal(placeWithPreposition('em', 'Tijuca'), 'na Tijuca');
  assert.equal(placeWithPreposition('em', 'Méier'), 'no Méier');
  assert.equal(placeWithPreposition('em', 'Copacabana'), 'em Copacabana');
  assert.equal(placeWithPreposition('de', 'Rio de Janeiro'), 'do Rio de Janeiro');
  assert.equal(placeWithPreposition('de', 'Niterói'), 'de Niterói');
});

// ---------- Catálogo oficial ----------
test('catálogo: preços, Pix, anual e limites oficiais', () => {
  assert.deepEqual(PLANS.map((p) => p.priceCents), [3490, 5990, 9990]);
  assert.equal(planQuote('essencial').monthlyPixCents, 3316);
  assert.equal(planQuote('essencial').annualCents, 34900);
  assert.equal(planQuote('essencial', 'anual', 'pix').totalCents, 33155);
  assert.equal(planQuote('negocio').monthlyPixCents, 5691);
  assert.equal(planQuote('negocio', 'anual', 'pix').totalCents, 56905);
  assert.equal(planQuote('pro').monthlyPixCents, 9491);
  assert.equal(planQuote('pro', 'anual', 'pix').totalCents, 94905);
  assert.match(planQuote('pro').cardNote, /12x com juros da operadora/);

  const [essencial, negocio, pro] = PLANS;
  assert.deepEqual(
    [essencial.sales.blocks, essencial.sales.catalogProducts, essencial.sales.contactForm,
      essencial.sales.includedEditsPerMonth, essencial.sales.dynamicQrIncluded,
      essencial.sales.dynamicQrAddonCents, essencial.sales.extraEditCents,
      essencial.sales.footerSignature],
    [10, 0, false, 0, 0, 990, 2900, true],
  );
  assert.deepEqual(
    [negocio.sales.blocks, negocio.sales.catalogProducts, negocio.sales.contactForm,
      negocio.sales.includedEditsPerMonth, negocio.sales.dynamicQrIncluded, negocio.sales.footerSignature],
    [20, 10, true, 1, 2, false],
  );
  assert.deepEqual(
    [pro.sales.blocks, pro.sales.catalogProducts, pro.sales.contactForm,
      pro.sales.includedEditsPerMonth, pro.sales.dynamicQrIncluded, pro.sales.footerSignature],
    [35, 30, true, 3, 5, false],
  );
  assert.match(planCatalogText(), /R\$ 33,16/);
  assert.doesNotMatch(planCatalogText(), /97/);
});

test('recomendação: plano mais econômico que atende', () => {
  assert.equal(recommendPlan({}).planId, 'essencial');
  assert.equal(recommendPlan({ blocks: 15 }).planId, 'negocio');
  assert.equal(recommendPlan({ blocks: 30 }).planId, 'pro');
  assert.equal(recommendPlan({ catalogProducts: 5 }).planId, 'negocio');
  assert.equal(recommendPlan({ catalogProducts: 20 }).planId, 'pro');
  assert.equal(recommendPlan({ contactForm: true }).planId, 'negocio');
  assert.equal(recommendPlan({ wantsNoFooterSignature: true }).planId, 'negocio');
  assert.equal(recommendPlan({ dynamicQr: 1 }).planId, 'essencial'); // avulso 9,90 compensa
  assert.equal(planMonthlyCost('essencial', { dynamicQr: 1 }).totalMonthlyCents, 4480);
  assert.equal(recommendPlan({ blocks: 40 }).exceedsCatalog, true);
});

test('upgrade: economia calculada dos exemplos oficiais', () => {
  const um = upgradeComparison('essencial', { editsPerMonth: 1 });
  assert.equal(um.current.totalMonthlyCents, 6390);
  assert.equal(um.recommended.planId, 'negocio');
  assert.equal(um.savingsCents, 400);
  assert.match(um.explanation, /R\$ 63,90/);
  assert.match(um.explanation, /economia de R\$ 4,00/);

  const tres = upgradeComparison('negocio', { editsPerMonth: 3 });
  assert.equal(tres.current.totalMonthlyCents, 11790);
  assert.equal(tres.recommended.planId, 'pro');
  assert.equal(tres.savingsCents, 1800);
  assert.match(tres.explanation, /R\$ 117,90/);
  assert.match(tres.explanation, /economia de R\$ 18,00/);
});

// ---------- Intenções, etapa e próxima ação ----------
test('intenções: todas as do brief e múltiplas por mensagem', () => {
  const cases: Array<[string, string]> = [
    ['Oi, tudo bem?', 'saudacao'], ['quanto custa?', 'preco'],
    ['quero ver a prévia', 'previa'], ['qual a diferença dos planos?', 'planos'],
    ['como funciona no Google?', 'tecnica'], ['dá pra personalizar as cores?', 'personalizacao'],
    ['quem edita a página?', 'edicao'], ['tem domínio próprio?', 'dominio'],
    ['hospedagem está inclusa?', 'hospedagem'], ['aceita Pix?', 'pagamento'],
    ['tem catálogo de produtos?', 'catalogo'], ['QR Code dinâmico?', 'qr'],
    ['tem desconto?', 'desconto'], ['tá caro', 'objecao_preco'],
    ['isso é golpe?', 'objecao_confianca'], ['já tenho Instagram', 'objecao_necessidade'],
    ['vou pensar', 'objecao_momento'], ['quero contratar', 'contratacao'],
    ['quero trocar a foto', 'alteracao'], ['quero cancelar o plano', 'cancelamento'],
    ['quero upgrade de plano', 'upgrade'], ['quero falar com o Gabriel', 'humano'],
    ['a página não funciona', 'reclamacao'], ['sem interesse', 'desinteresse'],
    ['parar', 'opt_out'], ['já paguei, e agora?', 'pos_venda'],
    ['asdf qwer', 'ambigua'],
  ];
  for (const [text, expected] of cases) {
    assert.equal(detectSalesIntents(text).primary, expected, text);
  }
  const multi = detectSalesIntents('Oi, quanto custa o plano com catálogo e QR?');
  assert.ok(multi.intents.includes('preco'));
  assert.ok(multi.intents.includes('catalogo'));
  assert.ok(multi.intents.includes('qr'));
});

test('etapa e próxima ação determinísticas', () => {
  assert.equal(conversationStage({ intents: ['saudacao'] }), 'abertura');
  assert.equal(conversationStage({ intents: ['tecnica'], historyCount: 2 }), 'respondeu');
  assert.equal(conversationStage({ intents: ['previa'] }), 'previa');
  assert.equal(conversationStage({ intents: ['preco'] }), 'preco_fechamento');
  assert.equal(conversationStage({ intents: ['objecao_preco'] }), 'objecoes');
  assert.equal(conversationStage({ intents: ['saudacao'], historyCount: 3, daysSinceLastReply: 3 }), 'follow_up');
  assert.equal(conversationStage({ intents: ['pos_venda'], isClient: true }), 'pos_venda');
  assert.equal(conversationStage({ intents: ['pos_venda'], isClient: true, referralAsked: true }), 'indicacoes');
  assert.equal(nextBestAction({ primary: 'opt_out', stage: 'abertura' }), 'encerrar_opt_out');
  assert.equal(nextBestAction({ primary: 'humano', stage: 'respondeu' }), 'pausar_para_humano');
  assert.equal(nextBestAction({ primary: 'contratacao', stage: 'preco_fechamento' }), 'fechar_contratacao');
  assert.equal(nextBestAction({ primary: 'ambigua', stage: 'respondeu' }), 'pedir_clareza');
});

// ---------- Scripts e voz ----------
test('scripts oficiais: sem travessão, sem 97, sem afirmar ser o Gabriel', () => {
  assert.ok(SALES_SCRIPTS.length >= 20);
  for (const script of SALES_SCRIPTS) {
    assert.doesNotMatch(script.body, /—|–/, script.id);
    assert.doesNotMatch(script.body, /R\$\s*97/, script.id);
    assert.doesNotMatch(script.body.toLowerCase(), /sou o gabriel|aqui é o gabriel/, script.id);
    assert.doesNotMatch(script.body.toLowerCase(), /sem juros|edição ilimitada|clientes garantidos/, script.id);
  }
  const ids = SALES_SCRIPTS.map((s) => s.id);
  for (const id of ['abertura', 'sem-site', 'com-site', 'instagram', 'boas-avaliacoes',
    'previa', 'depois-visualizou', 'valores', 'fechamento', 'interessado']) {
    assert.ok(ids.includes(id), id);
  }
});

test('expressões do Gabriel não repetem até esgotar', () => {
  const used: string[] = [];
  for (let i = 0; i < 8; i++) {
    const expression = pickExpression('lead-1', used);
    assert.ok(!used.includes(expression));
    used.push(expression);
  }
});

test('página oficial é complemento, não vai em toda mensagem', () => {
  const input = {
    text: 'quanto custa?', businessName: 'Pet Shop na Tijuca Dog Lândia',
    previewUrl: 'https://linkfoco.vercel.app/demo/dog-landia', historyCount: 2,
  };
  const first = buildSalesFallbackReply(decideSalesReply(input), input);
  assert.match(first, /agenciafeedemfoco360\.vercel\.app\/#planos/);
  const again = {
    ...input,
    memory: { linksSent: ['https://agenciafeedemfoco360.vercel.app/#planos'] },
  };
  assert.doesNotMatch(buildSalesFallbackReply(decideSalesReply(again), again), /agenciafeedemfoco/);
  const tecnica = { ...input, text: 'tem hospedagem inclusa?' };
  assert.doesNotMatch(buildSalesFallbackReply(decideSalesReply(tecnica), tecnica), /agenciafeedemfoco/);
});

// ---------- Validador ----------
const smartDog = smartBusinessName({ name: 'Pet Shop na Tijuca Dog Lândia' });
const previewDog = 'https://linkfoco.vercel.app/demo/dog-landia';

test('validador: aprova resposta correta da própria empresa', () => {
  const ok = validateSalesReply(
    `A prévia da Dog Lândia está aqui: ${previewDog}. O Negócio sai por R$ 59,90/mês, ou R$ 56,91 no Pix.`,
    { smart: smartDog, previewUrl: previewDog },
  );
  assert.equal(ok.ok, true, JSON.stringify(ok.issues));
});

test('validador: bloqueia link e nome de outra empresa', () => {
  const outroLink = validateSalesReply(
    'Olha a prévia: https://linkfoco.vercel.app/demo/nosso-pet-favorito',
    { smart: smartDog, previewUrl: previewDog },
  );
  assert.equal(outroLink.ok, false);
  assert.ok(outroLink.issues.some((i) => i.code === 'link-de-outra-empresa'));

  const outroNome = validateSalesReply('A página do Nosso Pet Favorito ficou pronta.', {
    smart: smartDog, previewUrl: previewDog, forbiddenNames: ['Nosso Pet Favorito'],
  });
  assert.equal(outroNome.ok, false);
});

test('validador: bloqueia preço errado, 97, parcela exata e promessa', () => {
  const cases = [
    'Sai por R$ 97/mês.',
    'Sai por R$ 45,00/mês.',
    'Cartão em 12x de R$ 5,00 sem juros.',
    'Domínio próprio incluído no plano.',
    'Garantia de clientes novos todo mês.',
    'Edição ilimitada pra vocês.',
    'Oi {nome}, sua prévia chegou.',
    'Aqui é o Gabriel, da LinkFoco.',
    'A página do Dog Lândia ficou pronta.',
    'Valor especial pra vocês — só hoje.',
  ];
  for (const text of cases) {
    const result = validateSalesReply(text, { smart: smartDog, previewUrl: previewDog });
    assert.equal(result.ok, false, text);
  }
});

// ---------- Decisão, fallback, prompt e memória ----------
test('decisão estruturada completa e fallback sempre válido', () => {
  const messages = [
    'Oi', 'quanto custa?', 'quero ver a prévia', 'tá caro', 'já tenho Instagram',
    'tem domínio próprio?', 'preciso de catálogo com 20 produtos',
    'quero contratar o negócio', 'asdf', 'sem interesse', 'parar',
  ];
  for (const text of messages) {
    const input = {
      text, businessName: 'Pet Shop na Tijuca Dog Lândia',
      previewUrl: previewDog, historyCount: 2,
    };
    const decision = decideSalesReply(input);
    assert.ok(decision.intents.length >= 1);
    assert.ok(decision.stageLabel);
    assert.ok(decision.nextAction);
    assert.ok(decision.scriptId);
    assert.ok(decision.sources.length >= 2);
    const reply = buildSalesFallbackReply(decision, input);
    const validation = validateSalesReply(reply, { smart: decision.smartName, previewUrl: previewDog });
    assert.equal(validation.ok, true, `${text}: ${reply} ${JSON.stringify(validation.issues)}`);
  }
  const catalogo = decideSalesReply({
    text: 'preciso de catálogo com 20 produtos', businessName: 'Dog Lândia',
  });
  assert.equal(catalogo.recommendedPlan, 'pro');
});

test('prompt do Gemini carrega catálogo, artigo, script e rédeas', () => {
  const input = {
    text: 'quanto custa?', businessName: 'Pet Shop na Tijuca Dog Lândia',
    previewUrl: previewDog, historyCount: 1,
  };
  const decision = decideSalesReply(input);
  const prompt = buildSalesPrompt({
    decision, input, historyText: '', facts: ['Empresa: Dog Lândia'], expression: 'Opa, tudo certo?',
  });
  assert.match(prompt, /a Dog Lândia/);
  assert.match(prompt, /R\$ 34,90/);
  assert.match(prompt, /Nunca afirme ser o Gabriel/);
  assert.match(prompt, /com juros da operadora/);
  assert.doesNotMatch(prompt, /R\$\s*97/);
});

test('memória por lead acumula objeção, preço, link, etapa e resumo', () => {
  const decision = decideSalesReply({
    text: 'tá caro', businessName: 'Pet Shop na Tijuca Dog Lândia', previewUrl: previewDog,
  });
  const memory = mergeSalesMemory(null, {
    businessName: decision.smartName,
    objections: ['objecao_preco'],
    recommendedPlan: decision.recommendedPlan,
    presentedPricesCents: [3490],
    linksSent: [previewDog],
    stage: decision.stage,
    nextAction: decision.nextAction,
    lastIntents: decision.intents,
  });
  assert.match(memory.summary, /a Dog Lândia/);
  assert.match(memory.summary, /R\$ 34,90/);
  const again = mergeSalesMemory(memory, { presentedPricesCents: [3490, 5990] });
  assert.deepEqual(again.presentedPricesCents, [3490, 5990]);
  assert.deepEqual(again.objections, ['objecao_preco']);
});

// ---------- Integração e remoção do 97 ----------
test('R$ 97 fora de scripts e respostas ativas', () => {
  for (const path of [
    'src/lib/default-scripts.ts', 'src/db/crm-repositories.ts', 'src/db/schema.ts',
    'src/views/ConfiguracoesView.tsx', 'src/views/CrmPipelineView.tsx',
    'src/views/ScriptsView.tsx', 'src/lib/script-origem.ts',
    'src/db/central-pagamentos-whatsapp.ts',
  ]) {
    assert.doesNotMatch(read(path), /R\$ 97/, path);
  }
  const interpolated = interpolateScriptVariables('{preco_site}', { preco_site: 'R$ 97/mês' });
  assert.doesNotMatch(interpolated, /97/);
  assert.match(interpolated, /34,90/);
});

test('motor WhatsApp integra validador, memória e saída estruturada sem quebrar travas', () => {
  const motor = read('src/db/central-pagamentos-whatsapp.ts');
  assert.match(motor, /decideSalesReply/);
  assert.match(motor, /validateSalesReply/);
  assert.match(motor, /salesMemory: reply\.sales\.memory/);
  assert.match(motor, /salesAgent: reply\.sales/);
  assert.match(motor, /validacao-bloqueou/);
  assert.match(motor, /cartão em até 12x com juros da operadora/);
  // Fluxo provado preservado.
  assert.match(motor, /parseZernioWebhook/);
  assert.match(motor, /conversation\.paused === true/);
  assert.match(motor, /conversation\.optedOut === true/);
  assert.match(motor, /whatsappWindowOpen/);
  const zernio = read('src/lib/zernio-whatsapp.ts');
  assert.match(zernio, /ADIESTRAMENTO_PHONE/);
  assert.match(zernio, /payload v1|v1 REAL/);
});

test('painel da Central mostra a decisão do Sales Agent', () => {
  const view = read('src/views/CentralOperacoesView.tsx');
  assert.match(view, /Sales Agent/);
  assert.match(view, /salesAgent\.stageLabel/);
  assert.match(view, /salesMemory\?\.summary/);
});

test('script renderizado usa nome com artigo e preço do catálogo', () => {
  const script = SALES_SCRIPTS.find((s) => s.id === 'abertura')!;
  const text = renderSalesScript(script, { smart: smartDog, previewUrl: previewDog });
  assert.match(text, /perfil da Dog Lândia/);
  assert.doesNotMatch(text, /\{/);
});
