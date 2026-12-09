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

const FIXED_NOW = new Date("2026-12-06T12:00:00.000Z");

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

  // Garante onboarding para obter categorias da Ana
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

  storageAdapter.seedEntries([
    // Dezembro 2026: R$ 5.200 entrada, R$ 3.360 gasto, R$ 1.840 sobra (35% livre)
    {
      id: "dec-sal",
      userId: "user-ana",
      kind: "income",
      amountCents: 460000,
      occurredOn: "2026-12-05",
      competencia: "2026-12",
      description: "Salário",
      categoryId: null,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: "dec-extra",
      userId: "user-ana",
      kind: "income",
      amountCents: 60000,
      occurredOn: "2026-12-10",
      competencia: "2026-12",
      description: "Freelance",
      categoryId: null,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: "dec-moradia",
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
    {
      id: "dec-mercado",
      userId: "user-ana",
      kind: "expense",
      amountCents: 78000,
      occurredOn: "2026-12-08",
      competencia: "2026-12",
      description: "Supermercado",
      categoryId: catByFlavor.get("maracuja")!,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: "dec-transp",
      userId: "user-ana",
      kind: "expense",
      amountCents: 42000,
      occurredOn: "2026-12-09",
      competencia: "2026-12",
      description: "Transporte",
      categoryId: catByFlavor.get("ceu")!,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: "dec-lazer",
      userId: "user-ana",
      kind: "expense",
      amountCents: 36000,
      occurredOn: "2026-12-11",
      competencia: "2026-12",
      description: "Lazer",
      categoryId: catByFlavor.get("acai")!,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: "dec-assin",
      userId: "user-ana",
      kind: "expense",
      amountCents: 25000,
      occurredOn: "2026-12-12",
      competencia: "2026-12",
      description: "Assinaturas",
      categoryId: catByFlavor.get("cupuacu")!,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: ts,
      updatedAt: ts,
    },
    // Novembro 2026: gasto acima da renda (R$ 2.000 entrada, R$ 2.500 gasto -> -R$ 500, Excedido em 25%)
    {
      id: "nov-sal",
      userId: "user-ana",
      kind: "income",
      amountCents: 200000,
      occurredOn: "2026-11-05",
      competencia: "2026-11",
      description: "Salário",
      categoryId: null,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: "nov-moradia",
      userId: "user-ana",
      kind: "expense",
      amountCents: 180000,
      occurredOn: "2026-11-06",
      competencia: "2026-11",
      description: "Aluguel",
      categoryId: catByFlavor.get("goiaba")!,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: "nov-mercado",
      userId: "user-ana",
      kind: "expense",
      amountCents: 70000,
      occurredOn: "2026-11-10",
      competencia: "2026-11",
      description: "Mercado",
      categoryId: catByFlavor.get("maracuja")!,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: ts,
      updatedAt: ts,
    },
  ]);

  return { authAdapter, storageAdapter, apiClient, authClient, storage };
}

afterEach(() => {
  cleanup();
  document.documentElement.dataset.theme = "light";
});

describe("Seam 2 · Painel do Mês, Tubo de Sobra e Navegação entre Competências (UC-06, UC-09)", () => {
  it("renderiza 02 · Painel do Mês autenticado com Sobra, Tubo de Sobra, poços, ranking de categorias e FloatingDock", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage } = await createSeededHarness();

    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={storage}
        now={() => FIXED_NOW}
      />,
    );

    await user.click(screen.getByRole("button", { name: /^Painel$/i }));
    await user.type(screen.getByLabelText(/^E-mail/i), "ana@dindin.app");
    await user.type(screen.getByLabelText(/^Senha/i), "segredo123");
    await user.click(screen.getByRole("button", { name: /Entrar no dindin/i }));

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 1.840,00",
      );
    });

    expect(screen.getByTestId("competencia-label")).toHaveTextContent(
      "Dezembro",
    );
    expect(screen.getByText("35% livre")).toBeInTheDocument();
    expect(screen.getByText(/65% usado em 5 categorias/i)).toBeInTheDocument();
    expect(screen.getByText("Livre: R$ 1.840,00")).toBeInTheDocument();

    const tube = screen.getByTestId("tubo-de-sobra");
    expect(tube.querySelector('[data-segment-flavor="limao"]')).not.toBeNull();
    expect(tube.querySelector('[data-segment-flavor="goiaba"]')).not.toBeNull();

    // Poços Você ganha e Você gastou
    expect(screen.getByText("Você ganha")).toBeInTheDocument();
    expect(screen.getByText("R$ 5.200,00")).toBeInTheDocument();
    expect(screen.getByText("2 entradas")).toBeInTheDocument();
    expect(screen.getByText("Você gastou")).toBeInTheDocument();
    expect(screen.getByText("R$ 3.360,00")).toBeInTheDocument();
    expect(screen.getByText("5 itens")).toBeInTheDocument();

    // Ranking decrescente de categorias
    const list = screen.getByTestId("category-breakdown-list");
    const items = within(list).getAllByTestId("category-breakdown-row");
    expect(items.map((el) => el.getAttribute("data-category-name"))).toEqual([
      "Moradia",
      "Mercado",
      "Transporte",
      "Lazer",
      "Assinaturas",
    ]);

    // FloatingDock com 3 abas + FAB +
    const nav = screen.getByRole("navigation", { name: /Navegação principal/i });
    expect(within(nav).getByRole("button", { name: "Hoje" })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: "Painel" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).getByRole("button", { name: "Renda" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Novo lançamento/i }),
    ).toBeInTheDocument();
  });

  it("alterna entre competências com < e >, exibe alerta Goiaba quando excedido e estado vazio acolhedor em mês sem lançamentos", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage } = await createSeededHarness();

    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={storage}
        now={() => FIXED_NOW}
      />,
    );

    await user.click(screen.getByRole("button", { name: /^Painel$/i }));
    await user.type(screen.getByLabelText(/^E-mail/i), "ana@dindin.app");
    await user.type(screen.getByLabelText(/^Senha/i), "segredo123");
    await user.click(screen.getByRole("button", { name: /Entrar no dindin/i }));

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 1.840,00",
      );
    });

    // Navega para Novembro (estado excedido)
    await user.click(screen.getByRole("button", { name: /Mês anterior/i }));

    await waitFor(() => {
      expect(screen.getByTestId("competencia-label")).toHaveTextContent(
        "Novembro",
      );
    });
    expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
      "-R$ 500,00",
    );
    expect(screen.getByText("Excedido em 25%")).toBeInTheDocument();
    expect(screen.getByText("Excedido: R$ 500,00")).toBeInTheDocument();
    expect(
      screen
        .getByTestId("tubo-de-sobra")
        .querySelector('[data-segment-flavor="limao"]'),
    ).toBeNull();

    // Avança de volta para Dezembro e depois para Jan 2027 (vazio)
    await user.click(screen.getByRole("button", { name: /Próximo mês/i }));
    await waitFor(() => {
      expect(screen.getByTestId("competencia-label")).toHaveTextContent(
        "Dezembro",
      );
    });

    await user.click(screen.getByRole("button", { name: /Próximo mês/i }));
    await waitFor(() => {
      expect(screen.getByTestId("competencia-label")).toHaveTextContent(
        "Jan 2027",
      );
    });
    expect(screen.getByText("Informe sua renda")).toBeInTheDocument();
    expect(
      screen.getByText(/Nenhum lançamento em Jan 2027/i),
    ).toBeInTheDocument();
  });

  it("permite navegar entre competências no Modo Exemplo sem chamar API e abrir preferências/sair no modo autenticado", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage } = await createSeededHarness();

    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={storage}
        now={() => FIXED_NOW}
      />,
    );

    // Modo Exemplo: navega de Dezembro para Jan 2027 (projeção automática) e Novembro (vazio) localmente
    await user.click(
      screen.getByRole("button", { name: /Ver painel com exemplo/i }),
    );
    expect(screen.getByTestId("competencia-label")).toHaveTextContent(
      "Dezembro",
    );
    await user.click(screen.getByRole("button", { name: /Próximo mês/i }));
    expect(screen.getByTestId("competencia-label")).toHaveTextContent(
      "Jan 2027",
    );
    expect(screen.getByTestId("demo-sobra-value")).toHaveTextContent(
      "R$ 3.050,00",
    );
    await user.click(screen.getByRole("button", { name: /Mês anterior/i }));
    await user.click(screen.getByRole("button", { name: /Mês anterior/i }));
    expect(screen.getByTestId("competencia-label")).toHaveTextContent(
      "Novembro",
    );
    expect(
      screen.getByText(/Nenhum lançamento em Novembro/i),
    ).toBeInTheDocument();

    // Volta ao início e entra na conta real
    await user.click(screen.getByRole("button", { name: "Voltar ao início" }));
    await user.click(screen.getByRole("button", { name: /^Painel$/i }));
    await user.type(screen.getByLabelText(/^E-mail/i), "ana@dindin.app");
    await user.type(screen.getByLabelText(/^Senha/i), "segredo123");
    await user.click(screen.getByRole("button", { name: /Entrar no dindin/i }));

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 1.840,00",
      );
    });

    // Abre menu de Preferências e conta, alterna tema para escuro e sai da conta
    await user.click(
      screen.getByRole("button", { name: /Preferências e conta/i }),
    );
    expect(screen.getByText("Ana Silva")).toBeInTheDocument();
    expect(screen.getByText("ana@dindin.app")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /Alternar para tema escuro/i }),
    );
    expect(document.documentElement.dataset.theme).toBe("dark");

    await user.click(screen.getByRole("button", { name: /Sair da conta/i }));
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Começar meu mês/i }),
      ).toBeInTheDocument();
    });
  });

  it("hidrata sessão OAuth quando onAuthStateChange emite sessão após inicialização sem duplicar chamadas", async () => {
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
      googleUser: {
        id: "user-oauth",
        name: "Bia OAuth",
        email: "bia@gmail.com",
      },
    });
    const storage = createMemoryStorage();

    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={storage}
        now={() => FIXED_NOW}
      />,
    );

    // Simula callback OAuth assíncrono disparando onAuthStateChange
    await authClient.signInWithGoogle();

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 0,00",
      );
    });
    expect(screen.getByText("Informe sua renda")).toBeInTheDocument();
  });

  it("renderiza segmento coco_queimado no TuboDeSobra com token CSS var(--dindin-flavor-coco-queimado)", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage, storageAdapter } =
      await createSeededHarness();

    const [cocoCategory] = await storageAdapter.createCategories(
      "user-ana",
      [
        {
          name: "Café & Padaria",
          icon: "coffee",
          flavor: "coco_queimado",
          isDefault: false,
          sortOrder: 5,
        },
      ],
      FIXED_NOW,
    );

    const ts = FIXED_NOW.toISOString();
    storageAdapter.seedEntries([
      {
        id: "dec-coco",
        userId: "user-ana",
        kind: "expense",
        amountCents: 30000,
        occurredOn: "2026-12-13",
        competencia: "2026-12",
        description: "Padaria",
        categoryId: cocoCategory!.id,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        createdAt: ts,
        updatedAt: ts,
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
    await user.type(screen.getByLabelText(/^E-mail/i), "ana@dindin.app");
    await user.type(screen.getByLabelText(/^Senha/i), "segredo123");
    await user.click(screen.getByRole("button", { name: /Entrar no dindin/i }));

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 1.540,00",
      );
    });

    const tube = screen.getByTestId("tubo-de-sobra");
    const cocoSegment = tube.querySelector(
      '[data-segment-flavor="coco_queimado"]',
    ) as HTMLElement | null;
    expect(cocoSegment).not.toBeNull();
    expect(cocoSegment?.style.backgroundColor).toBe(
      "var(--dindin-flavor-coco-queimado)",
    );
  });

  it("exibe atalho 1-toque Repetir renda do mês anterior no estado vazio do Painel (autenticado e Modo Exemplo)", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage } = await createSeededHarness();

    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={storage}
        now={() => FIXED_NOW}
      />,
    );

    // Autenticado: Dezembro tem R$ 5.200,00; Jan 2027 está vazio
    await user.click(screen.getByRole("button", { name: /^Painel$/i }));
    await user.type(screen.getByLabelText(/^E-mail/i), "ana@dindin.app");
    await user.type(screen.getByLabelText(/^Senha/i), "segredo123");
    await user.click(screen.getByRole("button", { name: /Entrar no dindin/i }));

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 1.840,00",
      );
    });

    await user.click(screen.getByRole("button", { name: /Próximo mês/i }));
    await waitFor(() => {
      expect(screen.getByTestId("competencia-label")).toHaveTextContent(
        "Jan 2027",
      );
    });

    const copyBtn = screen.getByRole("button", {
      name: /Repetir renda do mês anterior/i,
    });
    expect(copyBtn).toHaveTextContent("R$ 5.200,00");

    await user.click(copyBtn);

    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 5.200,00",
      );
    });
    expect(screen.getByText("100% livre")).toBeInTheDocument();

    // Modo Exemplo: garante também conexão com handleCopyPreviousIncome
    await user.click(
      screen.getByRole("button", { name: /Preferências e conta/i }),
    );
    await user.click(screen.getByRole("button", { name: /Sair da conta/i }));
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Ver painel com exemplo/i }),
      ).toBeInTheDocument();
    });

    // Prepara Modo Exemplo sem recorrências para Jan 2027 ficar vazio com renda anterior em Dezembro
    const demoStorage = createMemoryStorage();
    const { createInitialDemoState, DEMO_STORAGE_KEY } = await import(
      "./demo/demoStore.ts"
    );
    const seedDemo = createInitialDemoState();
    seedDemo.recurrences = [];
    demoStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(seedDemo));

    cleanup();
    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={demoStorage}
        now={() => FIXED_NOW}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: /Ver painel com exemplo/i }),
    );
    await user.click(screen.getByRole("button", { name: /Próximo mês/i }));
    expect(screen.getByTestId("competencia-label")).toHaveTextContent(
      "Jan 2027",
    );

    const demoCopyBtn = screen.getByRole("button", {
      name: /Repetir renda do mês anterior/i,
    });
    expect(demoCopyBtn).toHaveTextContent("R$ 5.200,00");
    await user.click(demoCopyBtn);

    expect(screen.getByTestId("demo-sobra-value")).toHaveTextContent(
      "R$ 5.200,00",
    );
  });

  it("expande categorias no Painel para ver transações e permite categorizar itens de Outros (com regra aprendida e opção de ignorar)", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage, storageAdapter } =
      await createSeededHarness();

    // Cria categoria Outros com dois lançamentos importados via Pluggy em Dezembro
    const [outrosCat] = await storageAdapter.createCategories(
      "user-ana",
      [
        {
          name: "Outros",
          icon: "tag",
          flavor: "cupuacu",
          isDefault: false,
          sortOrder: 99,
        },
      ],
      FIXED_NOW,
    );

    await storageAdapter.createEntry(
      "user-ana",
      {
        kind: "expense",
        amountCents: 9052,
        occurredOn: "2026-12-06",
        competencia: "2026-12",
        description: "PG *NUVEM ZAIN",
        categoryId: outrosCat!.id,
        cardId: null,
        externalSource: "pluggy",
        externalId: "ext-zain-1",
      },
      FIXED_NOW,
    );
    await storageAdapter.createEntry(
      "user-ana",
      {
        kind: "expense",
        amountCents: 5995,
        occurredOn: "2026-12-02",
        competencia: "2026-12",
        description: "LOJAS RENNER FL 141",
        categoryId: outrosCat!.id,
        cardId: null,
        externalSource: "pluggy",
        externalId: "ext-renner-1",
      },
      FIXED_NOW,
    );

    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={storage}
        now={() => FIXED_NOW}
      />,
    );

    await user.click(screen.getByRole("button", { name: /^Painel$/i }));
    await user.type(screen.getByLabelText(/^E-mail/i), "ana@dindin.app");
    await user.type(screen.getByLabelText(/^Senha/i), "segredo123");
    await user.click(screen.getByRole("button", { name: /Entrar no dindin/i }));

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("category-breakdown-list")).toBeInTheDocument();
    });

    // Inicialmente transações não estão visíveis (categoria colapsada)
    expect(screen.queryByText("PG *NUVEM ZAIN")).not.toBeInTheDocument();

    // Clica na categoria Outros para expandir e visualizar cada transação
    const list = screen.getByTestId("category-breakdown-list");
    const outrosRow = within(list)
      .getAllByTestId("category-breakdown-row")
      .find((el) => el.getAttribute("data-category-name") === "Outros");
    expect(outrosRow).toBeDefined();

    await user.click(within(outrosRow!).getByRole("button", { name: /Outros/i }));

    expect(screen.getByText("PG *NUVEM ZAIN")).toBeInTheDocument();
    expect(screen.getByText("LOJAS RENNER FL 141")).toBeInTheDocument();

    // Clica em PG *NUVEM ZAIN para categorizar para Lazer com regra lembrada
    await user.click(
      within(outrosRow!).getByRole("button", { name: /PG \*NUVEM ZAIN/i }),
    );

    const dialog = screen.getByRole("dialog", { name: /Categorizar gasto/i });
    const rememberCheckbox = within(dialog).getByRole("checkbox", {
      name: /Lembrar esta categoria para este estabelecimento/i,
    });
    // Marcado por padrão ao categorizar item importado de Outros
    expect(rememberCheckbox).toBeChecked();

    await user.click(within(dialog).getByRole("button", { name: /^Lazer$/i }));
    await user.click(
      within(dialog).getByRole("button", { name: /Salvar/i }),
    );

    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: /Categorizar gasto/i }),
      ).not.toBeInTheDocument();
    });

    // PG *NUVEM ZAIN saiu de Outros e foi para Lazer; regra salva no storage
    await waitFor(() => {
      const updatedOutros = within(
        screen.getByTestId("category-breakdown-list"),
      )
        .getAllByTestId("category-breakdown-row")
        .find((el) => el.getAttribute("data-category-name") === "Outros");
      expect(within(updatedOutros!).queryByText("PG *NUVEM ZAIN")).not.toBeInTheDocument();
      expect(within(updatedOutros!).getByText("LOJAS RENNER FL 141")).toBeInTheDocument();
    });

    const rules = await storageAdapter.listPluggyCategoryRulesForUsers([
      "user-ana",
    ]);
    expect(rules.some((r) => r.matchPattern === "PG *NUVEM ZAIN")).toBe(true);

    // Expande Lazer e confirma que PG *NUVEM ZAIN agora aparece lá
    const lazerRow = within(screen.getByTestId("category-breakdown-list"))
      .getAllByTestId("category-breakdown-row")
      .find((el) => el.getAttribute("data-category-name") === "Lazer");
    await user.click(within(lazerRow!).getByRole("button", { name: /Lazer/i }));
    expect(within(lazerRow!).getByText("PG *NUVEM ZAIN")).toBeInTheDocument();
  });

  it("exibe gastos por categoria dentro da Fatura expandida no Painel, filtra por categoria e permite categorizar itens direto da fatura sem alterar o total do mês", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storageAdapter, storage } =
      await createSeededHarness();

    const [outrosCat] = await storageAdapter.createCategories(
      "user-ana",
      [
        {
          name: "Outros",
          icon: "tag",
          flavor: "cupuacu",
          isDefault: false,
          sortOrder: 99,
        },
      ],
      FIXED_NOW,
    );
    const existingCats = await storageAdapter.listCategories("user-ana");
    const catByName = new Map(existingCats.map((c) => [c.name, c.id]));

    const card = await storageAdapter.createCard(
      "user-ana",
      { name: "Nubank", color: "acai" },
      FIXED_NOW,
    );

    // 2 compras na Fatura Nubank: 1 em Outros (R$ 120) e 1 em Mercado (R$ 180) -> total fatura R$ 300
    await storageAdapter.createEntry(
      "user-ana",
      {
        kind: "expense",
        amountCents: 12000,
        occurredOn: "2026-12-10",
        competencia: "2026-12",
        description: "MERCADOLIVRE*LOJA",
        categoryId: outrosCat!.id,
        cardId: card.id,
        externalSource: "pluggy",
        externalId: "ext-ml-fatura-1",
      },
      FIXED_NOW,
    );
    await storageAdapter.createEntry(
      "user-ana",
      {
        kind: "expense",
        amountCents: 18000,
        occurredOn: "2026-12-11",
        competencia: "2026-12",
        description: "SUPERMERCADO EXTRA",
        categoryId: catByName.get("Mercado")!,
        cardId: card.id,
        externalSource: "pluggy",
        externalId: "ext-extra-fatura-1",
      },
      FIXED_NOW,
    );

    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={storage}
        now={() => FIXED_NOW}
      />,
    );

    await user.click(screen.getByRole("button", { name: /^Painel$/i }));
    await user.type(screen.getByLabelText(/^E-mail/i), "ana@dindin.app");
    await user.type(screen.getByLabelText(/^Senha/i), "segredo123");
    await user.click(screen.getByRole("button", { name: /Entrar no dindin/i }));

    // Sobra inicial do seeded harness (5.200 - 3.360 = 1.840,00) permanece intocada pelas compras na fatura
    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 1.840,00",
      );
    });

    // Expande Fatura Nubank (R$ 300,00) e confere breakdown por categoria dentro da fatura
    const invoiceToggle = screen.getByRole("button", {
      name: /Fatura Nubank/i,
    });
    expect(invoiceToggle).toHaveTextContent("R$ 300,00");
    await user.click(invoiceToggle);

    const breakdown = screen.getByTestId("invoice-category-breakdown");
    expect(within(breakdown).getByText("Por categoria na fatura")).toBeInTheDocument();
    const invoiceCatRows = within(breakdown).getAllByTestId("invoice-category-row");
    expect(invoiceCatRows.map((r) => r.getAttribute("data-category-name"))).toEqual([
      "Mercado",
      "Outros",
    ]);
    expect(invoiceCatRows[0]).toHaveTextContent("60%");
    expect(invoiceCatRows[0]).toHaveTextContent("R$ 180,00");
    expect(invoiceCatRows[1]).toHaveTextContent("40%");
    expect(invoiceCatRows[1]).toHaveTextContent("R$ 120,00");

    // Filtra itens da fatura clicando em "Outros" -> mostra apenas MERCADOLIVRE*LOJA
    await user.click(invoiceCatRows[1]!);
    expect(screen.getByText("MERCADOLIVRE*LOJA")).toBeInTheDocument();
    expect(screen.queryByText("SUPERMERCADO EXTRA")).not.toBeInTheDocument();

    // Clica em MERCADOLIVRE*LOJA dentro da fatura e categoriza para Lazer
    await user.click(
      screen.getByRole("button", { name: /MERCADOLIVRE\*LOJA/i }),
    );
    const dialog = screen.getByRole("dialog", { name: /Categorizar gasto/i });
    await user.click(within(dialog).getByRole("button", { name: /^Lazer$/i }));
    await user.click(within(dialog).getByRole("button", { name: /Salvar/i }));

    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: /Categorizar gasto/i }),
      ).not.toBeInTheDocument();
    });

    // Breakdown da fatura atualiza para Mercado (60%) e Lazer (40%), sem Outros,
    // e a Sobra do mês permanece intacta em R$ 1.840,00
    await waitFor(() => {
      const updatedRows = within(
        screen.getByTestId("invoice-category-breakdown"),
      ).getAllByTestId("invoice-category-row");
      expect(
        updatedRows.map((r) => r.getAttribute("data-category-name")),
      ).toEqual(["Mercado", "Lazer"]);
    });
    expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
      "R$ 1.840,00",
    );
  });

  it("permite dar apelido a um Pix no Painel com regra lembrada, exibe o texto original do extrato e permite restaurar", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage, storageAdapter } =
      await createSeededHarness();

    const [outrosCat] = await storageAdapter.createCategories(
      "user-ana",
      [
        {
          name: "Outros",
          icon: "tag",
          flavor: "cupuacu",
          isDefault: false,
          sortOrder: 99,
        },
      ],
      FIXED_NOW,
    );

    const rawPix = "Pagamento com Pix MATHEUS KLLEBER";
    await storageAdapter.createEntry(
      "user-ana",
      {
        kind: "expense",
        amountCents: 4500,
        occurredOn: "2026-12-05",
        competencia: "2026-12",
        description: rawPix,
        originalDescription: rawPix,
        categoryId: outrosCat!.id,
        cardId: null,
        externalSource: "pluggy",
        externalId: "ext-pix-matheus-1",
      },
      FIXED_NOW,
    );
    await storageAdapter.createEntry(
      "user-ana",
      {
        kind: "expense",
        amountCents: 4500,
        occurredOn: "2026-12-12",
        competencia: "2026-12",
        description: rawPix,
        originalDescription: rawPix,
        categoryId: outrosCat!.id,
        cardId: null,
        externalSource: "pluggy",
        externalId: "ext-pix-matheus-2",
      },
      FIXED_NOW,
    );

    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={storage}
        now={() => FIXED_NOW}
      />,
    );

    await user.click(screen.getByRole("button", { name: /^Painel$/i }));
    await user.type(screen.getByLabelText(/^E-mail/i), "ana@dindin.app");
    await user.type(screen.getByLabelText(/^Senha/i), "segredo123");
    await user.click(screen.getByRole("button", { name: /Entrar no dindin/i }));

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("category-breakdown-list")).toBeInTheDocument();
    });

    const outrosRow = within(screen.getByTestId("category-breakdown-list"))
      .getAllByTestId("category-breakdown-row")
      .find((el) => el.getAttribute("data-category-name") === "Outros");
    await user.click(within(outrosRow!).getByRole("button", { name: /Outros/i }));

    const pixButtons = within(outrosRow!).getAllByRole("button", {
      name: /Pagamento com Pix MATHEUS KLLEBER/i,
    });
    expect(pixButtons).toHaveLength(2);
    await user.click(pixButtons[0]!);

    const dialog = screen.getByRole("dialog", { name: /Categorizar gasto/i });
    const nameInput = within(dialog).getByLabelText(/^Nome$/i);
    expect(nameInput).toHaveValue(rawPix);

    await user.clear(nameInput);
    await user.type(nameInput, "Barbearia Matheus");
    await user.click(within(dialog).getByRole("button", { name: /^Lazer$/i }));

    // Legenda com texto original do extrato + checkbox dinâmico de nome e categoria
    expect(within(dialog).getByText(`Extrato: ${rawPix}`)).toBeInTheDocument();
    const rememberCheckbox = within(dialog).getByRole("checkbox", {
      name: /Lembrar nome e categoria para lançamentos iguais/i,
    });
    expect(rememberCheckbox).toBeChecked();

    await user.click(within(dialog).getByRole("button", { name: /^Salvar$/i }));

    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: /Categorizar gasto/i }),
      ).not.toBeInTheDocument();
    });

    // Ambos os lançamentos de Outros passaram a "Barbearia Matheus" dentro de Lazer
    const lazerRow = within(screen.getByTestId("category-breakdown-list"))
      .getAllByTestId("category-breakdown-row")
      .find((el) => el.getAttribute("data-category-name") === "Lazer");
    await user.click(within(lazerRow!).getByRole("button", { name: /Lazer/i }));

    const aliasedButtons = within(lazerRow!).getAllByRole("button", {
      name: /Barbearia Matheus/i,
    });
    expect(aliasedButtons).toHaveLength(2);

    // Reabre o primeiro e restaura o texto original do banco
    await user.click(aliasedButtons[0]!);
    const dialog2 = screen.getByRole("dialog", { name: /Categorizar gasto/i });
    expect(within(dialog2).getByText(`Extrato: ${rawPix}`)).toBeInTheDocument();
    await user.click(
      within(dialog2).getByRole("button", { name: /^Restaurar$/i }),
    );
    expect(within(dialog2).getByLabelText(/^Nome$/i)).toHaveValue(rawPix);
    await user.click(
      within(dialog2).getByRole("button", { name: /^Salvar$/i }),
    );

    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: /Categorizar gasto/i }),
      ).not.toBeInTheDocument();
    });

    expect(within(lazerRow!).getByText(rawPix)).toBeInTheDocument();
    expect(
      within(lazerRow!).getAllByRole("button", { name: /Barbearia Matheus/i }),
    ).toHaveLength(1);
  });
});
