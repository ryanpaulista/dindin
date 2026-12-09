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

const FIXED_NOW = new Date("2026-12-10T12:00:00.000Z");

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

async function createSeededCoupleHarness() {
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

  authAdapter.registerToken("seed-ryan", {
    id: "user-ryan",
    email: "ryan@dindin.app",
    displayName: "Ryan Paulista",
  });
  authAdapter.registerToken("seed-julia", {
    id: "user-julia",
    email: "julia@dindin.app",
    displayName: "Julia Mendes",
  });

  const [ryanMeRes, juliaMeRes] = await Promise.all([
    honoApp.request("/api/me", {
      headers: { Authorization: "Bearer seed-ryan" },
    }),
    honoApp.request("/api/me", {
      headers: { Authorization: "Bearer seed-julia" },
    }),
  ]);
  const ryanMe = (await ryanMeRes.json()) as {
    categories: Array<{ id: string; name: string }>;
  };
  const juliaMe = (await juliaMeRes.json()) as {
    categories: Array<{ id: string; name: string }>;
  };
  authAdapter.revokeToken("seed-ryan");
  authAdapter.revokeToken("seed-julia");

  const ryanCats = new Map(ryanMe.categories.map((c) => [c.name, c.id]));
  const juliaCats = new Map(juliaMe.categories.map((c) => [c.name, c.id]));
  const ts = "2026-12-05T10:00:00.000Z";

  storageAdapter.seedEntries([
    {
      id: "ryan-sal",
      userId: "user-ryan",
      kind: "income",
      amountCents: 400000,
      occurredOn: "2026-12-05",
      competencia: "2026-12",
      description: "Salário Ryan",
      categoryId: null,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: "ryan-aluguel",
      userId: "user-ryan",
      kind: "expense",
      amountCents: 120000,
      occurredOn: "2026-12-06",
      competencia: "2026-12",
      description: "Aluguel",
      categoryId: ryanCats.get("Moradia")!,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: "ryan-mercado",
      userId: "user-ryan",
      kind: "expense",
      amountCents: 50000,
      occurredOn: "2026-12-07",
      competencia: "2026-12",
      description: "Supermercado",
      categoryId: ryanCats.get("Mercado")!,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: "julia-sal",
      userId: "user-julia",
      kind: "income",
      amountCents: 300000,
      occurredOn: "2026-12-05",
      competencia: "2026-12",
      description: "Salário Julia",
      categoryId: null,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: "julia-condominio",
      userId: "user-julia",
      kind: "expense",
      amountCents: 80000,
      occurredOn: "2026-12-08",
      competencia: "2026-12",
      description: "Condomínio",
      categoryId: juliaCats.get("Moradia")!,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: ts,
      updatedAt: ts,
    },
  ]);

  return { apiClient, authClient };
}

afterEach(() => {
  cleanup();
  document.documentElement.dataset.theme = "light";
});

describe("Seam 2 · Visão de Casal (UC-12)", () => {
  it("usuário A cria espaço do casal em Preferências, usuário B entra pelo código, alterna entre Casal | Eu | Parceiro recalculando Sobra, Tubo e Categorias e exibe badge do dono em 04", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient } = await createSeededCoupleHarness();

    // 1. Usuário A (Ryan) entra e cria espaço do casal em Preferências & Conta
    await authClient.signInWithEmail({
      email: "ryan@dindin.app",
      password: "segredo123",
    });

    const firstRender = render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={createMemoryStorage()}
        now={() => FIXED_NOW}
      />,
    );

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent("2.300");
    });
    // Sem parceiro vinculado, não exibe seletor Casal | Eu | Parceiro
    expect(
      screen.queryByRole("tablist", { name: /Filtro do casal/i }),
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /Preferências e conta/i }),
    );
    const ryanDialog = screen.getByRole("dialog", {
      name: /Preferências e conta/i,
    });
    expect(
      within(ryanDialog).getByText("Espaço do casal"),
    ).toBeInTheDocument();

    await user.click(
      within(ryanDialog).getByRole("button", {
        name: /Criar espaço do casal/i,
      }),
    );

    const codeEl = await within(ryanDialog).findByTestId(
      "household-invite-code",
    );
    const inviteCode = codeEl.textContent?.trim() ?? "";
    expect(inviteCode).toMatch(/^[A-Z0-9]{6}$/);

    firstRender.unmount();

    // 2. Usuário B (Julia) entra na conta e cola o código do convite
    await authClient.signOut();
    await authClient.signInWithEmail({
      email: "julia@dindin.app",
      password: "segredo123",
    });

    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={createMemoryStorage()}
        now={() => FIXED_NOW}
      />,
    );

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent("2.200");
    });

    await user.click(
      screen.getByRole("button", { name: /Preferências e conta/i }),
    );
    const juliaDialog = screen.getByRole("dialog", {
      name: /Preferências e conta/i,
    });

    const codeInput = within(juliaDialog).getByLabelText(/Código do convite/i);
    await user.type(codeInput, inviteCode.toLowerCase());
    await user.click(
      within(juliaDialog).getByRole("button", { name: /^Entrar$/i }),
    );

    const householdSection = within(juliaDialog).getByRole("region", {
      name: /Espaço do casal/i,
    });
    await waitFor(() => {
      expect(
        within(householdSection).getByText("Ryan Paulista"),
      ).toBeInTheDocument();
      expect(
        within(householdSection).getByText("Julia Mendes"),
      ).toBeInTheDocument();
    });

    await user.click(
      within(juliaDialog).getByRole("button", { name: /Fechar preferências/i }),
    );

    // 3. No Painel, exibe seletor Casal | Meu | Ryan com visão consolidada Casal
    const scopeTabs = await screen.findByRole("tablist", {
      name: /Filtro do casal/i,
    });
    expect(
      within(scopeTabs).getByRole("tab", { name: "Casal" }),
    ).toHaveAttribute("aria-selected", "true");
    expect(
      within(scopeTabs).getByRole("tab", { name: "Meu" }),
    ).toBeInTheDocument();
    expect(
      within(scopeTabs).getByRole("tab", { name: "Ryan" }),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent("4.500");
    });

    // Tubo de Sobra e Ranking agregam Moradia (R$ 1.200 + R$ 800 = R$ 2.000) em uma única linha
    const breakdownRows = screen.getAllByTestId("category-breakdown-row");
    const moradiaRows = breakdownRows.filter(
      (row) => row.getAttribute("data-category-name") === "Moradia",
    );
    expect(moradiaRows).toHaveLength(1);
    expect(moradiaRows[0]).toHaveTextContent("2.000,00");

    const tubo = screen.getByTestId("tubo-de-sobra");
    expect(tubo).toHaveAttribute(
      "aria-label",
      expect.stringContaining("Moradia"),
    );

    // Alterna para Meu (Julia: R$ 3.000 - R$ 800 = R$ 2.200)
    await user.click(within(scopeTabs).getByRole("tab", { name: "Meu" }));
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent("2.200");
    });
    expect(screen.getAllByTestId("category-breakdown-row")).toHaveLength(1);

    // Alterna para Ryan (Ryan: R$ 4.000 - R$ 1.700 = R$ 2.300)
    await user.click(within(scopeTabs).getByRole("tab", { name: "Ryan" }));
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent("2.300");
    });
    expect(screen.getAllByTestId("category-breakdown-row")).toHaveLength(2);

    // Volta para Casal e abre 04 · Ganho & Fechamento
    await user.click(within(scopeTabs).getByRole("tab", { name: "Casal" }));
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent("4.500");
    });

    await user.click(screen.getByRole("button", { name: /Renda/i }));

    const incomeList = await screen.findByTestId("income-sources-list");
    expect(within(incomeList).getByText("Ryan")).toBeInTheDocument();
    expect(within(incomeList).getByText("Julia")).toBeInTheDocument();

    const recentList = screen.getByTestId("recent-entries-list");
    expect(within(recentList).getAllByText("Ryan").length).toBeGreaterThan(0);
    expect(within(recentList).getAllByText("Julia").length).toBeGreaterThan(0);
    // Verifica que o gasto de Ryan mostra categoria Moradia mesmo estando logada como Julia
    expect(
      within(recentList).getAllByText(/Moradia/).length,
    ).toBeGreaterThanOrEqual(2);

    // 4. Sair do espaço remove o filtro do casal e restaura saldo individual
    await user.click(
      screen.getByRole("button", { name: /Preferências e conta/i }),
    );
    const leaveDialog = screen.getByRole("dialog", {
      name: /Preferências e conta/i,
    });
    await user.click(
      within(leaveDialog).getByRole("button", { name: /Sair do espaço/i }),
    );
    await waitFor(() => {
      expect(
        within(leaveDialog).getByRole("button", {
          name: /Criar espaço do casal/i,
        }),
      ).toBeInTheDocument();
    });
    await user.click(
      within(leaveDialog).getByRole("button", { name: /Fechar preferências/i }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("income-total-value")).toHaveTextContent(
        "3.000",
      );
    });
    expect(
      screen.queryByRole("tablist", { name: /Filtro do casal/i }),
    ).not.toBeInTheDocument();
  });

  it("exibe etiqueta discreta do dono em Faturas e Ignorados na visão Casal e não vaza cartões do parceiro em Lançar Gasto/Cartões", async () => {
    const user = userEvent.setup();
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

    authAdapter.registerToken("seed-ryan", {
      id: "user-ryan",
      email: "ryan@dindin.app",
      displayName: "Ryan Paulista",
    });
    authAdapter.registerToken("seed-julia", {
      id: "user-julia",
      email: "julia@dindin.app",
      displayName: "Julia Mendes",
    });

    const [ryanMeRes, juliaMeRes] = await Promise.all([
      honoApp.request("/api/me", {
        headers: { Authorization: "Bearer seed-ryan" },
      }),
      honoApp.request("/api/me", {
        headers: { Authorization: "Bearer seed-julia" },
      }),
    ]);
    const ryanMe = (await ryanMeRes.json()) as {
      categories: Array<{ id: string; name: string }>;
    };
    const juliaMe = (await juliaMeRes.json()) as {
      categories: Array<{ id: string; name: string }>;
    };
    const ryanLazerId = ryanMe.categories.find((c) => c.name === "Lazer")!.id;
    const juliaMercadoId = juliaMe.categories.find((c) => c.name === "Mercado")!.id;

    // Forma casal Ryan + Julia
    const hhRes = await honoApp.request("/api/household", {
      method: "POST",
      headers: {
        Authorization: "Bearer seed-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Casa" }),
    });
    const { household } = (await hhRes.json()) as {
      household: { inviteCode: string };
    };
    await honoApp.request("/api/household/join", {
      method: "POST",
      headers: {
        Authorization: "Bearer seed-julia",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ inviteCode: household.inviteCode }),
    });

    // Ryan cria um cartão; Julia NÃO tem cartão próprio
    const ryanCard = await storageAdapter.createCard(
      "user-ryan",
      { name: "Roxinho Ryan", color: "acai" },
      FIXED_NOW,
    );
    const ts = FIXED_NOW.toISOString();
    storageAdapter.seedEntries([
      {
        id: "ryan-card-expense",
        userId: "user-ryan",
        kind: "expense",
        amountCents: 18000,
        occurredOn: "2026-12-06",
        competencia: "2026-12",
        description: "Cinema IMAX",
        categoryId: ryanLazerId,
        cardId: ryanCard.id,
        recurrenceId: null,
        recurrenceMonth: null,
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: "ryan-ignored-pix",
        userId: "user-ryan",
        kind: "expense",
        amountCents: 30000,
        occurredOn: "2026-12-07",
        competencia: "2026-12",
        description: "Pix interno Ryan",
        categoryId: ryanLazerId,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        isIgnored: true,
        ignoreReason: "internal_transfer",
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: "julia-ignored-pix",
        userId: "user-julia",
        kind: "income",
        amountCents: 30000,
        occurredOn: "2026-12-07",
        competencia: "2026-12",
        description: "Pix interno Julia",
        categoryId: null,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        isIgnored: true,
        ignoreReason: "internal_transfer",
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: "julia-cash-expense",
        userId: "user-julia",
        kind: "expense",
        amountCents: 9000,
        occurredOn: "2026-12-08",
        competencia: "2026-12",
        description: "Feira Orgânica",
        categoryId: juliaMercadoId,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        createdAt: ts,
        updatedAt: ts,
      },
    ]);
    authAdapter.revokeToken("seed-ryan");
    authAdapter.revokeToken("seed-julia");

    await authClient.signInWithEmail({
      email: "julia@dindin.app",
      password: "segredo123",
    });

    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={createMemoryStorage()}
        now={() => FIXED_NOW}
      />,
    );

    // No Painel em Casal: expandir Fatura Roxinho Ryan deve exibir badge "Ryan"
    await goToPanel();
    const panelInvoiceBtn = await screen.findByRole("button", {
      name: /Fatura Roxinho Ryan/i,
    });
    await user.click(panelInvoiceBtn);
    const cinemaRow = screen.getByText("Cinema IMAX").closest("li")!;
    expect(within(cinemaRow).getByText("Ryan")).toBeInTheDocument();

    // Em Renda: Fatura expandida e Ignorados / Transferências exibem badge do dono
    await user.click(screen.getByRole("button", { name: /Renda/i }));
    const incomeInvoiceBtn = await screen.findByRole("button", {
      name: /Fatura Roxinho Ryan/i,
    });
    await user.click(incomeInvoiceBtn);
    const invoicesSection = screen.getByTestId("invoices-section");
    const incomeCinemaRow = within(invoicesSection)
      .getByText("Cinema IMAX")
      .closest("li")!;
    expect(within(incomeCinemaRow).getByText("Ryan")).toBeInTheDocument();

    const ignoredToggle = screen.getByRole("button", {
      name: /Ignorados \/ Transferências \(2\)/i,
    });
    await user.click(ignoredToggle);
    const ignoredList = screen.getByTestId("ignored-entries-list");
    expect(
      within(within(ignoredList).getByText("Pix interno Ryan").closest("li")!).getByText("Ryan"),
    ).toBeInTheDocument();
    expect(
      within(within(ignoredList).getByText("Pix interno Julia").closest("li")!).getByText("Julia"),
    ).toBeInTheDocument();

    // Cartões do parceiro (Roxinho Ryan) NÃO devem vazar para Lançar Gasto nem Gerenciar cartões
    await user.click(screen.getByRole("button", { name: /Gerenciar cartões/i }));
    const cardsDialog = await screen.findByRole("dialog", { name: /Cartões/i });
    expect(
      within(cardsDialog).queryByText("Roxinho Ryan"),
    ).not.toBeInTheDocument();
    await user.click(
      within(cardsDialog).getByRole("button", { name: /Fechar cartões/i }),
    );

    await user.click(screen.getByRole("button", { name: /Novo lançamento/i }));
    expect(await screen.findByTestId("quick-add-amount")).toBeInTheDocument();
    expect(screen.queryByText("Roxinho Ryan")).not.toBeInTheDocument();
  });
});
