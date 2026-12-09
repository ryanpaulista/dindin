# Documentação — dindin

Documentação oficial do **dindin**, aplicativo mobile-first **open-source** (versão hospedada com cadastro aberto ou self-hosting) focado em acompanhar ganhos mensais, gastos por categoria e sobra no fim do mês com **Visão de Casal** e sincronização automática via **Open Finance Brasil (Meu Pluggy)** + lançamento manual rápido.

## Índice

- [Arquitetura e Stack](./arquitetura-e-stack.md) — React + Vite + Tailwind, API Hono em Cloudflare Workers (deploy único + Cron Trigger), Supabase Auth/RLS (`households`), trava privada opcional (`ALLOWED_EMAILS`) e integração Meu Pluggy.
- [ADR-0003 · Modo Privado do Casal e Integração Meu Pluggy](./adr/0003-modo-privado-casal-e-integracao-meu-pluggy.md) — decisões arquiteturais de allowlist (hoje opcional), household de até 2 membros, criptografia AES-256-GCM e sincronização idempotente.
- [Como conectar seus bancos via Open Finance (Meu Pluggy)](./conectar-meu-pluggy.md) — guia passo a passo para usuários gerarem `Client ID`, `Client Secret` e `Item ID`, conectarem múltiplos bancos e gerenciarem apelidos e regras.
- [ADR-0004 · Projeto open-source com cadastro aberto](./adr/0004-projeto-open-source-com-cadastro-aberto.md) — cadastro público por padrão e modo privado opcional para self-hosting.
- [Guia de Deploy (Cloudflare + Supabase + Meu Pluggy)](./deploy-privado-cloudflare-supabase.md) — passo a passo para publicar sua instância, com modo privado opcional.
- [Casos de Uso](./casos-de-uso/README.md) — fluxos principais, alternativos e regras de cada ação do app (`UC-01` a `UC-13`, incluindo **UC-12** e **UC-13**).
- [Histórias de Usuário](./historias-de-usuario.md) — o que o usuário quer fazer no dia a dia e os critérios de aceitação do núcleo financeiro.
- [Flow Development](./flow-development.md) — fluxo oficial de engenharia, TDD em duas seams e revisão de código.
- [Planos e Monetização *(Arquivado)*](./planos-e-monetizacao.md) — registro histórico (fora do escopo ativo).

## Referências do projeto

- **Contexto do produto:** [PRODUCT.md](../PRODUCT.md)
- **Vocabulário canônico:** [GLOSSARY.md](../GLOSSARY.md)
- **Sistema de design (Gelado Fosco & Companion Noturno):** [DESIGN.md](../DESIGN.md)
- **Protótipo visual no Kite:** https://kite.new/p/mk79zver9jvjxf3z
  - Página **Protótipo · Mobile:** `01 · Página Inicial` (Claro/Escuro), `02 · Painel do Mês`, `03 · Lançar Gasto`, `04 · Ganho & Fechamento` e `05 · Login` (Claro/Escuro).
  - Página **Sabores · Mascote:** coleção oficial de 10 sabores e ícones do mascote.

## Mapa rápido de navegação

```mermaid
flowchart LR
    Home["01 · Página Inicial (Claro / Escuro)"] -->|"Entrar no dindin"| Auth["05 · Cadastro / Login"]
    Home -->|"Ver painel com exemplo"| Painel["02 · Painel do Mês"]
    Auth -->|"Autenticado"| Painel
    Painel -->|"Escopo: Casal / Meu / Parceiro(a)"| Painel
    Painel -->|"Botão +"| Lancar["03 · Lançar Gasto / Ganho"]
    Painel -->|"Aba Renda / Editar ganho"| Renda["04 · Ganho & Fechamento"]
    Renda -->|"Conexões Open Finance"| Pluggy["Meu Pluggy (Sync + Regras)"]
    Renda -->|"Botão +"| Lancar
    Lancar -->|"Salvar lançamento"| Painel
    Renda -->|"Aba Painel"| Painel
```

## Regras básicas de cálculo

- **Ganho do mês (`totalGanhos`):** soma de todas as entradas e ganhos não ignorados (`is_ignored = false`) no mês e **Escopo de Visualização** selecionados (`Casal | Meu | Parceiro(a)`).
- **Total gasto (`totalGastos`):** soma de todos os gastos não ignorados (`is_ignored = false`) no mês e escopo selecionados (pagamentos de fatura e transferências internas ignorados não entram na soma).
- **Sobra do mês (`sobra`):** `totalGanhos - totalGastos` (pode ficar negativa caso os gastos superem os ganhos, mudando o indicador visual para alerta Goiaba).
- **Percentual livre:** `(sobra / totalGanhos) × 100` (quando `totalGanhos > 0`).
- **Peso de cada categoria:** `(totalDaCategoria / totalGastos) × 100`, exibido na lista ordenado da maior para a menor despesa.
- **Tubo de Sobra:** cada categoria ocupa uma faixa proporcional ao `totalGanhos`, e a faixa verde-limão final representa o percentual livre restante.
