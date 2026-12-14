# dindin

Vocabulário canônico do domínio de gestão financeira pessoal e do casal do **dindin**.

## Language

**Competência**:
O mês e ano ao qual pertencem os **Lançamentos**, **Faturas** e o **Fechamento** financeiro do usuário.
_Avoid_: Período contábil, exercício, ciclo

**Lançamento**:
Um registro individual de entrada ou gasto pertencente a uma **Competência**, contendo valor em centavos, data, descrição opcional, **Categoria** (obrigatória quando gasto), vínculo opcional a um **Cartão** e origem opcional em uma **Recorrência**.
_Avoid_: Transação, movimentação, registro financeiro

**Divisão de lançamento**:
A quebra de um único **Lançamento** de gasto (da conta, de uma **Fatura** ou da ocorrência mensal de uma **Recorrência**) em duas ou mais **Categorias** com valores que somam exatamente o total original, preservando o lançamento e seu vínculo com a **Conexão Open Finance (Meu Pluggy)** sem dupla contagem.
_Avoid_: Lançamento duplicado, desdobramento bancário, sublançamento independente

**Recorrência**:
Uma regra mensal fixa que gera automaticamente um **Lançamento** de entrada (ex.: salário) ou de gasto (ex.: aluguel, assinatura dentro de uma **Fatura**) a cada **Competência** a partir do mês inicial, preservando meses passados quando editada ou encerrada.
_Avoid_: Repetição, agendamento, assinatura fixa

**Cartão**:
Um meio de pagamento de crédito cadastrado pelo usuário (identificado por nome e cor) que agrupa gastos de uma mesma **Competência** em uma **Fatura**.
_Avoid_: Conta bancária, carteira, banco

**Fatura**:
A visão agrupada e destrinchada de todos os **Lançamentos** de gasto vinculados a um **Cartão** em uma **Competência**, cujo total é a soma exata desses itens e que serve exclusivamente como detalhamento da fatura — fora do total de gastos, das **Categorias** e do **Tubo de Sobra** do mês (quem contabiliza no mês é o pagamento da fatura na conta bancária, sem dupla contagem).
_Avoid_: Conta do cartão, boleto do cartão, gasto consolidado

**Pagamento de fatura**:
O **Lançamento** de gasto na conta bancária que quita uma **Fatura** (reconhecido pela descrição do extrato). Conta no total de gastos e na **Sobra** do mês, mas fica fora das **Categorias** (não cai em "Outros") e é exibido somado como "Total pago" no cabeçalho da seção de **Faturas** do Painel.
_Avoid_: Gasto de fatura, categoria Faturas

**Parcela**:
Uma ocorrência mensal de compra parcelada no **Cartão** (ex.: `2/6`), identificada automaticamente na sincronização da **Conexão Open Finance (Meu Pluggy)** via `creditCardMetadata` ou padrão na descrição do extrato, usada para exibir a posição na **Fatura** e projetar sem duplicação o total de parcelas previstas nas próximas faturas (até 6 meses à frente).
_Avoid_: Prestação avulsa, recorrência infinita, parcelamento manual

**Sobra**:
O valor restante em uma **Competência**, obtido pela diferença entre o total de entradas e o total de gastos daquele mês; pode ser negativa quando os gastos superam os ganhos.
_Avoid_: Lucro, saldo bancário, economia líquida

**Tubo de Sobra**:
A barra horizontal segmentada que representa proporcionalmente cada **Categoria** de gasto na **Competência** e reserva o segmento final em Limão exclusivamente para a **Sobra** livre.
_Avoid_: Gráfico de progresso, barra de orçamento

**Categoria**:
Um agrupamento temático de gastos do usuário — iniciado com as cinco padrão (Moradia, Mercado, Transporte, Lazer e Assinaturas) — identificado por nome, ícone e **Sabor**.
_Avoid_: Tag, etiqueta, centro de custo

**Teto de categoria**:
Um limite mensal opcional em centavos definido em uma **Categoria** para acompanhar o ritmo de gastos da **Competência** no Painel — na visão **Casal**, um único teto compartilhado é comparado contra a soma dos gastos dos dois membros.
_Avoid_: Orçamento obrigatório, meta de gasto, cota fixa

**Sabor**:
A paleta inspirada em sabores brasileiros de dindin que identifica visualmente uma **Categoria** (nunca Limão) ou a variação visual escolhida para o **Dindin Bot**.
_Avoid_: Cor primária, paleta genérica

**Dindin Bot**:
O mascote geométrico silencioso do aplicativo que atua exclusivamente como assinatura visual e permite personalização de **Sabor**.
_Avoid_: Chatbot, assistente de IA, consultor

**Fechamento**:
A leitura consolidada do ritmo financeiro de uma **Competência**, reunindo média diária de gastos, percentual comprometido das entradas e **Sobra** prevista.
_Avoid_: Balanço, relatório contábil, DRE

**Modo Exemplo**:
A experiência demonstrativa com dados fictícios de uma **Competência** ilustrativa que permite explorar o aplicativo antes de entrar em uma conta real.
_Avoid_: Conta teste, sandbox, dados mockados

**Hoje**:
A aba inicial de quem está logado, que reúne o que precisa de atenção agora (os **Lançamentos** sincronizados a revisar e a **Sobra** compacta do mês). A página de apresentação fica só para quem não entrou.
_Avoid_: Início (logado), dashboard, feed, caixa do dia

**Lançamento a revisar**:
Um **Lançamento** vindo da **Conexão Open Finance** que o app não soube identificar: um gasto que caiu em **Outros** sem regra, ou um ganho sem apelido, e que não foi ignorado nem editado à mão. Ele sai da lista "Para revisar" em **Hoje** quando recebe categoria ou apelido, é ignorado ou é mantido em Outros. Vale para o casal, mas cada pessoa revisa os próprios lançamentos.
_Avoid_: Pendente, sem categoria, não lido

**Espaço do Casal (Household)**:
O espaço de dados de um usuário — ou de um casal, quando um convida o outro (até 2 membros) — que agrupa lançamentos, categorias, cartões, conexões Open Finance e regras de categorização no Postgres sob isolamento RLS (`same_household`).
_Avoid_: Organização multi-tenant, família aberta, conta conjunta bancária

**Escopo de Visualização (`Casal | Meu | Parceiro(a)`)**:
O filtro de leitura no painel e no fechamento que alterna os totais, categorias e **Tubo de Sobra** entre a soma conjunta do **Espaço do Casal**, apenas os **Lançamentos** atribuídos ao usuário logado (`Meu`) ou apenas os do(a) parceiro(a) (`Parceiro(a)`).
_Avoid_: Perfil separado, conta alternada, carteira individual isolada

**Conexão Open Finance (Meu Pluggy)**:
O vínculo configurado pelo casal com o **Meu Pluggy** (`meu.pluggy.ai` / `https://api.pluggy.ai`), armazenando `clientId`, `clientSecret` cifrado em repouso com AES-256-GCM e `itemId` para sincronizar automaticamente contas e cartões via webhook e Cron Trigger.
_Avoid_: Agregador genérico, scraping de tela, gateway de pagamento

**Conta Conectada**:
Uma conta bancária ou cartão de crédito importado a partir de uma **Conexão Open Finance (Meu Pluggy)**, mapeado a um membro do **Espaço do Casal** para compor o **Escopo de Visualização** e opcionalmente vinculado a um **Cartão** do dindin.
_Avoid_: Conta cadastrada manualmente, carteira digital

**Transação Ignorada (`is_ignored`)**:
Um **Lançamento** sincronizado via Open Finance marcado para não compor entradas, gastos, **Categorias**, **Faturas** ou **Tubo de Sobra**, evitando dupla contagem em pagamentos de fatura, transferências internas entre contas do casal e estornos.
_Avoid_: Lançamento excluído permanentemente, registro oculto sem histórico

**Regra de Categorização**:
Uma regra determinística do **Espaço do Casal** que associa automaticamente uma **Categoria** (ou marca `is_ignored`) a novos **Lançamentos** importados do **Meu Pluggy** por padrão de descrição ou metadados, respeitando sempre alterações manuais já feitas (`manual_override`).
_Avoid_: Classificador opaco, etiqueta descartável
