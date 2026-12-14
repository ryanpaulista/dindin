// @vitest-environment jsdom
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import {
  InMemoryAuthAdapter,
  InMemoryStorageAdapter,
} from "../server/adapters/in-memory.ts";
import { InMemoryPluggyAdapter } from "../server/adapters/pluggy.ts";
import { createApp } from "../server/app.ts";
import { InMemoryAuthClient } from "./adapters/auth.ts";
import { createAppRequestApiClient } from "./adapters/http.ts";
import { App } from "./App.tsx";
import { goToPanel } from "./test-helpers.ts";


const FIXED_NOW = new Date("2026-12-15T14:00:00.000Z");

function makeBase64Key(fillByte = 0x5a): string {
  const bytes = new Uint8Array(32).fill(fillByte);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

const TEST_ENCRYPTION_KEY = makeBase64Key();

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

function setupPluggyE2EHarness() {
  const authAdapter = new InMemoryAuthAdapter();
  const storageAdapter = new InMemoryStorageAdapter();
  const pluggyAdapter = new InMemoryPluggyAdapter();

  pluggyAdapter.registerCredentials("client-ryan-1234", "super-secret-xyz-999");
  pluggyAdapter.seedItem({
    id: "item-nubank-01",
    connector: { id: 201, name: "Nubank" },
    status: "UPDATED",
  });
  pluggyAdapter.seedAccounts("item-nubank-01", [
    {
      id: "pluggy-acc-checking",
      itemId: "item-nubank-01",
      type: "BANK",
      subtype: "CHECKING_ACCOUNT",
      name: "Conta Corrente",
      number: "1234-5",
      balance: 4800.0,
      currencyCode: "BRL",
    },
    {
      id: "pluggy-acc-credit",
      itemId: "item-nubank-01",
      type: "CREDIT",
      subtype: "CREDIT_CARD",
      name: "Cartão Nubank",
      number: "**** 4321",
      balance: -1200.0,
      currencyCode: "BRL",
    },
  ]);

  pluggyAdapter.seedBills("pluggy-acc-credit", [
    {
      id: "bill-dec-2026",
      dueDate: "2026-12-20T00:00:00.000Z",
      totalAmount: 1200.0,
      totalAmountCurrencyCode: "BRL",
    },
  ]);

  pluggyAdapter.seedTransactions("pluggy-acc-checking", [
    {
      id: "tx-salario-dec",
      accountId: "pluggy-acc-checking",
      date: "2026-12-05T10:00:00.000Z",
      description: "Salário Mensal",
      amount: 5000.0,
      type: "CREDIT",
    },
    {
      id: "tx-pagto-fatura",
      accountId: "pluggy-acc-checking",
      date: "2026-12-10T10:00:00.000Z",
      description: "Pagamento fatura Nubank",
      amount: 1200.0,
      type: "DEBIT",
    },
  ]);

  pluggyAdapter.seedTransactions("pluggy-acc-credit", [
    {
      id: "tx-ze-delivery-1",
      accountId: "pluggy-acc-credit",
      date: "2026-12-08T21:00:00.000Z",
      description: "Zé Delivery",
      amount: 150.0,
      type: "DEBIT",
      creditCardMetadata: { billId: "bill-dec-2026" },
    },
    {
      id: "tx-supermercado-1",
      accountId: "pluggy-acc-credit",
      date: "2026-12-09T14:00:00.000Z",
      description: "Supermercado Carrefour",
      amount: 450.0,
      type: "DEBIT",
      creditCardMetadata: { billId: "bill-dec-2026" },
    },
    {
      id: "tx-credit-pagto-recebido",
      accountId: "pluggy-acc-credit",
      date: "2026-12-10T10:05:00.000Z",
      description: "Pagamento fatura recebido",
      amount: 1200.0,
      type: "CREDIT",
      creditCardMetadata: { billId: "bill-dec-2026" },
    },
  ]);

  const honoApp = createApp({
    authAdapter,
    storageAdapter,
    adminStorageAdapter: storageAdapter,
    pluggyAdapter,
    allowedEmails: ["ryan@dindin.app", "julia@dindin.app"],
    pluggyEncryptionKey: TEST_ENCRYPTION_KEY,
    now: () => FIXED_NOW,
  });

  const apiClient = createAppRequestApiClient(honoApp);
  const authClient = new InMemoryAuthClient({
    tokenRegistry: authAdapter,
    initialUsers: [
      {
        id: "user-ryan",
        name: "Ryan Paulista",
        email: "ryan@dindin.app",
        password: "segredo123",
      },
      {
        id: "user-julia",
        name: "Julia Mendes",
        email: "julia@dindin.app",
        password: "segredo123",
      },
    ],
  });

  return {
    apiClient,
    authClient,
    pluggyAdapter,
    storageAdapter,
    storage: createMemoryStorage(),
  };
}

afterEach(() => {
  cleanup();
  document.documentElement.dataset.theme = "light";
});

describe("Seam 2 · Open Finance (Meu Pluggy), Revisão de Ignorados e Regras (UC-13)", () => {
  // Fluxo E2E longo (login → Hoje → Painel → …); sob carga da suíte completa passa de 5 s.
  it("executa fluxo completo Meu Pluggy: login privado, conectar banco, sincronizar sem dupla contagem, revisar ignorados, aprender regra e preservar edição manual", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, pluggyAdapter, storage } =
      setupPluggyE2EHarness();

    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={storage}
        now={() => FIXED_NOW}
        allowSignUp={false}
      />,
    );
    expect(
      screen.queryByRole("button", { name: /Começar meu mês/i }),
    ).not.toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: /Entrar no dindin/i }),
    );
    expect(
      screen.queryByRole("button", { name: /Criar conta/i }),
    ).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/^E-mail/i), "ryan@dindin.app");
    await user.type(screen.getByLabelText(/^Senha/i), "segredo123");
    await user.click(screen.getByRole("button", { name: /Entrar no dindin/i }));

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 0,00",
      );
    });

    // 2. Abrir Preferências e conta -> Open Finance (Meu Pluggy) -> Conectar banco
    await user.click(
      screen.getByRole("button", { name: /Preferências e conta/i }),
    );
    const prefsDialog = screen.getByRole("dialog", {
      name: /Preferências e conta/i,
    });
    await user.click(
      within(prefsDialog).getByRole("button", {
        name: /Open Finance \(Meu Pluggy\)/i,
      }),
    );

    const openFinanceDialog = await screen.findByRole("dialog", {
      name: /Open Finance \(Meu Pluggy\)/i,
    });
    expect(
      within(openFinanceDialog).getByText(/meu\.pluggy\.ai/i),
    ).toBeInTheDocument();
    expect(
      within(openFinanceDialog).getByText(/AES-256-GCM/i),
    ).toBeInTheDocument();

    await user.click(
      within(openFinanceDialog).getByRole("button", {
        name: /\+?\s*Conectar banco/i,
      }),
    );

    const formDialog = screen.getByRole("dialog", {
      name: /Conectar banco/i,
    });
    await user.type(
      within(formDialog).getByLabelText(/Apelido da conexão/i),
      "Meu Nubank",
    );
    await user.type(
      within(formDialog).getByLabelText(/Client ID/i),
      "client-ryan-1234",
    );
    await user.type(
      within(formDialog).getByLabelText(/Client Secret/i),
      "super-secret-xyz-999",
    );
    await user.type(
      within(formDialog).getByLabelText(/Item ID/i),
      "item-nubank-01",
    );

    await user.click(
      within(formDialog).getByRole("button", { name: /^Conectar banco$/i }),
    );

    // 3. Confirmar contas descobertas, ausência de clientSecret e clicar Sincronizar agora
    await waitFor(() => {
      expect(
        within(openFinanceDialog).getByText("Meu Nubank"),
      ).toBeInTheDocument();
    });
    expect(
      within(openFinanceDialog).getByText("Nubank"),
    ).toBeInTheDocument();
    expect(
      within(openFinanceDialog).getByText("Conta Corrente"),
    ).toBeInTheDocument();
    expect(
      within(openFinanceDialog).getByText("Cartão Nubank"),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("super-secret-xyz-999");

    await user.click(
      within(openFinanceDialog).getByRole("button", {
        name: /Sincronizar agora/i,
      }),
    );

    await waitFor(() => {
      expect(
        within(openFinanceDialog).getByText(
          /Sincronizado · \+5 lançamentos, 1 ignorado/i,
        ),
      ).toBeInTheDocument();
    });

    // 4. Fechar Open Finance e confirmar no Painel do Mês que o pagamento da fatura (R$ 1.200)
    //    conta nos gastos e os itens individuais da fatura (R$ 600) ficam só em Faturas (sem dupla contagem)
    await user.click(
      within(openFinanceDialog).getByRole("button", {
        name: /Fechar Open Finance/i,
      }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 3.800,00",
      );
    });
    const spentWell = screen.getByText("Você gastou").closest("div")!;
    expect(within(spentWell).getByText("R$ 1.200,00")).toBeInTheDocument();
    expect(screen.getByTestId("tubo-de-sobra")).toHaveAttribute(
      "aria-label",
      expect.stringContaining("Sobra"),
    );

    // 5. Abrir 04 · Ganho & Fechamento, expandir Ignorados / Transferências e confirmar crédito ignorado na fatura
    await user.click(screen.getByRole("button", { name: /Renda/i }));

    const ignoredToggle = await screen.findByRole("button", {
      name: /Ignorados \/ Transferências \(1\)/i,
    });
    expect(ignoredToggle).toHaveAttribute("aria-expanded", "false");
    await user.click(ignoredToggle);
    expect(ignoredToggle).toHaveAttribute("aria-expanded", "true");

    const ignoredList = screen.getByTestId("ignored-entries-list");
    expect(
      within(ignoredList).getByText("Pagamento fatura recebido"),
    ).toBeInTheDocument();
    expect(
      within(ignoredList).getByText("Pagamento de fatura"),
    ).toBeInTheDocument();

    // 6. Tocar em Zé Delivery, trocar categoria para Lazer, marcar Lembrar esta categoria e salvar
    const recentList = screen.getByTestId("recent-entries-list");
    await user.click(
      within(recentList).getByRole("button", { name: /Zé Delivery/i }),
    );

    const editDialog = await screen.findByRole("dialog", {
      name: /Editar lançamento/i,
    });
    const categorySelect = within(editDialog).getByLabelText(/^Categoria$/i);
    const lazerOption = within(categorySelect).getByRole("option", {
      name: "Lazer",
    }) as HTMLOptionElement;
    await user.selectOptions(categorySelect, lazerOption.value);

    const rememberCheckbox = within(editDialog).getByLabelText(
      /Lembrar esta categoria para este estabelecimento/i,
    );
    await user.click(rememberCheckbox);
    expect(rememberCheckbox).toBeChecked();

    await user.click(
      within(editDialog).getByRole("button", { name: /^Salvar$/i }),
    );

    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: /Editar lançamento/i }),
      ).not.toBeInTheDocument();
    });

    // 7. Semear nova compra Zé Delivery e alterar a anterior no upstream para provar manualOverride;
    // clicar no botão rápido Sincronizar bancos no Painel
    pluggyAdapter.seedTransactions("pluggy-acc-credit", [
      {
        id: "tx-ze-delivery-1",
        accountId: "pluggy-acc-credit",
        date: "2026-12-08T21:00:00.000Z",
        description: "Zé Delivery",
        amount: 999.0,
        type: "DEBIT",
        creditCardMetadata: { billId: "bill-dec-2026" },
      },
      {
        id: "tx-supermercado-1",
        accountId: "pluggy-acc-credit",
        date: "2026-12-09T14:00:00.000Z",
        description: "Supermercado Carrefour",
        amount: 450.0,
        type: "DEBIT",
        creditCardMetadata: { billId: "bill-dec-2026" },
      },
      {
        id: "tx-ze-delivery-2",
        accountId: "pluggy-acc-credit",
        date: "2026-12-12T20:00:00.000Z",
        description: "Zé Delivery",
        amount: 80.0,
        type: "DEBIT",
        creditCardMetadata: { billId: "bill-dec-2026" },
      },
    ]);

    await user.click(screen.getByRole("button", { name: /Painel/i }));
    const quickSyncBtn = await screen.findByRole("button", {
      name: /Sincronizar bancos/i,
    });
    await user.click(quickSyncBtn);

    // Nova compra na fatura (R$ 80) entra na Fatura Cartão Nubank (150 + 450 + 80 = 680)
    // sem alterar a Sobra (3.800,00) nem inflar as categorias do Painel
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Fatura Cartão Nubank/i }),
      ).toHaveTextContent("R$ 680,00");
    });
    expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
      "R$ 3.800,00",
    );
    const breakdownRows = screen.queryAllByTestId("category-breakdown-row");
    expect(
      breakdownRows.find(
        (row) => row.getAttribute("data-category-name") === "Lazer",
      ),
    ).toBeUndefined();
    // Pagamento da fatura não cai em "Outros"; aparece como "Total pago" no cabeçalho de Faturas (sem card expansível)
    expect(
      breakdownRows.find(
        (row) => row.getAttribute("data-category-name") === "Outros",
      ),
    ).toBeUndefined();
    const invoicePaymentsTotal = screen.getByTestId("invoice-payments-total");
    expect(invoicePaymentsTotal).toHaveTextContent(/Total pago:/i);
    expect(invoicePaymentsTotal).toHaveTextContent(/R\$\s?\d/);
    expect(invoicePaymentsTotal.closest("button")).toBeNull();

    // 8. Abrir Open Finance pelo atalho em 04 · Ganho & Fechamento, alternar Sincronizar conta e remover regra
    await user.click(screen.getByRole("button", { name: /Renda/i }));
    await user.click(
      await screen.findByRole("button", { name: /Open Finance \(Meu Pluggy\)/i }),
    );

    const ofDialog2 = await screen.findByRole("dialog", {
      name: /Open Finance \(Meu Pluggy\)/i,
    });

    const checkingSwitch = within(ofDialog2).getByRole("switch", {
      name: /Sincronizar Conta Corrente/i,
    });
    expect(checkingSwitch).toHaveAttribute("aria-checked", "true");
    await user.click(checkingSwitch);
    await waitFor(() => {
      expect(checkingSwitch).toHaveAttribute("aria-checked", "false");
    });

    const rulesList = within(ofDialog2).getByTestId("pluggy-rules-list");
    expect(within(rulesList).getByText("Zé Delivery")).toBeInTheDocument();
    expect(within(rulesList).getByText(/Lazer/i)).toBeInTheDocument();

    await user.click(
      within(rulesList).getByRole("button", {
        name: /Remover regra Zé Delivery/i,
      }),
    );
    await waitFor(() => {
      expect(
        within(ofDialog2).queryByTestId("pluggy-rules-list"),
      ).not.toBeInTheDocument();
    });
  }, 15_000);

  it("permite incluir lançamento ignorado com 1 toque, ignorar nos totais ao editar e remover conexão preservando lançamentos", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage } = setupPluggyE2EHarness();

    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={storage}
        now={() => FIXED_NOW}
      />,
    );

    await user.click(screen.getByRole("button", { name: /^Painel$/i }));
    await user.type(screen.getByLabelText(/^E-mail/i), "ryan@dindin.app");
    await user.type(screen.getByLabelText(/^Senha/i), "segredo123");
    await user.click(screen.getByRole("button", { name: /Entrar no dindin/i }));

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 0,00",
      );
    });

    // Conectar com credenciais inválidas exibe erro claro
    await user.click(
      screen.getByRole("button", { name: /Preferências e conta/i }),
    );
    await user.click(
      screen.getByRole("button", { name: /Open Finance \(Meu Pluggy\)/i }),
    );
    const ofDialog = await screen.findByRole("dialog", {
      name: /Open Finance \(Meu Pluggy\)/i,
    });
    await user.click(
      within(ofDialog).getByRole("button", { name: /\+?\s*Conectar banco/i }),
    );
    const formDialog = screen.getByRole("dialog", { name: /Conectar banco/i });
    await user.type(
      within(formDialog).getByLabelText(/Apelido da conexão/i),
      "Meu Nubank",
    );
    await user.type(
      within(formDialog).getByLabelText(/Client ID/i),
      "client-ryan-1234",
    );
    await user.type(
      within(formDialog).getByLabelText(/Client Secret/i),
      "senha-errada",
    );
    await user.type(
      within(formDialog).getByLabelText(/Item ID/i),
      "item-nubank-01",
    );
    await user.click(
      within(formDialog).getByRole("button", { name: /^Conectar banco$/i }),
    );
    await waitFor(() => {
      expect(within(formDialog).getByRole("alert")).toHaveTextContent(
        /Credenciais do Meu Pluggy inválidas/i,
      );
    });

    // Corrigir senha, conectar e sincronizar
    const secretInput = within(formDialog).getByLabelText(/Client Secret/i);
    await user.clear(secretInput);
    await user.type(secretInput, "super-secret-xyz-999");
    await user.click(
      within(formDialog).getByRole("button", { name: /^Conectar banco$/i }),
    );

    await waitFor(() => {
      expect(within(ofDialog).getByText("Meu Nubank")).toBeInTheDocument();
    });
    await user.click(
      within(ofDialog).getByRole("button", { name: /Sincronizar agora/i }),
    );
    await waitFor(() => {
      expect(
        within(ofDialog).getByText(/Sincronizado/i),
      ).toBeInTheDocument();
    });
    await user.click(
      within(ofDialog).getByRole("button", { name: /Fechar Open Finance/i }),
    );

    // Ir para 04 · Ganho & Fechamento -> incluir o item ignorado com 1 toque
    await user.click(screen.getByRole("button", { name: /Renda/i }));
    await user.click(
      await screen.findByRole("button", {
        name: /Ignorados \/ Transferências \(1\)/i,
      }),
    );
    const ignoredList = screen.getByTestId("ignored-entries-list");
    await user.click(
      within(ignoredList).getByRole("button", { name: /^Incluir$/i }),
    );

    await waitFor(() => {
      expect(
        screen.queryByRole("button", { name: /Ignorados \/ Transferências/i }),
      ).not.toBeInTheDocument();
    });

    // Re-ignorar via modal Editar lançamento -> Ignorar nos totais
    const recentList = screen.getByTestId("recent-entries-list");
    await user.click(
      within(recentList).getByRole("button", {
        name: /Pagamento fatura recebido/i,
      }),
    );
    const editDialog = await screen.findByRole("dialog", {
      name: /Editar lançamento/i,
    });
    const ignoreSwitch = within(editDialog).getByRole("switch", {
      name: /Ignorar nos totais/i,
    });
    expect(ignoreSwitch).toHaveAttribute("aria-checked", "false");
    await user.click(ignoreSwitch);
    expect(ignoreSwitch).toHaveAttribute("aria-checked", "true");
    await user.click(
      within(editDialog).getByRole("button", { name: /^Salvar$/i }),
    );

    await waitFor(() => {
      expect(
        screen.getByRole("button", {
          name: /Ignorados \/ Transferências \(1\)/i,
        }),
      ).toBeInTheDocument();
    });

    // Remover conexão em Open Finance garantindo preservação dos lançamentos importados
    await user.click(
      screen.getByRole("button", { name: /Open Finance \(Meu Pluggy\)/i }),
    );
    const ofDialog2 = await screen.findByRole("dialog", {
      name: /Open Finance \(Meu Pluggy\)/i,
    });
    await user.click(
      within(ofDialog2).getByRole("button", { name: /^Remover$/i }),
    );

    const confirmDialog = screen.getByRole("dialog", {
      name: /Remover Meu Nubank/i,
    });
    expect(
      within(confirmDialog).getByText(
        /todos os lançamentos já importados serão preservados/i,
      ),
    ).toBeInTheDocument();
    await user.click(
      within(confirmDialog).getByRole("button", { name: /Confirmar remoção/i }),
    );

    await waitFor(() => {
      expect(
        within(ofDialog2).getByText(/Nenhuma conexão Meu Pluggy ainda/i),
      ).toBeInTheDocument();
    });

    await user.click(
      within(ofDialog2).getByRole("button", { name: /Fechar Open Finance/i }),
    );
    // Lançamentos continuam intactos em 04
    expect(screen.getByTestId("income-total-value")).toHaveTextContent(
      "R$ 5.000,00",
    );
  });

  it("permite renomear um Pix recebido na tela de Renda com regra lembrada e exibe a regra de nome em Open Finance", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage, pluggyAdapter } =
      setupPluggyE2EHarness();

    const rawIncomePix = "Pix recebido CLEIDE FERREIRA";
    pluggyAdapter.seedTransactions("pluggy-acc-checking", [
      {
        id: "tx-pix-cleide-1",
        accountId: "pluggy-acc-checking",
        date: "2026-12-05T10:00:00.000Z",
        description: rawIncomePix,
        amount: 300.0,
        type: "CREDIT",
      },
    ]);

    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={storage}
        now={() => FIXED_NOW}
      />,
    );

    await user.click(screen.getByRole("button", { name: /^Painel$/i }));
    await user.type(screen.getByLabelText(/^E-mail/i), "ryan@dindin.app");
    await user.type(screen.getByLabelText(/^Senha/i), "segredo123");
    await user.click(screen.getByRole("button", { name: /Entrar no dindin/i }));

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toBeInTheDocument();
    });

    // Conectar e sincronizar Pluggy
    await user.click(
      screen.getByRole("button", { name: /Preferências e conta/i }),
    );
    await user.click(
      screen.getByRole("button", { name: /Open Finance \(Meu Pluggy\)/i }),
    );
    const ofDialog = await screen.findByRole("dialog", {
      name: /Open Finance \(Meu Pluggy\)/i,
    });
    await user.click(
      within(ofDialog).getByRole("button", { name: /\+?\s*Conectar banco/i }),
    );
    const formDialog = screen.getByRole("dialog", { name: /Conectar banco/i });
    await user.type(
      within(formDialog).getByLabelText(/Apelido da conexão/i),
      "Meu Nubank",
    );
    await user.type(
      within(formDialog).getByLabelText(/Client ID/i),
      "client-ryan-1234",
    );
    await user.type(
      within(formDialog).getByLabelText(/Client Secret/i),
      "super-secret-xyz-999",
    );
    await user.type(
      within(formDialog).getByLabelText(/Item ID/i),
      "item-nubank-01",
    );
    await user.click(
      within(formDialog).getByRole("button", { name: /^Conectar banco$/i }),
    );
    await waitFor(() => {
      expect(within(ofDialog).getByText("Meu Nubank")).toBeInTheDocument();
    });
    await user.click(
      within(ofDialog).getByRole("button", { name: /Sincronizar agora/i }),
    );
    await waitFor(() => {
      expect(
        within(ofDialog).getByText(/Sincronizado/i),
      ).toBeInTheDocument();
    });
    await user.click(
      within(ofDialog).getByRole("button", { name: /Fechar Open Finance/i }),
    );

    // Ir para Renda e editar o Pix recebido
    await user.click(screen.getByRole("button", { name: /Renda/i }));
    const incomeList = await screen.findByTestId("income-sources-list");
    await user.click(
      within(incomeList).getByRole("button", {
        name: /Pix recebido CLEIDE FERREIRA/i,
      }),
    );

    const editDialog = await screen.findByRole("dialog", {
      name: /Editar lançamento/i,
    });
    const descInput = within(editDialog).getByLabelText(/^Descrição$/i);
    await user.clear(descInput);
    await user.type(descInput, "Mãe");

    expect(
      within(editDialog).getByText(`Extrato: ${rawIncomePix}`),
    ).toBeInTheDocument();

    const rememberNameCheckbox = within(editDialog).getByRole("checkbox", {
      name: /Lembrar este nome para próximos lançamentos iguais/i,
    });
    await user.click(rememberNameCheckbox);
    expect(rememberNameCheckbox).toBeChecked();

    await user.click(
      within(editDialog).getByRole("button", { name: /^Salvar$/i }),
    );

    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: /Editar lançamento/i }),
      ).not.toBeInTheDocument();
    });

    // Renda agora exibe o apelido "Mãe"
    expect(
      within(screen.getByTestId("income-sources-list")).getByText("Mãe"),
    ).toBeInTheDocument();

    // Abrir Open Finance e verificar a regra de nome sem categoria em "Regras aprendidas"
    await user.click(
      screen.getByRole("button", { name: /Open Finance \(Meu Pluggy\)/i }),
    );
    const ofDialog2 = await screen.findByRole("dialog", {
      name: /Open Finance \(Meu Pluggy\)/i,
    });
    const rulesList = within(ofDialog2).getByTestId("pluggy-rules-list");
    expect(within(rulesList).getByText(rawIncomePix)).toBeInTheDocument();
    expect(within(rulesList).getByText("Nome: Mãe")).toBeInTheDocument();
  });

  it("exibe claramente a origem (Manual vs conta Open Finance) nas listas e modais, e oculta checkbox de regra Open Finance em lançamento manual", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage, storageAdapter } =
      setupPluggyE2EHarness();

    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={storage}
        now={() => FIXED_NOW}
      />,
    );

    await user.click(screen.getByRole("button", { name: /^Painel$/i }));
    await user.type(screen.getByLabelText(/^E-mail/i), "ryan@dindin.app");
    await user.type(screen.getByLabelText(/^Senha/i), "segredo123");
    await user.click(screen.getByRole("button", { name: /Entrar no dindin/i }));

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toBeInTheDocument();
    });

    // Cria um lançamento manual para comparar com os importados do Pluggy
    const categories = await storageAdapter.listCategories("user-ryan");
    const mercadoCat = categories.find((c) => c.name === "Mercado")!;
    await storageAdapter.createEntry(
      "user-ryan",
      {
        kind: "expense",
        amountCents: 25,
        occurredOn: "2026-12-08",
        competencia: "2026-12",
        description: "Cafezinho manual",
        categoryId: mercadoCat.id,
        cardId: null,
      },
      FIXED_NOW,
    );

    // Conecta e sincroniza o banco Pluggy
    await user.click(
      screen.getByRole("button", { name: /Preferências e conta/i }),
    );
    await user.click(
      screen.getByRole("button", { name: /Open Finance \(Meu Pluggy\)/i }),
    );
    const ofDialog = await screen.findByRole("dialog", {
      name: /Open Finance \(Meu Pluggy\)/i,
    });
    await user.click(
      within(ofDialog).getByRole("button", { name: /\+?\s*Conectar banco/i }),
    );
    const formDialog = screen.getByRole("dialog", { name: /Conectar banco/i });
    await user.type(
      within(formDialog).getByLabelText(/Apelido da conexão/i),
      "Meu Nubank",
    );
    await user.type(
      within(formDialog).getByLabelText(/Client ID/i),
      "client-ryan-1234",
    );
    await user.type(
      within(formDialog).getByLabelText(/Client Secret/i),
      "super-secret-xyz-999",
    );
    await user.type(
      within(formDialog).getByLabelText(/Item ID/i),
      "item-nubank-01",
    );
    await user.click(
      within(formDialog).getByRole("button", { name: /^Conectar banco$/i }),
    );
    await waitFor(() => {
      expect(within(ofDialog).getByText("Meu Nubank")).toBeInTheDocument();
    });
    await user.click(
      within(ofDialog).getByRole("button", { name: /Sincronizar agora/i }),
    );
    await waitFor(() => {
      expect(
        within(ofDialog).getByText(/Sincronizado/i),
      ).toBeInTheDocument();
    });
    await user.click(
      within(ofDialog).getByRole("button", { name: /Fechar Open Finance/i }),
    );

    // No Painel, expande Mercado e confere origem Manual no item manual vs Importado no item do banco
    const mercadoRow = within(screen.getByTestId("category-breakdown-list"))
      .getAllByTestId("category-breakdown-row")
      .find((el) => el.getAttribute("data-category-name") === "Mercado");
    await user.click(
      within(mercadoRow!).getByRole("button", { name: /Mercado/i }),
    );

    const manualRowBtn = within(mercadoRow!).getByRole("button", {
      name: /Cafezinho manual/i,
    });
    expect(manualRowBtn).toHaveTextContent(/Manual/i);
    await user.click(manualRowBtn);

    const panelDialog = screen.getByRole("dialog", {
      name: /Categorizar gasto/i,
    });
    expect(
      within(panelDialog).getByTestId("entry-origin-banner"),
    ).toHaveTextContent(/Lançamento manual/i);
    expect(
      within(panelDialog).queryByRole("checkbox", { name: /Lembrar/i }),
    ).not.toBeInTheDocument();
    await user.click(
      within(panelDialog).getByRole("button", {
        name: /Fechar categorização/i,
      }),
    );

    // Na aba Renda, confere banner de origem em item manual e em item importado do Pluggy
    await user.click(screen.getByRole("button", { name: /Renda/i }));
    const recentList = await screen.findByTestId("recent-entries-list");
    const manualRecentBtn = within(recentList).getByRole("button", {
      name: /Cafezinho manual/i,
    });
    expect(manualRecentBtn).toHaveTextContent(/Manual/i);
    await user.click(manualRecentBtn);

    const editManualDialog = await screen.findByRole("dialog", {
      name: /Editar lançamento/i,
    });
    expect(
      within(editManualDialog).getByTestId("entry-origin-banner"),
    ).toHaveTextContent(/Lançamento manual/i);
    expect(
      within(editManualDialog).queryByRole("checkbox", { name: /Lembrar/i }),
    ).not.toBeInTheDocument();
    await user.click(
      within(editManualDialog).getByRole("button", { name: /Fechar modal/i }),
    );

    const incomeList = screen.getByTestId("income-sources-list");
    const salaryBtn = within(incomeList).getByRole("button", {
      name: /Salário Mensal/i,
    });
    expect(salaryBtn).toHaveTextContent(/Conta Corrente/i);
    await user.click(salaryBtn);

    const editPluggyDialog = await screen.findByRole("dialog", {
      name: /Editar lançamento/i,
    });
    const pluggyBanner = within(editPluggyDialog).getByTestId(
      "entry-origin-banner",
    );
    expect(pluggyBanner).toHaveTextContent(/Importado · Conta Corrente/i);
    expect(pluggyBanner).toHaveTextContent(/Conta/i);
    expect(
      within(editPluggyDialog).getByRole("checkbox", {
        name: /Lembrar este nome/i,
      }),
    ).toBeInTheDocument();
  });
});
