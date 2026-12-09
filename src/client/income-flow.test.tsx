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

  // Dezembro 2026: R$ 4.600,00 salário + R$ 600,00 extra = R$ 5.200,00 renda; R$ 3.360,00 gastos (8 lançamentos)
  storageAdapter.seedEntries([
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
      occurredOn: "2026-12-12",
      competencia: "2026-12",
      description: "Extra",
      categoryId: null,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: "dec-aluguel",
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
      id: "dec-transporte",
      userId: "user-ana",
      kind: "expense",
      amountCents: 42000,
      occurredOn: "2026-12-09",
      competencia: "2026-12",
      description: "Uber e combustível",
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
      occurredOn: "2026-12-13",
      competencia: "2026-12",
      description: "Cinema e jantar",
      categoryId: catByFlavor.get("acai")!,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: "dec-assinaturas",
      userId: "user-ana",
      kind: "expense",
      amountCents: 25000,
      occurredOn: "2026-12-15",
      competencia: "2026-12",
      description: "Streaming",
      categoryId: catByFlavor.get("cupuacu")!,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: ts,
      updatedAt: ts,
    },
  ]);

  return { apiClient, authClient, storage, catByFlavor };
}

afterEach(() => {
  cleanup();
  document.documentElement.dataset.theme = "light";
});

describe("Seam 2 · Renda Mensal, Fechamento e Gestão de Lançamentos (UC-03, UC-08)", () => {
  it("navega pelo poço Você ganha e pela aba Renda, adiciona e edita múltiplas fontes rejeitando valor <= 0 e recalcula Painel e Fechamento", async () => {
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
        "R$ 1.840,00",
      );
    });

    // Abre tela 04 pelo poço "Você ganha" no Painel
    await user.click(screen.getByRole("button", { name: /Você ganha/i }));

    await waitFor(() => {
      expect(screen.getByTestId("income-total-value")).toHaveTextContent(
        "R$ 5.200,00",
      );
    });
    expect(screen.getByTestId("closing-daily-average")).toHaveTextContent(
      "R$ 186,67", // 336000 / 18
    );
    expect(screen.getByTestId("closing-committed-percent")).toHaveTextContent(
      "65%",
    );
    expect(screen.getByTestId("closing-projected-sobra")).toHaveTextContent(
      "R$ 1.840,00",
    );

    // Volta para o Painel pelo Dock e reabre pela aba Renda do Dock
    await user.click(screen.getByRole("button", { name: "Painel" }));
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: "Renda" }));
    await waitFor(() => {
      expect(screen.getByTestId("income-total-value")).toHaveTextContent(
        "R$ 5.200,00",
      );
    });

    // Tenta adicionar nova fonte com valor <= 0 -> rejeitado com mensagem clara
    await user.click(screen.getByRole("button", { name: /\+ Fonte/i }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText(/Descrição/i), "Freelance");
    await user.type(within(dialog).getByLabelText(/Valor/i), "0");
    await user.click(within(dialog).getByRole("button", { name: /Salvar/i }));

    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      /maior que zero/i,
    );

    // Informa valor positivo (R$ 800,00) -> total vai para R$ 6.000,00 e sobra para R$ 2.640,00
    const amountInput = within(dialog).getByLabelText(/Valor/i);
    await user.clear(amountInput);
    await user.type(amountInput, "800,00");
    await user.click(within(dialog).getByRole("button", { name: /Salvar/i }));

    await waitFor(() => {
      expect(screen.getByTestId("income-total-value")).toHaveTextContent(
        "R$ 6.000,00",
      );
    });
    expect(screen.getByTestId("closing-committed-percent")).toHaveTextContent(
      "56%", // 3360 / 6000
    );
    expect(screen.getByTestId("closing-projected-sobra")).toHaveTextContent(
      "R$ 2.640,00",
    );

    // Edita a fonte Salário (R$ 4.600,00 -> R$ 5.000,00) clicando na lista de fontes
    const incomeSourcesList = screen.getByTestId("income-sources-list");
    await user.click(
      within(incomeSourcesList).getByRole("button", { name: /Salário/i }),
    );
    const editDialog = screen.getByRole("dialog");
    const editAmountInput = within(editDialog).getByLabelText(/Valor/i);
    await user.clear(editAmountInput);
    await user.type(editAmountInput, "5000");
    await user.click(within(editDialog).getByRole("button", { name: /Salvar/i }));

    await waitFor(() => {
      expect(screen.getByTestId("income-total-value")).toHaveTextContent(
        "R$ 6.400,00",
      );
    });
    expect(screen.getByTestId("closing-projected-sobra")).toHaveTextContent(
      "R$ 3.040,00",
    );

    // Confirma recálculo refletido no Painel
    await user.click(screen.getByRole("button", { name: "Painel" }));
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 3.040,00",
      );
    });
  });

  it("navega para mês vazio após mês com renda e aciona Repetir renda do mês anterior em 1 toque", async () => {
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
      expect(screen.getByTestId("panel-sobra-value")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Renda" }));
    await waitFor(() => {
      expect(screen.getByTestId("income-total-value")).toHaveTextContent(
        "R$ 5.200,00",
      );
    });

    // Avança para Jan 2027 (mês vazio cujo anterior é Dez 2026 com R$ 5.200,00)
    await user.click(screen.getByRole("button", { name: "Próximo mês" }));

    await waitFor(() => {
      expect(screen.getByTestId("competencia-label")).toHaveTextContent(
        "Jan 2027",
      );
      expect(screen.getByTestId("income-total-value")).toHaveTextContent(
        "R$ 0,00",
      );
    });
    expect(screen.getByTestId("closing-daily-average")).toHaveTextContent(
      "R$ 0,00",
    );

    const repeatBtn = screen.getByRole("button", {
      name: /Repetir renda do mês anterior/i,
    });
    await user.click(repeatBtn);

    await waitFor(() => {
      expect(screen.getByTestId("income-total-value")).toHaveTextContent(
        "R$ 5.200,00",
      );
    });
    expect(screen.getByTestId("closing-projected-sobra")).toHaveTextContent(
      "R$ 5.200,00",
    );
    const sourcesList = screen.getByTestId("income-sources-list");
    expect(within(sourcesList).getByText("Salário")).toBeInTheDocument();
    expect(within(sourcesList).getByText("Extra")).toBeInTheDocument();
  });

  it("abre Ver todos em Últimos lançamentos, edita valor/categoria/descrição/data e exclui lançamento no modo autenticado e no Modo Exemplo", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage } = await createSeededHarness();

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
      expect(screen.getByTestId("panel-sobra-value")).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: "Renda" }));

    await waitFor(() => {
      expect(screen.getByTestId("recent-entries-list")).toBeInTheDocument();
    });

    // Inicialmente exibe 5 lançamentos mais recentes; 7 no total -> botão "Ver todos" visível
    const recentList = screen.getByTestId("recent-entries-list");
    expect(within(recentList).getAllByRole("button")).toHaveLength(5);

    await user.click(screen.getByRole("button", { name: "Ver todos" }));
    expect(
      within(screen.getByTestId("recent-entries-list")).getAllByRole("button"),
    ).toHaveLength(7);

    // Edita "Supermercado" (R$ 780,00) -> R$ 500,00, categoria Lazer, descrição "Mercado semanal", data 2026-12-17
    await user.click(
      within(screen.getByTestId("recent-entries-list")).getByRole("button", {
        name: /Supermercado/i,
      }),
    );
    const editDialog = screen.getByRole("dialog");

    const amountInput = within(editDialog).getByLabelText(/Valor/i);
    await user.clear(amountInput);
    await user.type(amountInput, "500,00");

    const descInput = within(editDialog).getByLabelText(/Descrição/i);
    await user.clear(descInput);
    await user.type(descInput, "Mercado semanal");

    const categorySelect = within(editDialog).getByLabelText(/Categoria/i);
    await user.selectOptions(
      categorySelect,
      within(categorySelect).getByRole("option", { name: "Lazer" }),
    );

    const dateInput = within(editDialog).getByLabelText(/Data/i);
    await user.clear(dateInput);
    await user.type(dateInput, "2026-12-17");

    await user.click(within(editDialog).getByRole("button", { name: /Salvar/i }));

    // Sobra vai de R$ 1.840,00 para R$ 2.120,00 (+280,00)
    await waitFor(() => {
      expect(screen.getByTestId("closing-projected-sobra")).toHaveTextContent(
        "R$ 2.120,00",
      );
    });
    expect(
      within(screen.getByTestId("recent-entries-list")).getByText(
        "Mercado semanal",
      ),
    ).toBeInTheDocument();

    // Exclui "Streaming" (R$ 250,00) -> Sobra vai para R$ 2.370,00 e lista passa a ter 6 itens
    await user.click(
      within(screen.getByTestId("recent-entries-list")).getByRole("button", {
        name: /Streaming/i,
      }),
    );
    const deleteDialog = screen.getByRole("dialog");
    await user.click(
      within(deleteDialog).getByRole("button", { name: /Excluir lançamento/i }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("closing-projected-sobra")).toHaveTextContent(
        "R$ 2.370,00",
      );
    });
    expect(
      within(screen.getByTestId("recent-entries-list")).getAllByRole("button"),
    ).toHaveLength(6);

    unmount();
    await authClient.signOut();

    // Agora valida o mesmo fluxo no Modo Exemplo sem depender de autenticação
    const demoStorage = createMemoryStorage();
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
    await user.click(screen.getByRole("button", { name: "Renda" }));

    await waitFor(() => {
      expect(screen.getByTestId("income-total-value")).toHaveTextContent(
        "R$ 5.200,00",
      );
    });

    await user.click(screen.getByRole("button", { name: "Ver todos" }));
    expect(
      within(screen.getByTestId("recent-entries-list")).getAllByRole("button"),
    ).toHaveLength(13);

    // Exclui "Passeio domingo" (R$ 120,00) no Modo Exemplo -> Sobra vai de R$ 1.840,00 para R$ 1.960,00
    await user.click(
      within(screen.getByTestId("recent-entries-list")).getByRole("button", {
        name: /Passeio domingo/i,
      }),
    );
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /Excluir lançamento/i,
      }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("closing-projected-sobra")).toHaveTextContent(
        "R$ 1.960,00",
      );
    });
  });
});
