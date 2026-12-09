# Modo privado do casal (allowlist + household) e integração Open Finance via Meu Pluggy

> **Status:** parcialmente substituída pela [ADR-0004](./0004-projeto-open-source-com-cadastro-aberto.md) (2026-12-09). A decisão 1 (acesso fechado a 2 contas) virou modo privado **opcional** para self-hosting; as decisões 2 a 4 continuam valendo.

Após validar a arquitetura do MVP manual, decidimos pivotar o **dindin** de um SaaS público multiusuário com planos pagos para um **aplicativo privado e pessoal do casal** (restrito a 2 contas) com sincronização automática via **Open Finance Brasil (Meu Pluggy)** como fonte primária e lançamento manual rápido como complemento. Esse pivô remove a complexidade de checkout/assinaturas (Mercado Pago e Google Play Billing) e concentra a engenharia em privacidade, visão compartilhada do casal e automação bancária sem dupla contagem.

Decisões adotadas:
1. **Acesso privado fechado em duas camadas (`ALLOWED_EMAILS` + Supabase Auth):** desligamos o cadastro aberto na interface (`allowSignUp = false` por padrão) e no Supabase Auth, e impomos no middleware Hono a variável `ALLOWED_EMAILS` (normalizada em minúsculas/trim), retornando `403 ACCESS_RESTRICTED` para qualquer e-mail fora da lista — inclusive em tentativas via Google OAuth — com encerramento imediato da sessão no cliente.
2. **Espaço do Casal (`households` / `household_members`) de até 2 membros com RLS (`same_household`):** agrupamos os dois usuários em um único household no Supabase Postgres protegido por políticas RLS baseadas em `same_household`, habilitando o **Escopo de Visualização** (`Casal | Meu | Parceiro(a)`) sobre os mesmos dados sem duplicar tabelas financeiras.
3. **Credenciais Meu Pluggy cifradas com Web Crypto AES-256-GCM:** o usuário cadastra suas próprias credenciais de desenvolvedor (`clientId`, `clientSecret`, `itemId`) de `meu.pluggy.ai` / `dashboard.pluggy.ai`; a API cifra o `clientSecret` com **AES-256-GCM** usando `PLUGGY_ENCRYPTION_KEY` (secret da Cloudflare) antes de gravar no Postgres, nunca retornando o segredo ao cliente.
4. **Sincronização idempotente e anti-dupla-contagem:** transações importadas usam `external_id` único para idempotência, suportam `is_ignored` (para excluir pagamentos de fatura e transferências entre contas do casal dos totais e do **Tubo de Sobra**) e `manual_override` (preservando edições manuais do casal em futuras sincronizações), sendo alimentadas por webhook assinado (`X-Pluggy-Signature`) e **Cloudflare Cron Trigger**.

## Considered Options

- **Manter cadastro aberto + planos Mercado Pago / Google Play Billing:** descartado porque o objetivo real imediato é uso pessoal e contínuo do casal, onde cobrar assinaturas ou gerenciar onboarding público atrasaria a entrega de Open Finance e visão compartilhada.
- **Apenas filtro por `ALLOWED_EMAILS` sem `households` / `same_household` no Postgres:** descartado porque impediria que os dois parceiros visualizassem e curassem em conjunto os gastos, categorias e faturas no modo `Casal | Meu | Parceiro(a)` mantendo o RLS ativo.
- **Armazenar `clientSecret` do Meu Pluggy em plaintext ou em variáveis globais únicas do Worker:** descartado porque cada membro do casal pode possuir sua própria conexão no Meu Pluggy e armazenar segredos em texto puro no banco viola o isolamento em profundidade.
- **Polling somente sob demanda no frontend sem webhook nem Cron Trigger:** descartado porque atrasaria a atualização de gastos recém-passados no cartão e exigiria que o usuário abrisse a tela para disparar sincronizações.

## Consequences

- Todas as rotas protegidas (`/api/*`) exigem JWT válido **e** presença do e-mail na `ALLOWED_EMAILS` quando configurada; quando não configurada em testes unitários, mantém comportamento compatível para a suíte existente.
- O frontend nasce fechado por padrão (`HomeScreen` com `"Entrar no dindin"`, `AuthScreen` sem botão/aba `"Criar conta"` e com o selo `"Acesso privado do casal"`), reduzindo a superfície de erro para visitantes acidentais.
- Documentação e código relacionados a monetização, Mercado Pago e Google Play Billing saem do escopo ativo (mantendo `docs/planos-e-monetizacao.md` apenas como registro histórico).
- Rotinas assíncronas de webhook (`X-Pluggy-Signature`) e Cron Trigger exigem `SUPABASE_SERVICE_ROLE_KEY`, `PLUGGY_ENCRYPTION_KEY` e `PLUGGY_WEBHOOK_SECRET` configurados exclusivamente nos secrets da Cloudflare (`wrangler secret`).
