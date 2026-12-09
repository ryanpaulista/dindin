// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { ApiClient } from "./adapters/http.ts";
import { App } from "./App.tsx";
import {
  createInitialDemoState,
  DEMO_STORAGE_KEY,
  saveDemoState,
} from "./demo/demoStore.ts";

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

function createSpyApiClient() {
  let totalCalls = 0;
  const apiClient: ApiClient = {
    async getHealth() {
      totalCalls += 1;
      return {
        status: "ok",
        service: "dindin-api",
        timestamp: "2026-12-06T12:00:00.000Z",
      };
    },
    async onboarding() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async getMe() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async getProfile() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async updateProfile() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async getMonthSummary() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async getToday() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async getHousehold() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async createHousehold() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async joinHousehold() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async leaveHousehold() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async listCategories() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async createCategory() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async updateCategory() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async deleteCategory() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async listCards() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async createCard() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async updateCard() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async deleteCard() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async createEntry() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async updateEntry() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async deleteEntry() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async copyPreviousIncome() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async listPluggyConnections() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async createPluggyConnection() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async updatePluggyConnection() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async deletePluggyConnection() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async updatePluggyAccount() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async syncPluggy() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async listPluggyRules() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
    async deletePluggyRule() {
      totalCalls += 1;
      throw new Error("Não esperado no Modo Exemplo");
    },
  };
  return {
    apiClient,
    getTotalCalls: () => totalCalls,
  };
}

afterEach(() => {
  cleanup();
  document.documentElement.dataset.theme = "light";
});

describe("Seam 2 · Página Inicial (01) e Modo Exemplo Interativo", () => {
  it("renderiza a Página Inicial fiel ao Gelado Fosco e Companion Noturno com prévia do Tubo de Sobra", async () => {
    const user = userEvent.setup();
    const storage = createMemoryStorage();
    const { apiClient } = createSpyApiClient();

    render(<App apiClient={apiClient} storage={storage} />);

    // Topo: wordmark dindin sem bot duplicado + botão Painel + toggle de tema
    expect(screen.getByText("dindin")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Painel" })).toBeInTheDocument();
    expect(
      screen.getAllByRole("img", { name: /Dindin Bot/i }),
    ).toHaveLength(1);

    // Sem seletor de bolinhas de sabor flutuando abaixo do mascote na Home
    expect(
      screen.queryByLabelText(/Sabores do Dindin Bot/i),
    ).not.toBeInTheDocument();

    // Hero copy (cadastro público liberado por padrão)
    expect(
      screen.getByRole("heading", { name: "Seu dinheiro, leve como um dindin." }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Ganho mensal, gastos por categoria e sobra do mês em um olhar.",
      ),
    ).toBeInTheDocument();

    // Sheet inferior ancorado com prévia do Tubo de Sobra
    expect(screen.getByText("Prévia · Dezembro")).toBeInTheDocument();
    expect(screen.getByText("R$ 1.840 livres")).toBeInTheDocument();

    const tube = screen.getByTestId("tubo-de-sobra");
    expect(tube).toBeInTheDocument();
    for (const flavor of [
      "goiaba",
      "maracuja",
      "ceu",
      "acai",
      "cupuacu",
      "limao",
    ]) {
      expect(
        tube.querySelector(`[data-segment-flavor="${flavor}"]`),
      ).not.toBeNull();
    }

    expect(screen.getByText("Moradia · Mercado · Lazer")).toBeInTheDocument();
    expect(screen.getByText("Entra R$ 5.200")).toBeInTheDocument();

    // CTAs da Página Inicial (cadastro público liberado por padrão)
    expect(
      screen.getByRole("button", { name: /Começar meu mês/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Entrar no dindin/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Ver painel com exemplo/i }),
    ).toBeInTheDocument();

    // Alterna para Companion Noturno (Escuro)
    await user.click(
      screen.getByRole("button", { name: /Alternar para tema escuro/i }),
    );
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(
      screen.getByRole("img", { name: /Dindin Bot/i }),
    ).toHaveAttribute("data-theme", "dark");
  });

  it("ativa o Modo Exemplo localmente sem chamar a API e exibe o resumo de Dezembro com fatura destrinchada", async () => {
    const user = userEvent.setup();
    const storage = createMemoryStorage();
    const { apiClient, getTotalCalls } = createSpyApiClient();

    render(<App apiClient={apiClient} storage={storage} />);

    await user.click(
      screen.getByRole("button", { name: /Ver painel com exemplo/i }),
    );

    // Isolado do backend
    expect(getTotalCalls()).toBe(0);

    // Persistido em dindin:demo-state no storage injetado
    const rawDemo = storage.getItem("dindin:demo-state");
    expect(rawDemo).not.toBeNull();
    const parsed = JSON.parse(rawDemo as string);
    expect(parsed.activeCompetencia).toBe("2026-12");
    expect(parsed.categories).toHaveLength(5);
    expect(parsed.cards).toHaveLength(1);
    expect(parsed.cards[0].name).toBe("Nubank");

    // Banner discreto do Modo Exemplo e ações (cadastro público padrão)
    expect(screen.getByText("Modo exemplo")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Criar conta" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Entrar" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Reiniciar exemplo" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Voltar ao início" }),
    ).toBeInTheDocument();

    // Sobra com Centavos Recede + badge 35% livre + Tubo de Sobra
    expect(screen.getByTestId("demo-sobra-value")).toHaveTextContent(
      "R$ 1.840,00",
    );
    expect(screen.getByText("35% livre")).toBeInTheDocument();
    expect(screen.getByTestId("tubo-de-sobra")).toBeInTheDocument();

    // Poços Você ganha e Você gastou
    expect(screen.getByText("Você ganha")).toBeInTheDocument();
    expect(screen.getByText("R$ 5.200,00")).toBeInTheDocument();
    expect(screen.getByText("Você gastou")).toBeInTheDocument();
    expect(screen.getByText("R$ 3.360,00")).toBeInTheDocument();

    // 5 categorias padrão (gastos diretos + pagamento da fatura; itens individuais do cartão ficam só em Faturas)
    expect(screen.getByText("Moradia")).toBeInTheDocument();
    expect(screen.getByText("R$ 1.550,00")).toBeInTheDocument();
    expect(screen.getByText("Mercado")).toBeInTheDocument();
    expect(screen.getByText("R$ 780,00")).toBeInTheDocument();
    expect(screen.getByText("Assinaturas")).toBeInTheDocument();
    expect(screen.getAllByText("R$ 630,00").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Transporte")).toBeInTheDocument();
    expect(screen.getByText("R$ 280,00")).toBeInTheDocument();
    expect(screen.getByText("Lazer")).toBeInTheDocument();
    expect(screen.getByText("R$ 120,00")).toBeInTheDocument();

    // Prévia expansível da Fatura Nubank sem dupla contagem
    const invoiceToggle = screen.getByRole("button", {
      name: /Fatura Nubank/i,
    });
    expect(invoiceToggle).toHaveTextContent("R$ 630,00");
    expect(screen.queryByText("Google AI Pro")).not.toBeInTheDocument();

    await user.click(invoiceToggle);
    expect(screen.getByText("Netflix")).toBeInTheDocument();
    expect(screen.getByText("Google AI Pro")).toBeInTheDocument();
    expect(screen.getByText("R$ 3.360,00")).toBeInTheDocument();
    expect(getTotalCalls()).toBe(0);
  });

  it("preserva alterações locais do Modo Exemplo, permite reiniciar para Dezembro e voltar ao início", async () => {
    const user = userEvent.setup();
    const storage = createMemoryStorage();
    const { apiClient, getTotalCalls } = createSpyApiClient();

    // Simula estado demonstrativo previamente editado localmente (gasto extra de R$ 200)
    const customState = createInitialDemoState();
    customState.entries.push({
      id: "demo-ent-extra-lazer",
      userId: "demo-user",
      kind: "expense",
      amountCents: 20000,
      occurredOn: "2026-12-20",
      competencia: "2026-12",
      description: "Show ao vivo",
      categoryId: "demo-cat-acai",
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: "2026-12-20T12:00:00.000Z",
      updatedAt: "2026-12-20T12:00:00.000Z",
    });
    saveDemoState(storage, customState);

    render(<App apiClient={apiClient} storage={storage} />);

    await user.click(
      screen.getByRole("button", { name: /Ver painel com exemplo/i }),
    );
    expect(screen.getByTestId("demo-sobra-value")).toHaveTextContent(
      "R$ 1.640,00",
    );

    // Reinicia exemplo para semente oficial de Dezembro
    await user.click(
      screen.getByRole("button", { name: "Reiniciar exemplo" }),
    );
    expect(screen.getByTestId("demo-sobra-value")).toHaveTextContent(
      "R$ 1.840,00",
    );
    expect(screen.getByText("35% livre")).toBeInTheDocument();

    const persistedAfterReset = JSON.parse(
      storage.getItem(DEMO_STORAGE_KEY) as string,
    );
    expect(
      persistedAfterReset.entries.some(
        (e: { id: string }) => e.id === "demo-ent-extra-lazer",
      ),
    ).toBe(false);

    // Volta à Página Inicial
    await user.click(
      screen.getByRole("button", { name: "Voltar ao início" }),
    );
    expect(
      screen.getByRole("heading", { name: "Seu dinheiro, leve como um dindin." }),
    ).toBeInTheDocument();
    expect(getTotalCalls()).toBe(0);
  });

  it("permite transitar do Modo Exemplo e da Página Inicial para cadastro público (padrão) e modo privado fechado (allowSignUp=false)", async () => {
    const user = userEvent.setup();
    const storage = createMemoryStorage();
    const { apiClient, getTotalCalls } = createSpyApiClient();

    const { unmount } = render(<App apiClient={apiClient} storage={storage} />);

    // Fluxo padrão aberto pelo Modo Exemplo -> Criar conta
    await user.click(
      screen.getByRole("button", { name: /Ver painel com exemplo/i }),
    );
    await user.click(screen.getByRole("button", { name: "Criar conta" }));
    expect(
      screen.getByRole("heading", { name: "Criar conta" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Acesso privado do casal"),
    ).not.toBeInTheDocument();

    // Volta ao início e abre cadastro por Começar meu mês
    await user.click(
      screen.getByRole("button", { name: /Voltar ao início/i }),
    );
    await user.click(
      screen.getByRole("button", { name: /Começar meu mês/i }),
    );
    expect(
      screen.getByRole("heading", { name: "Criar conta" }),
    ).toBeInTheDocument();

    unmount();

    // Modo privado fechado opcional (allowSignUp = false)
    render(
      <App apiClient={apiClient} storage={storage} allowSignUp={false} />,
    );

    await user.click(
      screen.getByRole("button", { name: /Ver painel com exemplo/i }),
    );
    await user.click(screen.getByRole("button", { name: "Entrar" }));
    expect(
      screen.getByRole("heading", { name: "Entrar no dindin" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Acesso privado do casal")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Criar conta/i }),
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /Voltar ao início/i }),
    );
    await user.click(
      screen.getByRole("button", { name: /Entrar no dindin/i }),
    );
    expect(
      screen.getByRole("heading", { name: "Entrar no dindin" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Acesso privado do casal")).toBeInTheDocument();
    expect(getTotalCalls()).toBe(0);
  });
});
