# Guia de Deploy Privado — Cloudflare Workers + Supabase + Meu Pluggy

Passo a passo prático para publicar o **dindin** na sua própria instância (self-hosting), aberta a cadastro ou fechada no **modo privado opcional**, com sincronização automática de contas e cartões via **Meu Pluggy (`meu.pluggy.ai`)**.

---

## Pré-requisitos

- Conta no **Supabase** com o projeto criado e migrations de `supabase/migrations/` aplicadas.
- Conta na **Cloudflare** autenticada localmente (`npx wrangler login`).
- Acesso ao **Meu Pluggy** (`https://meu.pluggy.ai`) e ao painel de desenvolvedor (`https://dashboard.pluggy.ai`).
- Node.js 20+ e dependências instaladas (`npm install`).

---

## Passo 1 · (Opcional, modo privado) Criar as contas no Supabase Auth e fechar cadastros públicos

> Pule este passo se quiser a instância aberta a cadastro: deixe *Allow new users to sign up* ligado, `VITE_ALLOW_SIGNUP=true` e `ALLOWED_EMAILS` vazio.

1. Acesse o painel do seu projeto no **Supabase** → **Authentication → Users**.
2. Clique em **Add user → Create new user** para criar manualmente as **2 contas autorizadas do casal** (ou garanta que apenas esses 2 e-mails existam em *Users*).
3. Vá em **Authentication → Providers → Email** (e configurações gerais de Auth) e **desligue** a opção **"Allow new users to sign up"**.
4. *(Opcional)* Se for usar **Continuar com Google**, mantenha o provider Google configurado — mesmo que alguém fora do casal tente entrar via Google, a trava `ALLOWED_EMAILS` da API Hono bloqueará o acesso com HTTP `403 ACCESS_RESTRICTED` e encerrará a sessão imediatamente.

---

## Passo 2 · Gerar a chave de criptografia AES-256-GCM

Gere uma chave aleatória de 32 bytes em Base64 para cifrar o `clientSecret` do Meu Pluggy em repouso no banco:

```bash
openssl rand -base64 32
```

Guarde o valor gerado com segurança — ele será usado em `PLUGGY_ENCRYPTION_KEY` no próximo passo (e nunca deve ser commitado no repositório).

---

## Passo 3 · Configurar os secrets do Worker na Cloudflare

Configure cada secret diretamente na Cloudflare via Wrangler (substituindo pelos valores do seu projeto):

```bash
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_ANON_KEY
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put ALLOWED_EMAILS
npx wrangler secret put PLUGGY_ENCRYPTION_KEY
npx wrangler secret put PLUGGY_WEBHOOK_SECRET
```

Referência do que informar em cada secret:

| Secret | O que informar |
| :--- | :--- |
| `SUPABASE_URL` | URL do projeto Supabase (ex.: `https://seu-projeto.supabase.co`) |
| `SUPABASE_ANON_KEY` | Chave pública `anon` do Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Chave privada `service_role` do Supabase (usada apenas no servidor para webhook/cron) |
| `ALLOWED_EMAILS` | *(Opcional, modo privado)* E-mails autorizados separados por vírgula; deixe sem definir para cadastro aberto (ex.: `voce@exemplo.com,parceiro@exemplo.com`) |
| `PLUGGY_ENCRYPTION_KEY` | Chave Base64 de 32 bytes gerada com `openssl rand -base64 32` |
| `PLUGGY_WEBHOOK_SECRET` | Segredo forte compartilhado para validar o header `X-Pluggy-Signature` |

> **Desenvolvimento local:** para testar localmente com `wrangler dev`, copie `.env.example` para `.dev.vars` (nunca commitado) e preencha essas mesmas variáveis.

---

## Passo 4 · Configurar variáveis do frontend (`VITE_*`), compilar e fazer deploy

As variáveis `VITE_*` são embutidas no bundle estático durante o `npm run build`. Configure-as no ambiente de build (por exemplo, em `.env.production` local fora do Git ou exportadas no terminal antes do build):

```bash
export VITE_SUPABASE_URL="https://seu-projeto.supabase.co"
export VITE_SUPABASE_ANON_KEY="sua-chave-anon-publica"
# Em Web/PWA deixe VITE_API_BASE_URL vazio para usar a mesma origem do Worker.
```

Em seguida, valide tipos, testes, gere o build de produção e publique na Cloudflare:

```bash
npm run typecheck
npm test
npm run build
npx wrangler deploy
```

Anote a URL pública publicada pelo Worker (ex.: `https://dindin.seu-subdominio.workers.dev` ou seu domínio customizado).

---

## Passo 5 · Configurar Redirect URLs no Supabase Auth

1. No painel do **Supabase**, abra **Authentication → URL Configuration**.
2. Em **Site URL**, informe a URL pública do seu Worker (ex.: `https://dindin.seu-subdominio.workers.dev`).
3. Em **Redirect URLs**, adicione:
   - `https://dindin.seu-subdominio.workers.dev`
   - `https://dindin.seu-subdominio.workers.dev/**`
   - `http://localhost:5173/**` *(se quiser testar login/recuperação localmente)*
4. Salve as alterações para garantir que **Continuar com Google** e os links de **Esqueci minha senha** redirecionem corretamente de volta para o dindin.

---

## Passo 6 · Conectar bancos no Meu Pluggy e cadastrar no dindin

> Para um guia detalhado voltado ao uso no dia a dia (incluindo múltiplos bancos, apelidos, regras e solução de problemas), veja [**Como conectar seus bancos via Open Finance (Meu Pluggy)**](./conectar-meu-pluggy.md).

1. Acesse **`https://meu.pluggy.ai`** e conecte suas instituições financeiras (Nubank, Itaú, Inter, etc.) via Open Finance Brasil.
2. Acesse **`https://dashboard.pluggy.ai`** e obtenha:
   - `clientId`
   - `clientSecret`
   - `itemId` de cada conexão bancária conectada
3. *(Opcional para tempo real)* No painel da Pluggy, aponte o webhook de transações para `https://dindin.seu-subdominio.workers.dev/api/webhooks/pluggy` usando o mesmo segredo de `PLUGGY_WEBHOOK_SECRET`.
4. Abra o **dindin** no celular, toque em **Entrar no dindin** e faça login na sua conta autorizada (cada membro do casal cadastra suas próprias conexões na sua respectiva conta).
5. Acesse **Preferências e conta → Open Finance (Meu Pluggy) → + Conectar banco**, informe o apelido da conexão, `clientId`, `clientSecret` e `itemId` e salve.
6. O dindin validará as credenciais na Pluggy, cifrará o `clientSecret` com **AES-256-GCM** e descobrirá suas **Contas Conectadas** e cartões automaticamente. Em seguida, toque em **Sincronizar agora** (ou aguarde o Webhook/Cron Trigger) para importar os lançamentos.
