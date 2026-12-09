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
import { MASCOT_FLAVORS, MASCOT_FLAVOR_IDS } from "../shared/index.ts";
import { InMemoryAuthClient } from "./adapters/auth.ts";
import { createAppRequestApiClient, type ApiClient } from "./adapters/http.ts";
import { App } from "./App.tsx";
import { DEMO_STORAGE_KEY } from "./demo/demoStore.ts";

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
    {
      id: "dec-sal",
      userId: "user-ana",
      kind: "income",
      amountCents: 520000,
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
  ]);

  return { authAdapter, storageAdapter, honoApp, apiClient, authClient, storage };
}

afterEach(() => {
  cleanup();
  document.documentElement.dataset.theme = "light";
});

describe("Seam 2 · Preferências de Aparência, 10 Sabores do Dindin Bot e Logout (UC-10, UC-01 A3)", () => {
  it("abre Preferências e conta pelo mini Dindin Bot, alterna Claro/Escuro com persistência na API e localStorage sem afetar os números do Painel", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage, storageAdapter } =
      await createSeededHarness();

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
        "R$ 3.650,00",
      );
    });

    await user.click(
      screen.getByRole("button", { name: /Preferências e conta/i }),
    );

    const dialog = screen.getByRole("dialog", {
      name: /Preferências e conta/i,
    });
    expect(within(dialog).getByText("Ana Silva")).toBeInTheDocument();
    expect(within(dialog).getByText("ana@dindin.app")).toBeInTheDocument();

    const lightBtn = within(dialog).getByRole("button", { name: /Claro/i });
    const darkBtn = within(dialog).getByRole("button", { name: /Escuro/i });
    expect(lightBtn).toHaveAttribute("aria-pressed", "true");
    expect(darkBtn).toHaveAttribute("aria-pressed", "false");

    await user.click(darkBtn);

    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(storage.getItem("dindin:theme")).toBe("dark");
    expect(darkBtn).toHaveAttribute("aria-pressed", "true");
    expect(lightBtn).toHaveAttribute("aria-pressed", "false");

    await waitFor(async () => {
      const savedProfile = await storageAdapter.getProfile("user-ana");
      expect(savedProfile?.theme).toBe("dark");
    });

    // Alterna de volta para Claro
    await user.click(lightBtn);
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(storage.getItem("dindin:theme")).toBe("light");
    await waitFor(async () => {
      const savedProfile = await storageAdapter.getProfile("user-ana");
      expect(savedProfile?.theme).toBe("light");
    });

    // Números financeiros permanecem intactos
    expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
      "R$ 3.650,00",
    );
    expect(screen.getByText("R$ 5.200,00")).toBeInTheDocument();
    expect(screen.getAllByText("R$ 1.550,00")).toHaveLength(2);
  });

  it("exibe todos os 10 Sabores oficiais, atualiza o Dindin Bot e HomeScreen na hora e persiste ao remontar", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage, storageAdapter } =
      await createSeededHarness();

    await authClient.signInWithEmail({
      email: "ana@dindin.app",
      password: "segredo123",
    });

    const { unmount } = render(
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
        "R$ 3.650,00",
      );
    });

    await user.click(
      screen.getByRole("button", { name: /Preferências e conta/i }),
    );

    const dialog = screen.getByRole("dialog", {
      name: /Preferências e conta/i,
    });

    // Todos os 10 sabores oficiais estão visíveis no seletor
    const flavorGroup = within(dialog).getByRole("group", {
      name: /Sabores do Dindin Bot/i,
    });
    const flavorButtons = within(flavorGroup).getAllByRole("button");
    expect(flavorButtons).toHaveLength(10);
    for (const flavorId of MASCOT_FLAVOR_IDS) {
      expect(
        within(flavorGroup).getByRole("button", {
          name: MASCOT_FLAVORS[flavorId].label,
        }),
      ).toBeInTheDocument();
    }

    // Escolhe tema escuro + sabor Açaí e depois Pedacinho do Céu
    await user.click(within(dialog).getByRole("button", { name: /Escuro/i }));
    await user.click(within(flavorGroup).getByRole("button", { name: "Açaí" }));

    expect(
      within(dialog).getByRole("img", { name: /Dindin Bot sabor Açaí/i }),
    ).toHaveAttribute("data-flavor", "acai");
    expect(storage.getItem("dindin:mascot-flavor")).toBe("acai");

    await user.click(
      within(flavorGroup).getByRole("button", { name: "Pedacinho do Céu" }),
    );

    expect(
      within(dialog).getByRole("img", {
        name: /Dindin Bot sabor Pedacinho do Céu/i,
      }),
    ).toHaveAttribute("data-flavor", "pedacinho_do_ceu");
    expect(storage.getItem("dindin:mascot-flavor")).toBe("pedacinho_do_ceu");
    expect(
      within(flavorGroup).getByRole("button", { name: "Pedacinho do Céu" }),
    ).toHaveAttribute("aria-pressed", "true");

    await waitFor(async () => {
      const saved = await storageAdapter.getProfile("user-ana");
      expect(saved?.theme).toBe("dark");
      expect(saved?.mascotFlavor).toBe("pedacinho_do_ceu");
    });

    // Fecha preferências e verifica mini Dindin Bot no cabeçalho do Painel
    await user.click(
      within(dialog).getByRole("button", { name: /Fechar preferências/i }),
    );
    expect(
      screen.getByRole("img", { name: /Dindin Bot sabor Pedacinho do Céu/i }),
    ).toHaveAttribute("data-theme", "dark");

    // Navega para Hoje via FloatingDock e verifica que a tela respeita tema e sabor
    await user.click(screen.getByRole("button", { name: "Hoje" }));
    expect(
      screen.getByRole("img", { name: /Dindin Bot sabor Pedacinho do Céu/i }),
    ).toHaveAttribute("data-theme", "dark");

    // Simula recarregamento remontando <App /> com mesmo storage e backend
    unmount();
    document.documentElement.dataset.theme = "light";

    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={storage}
        now={() => FIXED_NOW}
      />,
    );

    // Imediatamente antes mesmo da hidratação assíncrona, tema e sabor vêm do storage
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(
      screen.getByRole("img", { name: /Dindin Bot sabor Pedacinho do Céu/i }),
    ).toHaveAttribute("data-theme", "dark");

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 3.650,00",
      );
    });
    expect(
      screen.getByRole("img", { name: /Dindin Bot sabor Pedacinho do Céu/i }),
    ).toHaveAttribute("data-flavor", "pedacinho_do_ceu");
  });

  it("funciona no Modo Exemplo persistindo tema e sabor no storage sem chamar a API", async () => {
    const user = userEvent.setup();
    const storage = createMemoryStorage();
    let apiCalls = 0;
    const spyApiClient: ApiClient = {
      async getHealth() {
        apiCalls += 1;
        return {
          status: "ok",
          service: "dindin-api",
          timestamp: FIXED_NOW.toISOString(),
        };
      },
      async onboarding() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async getMe() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async getProfile() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async updateProfile() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async getMonthSummary() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async getToday() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async listCategories() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async createCategory() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async updateCategory() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async deleteCategory() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async listCards() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async createCard() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async updateCard() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async deleteCard() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async createEntry() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async updateEntry() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async deleteEntry() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async copyPreviousIncome() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async getHousehold() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async createHousehold() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async joinHousehold() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async leaveHousehold() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async listPluggyConnections() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async createPluggyConnection() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async updatePluggyConnection() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async deletePluggyConnection() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async updatePluggyAccount() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async syncPluggy() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async listPluggyRules() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
      async deletePluggyRule() {
        apiCalls += 1;
        throw new Error("Não esperado");
      },
    };

    const { unmount } = render(
      <App apiClient={spyApiClient} storage={storage} now={() => FIXED_NOW} />,
    );

    await user.click(
      screen.getByRole("button", { name: /Ver painel com exemplo/i }),
    );
    expect(screen.getByText("Modo exemplo")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /Preferências e conta/i }),
    );
    const dialog = screen.getByRole("dialog", {
      name: /Preferências e conta/i,
    });
    expect(within(dialog).getByText("Modo exemplo")).toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: /Sair da conta/i }),
    ).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: /Escuro/i }));
    await user.click(within(dialog).getByRole("button", { name: "Pistache" }));

    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(storage.getItem("dindin:theme")).toBe("dark");
    expect(storage.getItem("dindin:mascot-flavor")).toBe("pistache");

    const demoSaved = JSON.parse(
      storage.getItem(DEMO_STORAGE_KEY) ?? "{}",
    ) as {
      profile?: { theme?: string; mascotFlavor?: string };
    };
    expect(demoSaved.profile?.theme).toBe("dark");
    expect(demoSaved.profile?.mascotFlavor).toBe("pistache");

    await user.click(
      within(dialog).getByRole("button", { name: /Fechar preferências/i }),
    );
    expect(
      screen.getByRole("img", { name: /Dindin Bot sabor Pistache/i }),
    ).toHaveAttribute("data-theme", "dark");

    // Volta à HomeScreen e confirma que respeita tema e sabor
    await user.click(screen.getByRole("button", { name: "Voltar ao início" }));
    expect(
      screen.getByRole("img", { name: /Dindin Bot sabor Pistache/i }),
    ).toHaveAttribute("data-theme", "dark");

    // Remonta e reabre Modo Exemplo preservando escolha
    unmount();
    document.documentElement.dataset.theme = "light";
    render(
      <App apiClient={spyApiClient} storage={storage} now={() => FIXED_NOW} />,
    );
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(
      screen.getByRole("img", { name: /Dindin Bot sabor Pistache/i }),
    ).toHaveAttribute("data-theme", "dark");

    await user.click(
      screen.getByRole("button", { name: /Ver painel com exemplo/i }),
    );
    expect(
      screen.getByRole("img", { name: /Dindin Bot sabor Pistache/i }),
    ).toHaveAttribute("data-theme", "dark");
    expect(apiCalls).toBe(0);
  });

  it("executa Sair da conta, encerra sessão no authClient, limpa estado autenticado e redireciona para Página Inicial", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage } = await createSeededHarness();

    await authClient.signInWithEmail({
      email: "ana@dindin.app",
      password: "segredo123",
    });
    expect(await authClient.getSession()).not.toBeNull();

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
        "R$ 3.650,00",
      );
    });

    await user.click(
      screen.getByRole("button", { name: /Preferências e conta/i }),
    );
    await user.click(screen.getByRole("button", { name: /Sair da conta/i }));

    await waitFor(() => {
      expect(
        screen.getByRole("heading", {
          name: "Seu dinheiro, leve como um dindin.",
        }),
      ).toBeInTheDocument();
    });

    expect(await authClient.getSession()).toBeNull();
    expect(
      screen.queryByTestId("panel-sobra-value"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Começar meu mês/i }),
    ).toBeInTheDocument();

    // Tocar em Painel após logout leva à tela de Login (sem estado autenticado residual)
    await user.click(screen.getByRole("button", { name: /^Painel$/i }));
    expect(
      screen.getByRole("button", { name: /Entrar no dindin/i }),
    ).toBeInTheDocument();
  });

  it("exibe erro suave caso falhe ao salvar preferências na API sem alterar dados financeiros", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage } = await createSeededHarness();

    const failingUpdateClient: ApiClient = {
      ...apiClient,
      async updateProfile() {
        throw new Error("Sem conexão no momento.");
      },
    };

    await authClient.signInWithEmail({
      email: "ana@dindin.app",
      password: "segredo123",
    });

    render(
      <App
        apiClient={failingUpdateClient}
        authClient={authClient}
        storage={storage}
        now={() => FIXED_NOW}
      />,
    );

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 3.650,00",
      );
    });

    await user.click(
      screen.getByRole("button", { name: /Preferências e conta/i }),
    );
    await user.click(screen.getByRole("button", { name: "Ninho" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Sem conexão no momento.",
      );
    });

    // Dados financeiros seguem intactos
    expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
      "R$ 3.650,00",
    );
  });

  it("sincroniza tema escuro escolhido antes do cadastro no perfil recém-criado via updateProfile", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage, storageAdapter } =
      await createSeededHarness();

    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={storage}
        now={() => FIXED_NOW}
        allowSignUp
      />,
    );

    await user.click(
      screen.getByRole("button", { name: /Alternar para tema escuro/i }),
    );
    expect(document.documentElement.dataset.theme).toBe("dark");

    await user.click(
      screen.getByRole("button", { name: /Começar meu mês/i }),
    );
    await user.type(screen.getByLabelText(/Seu nome/i), "João Pedro");
    await user.type(screen.getByLabelText(/^E-mail/i), "joao@dindin.app");
    await user.type(screen.getByLabelText(/^Senha/i), "segredo123");
    await user.click(
      screen.getByRole("button", { name: /Criar minha conta/i }),
    );

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 0,00",
      );
    });
    expect(document.documentElement.dataset.theme).toBe("dark");

    const session = await authClient.getSession();
    expect(session).not.toBeNull();
    await waitFor(async () => {
      const savedProfile = await storageAdapter.getProfile(session!.user.id);
      expect(savedProfile?.theme).toBe("dark");
    });
  });
});
