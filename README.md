# MegaZap

Plataforma de atendimento, CRM, agenda, rotina e tickets. No Cloudflare, os dados de atendimento, cadastros compartilhados, negócios e atividades do CRM, catálogo de serviços e cartões de rotina são persistidos no D1 configurado no Wrangler. Tickets começam vazios e permanecem apenas na sessão atual.

## Executar localmente

```bash
npm install
```

Para usar o banco D1 local, aplique as migrações e inicie o Worker:

```bash
npm run db:migrate:local
npm run admin:create
npm run dev
```

O Wrangler mantém o banco local em `.wrangler/state`. O comando compila os assets antes de iniciar o Worker; execute `npm run build` novamente depois de alterar o front-end. Para usar o front-end Vite com o backend de teste em memória (sem D1), execute `npm run api` e `npm run dev:vite` em terminais separados; esse modo não oferece autenticação persistida, então use `npm run dev` para validar login e D1.

O primeiro administrador é criado uma única vez pelo terminal, sem senha padrão nem rota pública de cadastro. `npm run admin:create` solicita nome, e-mail e senha sem exibi-la; para o D1 remoto, use `npm run admin:create:remote` depois de aplicar as migrações. O terminal informa qual banco será usado. Após entrar, administradores podem cadastrar usuários e outros administradores na opção **Usuários**. As senhas são armazenadas como hashes bcrypt e as sessões usam cookies HttpOnly.

Sem credenciais completas, `GUPSHUP_MODE=simulation` registra mensagens localmente. Com `GUPSHUP_API_KEY`, `GUPSHUP_SOURCE` e `GUPSHUP_APP_NAME` configurados, o envio usa produção por padrão; `GUPSHUP_MODE=sandbox` seleciona explicitamente o sandbox.

### Respostas automáticas para novos leads com Groq

A integração usa a API Chat Completions da Groq e o modelo `openai/gpt-oss-120b`, com saída JSON estruturada. Para testar localmente sem uma base pronta, configure `GROQ_API_KEY`, `AI_AUTO_REPLY_ENABLED=true` e `AI_OPEN_KNOWLEDGE_TEST_MODE=true` no `.env`, mantendo `GUPSHUP_MODE=simulation`; as respostas são registradas localmente, sem envio pelo WhatsApp.

O modo aberto permite respostas gerais do modelo, mas não é uma fonte confiável para informações comerciais. A configuração atual do Worker habilita respostas automáticas e o modo aberto para testes: a IA responde enquanto a conversa estiver em `Aguardando`, inclusive para contatos existentes. Ao iniciar o atendimento e mudar a conversa para `Em atendimento`, a IA para de responder; se o operador iniciar enquanto o modelo gera uma resposta, essa resposta pendente é descartada. Erros transitórios HTTP 429 e 5xx da Groq são tentados novamente até três vezes; falhas persistentes aparecem nos logs do Worker. Para responder com informações da empresa, preencha e revise `AI_KNOWLEDGE_BASE` e desligue `AI_OPEN_KNOWLEDGE_TEST_MODE`. A base aceita texto simples; bases maiores ou dados dinâmicos precisam de uma fonte de consulta apropriada. Se a IA não encontrar informação suficiente, ela encaminha a conversa para um atendente e deixa de responder automaticamente. Mensagens com mídia não são respondidas pela IA.

No Cloudflare, cadastre `GROQ_API_KEY` como secret (por exemplo, `npx wrangler secret put GROQ_API_KEY`) e configure `GROQ_MODEL`, `AI_KNOWLEDGE_BASE`, `AI_AUTO_REPLY_ENABLED` e `AI_OPEN_KNOWLEDGE_TEST_MODE` em **Settings → Variables and Secrets**. Use uma chave criada no painel da Groq; não a envie pelo chat nem a inclua em arquivos versionados. Armazene a base como secret se ela contiver informação interna. A chave Gemini anteriormente compartilhada deve ser removida e revogada após concluir a migração.

## Publicar no Cloudflare Pages

Crie um projeto Pages conectado ao repositório e configure:

- **Build command:** `npm run build`
- **Build output directory:** `dist`
- **Root directory:** diretório que contém este `package.json`

As rotas serverless ficam em `functions/`, incluindo `POST /webhooks/gupshup`, `GET /api/inbox`, `POST /api/messages`, `POST /api/template-messages` e `GET /health`.

O chat permite enviar e receber imagens JPEG/PNG, áudios compatíveis e documentos PDF. Cada mídia recebida pode ser reproduzida/visualizada no chat e baixada; imagens abrem um visualizador com zoom e rotação. Para testes no Worker, os arquivos ficam temporariamente no Durable Object `MEGAZAP_STATE` e são removidos após uma hora; não é necessário criar um bucket R2. No backend local, os arquivos ficam apenas em memória e expiram após uma hora ou quando o processo reinicia. Ao enviar pela Gupshup em produção local, configure `PUBLIC_BASE_URL` com a URL HTTPS pública e acessível pela Gupshup; em simulação ela não é necessária. Para receber mídia de domínios adicionais, configure `GUPSHUP_MEDIA_HOSTS` com os hosts permitidos separados por vírgula.

Na página **Templates**, cadastre o ID retornado pela Gupshup, o conteúdo com variáveis `{{1}}`, `{{2}}` e marque **Aprovado** somente após a aprovação real. A lista do seletor é consultada na API da Gupshup pelo `GUPSHUP_APP_ID`; se a consulta falhar ou retornar vazia, o seletor mostra o erro para diferenciar problemas de credenciais/app ID de uma conta sem templates. Na página **Contatos**, o botão de chat solicita os parâmetros e envia o template para o telefone do contato por `POST /api/template-messages`; após a aceitação da Gupshup, a conversa aparece na caixa de entrada.

Crie o banco D1 na mesma conta Cloudflare em que o Worker será publicado e configure o ID retornado em `wrangler.toml` no binding `DB`. Faça login com `npx wrangler login` e execute:

```bash
npm run db:create
```

Copie o `database_id` exibido pelo comando para `wrangler.toml`. Confira também se o seletor de conta do Wrangler aponta para a mesma conta Cloudflare onde o Worker `megazap` será publicado. Em seguida, execute `npm run deploy:cloudflare`: o script aplica as migrações remotas e publica o Worker. Para aplicar as migrações separadamente, rode `npm run db:migrate:remote`. O binding D1 guarda o estado das conversas e mensagens, contatos, empresas, setores, operadores e filas, além dos negócios e atividades do CRM, cartões de serviços/agendamentos e cartões da rotina. Se o Durable Object antigo ainda tiver estado, ele é importado para D1 na primeira leitura. `MEGAZAP_STATE` continua sendo usado para WebSocket e mídias temporárias; KV não é necessário para a persistência normal.

Em **Settings → Variables and Secrets**, configure `GUPSHUP_MODE` como `production`, `GUPSHUP_APP_ID` com o ID UUID do app que contém os templates, e `GUPSHUP_SOURCE` e `GUPSHUP_APP_NAME` com os dados do app de produção. Cadastre a chave de produção como secret `GUPSHUP_API_KEY` (em Workers, use `npx wrangler secret put GUPSHUP_API_KEY`). Para sandbox, use `GUPSHUP_MODE=sandbox` e as credenciais correspondentes. Nunca coloque a chave no código do front-end ou em arquivos versionados. Para apenas receber webhooks, mantenha o modo `simulation`; as credenciais de envio não são necessárias.

Depois do deploy, configure na Gupshup o webhook de mensagens recebidas para `https://<seu-projeto>.pages.dev/webhooks/gupshup`. A URL `/health` deve responder `{"status":"ok"}`. No Pages, mudanças em variáveis, secrets ou bindings podem exigir um novo deploy para surtirem efeito.

O armazenamento de teste é um único registro KV compartilhado e não substitui um banco de dados de produção. Use um namespace separado para cada ambiente. Para testar envio pela API, as credenciais do sandbox e o número de origem precisam estar autorizados pela configuração da Gupshup.

### Deploy usando Workers e `workers.dev`

Atualizacoes em tempo real usam o Durable Object `MEGAZAP_STATE` e o WebSocket `/api/inbox/events`; nao existe consulta periodica da API. O binding ja esta definido no `wrangler.toml` para deploy Worker. Em Pages, publique primeiro um Worker que exporte `InboxState` e depois vincule o namespace em **Settings -> Bindings -> Add -> Durable Object**, usando o nome `MEGAZAP_STATE`, antes de republicar o Pages. Pages precisa vincular um Durable Object ja implantado ([documentacao Cloudflare](https://developers.cloudflare.com/pages/functions/bindings/#durable-objects)). Workers KV sozinho nao consegue emitir essas notificacoes.

Se o projeto foi criado no fluxo novo de Workers e a URL pública termina em `workers.dev`, publique também o Worker de roteamento deste repositório. O arquivo `wrangler.toml` aponta para `worker.js`, que encaminha `/webhooks/gupshup` e `/api/*` às Functions e serve o front-end pelos assets de `dist`.

Na raiz deste projeto, execute `npm run deploy:cloudflare` após autenticar o Wrangler com `npx wrangler login` e preencher o ID do banco. O deploy exige que o projeto Workers possa publicar o Worker `megazap`. O endpoint GET do webhook deve responder `{"status":"ok","endpoint":"gupshup-webhook"}`.

Depois do primeiro deploy e da migração remota, crie o administrador inicial com `npm run admin:create:remote`. O comando exige uma sessão autenticada do Wrangler e não grava a senha em arquivos do repositório.

## Teste inicial da Gupshup

1. Copie `.env.example` para `.env` e preencha as credenciais do sandbox localmente. Nunca coloque a API key em arquivos `src/` nem a envie pelo chat.
2. Em um terminal, inicie o receptor de webhook:

   ```bash
   npm run api
   ```

3. Configure o webhook de mensagens recebidas da Gupshup para `https://<dominio-publico>/webhooks/gupshup`. Para testes locais, exponha o Vite (porta 5173) por uma URL HTTPS pública; o proxy encaminha `/webhooks` ao backend local.
4. Em outro terminal, envie uma única mensagem fixa (`Mensagem teste`) para o destinatário de sandbox configurado em `GUPSHUP_TEST_DESTINATION`:

   ```bash
   npm run gupshup:test
   ```

Mensagens enviadas pela caixa de entrada e recebidas como eventos `message` no webhook criam/atualizam conversas no D1. Eventos de status são reconhecidos e ignorados; o conteúdo não é registrado em logs. A confirmação de envio da API indica que a Gupshup aceitou a mensagem para processamento; a entrega deve ser verificada pelo webhook. O teste de envio fixo só é executado quando `npm run gupshup:test` é chamado explicitamente.

Para validar a aplicação:

```bash
npm run lint
npm run build
```

## Organização

- `src/components/`: componentes reutilizáveis da navegação, caixa de entrada, cadastros, ícones e formulários.
- `src/data/initialData.js`: dados de demonstração para a interface.
- `src/App.jsx`: composição da aplicação e estado dos cadastros.
- `src/App.css` e `src/index.css`: estilos da interface e estilos globais.
- `backend/server.js`: receptor local de webhook Gupshup.
- `scripts/send-gupshup-test.js`: envio explícito de uma mensagem de teste pelo servidor.

## Funcionalidades da interface

- Caixa de entrada com busca, filas de conversas em andamento/espera, histórico, transferência entre setores ou operadores e encerramento de atendimento.
- Caixa de entrada de teste sincronizada com mensagens enviadas e eventos recebidos pelo webhook da Gupshup.
- Cadastros de contatos, filas, setores, operadores, mensagens rápidas e templates.
- Templates ficam como rascunho até a futura conexão com o WhatsApp.
