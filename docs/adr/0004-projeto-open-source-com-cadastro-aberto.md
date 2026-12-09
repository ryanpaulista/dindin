# Projeto open-source com cadastro aberto e modo privado opcional

**Status:** aceita (2026-12-09). Substitui a decisão 1 da [ADR-0003](./0003-modo-privado-casal-e-integracao-meu-pluggy.md) (acesso fechado a 2 contas). As decisões 2 a 4 da ADR-0003 (household, AES-256-GCM e sincronização idempotente) continuam valendo.

O **dindin** deixou de ser um aplicativo exclusivo de um casal. Agora é um projeto **open-source** usado de duas formas: pela **versão hospedada**, com **cadastro público liberado**, ou por **self-hosting**, em que cada pessoa sobe a própria instância e pode fechá-la para si ou para o seu casal.

Decisões adotadas:
1. **Cadastro aberto por padrão:** `VITE_ALLOW_SIGNUP=true` é o padrão, o cadastro de novos usuários fica ligado no Supabase Auth da versão hospedada e `ALLOWED_EMAILS` fica vazio. Qualquer pessoa autenticada usa o app.
2. **Modo privado vira opcional (self-hosting):** a trava em duas camadas da ADR-0003 continua implementada e documentada para quem quiser uma instância fechada. Para isso, basta definir `VITE_ALLOW_SIGNUP=false`, desligar o cadastro no Supabase Auth e preencher `ALLOWED_EMAILS`.
3. **Isolamento entre usuários continua no RLS:** com o cadastro aberto, a fronteira de segurança entre contas é exclusivamente o RLS por `household` (`same_household`). Toda tabela nova precisa nascer com RLS habilitado e políticas por household, sem `grant` ao papel `anon`.
4. **Visão de Casal continua opcional por usuário:** cada conta começa no seu próprio household. Ela pode convidar um(a) parceiro(a) por código de convite, até 2 membros.
5. **Monetização segue fora do escopo:** a versão hospedada é gratuita. [`planos-e-monetizacao.md`](../planos-e-monetizacao.md) continua arquivado.

## Considered Options

- **Manter o acesso fechado ao casal:** descartado porque o projeto passou a ser público e open-source, e o objetivo agora é permitir que outras pessoas usem a versão hospedada.
- **Remover o código do modo privado:** descartado porque quem faz self-hosting precisa poder fechar a própria instância sem modificar código.

## Consequences

- Revisões de código e specs devem tratar o RLS como a única barreira entre usuários desconhecidos. Uma política errada agora expõe dados de terceiros, não só do casal.
- Custos e cotas (Supabase, Cloudflare Workers, Meu Pluggy) passam a escalar com o número de usuários da versão hospedada.
- Documentos que descreviam o app como "privado do casal (2 contas)" foram atualizados para este modelo.
