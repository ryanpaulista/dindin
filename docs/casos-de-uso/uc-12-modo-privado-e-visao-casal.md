# UC-12 · Acessar o app e alternar Visão de Casal

> **Atualização (ADR-0004):** na versão hospedada o cadastro é aberto a qualquer pessoa e cada conta começa no próprio Espaço do Casal, podendo convidar um(a) parceiro(a). O fluxo de acesso fechado abaixo vale apenas para instâncias self-hosted com o **modo privado opcional** ativado.

- **Ator:** Usuário autenticado (sozinho ou com parceiro(a) no mesmo household; no modo privado, apenas contas autorizadas)
- **Telas:** `01 · Página Inicial` → `05 · Login (Modo Privado)` → `02 · Painel do Mês` / `04 · Ganho & Fechamento`
- **Referência arquitetural:** [ADR-0003](../adr/0003-modo-privado-casal-e-integracao-meu-pluggy.md)
- **Objetivo:** Restringir o acesso real ao aplicativo exclusivamente às 2 contas autorizadas do casal e permitir alternar a leitura financeira entre **Casal**, **Meu** e **Parceiro(a)**.
- **Pré-condição:** As 2 contas do casal foram previamente criadas no Supabase Auth (com cadastro aberto desligado) e listadas em `ALLOWED_EMAILS` no backend.

## Fluxo alternativo (Modo privado opcional — self-hosting)
1. Na **Página Inicial (`01`)**, o usuário vê o **Dindin Bot** silencioso, a prévia do **Tubo de Sobra**, o botão principal **Entrar no dindin** e o link discreto **Ver painel com exemplo**.
2. Ao tocar em **Entrar no dindin** (ou **Painel**), o sistema abre a tela de acesso em modo privado fechado, exibindo apenas login por E-mail/Senha, **Continuar com Google**, **Esqueci minha senha** e o selo **Acesso privado do casal** (sem opção pública de criar conta).
3. O usuário autentica no Supabase Auth e o cliente consulta `GET /api/me` enviando `Authorization: Bearer <jwt>`.
4. A API Hono valida o JWT, confirma que o e-mail (normalizado em minúsculas) consta em `ALLOWED_EMAILS` e vincula/retorna o usuário dentro do **Espaço do Casal (Household)**.
5. O aplicativo abre o **Painel do Mês (`02`)** com os dados do casal carregados.

## Fluxo principal (Visão de Casal)
1. No topo do **Painel do Mês (`02`)** ou de **Ganho & Fechamento (`04`)**, o usuário visualiza o seletor de **Escopo de Visualização**: `Casal | Meu | Parceiro(a)`.
2. Em **Casal**, o sistema soma todas as entradas e gastos não ignorados dos dois membros do **Espaço do Casal**, atualizando a **Sobra**, o **Tubo de Sobra**, o ranking de **Categorias** e as **Faturas**.
3. Ao tocar em **Meu**, o sistema filtra a agregação exclusivamente para os **Lançamentos** e **Contas Conectadas** atribuídos ao usuário autenticado.
4. Ao tocar em **Parceiro(a)**, o sistema filtra a agregação exclusivamente para os **Lançamentos** e **Contas Conectadas** atribuídos ao outro membro do **Espaço do Casal**.

## Fluxos alternativos e exceções
- **A1 (Explorar sem autenticar):** Na **Página Inicial**, qualquer pessoa pode tocar em **Ver painel com exemplo** para testar o **Modo Exemplo** localmente no navegador sem acessar a API nem dados reais do casal.
- **A2 (Recuperação de senha):** Na tela de login privada, o usuário autorizado pode acionar **Esqueci minha senha** ou abrir o link de recuperação (`PASSWORD_RECOVERY`) para definir uma nova senha com segurança.
- **E1 (Conta não autorizada — HTTP `403 ACCESS_RESTRICTED`):** Se alguém conseguir autenticar no Supabase Auth (ex.: via Google OAuth) com um e-mail fora de `ALLOWED_EMAILS`, a API recusa todas as rotas protegidas com status `403` e código `ACCESS_RESTRICTED`. O frontend encerra a sessão imediatamente (`signOut()`), limpa os dados locais em memória e exibe o alerta Goiaba: `"Acesso restrito às contas autorizadas deste aplicativo."`.

## Resultado esperado
Somente as duas contas autorizadas acessam os dados reais do **Espaço do Casal**, com alternância imediata e consistente entre a visão conjunta (`Casal`) e as visões individuais (`Meu` e `Parceiro(a)`).
