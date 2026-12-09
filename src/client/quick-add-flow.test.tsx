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

  // R$ 5.200 entrada, R$ 3.360 gasto, R$ 1.840 sobra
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
      id: "dec-lazer",
      userId: "user-ana",
      kind: "expense",
      amountCents: 103000,
      occurredOn: "2026-12-10",
      competencia: "2026-12",
      description: "Viagem",
      categoryId: catByFlavor.get("acai")!,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: ts,
      updatedAt: ts,
    },
  ]);

  return { storageAdapter, apiClient, authClient, storage };
}

async function loginAna(
  user: ReturnType<typeof userEvent.setup>,
  harness: Awaited<ReturnType<typeof createSeededHarness>>,
) {
  render(
    <App
      apiClient={harness.apiClient}
      authClient={harness.authClient}
      storage={harness.storage}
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
      /R\$\s*1\.840,00/,
    );
  });
}

describe("Seam 2 · Lançamento Rápido de Gasto e Ganho (UC-04, UC-05)", () => {
  afterEach(() => {
    cleanup();
    document.documentElement.dataset.theme = "light";
  });

  it("abre pelo botão +, recalcula Sobra após lançar ao vivo, salva gasto sem descrição e atualiza o Painel autenticado", async () => {
    const user = userEvent.setup();
    const harness = await createSeededHarness();
    await loginAna(user, harness);

    await user.click(screen.getByRole("button", { name: "Novo lançamento" }));

    expect(
      screen.getByRole("button", { name: "Voltar ao painel" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("quick-add-preview")).toHaveTextContent(
      /Sobra após lançar:\s*R\$\s*1\.840,00/,
    );
    expect(screen.getByTestId("quick-add-preview")).toHaveAttribute(
      "data-negative",
      "false",
    );

    const saveBtn = screen.getByRole("button", { name: /Salvar gasto/i });
    expect(saveBtn).toBeDisabled();

    // Digita R$ 48,50 no teclado numérico tátil
    const keypad = screen.getByRole("group", { name: "Teclado numérico" });
    await user.click(within(keypad).getByRole("button", { name: "4" }));
    await user.click(within(keypad).getByRole("button", { name: "8" }));
    await user.click(within(keypad).getByRole("button", { name: "5" }));
    await user.click(within(keypad).getByRole("button", { name: "0" }));

    expect(screen.getByTestId("quick-add-amount")).toHaveTextContent(
      /R\$\s*48,50/,
    );
    expect(screen.getByTestId("quick-add-preview")).toHaveTextContent(
      /Sobra após lançar:\s*R\$\s*1\.791,50/,
    );

    // Continua desabilitado sem categoria selecionada
    expect(saveBtn).toBeDisabled();

    // Seleciona Mercado
    await user.click(screen.getByRole("button", { name: /Mercado/i }));
    expect(saveBtn).toBeEnabled();

    // Salva sem descrição -> grava com nome da categoria ("Mercado")
    await user.click(saveBtn);

    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        /R\$\s*1\.791,50/,
      );
    });

    expect(screen.getByText(/R\$\s*3\.408,50/)).toBeInTheDocument();
    expect(screen.getByText("4 itens")).toBeInTheDocument();

    const rows = screen.getAllByTestId("category-breakdown-row");
    expect(rows[0]).toHaveAttribute("data-category-name", "Moradia");
    const mercadoRow = rows.find(
      (row) => row.getAttribute("data-category-name") === "Mercado",
    )!;
    expect(mercadoRow).toHaveTextContent(/R\$\s*828,50/);

    expect(screen.getByTestId("tubo-de-sobra")).toHaveAttribute(
      "aria-label",
      expect.stringContaining("Mercado"),
    );

    const savedEntry = Array.from(harness.storageAdapter.entries.values()).find(
      (e) => e.amountCents === 4850,
    );
    expect(savedEntry?.description).toBe("Mercado");
  });

  it("mostra alerta Goiaba quando Sobra prevista fica negativa sem bloquear o salvamento", async () => {
    const user = userEvent.setup();
    const harness = await createSeededHarness();
    await loginAna(user, harness);

    await user.click(screen.getByRole("button", { name: "Novo lançamento" }));

    const keypad = screen.getByRole("group", { name: "Teclado numérico" });
    // Digita R$ 2.000,00 (2 0 0 0 0 0) -> Sobra prevista: 1840 - 2000 = -R$ 160,00
    await user.click(within(keypad).getByRole("button", { name: "2" }));
    await user.click(within(keypad).getByRole("button", { name: "0" }));
    await user.click(within(keypad).getByRole("button", { name: "00" }));
    await user.click(within(keypad).getByRole("button", { name: "00" }));

    const preview = screen.getByTestId("quick-add-preview");
    expect(preview).toHaveAttribute("data-negative", "true");
    expect(preview).toHaveTextContent(
      /Sobra após lançar:\s*-R\$\s*160,00/,
    );

    await user.click(screen.getByRole("button", { name: /Moradia/i }));
    const saveBtn = screen.getByRole("button", { name: /Salvar gasto/i });
    expect(saveBtn).toBeEnabled();

    await user.click(saveBtn);

    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        /-R\$\s*160,00/,
      );
    });
  });

  it("alterna Gasto -> Ganho ocultando categorias, soma na prévia ao vivo e atualiza o Painel ao salvar", async () => {
    const user = userEvent.setup();
    const harness = await createSeededHarness();
    await loginAna(user, harness);

    await user.click(screen.getByRole("button", { name: "Novo lançamento" }));

    expect(screen.getByRole("button", { name: /Mercado/i })).toBeInTheDocument();

    // Alterna para Ganho
    await user.click(screen.getByRole("tab", { name: "Ganho" }));
    expect(
      screen.queryByRole("button", { name: /Mercado/i }),
    ).not.toBeInTheDocument();

    const saveGainBtn = screen.getByRole("button", { name: /Salvar ganho/i });
    expect(saveGainBtn).toBeDisabled();

    // Digita R$ 800,00 (8 + 00 + 00) -> Sobra prevista: 1840 + 800 = R$ 2.640,00
    const keypad = screen.getByRole("group", { name: "Teclado numérico" });
    await user.click(within(keypad).getByRole("button", { name: "8" }));
    await user.click(within(keypad).getByRole("button", { name: "00" }));
    await user.click(within(keypad).getByRole("button", { name: "00" }));

    expect(screen.getByTestId("quick-add-preview")).toHaveTextContent(
      /Sobra após lançar:\s*R\$\s*2\.640,00/,
    );
    expect(saveGainBtn).toBeEnabled();

    await user.type(screen.getByLabelText("Descrição"), "Freela design");
    await user.click(saveGainBtn);

    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        /R\$\s*2\.640,00/,
      );
    });
    expect(screen.getByText(/R\$\s*6\.000,00/)).toBeInTheDocument();
    expect(screen.getByText("2 entradas")).toBeInTheDocument();
  });

  it("funciona no Modo Exemplo com persistência em localStorage e atualização imediata do painel demo", async () => {
    const user = userEvent.setup();
    const harness = await createSeededHarness();

    render(
      <App
        apiClient={harness.apiClient}
        authClient={harness.authClient}
        storage={harness.storage}
        now={() => FIXED_NOW}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: /Ver painel com exemplo/i }),
    );
    expect(screen.getByTestId("demo-sobra-value")).toHaveTextContent(
      /R\$\s*1\.840,00/,
    );

    await user.click(screen.getByRole("button", { name: "Novo lançamento" }));

    const keypad = screen.getByRole("group", { name: "Teclado numérico" });
    await user.click(within(keypad).getByRole("button", { name: "1" }));
    await user.click(within(keypad).getByRole("button", { name: "00" }));
    await user.click(within(keypad).getByRole("button", { name: "00" }));

    expect(screen.getByTestId("quick-add-preview")).toHaveTextContent(
      /Sobra após lançar:\s*R\$\s*1\.740,00/,
    );

    await user.click(screen.getByRole("button", { name: /Transporte/i }));
    await user.click(screen.getByRole("button", { name: /Salvar gasto/i }));

    expect(screen.getByTestId("demo-sobra-value")).toHaveTextContent(
      /R\$\s*1\.740,00/,
    );

    const persistedRaw = harness.storage.getItem(DEMO_STORAGE_KEY);
    expect(persistedRaw).toContain("Transporte");
    expect(persistedRaw).toContain("10000");
  });
});
