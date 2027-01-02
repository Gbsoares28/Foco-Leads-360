# LinkFoco AI Sales Agent, Sprint 1

Base: main no PR #53 (merge 1be2c81). Painel na Vercel, backend Express no
AI Studio. Este sprint não cria custo novo, não guarda segredo em código e
não faz republish do backend.

## Auditoria resumida do existente

- Motor WhatsApp provado: webhook Zernio em coexistência aceita payload v1
  no topo e v2, trava o número do adestramento, ignora echo, deduplica por
  wamid, respeita janela de 24h, pausa manual e opt-out. Envio pela API v2
  do Zernio com chave saneada. Tudo isso foi preservado.
- A resposta era: intenções simples de uma palavra (`detectIntent`, 8
  intenções), ações determinísticas de aceite, pagamento e agendamento, e
  Gemini com prompt genérico usando a ficha comercial gravada. Sem
  validação de preço, link, artigo ou promessa antes do envio.
- `plans.ts` tinha preço certo (34,90, 59,90, 99,90) e limites de produto,
  mas o catálogo comercial completo (blocos, catálogo, formulário, QR,
  edições, assinatura no rodapé, Pix, anual) vivia duplicado em
  `local-intelligence.ts` e divergia dos limites de produto do Essencial
  (produto libera catálogo de 5, formulário e 1 QR dinâmico; o catálogo
  comercial vende Essencial sem catálogo, sem formulário e QR dinâmico
  avulso). O Sprint 1 não retira recurso de página já publicada: o
  catálogo de vendas manda na conversa e na recomendação, e a divergência
  de enforcement fica registrada aqui para decisão do Gabriel.
- Preço antigo de R$ 97 vivia em defaults de scripts, configurações, CRM e
  schema. Removido de todos os defaults e saneado na leitura de registros
  antigos, para não voltar de banco gravado.
- Central de Operações com 8 agentes, conversas e mensagens em
  `ops_conversations` e `ops_messages` com payload jsonb. Memória do lead
  e decisão estruturada usam esses payloads existentes, sem tabela nova:
  tabela nova só entraria por `src/db/schema.ts` e quebraria o runtime
  antes do provisionamento do banco de produção.

## O que entrou

- `src/lib/smart-business-name.ts`: Smart Business Name e Smart Grammar.
  Remove descritor de segmento e cauda de localização, devolve nome
  original, normalizado, artigo, nome de comunicação, correção manual,
  confiança e bairro. Contração de, em, para, por e a com artigo, e lugar
  com preposição certa (na Tijuca, no Méier, em Copacabana, do Rio de
  Janeiro, de Niterói). Na dúvida, artigo nulo e tratamento por vocês.
  Correção manual pode vir de `businesses.source_metadata.salesNameCorrection`
  ou da memória da conversa e sempre vence a inferência.
- `src/lib/plans.ts`: catálogo oficial de vendas como fonte única, com
  Pix de 5% cumulativo com anual de 10 meses, cartão em até 12x com juros
  da operadora, custo mensal com avulsos, recomendação do plano mais
  econômico que atende e inteligência de upgrade com economia calculada.
  Ficha comercial da Central e propostas do Local Intelligence agora leem
  daqui.
- `src/lib/sales-agent.ts`: 28 intenções com múltiplas por mensagem, 8
  etapas de conversa, próxima melhor ação, necessidade inferida,
  personalidade e expressões do Gabriel sem repetir, base de scripts
  oficiais versionada como referência, validador determinístico, memória
  por lead com resumo e saída estruturada.
- Validador antes de enviar, para texto do Gemini e para texto
  determinístico: preço confere com o catálogo, link pertence à empresa
  (prévia de outra empresa bloqueia), artigo certo, variável não
  preenchida bloqueia, promessa não autorizada bloqueia (sem juros,
  domínio próprio incluído, garantia de clientes ou vendas, edição
  ilimitada, posição no Google, afirmar ser o Gabriel), parcela exata
  bloqueia, R$ 97 bloqueia, travessão em texto comercial bloqueia.
  Reprovou o Gemini, sai o script determinístico seguro. Reprovou tudo,
  nada é enviado e a conversa pausa para o Gabriel.
- Integração no motor atual sem quebrar o fluxo provado: aceite continua
  registrando contrato e cobrança, pagamento continua mandando checkout
  oficial, agendamento continua usando a agenda da plataforma, opt-out
  encerra, pedido de humano, reclamação e cancelamento pausam para o
  Gabriel. A página oficial de planos é complemento em dúvida de preço ou
  planos, uma vez, não em toda mensagem.
- Painel: cartão da conversa na Central mostra nome de comunicação, etapa,
  intenções, plano recomendado, script, próxima ação, confiança,
  validação e resumo da memória. A mesma saída estruturada fica gravada
  na mensagem, na conversa e no evento da Central.

## Publicação

Front e backend compartilham o mesmo repositório. O merge atualiza o
painel na Vercel. O motor de WhatsApp roda no backend do AI Studio, então
o comportamento novo só vale em produção depois do pull e republish do
backend, que este sprint não faz.
