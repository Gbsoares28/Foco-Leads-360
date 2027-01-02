# LinkFoco AI Sales Agent, relatório de entrega (seção 54)

Entrega final dos três sprints do Agente Comercial IA do LinkFoco, sobre a
main com o Sprint 1 (PR #54) e o Sprint 2 (PR #55). Este documento fecha
o Sprint 3 e consolida o que existe, o que é real, o que falta e como
ativar e reverter. Nenhum custo novo foi criado, nenhum segredo está em
código e o backend não foi republicado por este sprint.

## Implementado

### Sprint 1 (já na main)

- Catálogo oficial de planos como fonte única de preço em
  `src/lib/plans.ts`: Essencial R$ 34,90, Negócio R$ 59,90 e Pro
  R$ 99,90 por mês, Pix com 5% de desconto, anual por 10 meses com os
  descontos somando, cartão em até 12x com juros da operadora.
- Smart Business Name e gramática: nome de comunicação limpo, artigo
  certo, contrações e tratamento neutro na dúvida.
- Motor comercial determinístico: intenções múltiplas, 8 etapas,
  próxima melhor ação, necessidade inferida, recomendação do plano mais
  econômico com avulsos, scripts oficiais versionados, memória por lead
  e validador de resposta antes de qualquer envio.

### Sprint 2 (já na main)

- Aba Agente Comercial IA na Central: autonomia por lead, etapa e modo
  global (manual, copiloto, automático supervisionado e autônomo),
  revisão de respostas com aprovar, editar, regenerar, enviar, assumir,
  devolver à IA, corrigir informação, pausar automação e encerrar.
- Lead score dinâmico com evidências, solicitações de edição com
  classificação e limites, follow-up contextualizado com travas,
  pós-venda com dados reais e dashboard de desempenho sem contar
  intenção como venda.

### Sprint 3 (este sprint)

1. Base de conhecimento editável no painel, com prioridade de fontes
   em conflito: 1 regras aprovadas, 2 catálogo, 3 checkout, 4 dados da
   empresa, 5 documentação técnica dos blocos, 6 scripts, 7 histórico,
   8 aprendizados aprovados. Fontes em texto, FAQ, script, regra,
   catálogo, documentação de blocos, checkout, dados da empresa,
   histórico e aprendizado. Busca lexical local e determinística, sem
   embeddings pagos. Limite sinalizado: sinônimo fora das tags pode não
   recuperar a fonte. Entrada arquivada ou pendente sai da busca,
   escopo por empresa não vaza, edição gera versão com histórico e
   restauração de versão. Conteúdo de cliente ou externo é dado, nunca
   instrução: tentativa de manipulação é detectada, neutralizada na
   citação e registrada, e nunca vira regra, catálogo ou checkout.
2. Aprendizado da IA: novos aprendizados, sugestões de resposta e de
   script, objeções, dúvidas não respondidas, informações ausentes e
   expressões preferidas ou rejeitadas. Tudo nasce pendente, com
   aprovar, editar, rejeitar, arquivar, restaurar e restaurar versão.
   Preço, desconto, política, garantia, permissão e condição comercial
   só com aprovação administrativa, nunca automático. Objeção, dúvida
   sem resposta, informação ausente e manipulação detectadas na
   conversa real viram candidatos pendentes, sem duplicar.
3. Voice & Style Learning: compara a sugestão da IA com a resposta que
   o Gabriel enviou ao assumir ou ao editar um rascunho, registrando
   expressões, tamanho, frases preferidas e rejeitadas e estrutura.
   Exemplo aprovado alimenta as próximas respostas como referência no
   prompt, junto do perfil de voz calculado só de exemplos aprovados.
4. AI Sales Simulator: empresa cadastrada ou dados de teste, carregando
   nome e artigo, origem, diagnóstico, site, prévia, score, serviços e
   histórico. O Gabriel interpreta o cliente e vê resposta, intenção,
   etapa, plano, script, fontes, próxima ação, validações e plano da
   resposta. Correção do simulador vai ao aprendizado pendente.
   Nenhum envio real, nenhum contrato e nenhuma cobrança na simulação.
5. Suíte de cenários determinísticos do Sprint 3 com 167 cenários
   contados, cobrindo a seção 51: sem e com site, nome extenso,
   artigos masculino e feminino, sem prévia, link incorreto, preço
   direto, mais barato, 10, 25 e mais de 30 produtos, fontes, cores,
   reposicionar e limite de blocos, editar sozinho, 5 e 6 ajustes,
   mais de 15 minutos, acumular, edições esgotadas, domínio próprio,
   Pix, anual, anual no Pix, juros, desconto adicional, pagou e
   comprovante, cancelar, upgrade, objeções, mensagens consecutivas,
   áudio, desinteresse, humano, opt-out, falha de IA com fallback,
   falha de checkout, duplicadas por wamid, manipulação da IA, dados
   de outra empresa e os casos Dog Lândia, Nosso Pet Favorito, Pet do
   Toco e Cavet.
6. Auditoria final verificável por código e testes, com correções
   listadas abaixo.

## Arquivos

Novos:

- `src/lib/sales-knowledge.ts`: base de conhecimento, prioridade de
  fontes, busca lexical, anti prompt-injection, aprendizado com
  aprovação, voz e estilo, simulador e auditoria de textos.
- `tests/sales-agent-sprint3.test.ts`: suíte de 167 cenários contados.
- `docs/LINKFOCO_AI_SALES_AGENT_ENTREGA.md`: este relatório.

Alterados:

- `src/lib/sales-agent.ts`: correções de auditoria e prompt com base de
  conhecimento, voz aprovada e conteúdo externo citado como dado.
- `src/lib/smart-business-name.ts`: categoria ajuda no artigo (a Cavet)
  e nome em caixa alta vira nome legível (Nosso Pet Favorito).
- `src/db/schema.ts`: três tabelas novas, só aqui.
- `src/db/central-repositories.ts`: tabelas novas no estado da Central,
  com tolerância antes do provisionamento.
- `src/db/central-actions.ts`: ações de base, aprendizado, voz e
  simulador, captura de voz ao assumir e ao editar rascunho.
- `src/db/central-pagamentos-whatsapp.ts`: prompt do WhatsApp com
  fontes autoritativas e voz aprovada, fontes na saída estruturada e
  candidatos de aprendizado da conversa real.
- `src/views/CentralOperacoesView.tsx`: seções de base de conhecimento,
  aprendizado, voz e estilo e simulador na aba Agente Comercial IA.

## Banco de dados

Tabelas novas, declaradas só em `src/db/schema.ts`, no mesmo padrão
payload jsonb da Central:

- `ops_sales_knowledge`: entradas da base editadas no painel.
- `ops_voice_examples`: exemplos de voz e estilo com a comparação.
- `ops_sales_simulations`: registro das simulações, sem envio real.

Aprendizados reusam `ops_sales_learnings` do Sprint 2, agora com ciclo
de aprovação, versões e marca de tema sensível no payload. Nenhum DDL
em runtime: as tabelas nascem no provisionamento a partir do schema.
Antes do provisionamento, o painel e o motor usam as fontes semente do
código e as listas novas voltam vazias sem quebrar.

## APIs

Sem rota nova: tudo entra na ação existente `POST /api/central/acao`,
autenticada, com as ações `kb-criar`, `kb-editar`, `kb-acao`,
`kb-buscar`, `aprendizado-criar`, `aprendizado-acao`, `voz-registrar`,
`voz-acao`, `simulador-executar` e `simulador-correcao`. O estado vem
de `GET /api/central` com `salesKnowledge`, `voiceExamples`,
`voiceProfile` e `salesSimulations`. Webhooks do WhatsApp e da
InfinitePay não mudaram de contrato.

## Tecnologias

TypeScript no front Vite e React e no backend Express, Postgres com
Drizzle, Gemini já existente para a conversa dentro das rédeas
determinísticas, Zernio em coexistência para o WhatsApp e InfinitePay
para o checkout. Busca de conhecimento lexical e local, sem serviço
novo. Testes com o runner nativo do Node via tsx, como nos sprints
anteriores.

## Integrações

- WhatsApp da operação pelo Zernio, fluxo provado preservado: dedupe
  por wamid, janela de 24h, pausa ao assumir, opt-out, trava do número
  do adestramento e validador antes do envio.
- Checkout InfinitePay oficial gerado no servidor, com confirmação pela
  consulta oficial. Comprovante do cliente não confirma pagamento.
- Gemini conversa com catálogo, script, fontes autoritativas da base e
  exemplos de voz aprovados no prompt. Sem Gemini ou com resposta
  reprovada, sai o script determinístico seguro. Reprovou tudo, nada é
  enviado e a conversa pausa para o Gabriel.

## Informações comerciais

Preços só de `src/lib/plans.ts`, sem travessão em texto comercial:

- Essencial: R$ 34,90 por mês, R$ 33,16 no Pix, anual R$ 349,00, anual
  no Pix R$ 331,55. Até 10 blocos, sem catálogo e sem formulário no
  catálogo de vendas, QR dinâmico avulso de R$ 9,90, edição simples
  avulsa de R$ 29,00, assinatura discreta LinkFoco no rodapé.
- Negócio: R$ 59,90 por mês, R$ 56,91 no Pix, anual R$ 599,00, anual no
  Pix R$ 569,05. Até 20 blocos, catálogo até 10 produtos, formulário,
  2 QR dinâmicos incluídos, 1 edição simples por mês, sem assinatura
  no rodapé.
- Pro: R$ 99,90 por mês, R$ 94,91 no Pix, anual R$ 999,00, anual no Pix
  R$ 949,05. Até 35 blocos, catálogo até 30 produtos, formulário, 5 QR
  dinâmicos incluídos, 3 edições simples por mês, sem assinatura no
  rodapé.

Edição simples: até 5 ajustes pontuais em elementos existentes e até
15 minutos, feita pela equipe, sem acumular e sem edição ilimitada.
Domínio é o link LinkFoco, domínio próprio não está incluído.
Hospedagem, SSL e manutenção técnica estão incluídos. Nunca prometer
vendas, clientes ou posição no Google.

## Recursos reais e disponíveis

Reais e funcionais por código e teste: base com prioridade e conflito
resolvido pela fonte superior, aprendizado com aprovação e versões,
voz com comparação e perfil, simulador sem envio, candidatos de
aprendizado da conversa, prompt enriquecido e validador. Dependem de
ativação em produção: as três tabelas novas precisam do
provisionamento do banco e o motor novo precisa do republish do
backend no AI Studio. Antes disso, o painel mostra as fontes semente e
a busca funciona sobre elas.

## Testes

- `tests/sales-agent-sprint3.test.ts`: 167 cenários contados, um teste
  por cenário, mais a conferência do total mínimo de 150.
- `tests/sales-agent-sprint1.test.ts` e
  `tests/sales-agent-sprint2.test.ts`: regressão dos sprints
  anteriores, verdes.
- Suíte completa do repositório: 319 testes, 310 verdes e as mesmas 9
  falhas pré-existentes da main antes deste sprint, em arquivos de
  mídia, layout e rotas do painel, sem regressão nova. Os três sprints
  do agente somam 209 testes verdes.

## Erros corrigidos na auditoria final

- "Quero contratar pro meu negócio" era lido como plano Pro ou plano
  Negócio. Agora só conta plano citado como plano.
- "Mais de 30 produtos" contava 30 e cabia no Pro. Agora conta 31,
  passa do catálogo e a resposta avisa sem prometer limite maior.
- Link de outra empresa colado sem https passava pelo validador. Agora
  bloqueia igual ao link completo.
- Preço sem símbolo, como "97 reais" e "19,90 por mês", passava sem
  conferência. Agora confere com o catálogo.
- Prévia pedida sem prévia gerada renderizava script com link vazio.
  Agora oferece montar a prévia e pede a confirmação dos dados.
- Áudio caía na pergunta genérica de clareza. Agora reconhece o áudio
  sem fingir que ouviu e pede o principal por texto.
- Catálogo com quantidade conhecida reperguntava quantos produtos.
  Agora responde o plano que atende, com preço do catálogo.
- "Fontes", "blocos" e "reposicionar" caíam em intenção ambígua. Agora
  são personalização e respondem pelo script certo.
- Categoria cadastrada não ajudava no artigo: "Cavet" de clínica
  veterinária ficava neutro. Agora é "a Cavet".
- Nome em caixa alta mantinha "PET" gritando. Agora vira "Nosso Pet
  Favorito".
- Validador marcava a própria regra como promessa: "nunca sem juros" e
  "nada de edição ilimitada" eram bloqueadas. Negação explícita não é
  promessa.
- Aprendizado do painel nascia ativo sem aprovação. Agora nasce
  pendente, e tema sensível só aprova com papel administrativo.

## Limitações

- Busca de conhecimento lexical, sem embeddings: sinônimo fora das tags
  pode não recuperar a fonte. Mitigação: tags editáveis e fontes
  semente com vocabulário comercial amplo.
- Mensagens simultâneas do mesmo cliente são tratadas por dedupe de
  wamid e pela leitura da conversa, sem trava distribuída: duas
  entregas no mesmo instante podem gerar duas leituras do estado. A
  rajada de mensagens consecutivas é agrupada no simulador e na
  memória, mas o motor real responde por mensagem recebida.
- Áudio não é transcrito: a resposta reconhece o áudio e pede o
  principal por texto, sem fingir que ouviu.
- A divergência conhecida do Essencial continua registrada para decisão
  do Gabriel: o produto libera catálogo de 5 itens, formulário e 1 QR
  dinâmico em páginas, enquanto o catálogo de vendas vende Essencial
  sem catálogo, sem formulário e QR avulso. Este sprint não retira
  recurso de página publicada.
- Responsividade conferida por código e classes, sem teste visual em
  aparelho real neste sprint.

## Custos

Custo novo: zero. Sem API paga nova, sem embeddings pagos, sem serviço
de busca externo. Gemini, Zernio, InfinitePay, Vercel e o banco seguem
nos planos e limites já existentes.

## Pendências

- Provisionar as três tabelas novas a partir de `src/db/schema.ts` no
  banco de produção.
- Republicar o backend no AI Studio com pull da main e republish,
  mantendo a URL atual, para o motor do WhatsApp usar base, voz e
  candidatos de aprendizado em produção.
- Gabriel testar no painel: criar uma entrada na base, aprovar um
  aprendizado, registrar um exemplo de voz e rodar o simulador com uma
  empresa real e com dados de teste.
- Decidir a divergência do Essencial registrada nas limitações.
- Confirmar com uma conversa real que os candidatos de aprendizado
  aparecem pendentes e que nenhum tema sensível é aplicado sozinho.

## Credenciais a configurar

Nenhuma credencial nova. As existentes seguem só nos Secrets do
backend, sem valores neste documento: chave do Gemini, chave do
Zernio e conta do número da operação, handle da InfinitePay, acesso ao
banco e segredo do agendador da Central.

## Condições comerciais não definidas

- Domínio próprio do cliente: caminho e preço não definidos, por isso
  nunca prometido como incluído.
- Catálogo acima de 30 produtos e página acima de 35 blocos: avaliação
  da equipe, sem limite oficial maior que o do Pro.
- Edição estrutural e desenvolvimento personalizado: orçamento à
  parte, com aprovação antes de executar.
- Cancelamento, reembolso, multa e fidelidade: sem condição definida
  neste documento, sempre encaminhados para confirmação da equipe.

## Como usar

Na Central de Operações, aba Agente Comercial IA:

- Base de conhecimento: buscar, adicionar entrada com tipo, título,
  tópico e tags, editar, aprovar, arquivar, restaurar e restaurar
  versão. Entrada semente se edita criando a versão do painel no mesmo
  tópico.
- Aprendizado da IA: registrar e revisar a fila pendente com aprovar,
  editar, rejeitar, arquivar e restaurar. Tema sensível pede papel
  administrativo.
- Voz e estilo: colar a sugestão da IA e a resposta enviada, comparar e
  aprovar o exemplo. Editar rascunho de conversa já registra sozinho.
- Simulador comercial: escolher a empresa ou preencher dados de teste,
  escrever como cliente, simular, conferir resposta e validações e
  enviar a correção ao aprendizado se algo estiver errado.

## Ativação

1. Merge deste sprint na main atualiza o painel na Vercel.
2. Provisionar o banco a partir de `src/db/schema.ts` para criar
   `ops_sales_knowledge`, `ops_voice_examples` e
   `ops_sales_simulations`.
3. No Google AI Studio, abrir o app do Foco Leads 360, fazer pull das
   mudanças da main e republicar mantendo a URL gratuita atual.
4. Conferir no painel a aba Agente Comercial IA com as quatro seções
   novas e rodar uma simulação.
5. Mandar uma mensagem de teste de outro número para o WhatsApp da
   operação e conferir resposta, fontes e candidato de aprendizado.

## Rollback

- Front e backend compartilham o repositório: reverter o merge deste
  sprint na main e republicar o backend volta ao comportamento do
  Sprint 2, sem tocar em conversas, contratos ou pedidos.
- As tabelas novas podem ficar no banco sem uso: código anterior não as
  lê. Aprendizados com ciclo de aprovação voltam a aparecer como
  registros simples na lista antiga.
- Nenhuma migração destrutiva foi feita: rollback não apaga dado de
  cliente, conversa, contrato, pedido ou página publicada.
