# Minisites a partir de Instagram e TikTok — configuração

Funcionalidade: nos pontos de entrada “Criar minisite” / “Criar minisite com IA”
(`/minisites`), o seletor **Google | Instagram | TikTok** permite importar um
perfil comercial (inclusive sem site próprio, só com WhatsApp na bio), revisar
os dados, gerar um rascunho com IA no editor atual e salvar em **Minisites**
(status rascunho, ou demonstração no modo Demonstração). A publicação oficial
continua exigindo Administrador **e**, para minisites de origem social, a
confirmação explícita de autorização de uso da marca e das imagens (reforçada
no servidor nos três caminhos: botão Publicar/Republicar, interruptor em
Ajustes e seletor de status da lista).

Todas as credenciais ficam **somente no backend** (AI Studio, onde roda o
`server.ts`; a Vercel faz proxy de `/api/*` para
`https://foco-leads-360.ai.studio`). Nada disso vai para o front/Vercel.
Tokens de conexão do titular são usados de forma transitória e nunca são
retornados, logados ou persistidos.

## O que cada plataforma permite (APIs oficiais)

| Capacidade | Instagram | TikTok |
|---|---|---|
| Consulta por @ de terceiros | Sim, via **Business Discovery**, apenas contas **Business/Criador públicas** (não pessoais, privadas ou com restrição de idade), usando o token da **própria conta profissional da equipe** | **Não existe** consulta comercial por @ de terceiros. A tela explica a limitação |
| Dados por @ | username, bio, website da bio (pode ser o link de WhatsApp), seguidores, nº de mídias e publicações recentes (legenda, imagem/thumbnail, permalink). Nome exibido e foto de perfil podem vir, mas não são garantidos (há fallback automático para o conjunto público) | — |
| Conexão do titular | Instagram API with Instagram Login (conta profissional), escopo `instagram_business_basic`: perfil + mídias recentes | Login Kit + Display API: `user.info.basic`, `user.info.profile`, `user.info.stats`, `video.list` (vídeos públicos do titular; capas expiram, por isso baixamos as imagens) |
| Sem credenciais / perfil inelegível | Limitação explicada na tela + conexão do titular ou preenchimento manual | Limitação explicada na tela + conexão do titular ou preenchimento manual |

A Research API do TikTok **não** é usada (exclui uso comercial). Não há
scraping de nenhuma plataforma.

## Variáveis de ambiente (backend AI Studio)

```bash
# Instagram por @ (Business Discovery)
META_INSTAGRAM_BUSINESS_ACCOUNT_ID=   # ID da conta profissional (IG User ID) da equipe
META_INSTAGRAM_ACCESS_TOKEN=          # token dessa conta (longa duração)
META_GRAPH_API_VERSION=v25.0          # opcional; padrão v25.0

# Instagram conexão do titular
META_INSTAGRAM_APP_ID=
META_INSTAGRAM_APP_SECRET=

# TikTok conexão do titular
TIKTOK_CLIENT_KEY=
TIKTOK_CLIENT_SECRET=

# Já existente; define as redirect URIs abaixo
PUBLIC_BASE_URL=https://linkfoco.vercel.app
```

## Meta (Instagram)

1. Crie/uses um app em developers.facebook.com com os produtos **Instagram**
   (Business Discovery usa a Graph API; a conexão do titular usa Instagram API
   with Instagram Login).
2. **Business Discovery (por @):** a conta profissional da equipe precisa estar
   vinculada a uma Página do Facebook. Permissões:
   `instagram_basic`, `instagram_manage_insights`, `pages_read_engagement`
   (adicione `ads_read`/`ads_management` se o papel na Página vier via Business
   Manager). Para consultar contas que **não têm papel no app**, é necessário
   **Advanced Access** dessas permissões (App Review) + verificação do negócio.
   Enquanto o app estiver em modo de desenvolvimento, só contas com papel no
   app são alcançáveis.
3. **Conexão do titular:** configure o redirect URI exato
   `https://linkfoco.vercel.app/api/social/connect/instagram/callback`
   (em geral: `$PUBLIC_BASE_URL/api/social/connect/instagram/callback`),
   escopo `instagram_business_basic`. Só contas profissionais conseguem
   autorizar. Advanced Access é necessário para titulares sem papel no app.
4. Gere um token de longa duração para a conta da equipe e preencha
   `META_INSTAGRAM_BUSINESS_ACCOUNT_ID` / `META_INSTAGRAM_ACCESS_TOKEN`.
   Se o token expirar, a tela mostra a limitação e o fluxo manual continua.

## TikTok

1. Crie um app em developers.tiktok.com com **Login Kit** e **Display API**.
2. Redirect URI exato:
   `https://linkfoco.vercel.app/api/social/connect/tiktok/callback`
   (em geral: `$PUBLIC_BASE_URL/api/social/connect/tiktok/callback`).
3. Escopos solicitados: `user.info.basic`, `user.info.profile`,
   `user.info.stats`, `video.list`. `user.info.basic` costuma ser aprovado no
   cadastro; os demais passam pela **revisão do app** do TikTok antes de
   funcionarem para contas de terceiros em produção.
4. Preencha `TIKTOK_CLIENT_KEY` / `TIKTOK_CLIENT_SECRET` no backend.

## Comportamento sem credenciais

- Instagram por @ sem `META_*`: a tela informa que a consulta automática não
  está configurada e oferece conexão do titular (se o app estiver configurado)
  ou preenchimento manual completo (nome, bio, WhatsApp, foto de perfil e
  imagens do feed por upload).
- TikTok por @: sempre explica que não há consulta de terceiros e oferece
  conexão do titular ou manual.
- Modo **Demonstração**: botão “Usar perfil de demonstração”
  (`@barbearia.aurora.demo`, fictício, só WhatsApp na bio, imagem local do
  repositório) gera prévia em segundos sem nenhuma credencial.

## Publicação desta funcionalidade

1. Mesclar a branch na `main` do repo `Gbsoares28/Foco-Leads-360` → a Vercel
   publica o front automaticamente.
2. Atualizar/publicar também o **backend no AI Studio** (o `server.ts` roda lá;
   sem isso as rotas `/api/social/*` e a geração social não existem em
   produção, pois o `vercel.json` faz proxy de `/api/*` para
   `https://foco-leads-360.ai.studio`).
3. Configurar as variáveis acima nos Secrets do AI Studio (não na Vercel).
4. Concluir App Review/Advanced Access (Meta) e revisão de escopos (TikTok)
   para atender contas de terceiros além das contas com papel nos apps.
5. Conferir no navegador do operador se o painel carregou o bundle novo
   (limpar cache/service worker se os textos antigos persistirem).
