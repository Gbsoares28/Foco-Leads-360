# Minisites a partir de Instagram — configuração

Funcionalidade: nos pontos de entrada “Criar minisite” / “Criar minisite com IA”
(`/minisites`), o seletor **Google | Instagram** permite importar um perfil
comercial do Instagram (inclusive sem site próprio, só com WhatsApp na bio),
revisar os dados, gerar um rascunho com IA no editor atual e salvar em
**Minisites** (status rascunho, ou demonstração no modo Demonstração). A
publicação oficial continua exigindo Administrador **e**, para minisites de
origem social, a confirmação explícita de autorização de uso da marca e das
imagens (reforçada no servidor nos três caminhos: botão Publicar/Republicar,
interruptor em Ajustes e seletor de status da lista).

> Por decisão do Gabriel (2026-12-30), a análise/importação a partir de
> perfil do **TikTok foi removida**: as fontes são apenas Google e
> Facebook/Meta-Instagram. Minisites existentes que tenham link/bloco de
> TikTok continuam funcionando (o campo TikTok em Redes sociais do editor e
> o bloco Botão TikTok foram mantidos por compatibilidade).

Todas as credenciais ficam **somente no backend** (AI Studio, onde roda o
`server.ts`; a Vercel faz proxy de `/api/*` para
`https://foco-leads-360.ai.studio`). Nada disso vai para o front/Vercel.
Tokens de conexão do titular são usados de forma transitória e nunca são
retornados, logados ou persistidos.

## O que a plataforma permite (APIs oficiais)

| Capacidade | Instagram |
|---|---|
| Consulta por @ de terceiros | Sim, via **Business Discovery**, apenas contas **Business/Criador públicas** (não pessoais, privadas ou com restrição de idade), usando o token da **própria conta profissional da equipe** |
| Dados por @ | username, bio, website da bio (pode ser o link de WhatsApp), seguidores, nº de mídias e publicações recentes (legenda, imagem/thumbnail, permalink). Nome exibido e foto de perfil podem vir, mas não são garantidos (há fallback automático para o conjunto público) |
| Conexão do titular | Instagram API with Instagram Login (conta profissional), escopo `instagram_business_basic`: perfil + mídias recentes |
| Sem credenciais / perfil inelegível | Limitação explicada na tela + conexão do titular ou preenchimento manual |

Não há scraping de nenhuma plataforma.

## Variáveis de ambiente (backend AI Studio)

```bash
# Instagram por @ (Business Discovery)
META_INSTAGRAM_BUSINESS_ACCOUNT_ID=   # ID da conta profissional (IG User ID) da equipe
META_INSTAGRAM_ACCESS_TOKEN=          # token dessa conta (longa duração)
META_GRAPH_API_VERSION=v25.0          # opcional; padrão v25.0

# Instagram conexão do titular
META_INSTAGRAM_APP_ID=
META_INSTAGRAM_APP_SECRET=

# Já existente; define a redirect URI abaixo
PUBLIC_BASE_URL=https://linkfoco.vercel.app
```

## Meta (Instagram)

1. Crie/use um app em developers.facebook.com com os produtos **Instagram**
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

## Comportamento sem credenciais

- Instagram por @ sem `META_*`: a tela informa que a consulta automática não
  está configurada e oferece conexão do titular (se o app estiver configurado)
  ou preenchimento manual completo (nome, bio, WhatsApp, foto de perfil e
  imagens do feed por upload).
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
4. Concluir App Review/Advanced Access (Meta) para atender contas de terceiros
   além das contas com papel no app.
5. Conferir no navegador do operador se o painel carregou o bundle novo
   (limpar cache/service worker se os textos antigos persistirem).
