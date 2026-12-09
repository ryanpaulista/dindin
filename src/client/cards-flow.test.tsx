// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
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
import { createApp } from "../server/app.ts";
import { InMemoryAuthClient } from "./adapters/auth.ts";
import { createAppRequestApiClient, type ApiClient } from "./adapters/http.ts";
import { App } from "./App.tsx";

/** Após o login o app abre em Hoje (#27); navega ao Painel pelo atalho do card de sobra. */
async function goToPanel() {
  fireEvent.click(await screen.findByRole("button", { name: /Ver no Painel/i }));
}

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

const FIXED_NOW = new Date("2026-12-18T12:00:00.000Z");

async function createSeededHarness() {
  const authAdapter = new InMemoryAuthAdapter();
  const storageAdapter = new InMemoryStorageAdapter();
  const honoApp = createApp({
    authAdapter,
    storageAdapter,
    now: () => FIXED_NOW,
  });
  const apiClient = createAppRequestApiClient(honoApp);
  const authClient = new InMemoryAuthClient({
    tokenRegistry: authAdapter,
    initialUsers: [
      {
        id: "user-ana",
        name: "Ana Silva",
        email: "ana@dindin.app",
        password: "segredo123",
      },
    ],
  });
  const storage = createMemoryStorage();

  authAdapter.registerToken("seed-token", {
    id: "user-ana",
    email: "ana@dindin.app",
    displayName: "Ana Silva",
  });
  const meRes = await honoApp.request("/api/me", {
    headers: { Authorization: "Bearer seed-token" },
  });
  const me = (await meRes.json()) as {
    categories: Array<{ id: string; flavor: string }>;
  };
  authAdapter.revokeToken("seed-token");

  const catByFlavor = new Map(me.categories.map((c) => [c.flavor, c.id]));
  const ts = "2026-12-01T10:00:00.000Z";

  storageAdapter.seedRecurrences([
    {
      id: "rec-salario",
      userId: "user-ana",
      kind: "income",
      amountCents: 500000,
      description: "Salário",
      categoryId: null,
      cardId: null,
      dayOfMonth: 5,
      startMonth: "2026-12",
      endMonth: null,
      createdAt: ts,
      updatedAt: ts,
    },
  ]);

  storageAdapter.seedEntries([
    {
      id: "ent-salario",
      userId: "user-ana",
      kind: "income",
      amountCents: 500000,
      occurredOn: "2026-12-05",
      competencia: "2026-12",
      description: "Salário",
      categoryId: null,
      cardId: null,
      recurrenceId: "rec-salario",
      recurrenceMonth: "2026-12",
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: "ent-aluguel",
      userId: "user-ana",
      kind: "expense",
      amountCents: 155000,
      occurredOn: "2026-12-05",
      competencia: "2026-12",
      description: "Aluguel",
      categoryId: catByFlavor.get("goiaba")!,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: ts,
      updatedAt: ts,
    },
  ]);

  return { apiClient, authClient, storage };
}

function createSpyBlockedApiClient(): {
  apiClient: ApiClient;
  getApiCalls: () => number;
} {
  let apiCalls = 0;
  const fail = () => {
    apiCalls += 1;
    throw new Error("Não esperado no Modo Exemplo");
  };
  const apiClient: ApiClient = {
    async getHealth() {
      apiCalls += 1;
      return {
        status: "ok",
        service: "dindin-api",
        timestamp: FIXED_NOW.toISOString(),
      };
    },
    onboarding: fail,
    getMe: fail,
    getProfile: fail,
    updateProfile: fail,
    getMonthSummary: fail,
    getToday: fail,
    getHousehold: fail,
    createHousehold: fail,
    joinHousehold: fail,
    leaveHousehold: fail,
    listCategories: fail,
    createCategory: fail,
    updateCategory: fail,
    deleteCategory: fail,
    listCards: fail,
    createCard: fail,
    updateCard: fail,
    deleteCard: fail,
    createEntry: fail,
    updateEntry: fail,
    deleteEntry: fail,
    copyPreviousIncome: fail,
    listPluggyConnections: fail,
    createPluggyConnection: fail,
    updatePluggyConnection: fail,
    deletePluggyConnection: fail,
    updatePluggyAccount: fail,
    syncPluggy: fail,
    listPluggyRules: fail,
    deletePluggyRule: fail,
  };
  return { apiClient, getApiCalls: () => apiCalls };
}

afterEach(() => {
  cleanup();
  document.documentElement.dataset.theme = "light";
});

describe("Seam 2 · Cartões, Fatura Destrinchada e Zero Dupla Contagem (UC-11)", () => {
  // Fluxo E2E longo (login → Hoje → Painel → …); sob carga da suíte completa passa de 5 s.
  it("cadastra cartão em 04, lança assinatura fixa no cartão em 03, destrincha/edita/remove na fatura, projeta no futuro, valida Painel sem dupla contagem e exclui cartão preservando gastos", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage } = await createSeededHarness();

    await authClient.signInWithEmail({
      email: "ana@dindin.app",
      password: "segredo123",
    });

    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={storage}
        now={() => FIXED_NOW}
      />,
    );

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 3.450,00",
      );
    });

    // 1. Vai para 04 · Ganho & Fechamento e abre Gerenciar cartões
    await user.click(screen.getByRole("button", { name: /^Renda$/i }));
    await waitFor(() => {
      expect(screen.getByText("Faturas do mês")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Gerenciar cartões/i }));

    const managerDialog = await screen.findByRole("dialog", {
      name: "Gerenciar cartões",
    });
    expect(
      within(managerDialog).getByText(/Nenhum cartão cadastrado/i),
    ).toBeInTheDocument();

    // Abre formulário de Novo cartão e valida as 6 cores curadas (sem Limão)
    await user.click(
      within(managerDialog).getByRole("button", { name: /Novo cartão/i }),
    );
    const formDialog = await screen.findByRole("dialog", {
      name: "Novo cartão",
    });
    const colorRadios = within(formDialog).getAllByRole("radio");
    expect(colorRadios).toHaveLength(6);
    expect(
      within(formDialog).queryByRole("radio", { name: /Limão/i }),
    ).not.toBeInTheDocument();

    // Valida nome vazio
    await user.click(
      within(formDialog).getByRole("button", { name: /Criar cartão/i }),
    );
    expect(within(formDialog).getByRole("alert")).toHaveTextContent(
      /Informe o nome do cartão/i,
    );

    // Cria cartão Nubank (Açaí)
    await user.type(
      within(formDialog).getByLabelText("Nome do cartão"),
      "Nubank",
    );
    await user.click(within(formDialog).getByRole("radio", { name: "Açaí" }));
    await user.click(
      within(formDialog).getByRole("button", { name: /Criar cartão/i }),
    );

    await waitFor(() => {
      expect(
        within(managerDialog).getByText("Nubank"),
      ).toBeInTheDocument();
    });

    // Tenta duplicado (case-insensitive)
    await user.click(
      within(managerDialog).getByRole("button", { name: /Novo cartão/i }),
    );
    const dupForm = await screen.findByRole("dialog", { name: "Novo cartão" });
    await user.type(within(dupForm).getByLabelText("Nome do cartão"), "nubank");
    await user.click(
      within(dupForm).getByRole("button", { name: /Criar cartão/i }),
    );
    expect(within(dupForm).getByRole("alert")).toHaveTextContent(
      /Já existe um cartão com esse nome/i,
    );
    await user.click(
      within(dupForm).getByRole("button", {
        name: /Fechar formulário de cartão/i,
      }),
    );

    await user.click(
      within(managerDialog).getByRole("button", { name: /Fechar cartões/i }),
    );

    // 2. Abre 03 · Lançar Gasto via + e lança Netflix fixa em Assinaturas + Cartão Nubank
    await user.click(
      screen.getByRole("button", { name: "Novo lançamento" }),
    );
    expect(screen.getByRole("button", { name: "Sem cartão" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Nubank" })).toBeInTheDocument();

    // Alternar para Ganho oculta seletor de cartão
    await user.click(screen.getByRole("tab", { name: "Ganho" }));
    expect(
      screen.queryByRole("button", { name: "Nubank" }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Gasto" }));

    for (const digit of ["5", "9", "9", "0"]) {
      await user.click(screen.getByRole("button", { name: digit }));
    }
    await user.click(screen.getByRole("button", { name: /Assinaturas/i }));
    await user.type(screen.getByLabelText("Descrição"), "Netflix");
    await user.click(screen.getByRole("button", { name: "Nubank" }));
    expect(screen.getByRole("button", { name: "Nubank" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await user.click(
      screen.getByRole("switch", { name: /Fixo \(repete todo mês\)/i }),
    );
    await user.click(screen.getByRole("button", { name: /Salvar gasto/i }));

    // 3. Confirma no Painel que o item na fatura NÃO soma no total de gastos do mês
    // (apenas Aluguel 1550,00 entra no total; Sobra = 3450,00; Netflix 59,90 fica na Fatura Nubank)
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 3.450,00",
      );
    });
    expect(screen.getByText("Você gastou").parentElement).toHaveTextContent(
      "R$ 1.550,00",
    );

    // 4. Vai para 04 · Ganho & Fechamento, expande Fatura Nubank e adiciona item direto da fatura
    await user.click(screen.getByRole("button", { name: /^Renda$/i }));
    const invoiceToggle = await screen.findByRole("button", {
      name: /Fatura Nubank/i,
    });
    expect(invoiceToggle).toHaveAttribute("aria-expanded", "false");
    expect(invoiceToggle).toHaveTextContent("R$ 59,90");
    expect(invoiceToggle).toHaveTextContent("1 fixo · 1 item");

    await user.click(invoiceToggle);
    expect(invoiceToggle).toHaveAttribute("aria-expanded", "true");

    const invoiceSection = screen.getByTestId("invoices-section");
    expect(within(invoiceSection).getByText("Netflix")).toBeInTheDocument();
    expect(within(invoiceSection).getByText("Fixo")).toBeInTheDocument();

    // Clica em + Adicionar na fatura -> abre QuickAddScreen com Nubank pré-selecionado
    await user.click(
      within(invoiceSection).getByRole("button", {
        name: /Adicionar na fatura/i,
      }),
    );
    expect(screen.getByRole("button", { name: "Nubank" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    for (const digit of ["4", "2", "0", "0"]) {
      await user.click(screen.getByRole("button", { name: digit }));
    }
    await user.click(screen.getByRole("button", { name: /Transporte/i }));
    await user.type(screen.getByLabelText("Descrição"), "Uber");
    await user.click(screen.getByRole("button", { name: /Salvar gasto/i }));

    // Retorna para 04 · Ganho & Fechamento e expande Fatura Nubank com 2 itens (R$ 101,90)
    const updatedInvoiceToggle = await screen.findByRole("button", {
      name: /Fatura Nubank/i,
    });
    expect(updatedInvoiceToggle).toHaveTextContent("R$ 101,90");
    expect(updatedInvoiceToggle).toHaveTextContent("1 fixo · 2 itens");
    await user.click(updatedInvoiceToggle);

    // Edita Uber direto de dentro da fatura para R$ 50,00
    const invoiceSection2 = screen.getByTestId("invoices-section");
    await user.click(
      within(invoiceSection2).getByRole("button", { name: /Uber/i }),
    );

    const editDialog = await screen.findByRole("dialog", {
      name: "Editar lançamento",
    });
    const amountInput = within(editDialog).getByLabelText("Valor (R$)");
    await user.clear(amountInput);
    await user.type(amountInput, "50,00");
    expect(
      within(editDialog).getByRole<HTMLOptionElement>("option", {
        name: "Nubank",
      }).selected,
    ).toBe(true);
    await user.click(within(editDialog).getByRole("button", { name: "Salvar" }));

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Fatura Nubank/i }),
      ).toHaveTextContent("R$ 109,90");
    });

    // Exclui Uber direto de dentro da fatura
    await user.click(
      within(screen.getByTestId("invoices-section")).getByRole("button", {
        name: /Uber/i,
      }),
    );
    const deleteItemDialog = await screen.findByRole("dialog", {
      name: "Editar lançamento",
    });
    await user.click(
      within(deleteItemDialog).getByRole("button", {
        name: /Excluir lançamento/i,
      }),
    );

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Fatura Nubank/i }),
      ).toHaveTextContent("R$ 59,90");
    });

    // 5. Navega para Jan 2027 e confirma projeção automática de Netflix na Fatura Nubank
    await user.click(screen.getByRole("button", { name: "Próximo mês" }));
    await waitFor(() => {
      expect(screen.getByTestId("competencia-label")).toHaveTextContent(
        "Jan 2027",
      );
    });
    const janInvoiceToggle = await screen.findByRole("button", {
      name: /Fatura Nubank/i,
    });
    expect(janInvoiceToggle).toHaveTextContent("R$ 59,90");
    expect(janInvoiceToggle).toHaveTextContent("1 fixo · 1 item");

    // Volta para Dezembro e confirma no Painel zero dupla contagem
    await user.click(screen.getByRole("button", { name: "Mês anterior" }));
    await waitFor(() => {
      expect(screen.getByTestId("competencia-label")).toHaveTextContent(
        "Dezembro",
      );
    });

    // 6. Exclui o cartão Nubank preservando 100% dos gastos como gastos diretos
    await user.click(screen.getByRole("button", { name: /Gerenciar cartões/i }));
    const managerForDelete = await screen.findByRole("dialog", {
      name: "Gerenciar cartões",
    });
    await user.click(
      within(managerForDelete).getByRole("button", {
        name: /Excluir cartão Nubank/i,
      }),
    );

    const deleteCardDialog = await screen.findByRole("dialog", {
      name: "Excluir Nubank",
    });
    expect(deleteCardDialog).toHaveTextContent(
      /preservados como gastos diretos sem perda de histórico/i,
    );
    await user.click(
      within(deleteCardDialog).getByRole("button", {
        name: /Confirmar exclusão/i,
      }),
    );

    await waitFor(() => {
      expect(
        within(managerForDelete).getByText(/Nenhum cartão cadastrado/i),
      ).toBeInTheDocument();
    });
    await user.click(
      within(managerForDelete).getByRole("button", { name: /Fechar cartões/i }),
    );

    // Confirma no Painel que gastos foram 100% preservados (R$ 1.609,90)
    await user.click(screen.getByRole("button", { name: /^Painel$/i }));
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 3.390,10",
      );
    });
    expect(screen.getByText("Você gastou").parentElement).toHaveTextContent(
      "R$ 1.609,90",
    );
    expect(
      screen.queryByRole("button", { name: /Fatura Nubank/i }),
    ).not.toBeInTheDocument();
  }, 15_000);

  it("funciona integralmente no Modo Exemplo sem chamar a API (gerenciar cartões, fatura destrinchada e exclusão preservando gastos)", async () => {
    const user = userEvent.setup();
    const storage = createMemoryStorage();
    const { apiClient, getApiCalls } = createSpyBlockedApiClient();

    render(
      <App apiClient={apiClient} storage={storage} now={() => FIXED_NOW} />,
    );

    await user.click(
      screen.getByRole("button", { name: /Ver painel com exemplo/i }),
    );
    expect(screen.getByTestId("demo-sobra-value")).toHaveTextContent(
      "R$ 1.840,00",
    );
    expect(screen.getByText("Você gastou").parentElement).toHaveTextContent(
      "R$ 3.360,00",
    );

    // Vai para Renda e expande Fatura Nubank exemplo (R$ 630,00; 3 fixos · 5 itens)
    await user.click(screen.getByRole("button", { name: /^Renda$/i }));
    const invoiceSection = screen.getByTestId("invoices-section");
    const nubankToggle = within(invoiceSection).getByRole("button", {
      name: /Fatura Nubank/i,
    });
    expect(nubankToggle).toHaveTextContent("R$ 630,00");
    expect(nubankToggle).toHaveTextContent("3 fixos · 5 itens");

    await user.click(nubankToggle);
    expect(within(invoiceSection).getByText("Netflix")).toBeInTheDocument();
    expect(within(invoiceSection).getByText("Uber")).toBeInTheDocument();

    // Cria novo cartão Inter em Gerenciar cartões e edita sua cor
    await user.click(screen.getByRole("button", { name: /Gerenciar cartões/i }));
    const manager = await screen.findByRole("dialog", {
      name: "Gerenciar cartões",
    });
    await user.click(
      within(manager).getByRole("button", { name: /Novo cartão/i }),
    );
    const form = await screen.findByRole("dialog", { name: "Novo cartão" });
    await user.type(within(form).getByLabelText("Nome do cartão"), "Inter");
    await user.click(within(form).getByRole("radio", { name: "Maracujá" }));
    await user.click(
      within(form).getByRole("button", { name: /Criar cartão/i }),
    );
    expect(within(manager).getByText("Inter")).toBeInTheDocument();

    await user.click(
      within(manager).getByRole("button", { name: /Editar cartão Inter/i }),
    );
    const editCardForm = await screen.findByRole("dialog", {
      name: "Editar cartão",
    });
    await user.click(within(editCardForm).getByRole("radio", { name: "Céu" }));
    await user.click(
      within(editCardForm).getByRole("button", { name: /Salvar alterações/i }),
    );
    expect(within(manager).getByText("Inter")).toBeInTheDocument();

    // Exclui Nubank preservando gastos
    await user.click(
      within(manager).getByRole("button", { name: /Excluir cartão Nubank/i }),
    );
    const confirmDelete = await screen.findByRole("dialog", {
      name: "Excluir Nubank",
    });
    await user.click(
      within(confirmDelete).getByRole("button", {
        name: /Confirmar exclusão/i,
      }),
    );
    expect(
      within(manager).queryByText("Nubank"),
    ).not.toBeInTheDocument();
    await user.click(
      within(manager).getByRole("button", { name: /Fechar cartões/i }),
    );

    // Vincula um gasto existente (Feira e padaria) ao cartão Inter via Editar lançamento
    await user.click(
      screen.getByRole("button", { name: /Feira e padaria/i }),
    );
    const editDemoEntry = await screen.findByRole("dialog", {
      name: "Editar lançamento",
    });
    const interOption = within(editDemoEntry).getByRole<HTMLOptionElement>(
      "option",
      { name: "Inter" },
    );
    await user.selectOptions(
      within(editDemoEntry).getByLabelText("Cartão"),
      interOption.value,
    );
    await user.click(
      within(editDemoEntry).getByRole("button", { name: "Salvar" }),
    );
    expect(
      screen.getByRole("button", { name: /Fatura Inter/i }),
    ).toHaveTextContent("R$ 260,00");

    // Confirma no Painel: excluir Nubank converteu os 5 itens (R$ 630) em gastos diretos
    // e vincular Feira e padaria (R$ 260) ao Inter tirou R$ 260 do total direto:
    // 3.360 + 630 - 260 = R$ 3.730,00; Sobra = 5.200 - 3.730 = R$ 1.470,00
    await user.click(screen.getByRole("button", { name: /^Painel$/i }));
    expect(screen.getByTestId("demo-sobra-value")).toHaveTextContent(
      "R$ 1.470,00",
    );
    expect(screen.getByText("Você gastou").parentElement).toHaveTextContent(
      "R$ 3.730,00",
    );
    expect(getApiCalls()).toBe(0);
  });
});
