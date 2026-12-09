<div align="center">
  <img alt="dindin — Finanças pessoais e do casal com Open Finance Brasil e Tubo de Sobra. Telas do Painel e da Renda no modo claro." src="./docs/assets/banner.png" width="100%" />

  <br />

  <p>
    <strong>Aplicativo mobile-first e open-source para finanças pessoais e do casal.</strong><br />
    Use diretamente na <a href="https://dindin.ryanpaulista2610.workers.dev/"><strong>versão hospedada</strong></a> ou faça <strong>self-hosting</strong> da sua própria instância privada com <strong>Open Finance Brasil (Meu Pluggy)</strong> e o <strong>Tubo de Sobra</strong>.
  </p>

  <p>
    <a href="https://dindin.ryanpaulista2610.workers.dev/"><img src="https://img.shields.io/badge/Acessar_App-dindin.workers.dev-1FB874?style=flat-square&logo=cloudflareworkers&logoColor=white" alt="Acessar versão hospedada" /></a>
    <img src="https://img.shields.io/badge/React_19_+_Vite-11151C?style=flat-square&logo=react&logoColor=2CE08B" alt="React 19 + Vite" />
    <img src="https://img.shields.io/badge/Hono_+_Cloudflare_Workers-11151C?style=flat-square&logo=cloudflareworkers&logoColor=FFB020" alt="Hono + Cloudflare Workers" />
    <img src="https://img.shields.io/badge/Supabase_Postgres_+_RLS-11151C?style=flat-square&logo=supabase&logoColor=2CE08B" alt="Supabase Postgres + RLS" />
    <img src="https://img.shields.io/badge/Criptografia-AES--256--GCM-0D7044?style=flat-square" alt="AES-256-GCM" />
    <a href="./LICENSE"><img src="https://img.shields.io/badge/Licen%C3%A7a-MIT-1FB874?style=flat-square" alt="Licença MIT" /></a>
  </p>

  <p>
    <a href="#sobre-o-dindin">Sobre</a> ·
    <a href="#como-usar-hospedado-ou-self-hosted">Hospedado vs Self-Hosted</a> ·
    <a href="#principais-recursos">Recursos</a> ·
    <a href="#como-funciona">Como funciona</a> ·
    <a href="#segurança-e-criptografia">Segurança e criptografia</a> ·
    <a href="#como-rodar">Como rodar</a> ·
    <a href="#documentação">Documentação</a> ·
    <a href="#licença">Licença</a>
  </p>
</div>

---

## Sobre o dindin

O **dindin** nasceu como uma plataforma privada para organizar as finanças de um casal sem planilhas complexas e sem mensalidades. Hoje é um projeto **open-source** que pode ser utilizado de duas formas: acessando diretamente a **versão hospedada** ou subindo sua própria instância **self-hosted** com privacidade total na faixa gratuita da **Cloudflare Workers** + **Supabase**, conectado aos bancos brasileiros pelo **Meu Pluggy**.

A identidade brinca com o duplo sentido brasileiro de *dindin* (o doce gelado e o apelido para dinheiro), guiada por dois elementos centrais:

- **Tubo de Sobra:** uma barra horizontal segmentada proporcional aos ganhos do mês, onde cada categoria tem seu próprio *Sabor* (cor) e o verde **Limão** fica reservado exclusivamente para a sobra livre.
- **Dindin Bot:** o mascote silencioso personalizável em 10 sabores — apenas assinatura visual, sem chatbot ou notificações invasivas.

---

## Como usar: Hospedado ou Self-Hosted

Escolha a opção que faz mais sentido para você:

| | ☁️ Versão Hospedada | 🏠 Self-Hosted (Sua instância) |
| :--- | :--- | :--- |
| **Acesso** | [**dindin.ryanpaulista2610.workers.dev**](https://dindin.ryanpaulista2610.workers.dev/) | Seu próprio domínio ou `*.workers.dev` |
| **Configuração** | Zero instalação — abra no navegador ou instale como PWA | Deploy em minutos na Cloudflare Workers + Supabase |
| **Controle dos dados** | Infraestrutura mantida pelo projeto — crie sua conta grátis ou teste no **Modo Exemplo** (com isolamento RLS por conta/casal) | 100% no seu banco Supabase, com sua própria chave `PLUGGY_ENCRYPTION_KEY` e modo privado opcional (`VITE_ALLOW_SIGNUP=false` + `ALLOWED_EMAILS`) |
| **Ideal para** | Testar o dindin agora ou usar sem gerenciar infraestrutura | Máxima privacidade e autonomia total sobre banco e credenciais Open Finance |

> **Quer testar agora em 10 segundos?** Abra [**dindin.ryanpaulista2610.workers.dev**](https://dindin.ryanpaulista2610.workers.dev/) e toque em **Ver painel com exemplo** para explorar todas as telas com dados fictícios salvos apenas no seu navegador.
>
> **Já criou sua conta e quer sincronizar seus bancos?** Siga o passo a passo completo em [**Como conectar seus bancos via Open Finance (Meu Pluggy)**](docs/conectar-meu-pluggy.md).

---

## Principais recursos

- **Tubo de Sobra e fechamento do mês:** visualize em um olhar quanto entrou, quanto foi gasto por categoria (com expansão direta das transações no Painel), a média diária e quanto realmente sobra na competência.
- **Visão de Casal (`Casal | Meu | Parceiro(a)`):** compartilhe um *Espaço do Casal (Household)* de até 2 contas vinculadas por código de convite e alterne entre a visão conjunta e a individual sem precisar ter conta conjunta no banco.
- **Open Finance Brasil (Meu Pluggy):** sincronização automática de contas correntes e cartões de crédito via webhook em tempo real e Cron Trigger periódico (`10h` e `22h` UTC), com paginação em lote na API v2. Veja o [**guia passo a passo para conectar seus bancos**](docs/conectar-meu-pluggy.md).
- **Anti-dupla-contagem inteligente:** transferências internas entre contas do casal, cofrinhos/reservas, créditos na fatura e estornos são detectados e marcados como ignorados (`is_ignored`). Qualquer categorização ou ajuste manual ativa `manual_override` e nunca é sobrescrito em novas sincronizações.
- **Apelidos, regras automáticas e origem transparente:** dê apelidos amigáveis a Pix e estabelecimentos preservando o texto original do extrato bancário (*Extrato: ...* com botão **Restaurar**), salve regras automáticas de nome e/ou categoria aplicadas em lote e veja em cada lista e modal se o item é **Manual** ou de qual **conta/cartão do Open Finance** ele veio.
- **Fatura destrinchada por categoria e recorrências fixas:** compras no cartão ficam agrupadas exclusivamente no detalhamento de **Faturas** — com gráfico/ranking por categoria, filtro e categorização rápida dentro da própria fatura (sem inflar `Outros` ou o total de gastos do mês) — enquanto o pagamento da fatura na conta bancária entra normalmente nos gastos do mês; receitas e despesas fixas são projetadas mês a mês preservando o histórico passado.
- **Reservas & Cofrinhos (Open Finance + Manual):** sincroniza automaticamente RDBs, CDBs e caixinhas via `GET /investments` do Meu Pluggy (separados da Sobra mensal), com opção de apelidar cada reserva, definir metas com barra de progresso e cadastrar reservas manuais.
- **Lançamento manual ultra-rápido:** teclado numérico tátil para registrar gastos ou ganhos avulsos em segundos, integrado aos demais lançamentos do mês.
- **Modo Exemplo isolado:** explore todas as telas no navegador usando dados fictícios em `localStorage`, sem criar conta nem conectar banco.
- **PWA Mobile-First + Android opcional:** desenhado para celular (`390×844`) nos temas claro (*Gelado Fosco*) e escuro (*Companion Noturno*), instalável como PWA e empacotável para Android via Capacitor.

---

## Como funciona

Todo o projeto roda em um **único Cloudflare Worker** que serve os arquivos estáticos do frontend React/Vite, responde à API HTTP em `/api/*` (Hono) e executa o agendamento periódico de sincronização (*Cron Trigger*).

```mermaid
flowchart LR
    Client["Web / PWA / Android (Capacitor)"] -->|"SPA + /api/* (Bearer JWT)"| Worker["Cloudflare Worker Único"]

    subgraph Edge["Cloudflare Edge"]
        Worker --> Assets["Static Assets (React + Vite)"]
        Worker --> API["API Hono (ALLOWED_EMAILS + Regras)"]
        Cron["Cron Trigger (10h / 22h UTC)"] -->|"Sync periódico"| API
    end

    Client -->|"Login / Cadastro (E-mail / Google)"| Auth["Supabase Auth"]
    API -->|"JWT + RLS same_household"| DB["Supabase Postgres"]
    API <-->|"API v2 + clientSecret AES-256-GCM"| Pluggy["Meu Pluggy (api.pluggy.ai)"]
    Pluggy -->|"Webhook HMAC-SHA256"| API
```

### Regra de cálculo mensal

Em cada **Competência** (`YYYY-MM`) e **Escopo de Visualização** (`Casal | Meu | Parceiro(a)`):

- **Entradas (`totalGanhos`):** soma de todos os lançamentos de entrada com `is_ignored = false`.
- **Gastos (`totalGastos`):** soma de todos os lançamentos de gasto diretos (`cardId = null`) com `is_ignored = false` — incluindo o pagamento da fatura na conta bancária. Os itens individuais vinculados a uma fatura (`cardId !== null`) aparecem apenas no detalhamento de **Faturas**, evitando dupla contagem.
- **Sobra (`sobra`):** `totalGanhos - totalGastos` — exibida em **Limão** quando positiva ou alerta **Goiaba** quando os gastos superam os ganhos.

---

## Segurança e criptografia

Como o dindin lida com dados bancários reais via Open Finance, a arquitetura foi desenhada desde o início para **isolamento estrito, mínimo privilégio e proteção de credenciais em repouso e em trânsito**.

| Camada | Mecanismo implementado | Onde verificar |
| :--- | :--- | :--- |
| **Credenciais Open Finance em repouso** | **AES-256-GCM** (Web Crypto API) com chave de 32 bytes (`PLUGGY_ENCRYPTION_KEY`) e **IV aleatório de 12 bytes por registro** + tag de autenticação GCM. O `clientSecret` nunca retorna em respostas da API nem entra no bundle do cliente. | [`src/server/services/crypto.ts`](src/server/services/crypto.ts) |
| **Autenticidade de webhooks** | Assinatura **HMAC-SHA256** no cabeçalho `X-Pluggy-Signature` (`t=<unix>,v1=<hex>`), validada com comparação em **tempo constante** e janela **anti-replay de 300 segundos**. | [`src/server/services/crypto.ts`](src/server/services/crypto.ts) |
| **Isolamento no banco (RLS)** | **Row Level Security** ativo em todas as tabelas do Postgres. Dados compartilhados do casal usam `same_household(user_id)` (com *trigger* travando no máximo 2 membros por *household*). A tabela `pluggy_connections` usa RLS estrito `auth.uid() = user_id` — nem o(a) parceiro(a) lê as credenciais cifradas da sua conexão. | [`supabase/migrations/0003_couple_household.sql`](supabase/migrations/0003_couple_household.sql) e [`0004_pluggy_open_finance.sql`](supabase/migrations/0004_pluggy_open_finance.sql) |
| **Modo privado opcional (self-hosting)** | O cadastro público vem liberado por padrão (`VITE_ALLOW_SIGNUP=true`). Para rodar uma instância privada fechada apenas para você ou seu casal, basta ativar 2 camadas: definir `VITE_ALLOW_SIGNUP=false` + desativar *Signups* no Supabase Auth e configurar `ALLOWED_EMAILS` na API Hono (contas fora da lista recebem `HTTP 403 ACCESS_RESTRICTED` e têm a sessão encerrada). | [`src/server/middleware/auth.ts`](src/server/middleware/auth.ts) e [`src/client/App.tsx`](src/client/App.tsx) |
| **Fronteira de segredos** | `SUPABASE_SERVICE_ROLE_KEY`, `PLUGGY_ENCRYPTION_KEY`, `PLUGGY_WEBHOOK_SECRET` e `ALLOWED_EMAILS` existem apenas em `wrangler secret` (produção) ou `.dev.vars` (local, ignorado no Git). Nenhuma chave sensível usa prefixo `VITE_*`. | [`.env.example`](.env.example) e [`src/server/index.ts`](src/server/index.ts) |

> **Dica de self-hosting:** como você hospeda sua própria instância no seu Supabase e na sua conta Cloudflare, **somente você controla a chave `PLUGGY_ENCRYPTION_KEY` e o banco de dados**.

---

## Stack e estrutura

| Camada | Tecnologias |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS 4, Lucide Icons, PWA, Capacitor (Android opcional) |
| **Backend** | Hono, Zod, Cloudflare Workers (Static Assets + Cron Triggers) |
| **Banco & Auth** | Supabase (PostgreSQL com Row Level Security + Auth E-mail/Google) |
| **Open Finance** | Meu Pluggy (`https://api.pluggy.ai`) |
| **Testes** | Vitest, Testing Library, JSDOM (testes nas seams HTTP via `app.request()` e React) |

```text
dindin/
├── src/
│   ├── client/              # App React mobile-first (telas, componentes, Modo Exemplo, adapters)
│   ├── server/              # API Hono (middleware auth + ALLOWED_EMAILS, rotas /api/*, crypto, sync Pluggy)
│   └── shared/              # Contratos Zod, tipos de domínio, sabores e cálculos puros do Tubo de Sobra
├── supabase/
│   └── migrations/          # Schema SQL versionado, households, RLS same_household e tabelas Pluggy
├── docs/                    # Arquitetura, ADRs, casos de uso e guia completo de deploy
├── public/                  # Ícones PWA, manifest e SVG oficial do Dindin Bot
├── DESIGN.md                # Sistema de design completo (Gelado Fosco & Companion Noturno)
├── GLOSSARY.md              # Vocabulário canônico do domínio
└── wrangler.jsonc           # Configuração do Cloudflare Worker + Static Assets + Cron Trigger
```

---

## Como rodar

### 1. Desenvolvimento local

Pré-requisitos: **Node.js 20+** e **npm**.

```bash
git clone https://github.com/ryanpaulista/dindin.git
cd dindin
npm install
```

Para rodar imediatamente (com **Modo Exemplo** no frontend e fallback *in-memory* na API local):

```bash
npm run dev
```

Para conectar ao seu próprio **Supabase** e testar **Open Finance (Meu Pluggy)** localmente:

```bash
cp .env.example .dev.vars
```

Preencha `.dev.vars` (backend do Worker) e `.env.local` (variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` do frontend). Gere sua chave de criptografia de 32 bytes com:

```bash
openssl rand -base64 32
```

### 2. Testes e validação

```bash
npm run typecheck   # Verificação de tipos TypeScript
npm test            # Suíte completa Vitest (domínio, API Hono e fluxos React)
npm run build       # Build de produção (SPA + Worker)
```

### 3. Deploy da sua instância privada (Self-Hosting)

O guia completo passo a passo para configurar **Supabase Auth + migrations SQL**, gerar a chave **AES-256-GCM**, configurar os segredos no **Cloudflare Workers** e conectar seus bancos pelo **Meu Pluggy** está em:

👉 [**Guia de Deploy Privado — Cloudflare Workers + Supabase + Meu Pluggy**](docs/deploy-privado-cloudflare-supabase.md)

---

## Documentação

- [**Como conectar seus bancos com o Meu Pluggy**](docs/conectar-meu-pluggy.md) — guia passo a passo para gerar `Client ID`, `Client Secret`, `Item ID` e sincronizar suas contas e cartões no dindin.
- [Guia de Deploy Privado](docs/deploy-privado-cloudflare-supabase.md) — passo a passo para subir sua instância em produção.
- [Arquitetura e Stack](docs/arquitetura-e-stack.md) — decisões técnicas, estrutura de rotas e estratégia de testes.
- [ADR-0003 · Modo Privado, Casal e Meu Pluggy](docs/adr/0003-modo-privado-casal-e-integracao-meu-pluggy.md) — contexto arquitetural da modelagem de *households*, criptografia e sincronização idempotente.
- [DESIGN.md](DESIGN.md) — tokens visuais, tipografia, temas Claro/Escuro e regras do sistema de design.
- [GLOSSARY.md](GLOSSARY.md) — vocabulário canônico do domínio (*Competência*, *Lançamento*, *Sobra*, *Tubo de Sobra*, *Fatura*, etc.).
- [Casos de Uso (`UC-01` a `UC-13`)](docs/casos-de-uso/README.md) — fluxos funcionais detalhados.

---

## Contribuindo

Contribuições são muito bem-vindas! Se quiser propor melhorias, reportar bugs ou abrir um Pull Request:

1. Leia o [GLOSSARY.md](GLOSSARY.md) e o [DESIGN.md](DESIGN.md) para manter consistência de domínio e interface.
2. Consulte o [docs/flow-development.md](docs/flow-development.md) para entender as convenções de TDD nas seams HTTP e React.
3. Antes de abrir seu PR, garanta que `npm run typecheck`, `npm test` e `npm run build` passam sem erros.

---

## Licença

Distribuído sob a **Licença MIT**. Consulte o arquivo [LICENSE](./LICENSE) para mais detalhes.
