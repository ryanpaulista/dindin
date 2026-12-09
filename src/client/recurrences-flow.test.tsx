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
import { createAppRequestApiClient } from "./adapters/http.ts";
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

async function createHarness() {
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

  return { authAdapter, storageAdapter, apiClient, authClient, storage };
}

afterEach(() => {
  cleanup();
  document.documentElement.dataset.theme = "light";
});

describe("Seam 2 · Recorrências Mensais e Escopo de Edição/Exclusão (UC-11)", () => {
  // Fluxo E2E longo (login → Hoje → Painel → …); sob carga da suíte completa passa de 5 s.
  it("cria gasto fixo e renda fixa no modo autenticado, projeta em meses futuros com selo Fixo e respeita Só neste mês vs Deste mês em diante", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage } = await createHarness();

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
      expect(screen.getByTestId("panel-sobra-value")).toBeInTheDocument();
    });

    // 1. Lança gasto fixo R$ 1.550,00 em Moradia ("Aluguel") pela tela 03 · Lançar Gasto
    await user.click(screen.getByRole("button", { name: /Novo lançamento/i }));
    await user.click(screen.getByRole("button", { name: "1" }));
    await user.click(screen.getByRole("button", { name: "5" }));
    await user.click(screen.getByRole("button", { name: "5" }));
    await user.click(screen.getByRole("button", { name: "0" }));
    await user.click(screen.getByRole("button", { name: "00" }));
    await user.click(screen.getByRole("button", { name: /Moradia/i }));
    await user.type(screen.getByLabelText("Descrição"), "Aluguel");

    const quickAddFixedSwitch = screen.getByRole("switch", {
      name: /Fixo \(repete todo mês\)/i,
    });
    expect(quickAddFixedSwitch).toHaveAttribute("aria-checked", "false");
    await user.click(quickAddFixedSwitch);
    expect(quickAddFixedSwitch).toHaveAttribute("aria-checked", "true");

    await user.click(screen.getByRole("button", { name: /Salvar gasto/i }));

    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "-R$ 1.550,00",
      );
    });

    // 2. Abre 04 · Ganho & Fechamento e adiciona renda fixa R$ 4.600,00 ("Salário")
    await user.click(screen.getByRole("button", { name: "Renda" }));
    await waitFor(() => {
      expect(screen.getByTestId("income-total-value")).toHaveTextContent(
        "R$ 0,00",
      );
    });

    await user.click(screen.getByRole("button", { name: /\+ Fonte/i }));
    const createDialog = screen.getByRole("dialog");
    await user.type(
      within(createDialog).getByLabelText(/Valor/i),
      "4600,00",
    );
    await user.type(
      within(createDialog).getByLabelText(/Descrição/i),
      "Salário",
    );
    const incomeFixedSwitch = within(createDialog).getByRole("switch", {
      name: /Fixo \(repete todo mês\)/i,
    });
    await user.click(incomeFixedSwitch);
    await user.click(within(createDialog).getByRole("button", { name: /Salvar/i }));

    await waitFor(() => {
      expect(screen.getByTestId("income-total-value")).toHaveTextContent(
        "R$ 4.600,00",
      );
    });

    // Selo Fixo aparece na fonte de renda e em Últimos lançamentos
    const sourcesList = screen.getByTestId("income-sources-list");
    expect(within(sourcesList).getByText("Fixo")).toBeInTheDocument();

    const recentList = screen.getByTestId("recent-entries-list");
    expect(within(recentList).getAllByText("Fixo").length).toBeGreaterThanOrEqual(
      2,
    );

    // 3. Navega para Jan 2027 e verifica projeção automática no Fechamento e no Painel
    await user.click(screen.getByRole("button", { name: "Próximo mês" }));
    await waitFor(() => {
      expect(screen.getByTestId("competencia-label")).toHaveTextContent(
        "Jan 2027",
      );
      expect(screen.getByTestId("income-total-value")).toHaveTextContent(
        "R$ 4.600,00",
      );
    });
    expect(screen.getByTestId("closing-projected-sobra")).toHaveTextContent(
      "R$ 3.050,00",
    );

    // Verifica Painel + Categorias + Tubo de Sobra em Jan 2027
    await user.click(screen.getByRole("button", { name: "Painel" }));
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 3.050,00",
      );
    });
    expect(screen.getByTestId("category-breakdown-list")).toHaveTextContent(
      "Moradia",
    );
    const tube = screen.getByTestId("tubo-de-sobra");
    expect(tube.querySelector('[data-segment-flavor="goiaba"]')).not.toBeNull();
    expect(tube.querySelector('[data-segment-flavor="limao"]')).not.toBeNull();

    // 4. Volta para Renda em Jan 2027: edita "Aluguel" com "Só neste mês" para R$ 1.700,00
    await user.click(screen.getByRole("button", { name: "Renda" }));
    await waitFor(() => {
      expect(screen.getByTestId("recent-entries-list")).toBeInTheDocument();
    });

    await user.click(
      within(screen.getByTestId("recent-entries-list")).getByRole("button", {
        name: /Aluguel/i,
      }),
    );
    const editRentDialog = screen.getByRole("dialog");
    expect(
      within(editRentDialog).getByText(/meses passados nunca são alterados/i),
    ).toBeInTheDocument();
    await user.click(
      within(editRentDialog).getByRole("radio", { name: /Só neste mês/i }),
    );
    const rentAmountInput = within(editRentDialog).getByLabelText(/Valor/i);
    await user.clear(rentAmountInput);
    await user.type(rentAmountInput, "1700,00");
    await user.click(
      within(editRentDialog).getByRole("button", { name: /Salvar/i }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("closing-projected-sobra")).toHaveTextContent(
        "R$ 2.900,00",
      );
    });

    // 5. Edita "Salário" em Jan 2027 com "Deste mês em diante" para R$ 5.000,00
    await user.click(
      within(screen.getByTestId("income-sources-list")).getByRole("button", {
        name: /Salário/i,
      }),
    );
    const editSalaryDialog = screen.getByRole("dialog");
    await user.click(
      within(editSalaryDialog).getByRole("radio", {
        name: /Deste mês em diante/i,
      }),
    );
    const salaryAmountInput = within(editSalaryDialog).getByLabelText(/Valor/i);
    await user.clear(salaryAmountInput);
    await user.type(salaryAmountInput, "5000,00");
    await user.click(
      within(editSalaryDialog).getByRole("button", { name: /Salvar/i }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("income-total-value")).toHaveTextContent(
        "R$ 5.000,00",
      );
    });

    // Verifica Dezembro (M-1) intacto: R$ 4.600,00 salário e R$ 1.550,00 aluguel -> R$ 3.050,00 sobra
    await user.click(screen.getByRole("button", { name: "Mês anterior" }));
    await waitFor(() => {
      expect(screen.getByTestId("competencia-label")).toHaveTextContent(
        "Dezembro",
      );
      expect(screen.getByTestId("income-total-value")).toHaveTextContent(
        "R$ 4.600,00",
      );
    });
    expect(screen.getByTestId("closing-projected-sobra")).toHaveTextContent(
      "R$ 3.050,00",
    );

    // Avança para Fev 2027 (M+1): Salário R$ 5.000,00 e Aluguel voltou para R$ 1.550,00 -> Sobra R$ 3.450,00
    await user.click(screen.getByRole("button", { name: "Próximo mês" }));
    await user.click(screen.getByRole("button", { name: "Próximo mês" }));
    await waitFor(() => {
      expect(screen.getByTestId("competencia-label")).toHaveTextContent(
        "Fev 2027",
      );
      expect(screen.getByTestId("income-total-value")).toHaveTextContent(
        "R$ 5.000,00",
      );
    });
    expect(screen.getByTestId("closing-projected-sobra")).toHaveTextContent(
      "R$ 3.450,00",
    );

    // Exclui "Aluguel" em Fev 2027 com "Deste mês em diante"
    await user.click(
      within(screen.getByTestId("recent-entries-list")).getByRole("button", {
        name: /Aluguel/i,
      }),
    );
    const deleteDialog = screen.getByRole("dialog");
    await user.click(
      within(deleteDialog).getByRole("radio", { name: /Deste mês em diante/i }),
    );
    await user.click(
      within(deleteDialog).getByRole("button", { name: /Excluir lançamento/i }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("closing-projected-sobra")).toHaveTextContent(
        "R$ 5.000,00",
      );
    });

    // Mar 2027 também fica sem Aluguel, enquanto Jan 2027 mantém R$ 1.700,00
    await user.click(screen.getByRole("button", { name: "Próximo mês" }));
    await waitFor(() => {
      expect(screen.getByTestId("competencia-label")).toHaveTextContent(
        "Mar 2027",
      );
    });
    expect(screen.getByTestId("closing-projected-sobra")).toHaveTextContent(
      "R$ 5.000,00",
    );

    await user.click(screen.getByRole("button", { name: "Mês anterior" }));
    await user.click(screen.getByRole("button", { name: "Mês anterior" }));
    await waitFor(() => {
      expect(screen.getByTestId("competencia-label")).toHaveTextContent(
        "Jan 2027",
      );
    });
    expect(screen.getByTestId("closing-projected-sobra")).toHaveTextContent(
      "R$ 3.300,00",
    );
  }, 15_000);

  it("projeta recorrências no Modo Exemplo em meses futuros e suporta criação e escopo Só neste mês / Deste mês em diante", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage } = await createHarness();

    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={storage}
        now={() => FIXED_NOW}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: /Ver painel com exemplo/i }),
    );

    // Avança para Jan 2027 no Modo Exemplo: Salário (4600) - Aluguel (1550) = 3050;
    // assinaturas fixas no cartão (250) ficam apenas em Fatura Nubank
    await user.click(screen.getByRole("button", { name: "Próximo mês" }));
    expect(screen.getByTestId("competencia-label")).toHaveTextContent(
      "Jan 2027",
    );
    expect(screen.getByTestId("demo-sobra-value")).toHaveTextContent(
      "R$ 3.050,00",
    );
    expect(screen.getByText(/Fatura Nubank/i)).toBeInTheDocument();

    // Cria ganho fixo extra ("Freela fixo" R$ 200,00) pelo Lançar Gasto -> Ganho + Fixo
    await user.click(screen.getByRole("button", { name: /Novo lançamento/i }));
    await user.click(screen.getByRole("tab", { name: "Ganho" }));
    await user.click(screen.getByRole("button", { name: "2" }));
    await user.click(screen.getByRole("button", { name: "0" }));
    await user.click(screen.getByRole("button", { name: "0" }));
    await user.click(screen.getByRole("button", { name: "00" }));
    await user.type(screen.getByLabelText("Descrição"), "Freela fixo");
    await user.click(
      screen.getByRole("switch", { name: /Fixo \(repete todo mês\)/i }),
    );
    await user.click(screen.getByRole("button", { name: /Salvar ganho/i }));

    // Volta para Painel em Dezembro (pois todayIso é 2026-12-18)
    await waitFor(() => {
      expect(screen.getByTestId("demo-sobra-value")).toHaveTextContent(
        "R$ 2.040,00",
      );
    });

    // Avança para Jan 2027 e Fev 2027 -> Freela fixo soma nos dois meses!
    await user.click(screen.getByRole("button", { name: "Próximo mês" }));
    expect(screen.getByTestId("demo-sobra-value")).toHaveTextContent(
      "R$ 3.250,00",
    );

    // Abre Renda em Jan 2027, expande Ver todos e exclui "Aluguel" só neste mês
    await user.click(screen.getByRole("button", { name: "Renda" }));
    await user.click(screen.getByRole("button", { name: "Ver todos" }));
    await user.click(
      within(screen.getByTestId("recent-entries-list")).getByRole("button", {
        name: /Aluguel/i,
      }),
    );
    const demoDeleteDialog = screen.getByRole("dialog");
    await user.click(
      within(demoDeleteDialog).getByRole("radio", { name: /Só neste mês/i }),
    );
    await user.click(
      within(demoDeleteDialog).getByRole("button", {
        name: /Excluir lançamento/i,
      }),
    );

    // Jan 2027 sobe para R$ 4.800,00, enquanto Fev 2027 mantém Aluguel (R$ 3.250,00)
    expect(screen.getByTestId("closing-projected-sobra")).toHaveTextContent(
      "R$ 4.800,00",
    );

    await user.click(screen.getByRole("button", { name: "Próximo mês" }));
    expect(screen.getByTestId("competencia-label")).toHaveTextContent(
      "Fev 2027",
    );
    expect(screen.getByTestId("closing-projected-sobra")).toHaveTextContent(
      "R$ 3.250,00",
    );
  });
});
