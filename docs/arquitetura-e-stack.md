# Arquitetura e Stack — dindin

Referência técnica oficial do **dindin** para o aplicativo **open-source** (versão hospedada com cadastro aberto ou self-hosting com modo privado opcional) com **Visão de Casal** opcional e integração **Open Finance Brasil via Meu Pluggy**, mantendo custo mínimo de infraestrutura e alta testabilidade.

> **Nota de escopo:** monetização, Mercado Pago e Google Play Billing seguem arquivados. O cadastro é aberto por padrão e o acesso fechado da [ADR-0003](./adr/0003-modo-privado-casal-e-integracao-meu-pluggy.md) virou opcional para self-hosting ([ADR-0004](./adr/0004-projeto-open-source-com-cadastro-aberto.md)).

---

## Stack definida

| Camada | Tecnologia | Papel no dindin |
|---|---|---|
| **Frontend (Web / PWA)** | **React + Vite + Tailwind CSS + TypeScript** | Interface mobile-first (`390×844`) fiel ao [DESIGN.md](../DESIGN.md) (*Gelado Fosco* e *Companion Noturno*), instalável como PWA (iOS e Android), em modo privado fechado (`allowSignUp = false`). |
| **App Android (opcional)** | **Capacitor** | Empacotamento opcional do mesmo código React/Vite para instalação nos aparelhos. |
| **API Backend** | **Hono (TypeScript)** em **Cloudflare Workers** | API HTTP dedicada (`/api/*`) concentrando trava de acesso opcional (`ALLOWED_EMAILS`), regras de negócio, fechamento mensal, validação Zod, criptografia AES-256-GCM e sincronização/webhooks do **Meu Pluggy**. |
| **Deploy & Agendamento** | **Cloudflare Workers + Static Assets + Cron Triggers** | Deploy unificado em 1 único Worker: assets estáticos servidos no edge + rotas `/api/*` e handler `scheduled` (Cron Trigger) atendidos pelo Hono/Worker sem necessidade de containers. |
| **Banco de Dados & Auth** | **Supabase (Postgres + Auth)** | Persistência relacional com Row Level Security (RLS) compartilhado por **Espaço do Casal** (`households` / `household_members` com função `same_household`), além de Auth fechado (cadastro público desativado) com E-mail/Senha e Google OAuth. |
| **Open Finance Brasil** | **Meu Pluggy (`https://api.pluggy.ai`)** | Sincronização automática de contas e cartões conectados em `meu.pluggy.ai`, com `clientSecret` cifrado em repouso (AES-256-GCM), webhook assinado (`X-Pluggy-Signature`) e reconciliação periódica por Cron Trigger. |
| **Testes & Qualidade** | **Vitest** (+ testes HTTP `app.request()` e React) | TDD em fatias verticais nas duas seams públicas (Seam 1: API Hono com adapters in-memory; Seam 2: React contra `app.request()` / `localStorage`), seguindo [flow-development.md](./flow-development.md). |

---

## Visão geral da arquitetura

```mermaid
flowchart LR
    Web["Web / PWA (iOS & Android do Casal)"] --> Edge["Cloudflare Worker Único"]
    App["App Android Privado (Capacitor)"] -->|"/api/* (Bearer JWT)"| Edge

    subgraph Cloudflare["Cloudflare Edge"]
        Edge -->|"Arquivos estáticos / SPA"| Assets["Static Assets (React + Vite)"]
        Edge -->|"/api/*"| API["API Hono (ALLOWED_EMAILS opcional + Regras)"]
        Cron["Cloudflare Cron Trigger"] -->|"Sincronização periódica"| API
    end

    Web & App -->|"Cadastro / Login (E-mail / Google)"| SupaAuth["Supabase Auth (Signups ON; OFF no modo privado)"]
    API -->|"Valida JWT + Allowlist + RLS same_household"| SupaDB["Supabase Postgres (households, entries, pluggy)"]
    API <-->|"API + clientSecret AES-256-GCM"| Pluggy["Meu Pluggy (api.pluggy.ai)"]
    Pluggy -->|"Webhook X-Pluggy-Signature"| API
```

---

## Estrutura do repositório

```text
dindin/
├── src/
│   ├── client/              # App React + Vite + Tailwind (telas, Modo Exemplo, cadastro/login, Visão de Casal)
│   ├── server/              # API Hono (middleware auth + ALLOWED_EMAILS, rotas /api/*, serviços, criptografia & sync Pluggy)
│   └── shared/              # Contratos Zod, tipos de domínio e cálculos puros (Sobra, Tubo de Sobra, faturas)
├── supabase/
│   └── migrations/          # Schema SQL versionado, households/household_members, RLS same_household e tabelas Pluggy
├── capacitor.config.ts      # Configuração opcional de build Android
├── wrangler.jsonc           # Configuração do Cloudflare Worker + Static Assets (+ Cron Triggers)
└── vite.config.ts           # Integração Vite + @cloudflare/vite-plugin
```

---

## Decisões de arquitetura e segurança

### 1. Acesso: cadastro aberto por padrão e modo privado opcional (`ALLOWED_EMAILS` + Supabase Auth)

> Na versão hospedada o cadastro é aberto e `ALLOWED_EMAILS` fica vazio; o isolamento entre usuários é feito só pelo RLS por household. Os passos abaixo descrevem o **modo privado opcional** para instâncias self-hosted ([ADR-0004](./adr/0004-projeto-open-source-com-cadastro-aberto.md)).
- **Duas travas independentes (só no modo privado):**
  1. No **Supabase Auth**, o cadastro público (*Allow new users to sign up*) é **desligado** e as contas autorizadas são criadas manualmente no painel (*Authentication → Users*).
  2. Na **API Hono** (`src/server/middleware/auth.ts`), após validar o JWT, o middleware verifica a variável secreta `ALLOWED_EMAILS` (lista separada por vírgula, normalizada com `trim().toLowerCase()`). Qualquer usuário autenticado (inclusive via Google OAuth) cujo e-mail não esteja na allowlist recebe **HTTP `403`** com `error.code = "ACCESS_RESTRICTED"`, e o frontend encerra a sessão automaticamente exibindo o alerta Goiaba na tela de login.
- **Interface aberta por padrão:** `resolveAllowSignUp` libera o cadastro quando `VITE_ALLOW_SIGNUP` não está definida; com `false`/`0`/`no`/`off`, `App`, `HomeScreen` e `AuthScreen` ocultam o cadastro e exibem o selo discreto de acesso privado.

### 2. Visão de Casal via `households` / `household_members` e RLS (`same_household`)
- Os dois usuários autorizados pertencem ao mesmo **Espaço do Casal (Household)** nas tabelas `households` e `household_members` (com trava estrutural de até 2 membros por household).
- As políticas de **Row Level Security (RLS)** no Supabase Postgres usam a função `same_household(user_id)` para autorizar leitura colaborativa em `profiles`, `categories`, `cards` e `pluggy_accounts`, além de leitura e operação colaborativa em `entries`, `recurrences`, `recurrence_exceptions` e `pluggy_category_rules`.
- Já a tabela `pluggy_connections` usa RLS estrito `auth.uid() = user_id` em todas as operações (os segredos cifrados da conexão de um membro nunca ficam visíveis ao parceiro; apenas o servidor com `SUPABASE_SERVICE_ROLE_KEY` acessa para webhooks e Cron Trigger).
- Na leitura do painel e do fechamento, o **Escopo de Visualização** (`Casal | Meu | Parceiro(a)`) filtra os lançamentos por titularidade (`user_id`) dentro do household, preservando a mesma matemática do **Tubo de Sobra**.

### 3. Segurança da integração **Meu Pluggy** (Open Finance Brasil)
- **Segredo cifrado em repouso (AES-256-GCM):** cada membro do casal cadastra sua própria conexão do Meu Pluggy na sua conta logada informando apelido, `clientId`, `clientSecret` e `itemId` obtidos no `dashboard.pluggy.ai` / `meu.pluggy.ai`. Antes de persistir em `pluggy_connections`, a API Hono valida as credenciais na Pluggy, descobre as contas/cartões em `pluggy_accounts`, cifra o `clientSecret` usando **Web Crypto AES-256-GCM** com IV aleatório por registro e a chave `PLUGGY_ENCRYPTION_KEY` (armazenada exclusivamente em `wrangler secret`). O `clientSecret` jamais é retornado em respostas da API nem exposto no bundle frontend (`VITE_*`).
- **Sincronização idempotente (`external_id`):** toda transação importada do Meu Pluggy grava um `external_id` único por conta/transação. Reenvios de webhook ou execuções de Cron Trigger fazem *upsert* idempotente sem duplicar lançamentos.
- **Anti-dupla-contagem (`is_ignored`) e `manual_override`:**
  - Transferências internas entre contas do casal, pagamentos de fatura de cartão e estornos podem ser marcados automaticamente (por regra) ou manualmente com `is_ignored = true`, ficando fora das somas de entradas, gastos, **Categorias**, **Faturas** e **Tubo de Sobra**.
  - Qualquer ajuste manual feito pelo casal em um lançamento importado (troca de **Categoria**, descrição ou marcação `is_ignored`) ativa `manual_override = true`, garantindo que sincronizações futuras nunca sobrescrevam a curadoria do usuário.
- **Webhook assinado + Cron Trigger:**
  - O endpoint de webhook valida a assinatura no header **`X-Pluggy-Signature`** usando `PLUGGY_WEBHOOK_SECRET` (comparação segura em tempo constante) antes de disparar a sincronização usando `SUPABASE_SERVICE_ROLE_KEY` restrita ao servidor.
  - Um **Cloudflare Cron Trigger** complementa o webhook para manter saldos e faturas atualizados mesmo se algum evento falhar.

### 4. Deploy unificado na Cloudflare (sem Containers)
- O `@cloudflare/vite-plugin` empacota o frontend React/Vite (Workers Static Assets) e a API Hono no mesmo Worker, rodando dentro da faixa gratuita da Cloudflare sem custos de container nem cold starts pesados.
- As variáveis sensíveis (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ALLOWED_EMAILS`, `PLUGGY_ENCRYPTION_KEY`, `PLUGGY_WEBHOOK_SECRET`) vivem exclusivamente em `wrangler secret` (produção) ou `.dev.vars` (local, ignorado no Git).

---

## Estratégia de testes (alinhada ao TDD)

- **Seam 1 (Backend Hono):** testar rotas `/api/*` diretamente em memória via `app.request()` com adapters in-memory de Auth e Storage, validando status HTTP, contratos JSON, trava `ALLOWED_EMAILS` (`403 ACCESS_RESTRICTED`), cálculos de sobra, criptografia e regras de sincronização Pluggy.
- **Seam 2 (Frontend React):** renderizar `<App />` no `jsdom` conectado ao Hono via `createAppRequestApiClient(app)` e `InMemoryAuthClient`, cobrindo o Modo Privado, `403 ACCESS_RESTRICTED`, Modo Exemplo isolado, Visão de Casal e conexões Open Finance.
- **Domínio compartilhado (`src/shared/`):** testes puros para regras matemáticas (`totalGanhos`, `totalGastos`, `sobra`, `is_ignored`, percentuais por categoria e proporções do **Tubo de Sobra**).
