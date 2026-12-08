# MegaZap

Interface de uma plataforma de atendimento multicanal, com uma primeira estrutura local para testar a API e o webhook da Gupshup. Os dados das conversas ainda são demonstrativos e ficam em memória no navegador.

## Executar localmente

```bash
npm install
```

Inicie o backend de teste e o front-end em terminais separados:

```bash
npm run api
npm run dev
```

Sem credenciais completas, `GUPSHUP_MODE=simulation` registra mensagens localmente. Com `GUPSHUP_API_KEY`, `GUPSHUP_SOURCE` e `GUPSHUP_APP_NAME` configurados, o envio usa produção por padrão; `GUPSHUP_MODE=sandbox` seleciona explicitamente o sandbox.

### Respostas automáticas para novos leads com Gemini

A integração usa a Gemini API pelo backend e reconhece o modelo `gemini-3.8-flash`. Para testar localmente sem uma base pronta, configure `GEMINI_API_KEY`, `GEMINI_AUTO_REPLY_ENABLED=true` e `GEMINI_OPEN_KNOWLEDGE_TEST_MODE=true` no `.env`, mantendo `GUPSHUP_MODE=simulation`; as respostas são registradas localmente, sem envio pelo WhatsApp. O modo aberto também está liberado na configuração de produção, mas `GEMINI_AUTO_REPLY_ENABLED` permanece `false` por padrão.

O modo aberto permite respostas gerais do modelo, mas não é uma fonte confiável para informações comerciais. Em produção, habilite `GEMINI_AUTO_REPLY_ENABLED` somente para uma janela de teste controlada: quando ligado, a IA responde às mensagens de conversas em `Aguardando`, inclusive contatos já existentes. Ao iniciar o atendimento e mudar a conversa para `Em atendimento`, a IA para de responder; se o operador iniciar enquanto o Gemini gera uma resposta, essa resposta pendente é descartada. Erros transitórios HTTP 429 e 5xx da Gemini API são tentados novamente até três vezes; falhas persistentes aparecem nos logs do Worker. Para respostas sobre a empresa, preencha e revise `GEMINI_KNOWLEDGE_BASE` e desligue `GEMINI_OPEN_KNOWLEDGE_TEST_MODE`. Nesta primeira etapa, a base aceita texto simples; bases maiores ou dados dinâmicos precisarão de uma fonte de consulta apropriada em vez de uma variável de ambiente. Se a IA não encontrar informação suficiente, ela encaminha a conversa para um atendente e deixa de responder automaticamente. Mensagens com mídia não são respondidas pela IA.

No deploy Cloudflare, cadastre `GEMINI_API_KEY` como secret (por exemplo, `npx wrangler secret put GEMINI_API_KEY`) e configure `GEMINI_MODEL`, `GEMINI_KNOWLEDGE_BASE` e `GEMINI_AUTO_REPLY_ENABLED` em **Settings → Variables and Secrets**. Armazene a base como secret se ela contiver informação interna. Nunca coloque chaves no código ou em arquivos versionados. A chave de API compartilhada em conversa deve ser revogada e substituída antes de qualquer teste.

## Publicar no Cloudflare Pages

Crie um projeto Pages conectado ao repositório e configure:

- **Build command:** `npm run build`
- **Build output directory:** `dist`
- **Root directory:** diretório que contém este `package.json`

As rotas serverless ficam em `functions/`, incluindo `POST /webhooks/gupshup`, `GET /api/inbox`, `POST /api/messages`, `POST /api/template-messages` e `GET /health`.

O chat permite enviar e receber imagens JPEG/PNG, áudios compatíveis e documentos PDF. Cada mídia recebida pode ser reproduzida/visualizada no chat e baixada; imagens abrem um visualizador com zoom e rotação. Para testes no Worker, os arquivos ficam temporariamente no Durable Object `MEGAZAP_STATE` e são removidos após uma hora; não é necessário criar um bucket R2. No backend local, os arquivos ficam apenas em memória e expiram após uma hora ou quando o processo reinicia. Ao enviar pela Gupshup em produção local, configure `PUBLIC_BASE_URL` com a URL HTTPS pública e acessível pela Gupshup; em simulação ela não é necessária. Para receber mídia de domínios adicionais, configure `GUPSHUP_MEDIA_HOSTS` com os hosts permitidos separados por vírgula.

Na página **Templates**, cadastre o ID retornado pela Gupshup, o conteúdo com variáveis `{{1}}`, `{{2}}` e marque **Aprovado** somente após a aprovação real. Na página **Contatos**, o botão de chat solicita os parâmetros e envia o template para o telefone do contato por `POST /api/template-messages`; após a aceitação da Gupshup, a conversa aparece na caixa de entrada.

Para que a caixa de entrada e o webhook compartilhem mensagens entre requisições, crie um namespace **Workers KV** e adicione ao projeto Pages em **Settings → Bindings → Add → KV namespace**. Use `MEGAZAP_STORE` como nome do binding e selecione o namespace. Faça um novo deploy após configurar o binding. Sem ele, as rotas de API não conseguem armazenar o estado.

Em **Settings → Variables and Secrets**, configure `GUPSHUP_MODE` como `production` e `GUPSHUP_SOURCE` e `GUPSHUP_APP_NAME` com os dados do app de produção. Cadastre a chave de produção como secret `GUPSHUP_API_KEY` (em Workers, use `npx wrangler secret put GUPSHUP_API_KEY`). Para sandbox, use `GUPSHUP_MODE=sandbox` e as credenciais correspondentes. Nunca coloque a chave no código do front-end ou em arquivos versionados. Para apenas receber webhooks, mantenha o modo `simulation`; as credenciais de envio não são necessárias.

Depois do deploy, configure na Gupshup o webhook de mensagens recebidas para `https://<seu-projeto>.pages.dev/webhooks/gupshup`. A URL `/health` deve responder `{"status":"ok"}`. No Pages, mudanças em variáveis, secrets ou bindings podem exigir um novo deploy para surtirem efeito.

O armazenamento de teste é um único registro KV compartilhado e não substitui um banco de dados de produção. Use um namespace separado para cada ambiente. Para testar envio pela API, as credenciais do sandbox e o número de origem precisam estar autorizados pela configuração da Gupshup.

### Deploy usando Workers e `workers.dev`

Atualizacoes em tempo real usam o Durable Object `MEGAZAP_STATE` e o WebSocket `/api/inbox/events`; nao existe consulta periodica da API. O binding ja esta definido no `wrangler.toml` para deploy Worker. Em Pages, publique primeiro um Worker que exporte `InboxState` e depois vincule o namespace em **Settings -> Bindings -> Add -> Durable Object**, usando o nome `MEGAZAP_STATE`, antes de republicar o Pages. Pages precisa vincular um Durable Object ja implantado ([documentacao Cloudflare](https://developers.cloudflare.com/pages/functions/bindings/#durable-objects)). Workers KV sozinho nao consegue emitir essas notificacoes.

Se o projeto foi criado no fluxo novo de Workers e a URL pública termina em `workers.dev`, publique também o Worker de roteamento deste repositório. O arquivo `wrangler.toml` aponta para `worker.js`, que encaminha `/webhooks/gupshup` e `/api/*` às Functions e serve o front-end pelos assets de `dist`.

Na raiz deste projeto, execute `npm run deploy:cloudflare` após autenticar o Wrangler com `npx wrangler login`. O deploy exige que o projeto Workers possa publicar o Worker `megazap`. O estado da caixa de entrada fica em um Durable Object para que uma mensagem recebida apareça logo após o webhook gravá-la; a primeira leitura importa automaticamente o estado anterior do KV. O endpoint GET do webhook deve responder `{"status":"ok","endpoint":"gupshup-webhook"}`.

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

Mensagens enviadas pela caixa de entrada e recebidas como eventos `message` no webhook criam/atualizam conversas e ficam em memória enquanto o backend estiver ativo. A interface consulta o backend periodicamente. Eventos de status são reconhecidos e ignorados; o conteúdo não é persistido em disco nem registrado em logs. A confirmação de envio da API indica que a Gupshup aceitou a mensagem para processamento; a entrega deve ser verificada pelo webhook. O teste de envio fixo só é executado quando `npm run gupshup:test` é chamado explicitamente.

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
