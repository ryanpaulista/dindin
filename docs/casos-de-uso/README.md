# Casos de Uso — dindin

Casos de uso do **dindin** (aplicativo open-source com Open Finance via Meu Pluggy e lançamento manual rápido), separados em arquivos individuais para facilitar a leitura e o acompanhamento durante o desenvolvimento.

- **Ator principal:** Usuário autenticado (sozinho ou com parceiro(a) no **Espaço do Casal**).

| Código | Caso de Uso | Tela principal | Referências |
| :--- | :--- | :--- | :--- |
| **UC-01** | [Acessar conta e fazer login](./uc-01-cadastro-e-login.md) | `01 · Página Inicial` → `Acesso` | HU-01, HU-02 |
| **UC-02** | [Iniciar o app ou explorar com exemplo](./uc-02-iniciar-ou-explorar-exemplo.md) | `01 · Página Inicial` | HU-03 |
| **UC-03** | [Informar ou editar o ganho mensal](./uc-03-informar-editar-ganho-mensal.md) | `04 · Ganho & Fechamento` | HU-05, HU-06 |
| **UC-04** | [Cadastrar gasto em uma categoria](./uc-04-cadastrar-gasto-categoria.md) | `03 · Lançar Gasto` | HU-07, HU-09 |
| **UC-05** | [Registrar ganho extra rápido](./uc-05-registrar-ganho-extra.md) | `03 · Lançar Gasto` | HU-08, HU-09 |
| **UC-06** | [Visualizar painel do mês e gastos por categoria](./uc-06-visualizar-painel-e-categorias.md) | `02 · Painel do Mês` | HU-12, HU-13 |
| **UC-07** | [Gerenciar categorias](./uc-07-gerenciar-categorias.md) | `04 · Ganho & Fechamento` / `03` | HU-10, HU-11 |
| **UC-08** | [Consultar fechamento e gerenciar lançamentos](./uc-08-consultar-fechamento-e-lancamentos.md) | `04 · Ganho & Fechamento` | HU-14 |
| **UC-09** | [Alternar o mês visualizado](./uc-09-alternar-mes.md) | `02 · Painel do Mês` | HU-15 |
| **UC-10** | [Personalizar tema e sabor do mascote](./uc-10-personalizar-tema-e-sabor.md) | Preferências / Tema | HU-04, HU-16 |
| **UC-11** | [Gerenciar lançamentos fixos e destrinchar fatura do cartão](./uc-11-lancamentos-fixos-e-fatura-cartao.md) | `03 · Lançar Gasto` / `04 · Ganho & Fechamento` | HU-17, HU-18 |
| **UC-12** | [Acessar o app e alternar Visão de Casal](./uc-12-modo-privado-e-visao-casal.md) | `01 · Página Inicial` / `05 · Login` / `02 · Painel do Mês` | ADR-0003, ADR-0004 |
| **UC-13** | [Conectar bancos e sincronizar transações via Meu Pluggy](./uc-13-conectar-e-sincronizar-meu-pluggy.md) | `04 · Ganho & Fechamento` (Conexões Open Finance) | ADR-0003 |
