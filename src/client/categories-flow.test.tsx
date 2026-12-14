// @vitest-environment jsdom
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CATEGORY_FLAVORS,
  CATEGORY_FLAVOR_IDS,
  type Category,
} from "../shared/index.ts";
import {
  InMemoryAuthAdapter,
  InMemoryStorageAdapter,
} from "../server/adapters/in-memory.ts";
import { createApp } from "../server/app.ts";
import { InMemoryAuthClient } from "./adapters/auth.ts";
import { createAppRequestApiClient } from "./adapters/http.ts";
import { App } from "./App.tsx";
import { goToPanel } from "./test-helpers.ts";
import { CategoryFormModal } from "./components/CategoriesManager.tsx";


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
  ]);

  return { apiClient, authClient, storage };
}

afterEach(() => {
  cleanup();
  document.documentElement.dataset.theme = "light";
});

describe("Seam 2 · Gestão de Categorias (UC-07)", () => {
  it("CategoryFormModal exibe os 8 sabores sem Limão, valida nome vazio/duplicado e retorna categoria via onSaved (+ Nova)", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    const onClose = vi.fn();

    const createdCategory: Category = {
      id: "cat-pet",
      userId: "user-ana",
      name: "Pet",
      icon: "paw-print",
      flavor: "chocolate",
      isDefault: false,
      sortOrder: 5,
      createdAt: "2026-12-06T12:00:00.000Z",
      updatedAt: "2026-12-06T12:00:00.000Z",
    };

    const onSubmit = vi.fn().mockResolvedValue(createdCategory);

    render(
      <CategoryFormModal
        open
        theme="light"
        mode="create"
        existingNames={["Moradia", "Mercado"]}
        onClose={onClose}
        onSubmit={onSubmit}
        onSaved={onSaved}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: /Nova categoria/i });

    // Confirma que os 8 sabores permitidos estão visíveis e Limão NUNCA aparece
    const flavorGroup = within(dialog).getByRole("radiogroup", {
      name: /Sabor/i,
    });
    for (const flavorId of CATEGORY_FLAVOR_IDS) {
      expect(
        within(flavorGroup).getByRole("radio", {
          name: CATEGORY_FLAVORS[flavorId].label,
        }),
      ).toBeInTheDocument();
    }
    expect(within(flavorGroup).queryByText(/Limão/i)).toBeNull();
    expect(within(flavorGroup).queryByRole("radio", { name: /Limão/i })).toBeNull();

    // Tenta salvar com nome vazio -> exibe erro claro
    await user.click(
      within(dialog).getByRole("button", { name: /Criar categoria/i }),
    );
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      /Informe o nome da categoria/i,
    );
    expect(onSubmit).not.toHaveBeenCalled();

    // Tenta salvar com nome duplicado (case-insensitive) -> exibe erro claro
    const nameInput = within(dialog).getByLabelText(/Nome da categoria/i);
    await user.type(nameInput, "  moradia ");
    await user.click(
      within(dialog).getByRole("button", { name: /Criar categoria/i }),
    );
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      /Já existe uma categoria com esse nome/i,
    );
    expect(onSubmit).not.toHaveBeenCalled();

    // Preenche nome válido, escolhe sabor Chocolate e ícone Pet
    await user.clear(nameInput);
    await user.type(nameInput, "Pet");
    await user.click(
      within(flavorGroup).getByRole("radio", { name: "Chocolate" }),
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Pet" }),
    );
    await user.click(
      within(dialog).getByRole("button", { name: /Criar categoria/i }),
    );

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        name: "Pet",
        icon: "paw-print",
        flavor: "chocolate",
      });
    });
    expect(onSaved).toHaveBeenCalledWith(createdCategory);
    expect(onClose).toHaveBeenCalled();
  });

  it("permite gerenciar categorias no modo autenticado: criar, editar e excluir movendo gastos para Outros (Cupuaçu) sem perder valores", async () => {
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
        "R$ 2.870,00",
      );
    });

    await user.click(screen.getByRole("button", { name: /^Gerenciar$/i }));
    const manager = await screen.findByRole("dialog", {
      name: /Gerenciar categorias/i,
    });

    // Cria nova categoria Pet
    await user.click(
      within(manager).getByRole("button", { name: /Nova categoria/i }),
    );
    const createDialog = screen.getByRole("dialog", {
      name: /Nova categoria/i,
    });
    expect(within(createDialog).queryByText(/Limão/i)).toBeNull();
    await user.type(
      within(createDialog).getByLabelText(/Nome da categoria/i),
      "Pet",
    );
    await user.click(
      within(createDialog).getByRole("radio", { name: "Pistache" }),
    );
    await user.click(within(createDialog).getByRole("button", { name: "Pet" }));
    await user.click(
      within(createDialog).getByRole("button", { name: /Criar categoria/i }),
    );

    await waitFor(() => {
      expect(within(manager).getByText("Pet")).toBeInTheDocument();
    });

    // Edita Moradia para Casa
    await user.click(
      within(manager).getByRole("button", { name: /Editar Moradia/i }),
    );
    const editDialog = screen.getByRole("dialog", {
      name: /Editar categoria/i,
    });
    const editName = within(editDialog).getByLabelText(/Nome da categoria/i);
    await user.clear(editName);
    await user.type(editName, "Casa");
    await user.click(
      within(editDialog).getByRole("button", { name: /Salvar alterações/i }),
    );

    await waitFor(() => {
      expect(within(manager).getByText("Casa")).toBeInTheDocument();
    });

    // Exclui Mercado (1 lançamento vinculado) movendo para Outros (Cupuaçu)
    await user.click(
      within(manager).getByRole("button", { name: /Excluir Mercado/i }),
    );
    const deleteDialog = screen.getByRole("dialog", {
      name: /Excluir Mercado/i,
    });
    expect(deleteDialog).toHaveTextContent(/1 item vinculado/i);

    await user.click(
      within(deleteDialog).getByRole("radio", { name: /Outros \(Cupuaçu\)/i }),
    );
    await user.click(
      within(deleteDialog).getByRole("button", { name: /Mover e excluir/i }),
    );

    await waitFor(() => {
      expect(within(manager).getByText("Outros")).toBeInTheDocument();
    });
    expect(within(manager).queryByText("Mercado")).toBeNull();

    // Fecha e verifica Painel preservando R$ 2.330,00 gastos e R$ 2.870,00 sobra
    await user.click(
      within(manager).getByRole("button", { name: /Fechar categorias/i }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 2.870,00",
      );
    });
    const breakdown = screen.getByTestId("category-breakdown-list");
    expect(within(breakdown).getByText("Casa")).toBeInTheDocument();
    expect(within(breakdown).getByText("Outros")).toBeInTheDocument();
    expect(screen.getByText("R$ 2.330,00")).toBeInTheDocument();
  });

  it("permite gerenciar categorias no Modo Exemplo, protege a última categoria e preserva totais no Painel", async () => {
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

    await user.click(
      screen.getByRole("button", { name: /Ver painel com exemplo/i }),
    );
    expect(screen.getByTestId("demo-sobra-value")).toHaveTextContent(
      "R$ 1.840,00",
    );

    await user.click(screen.getByRole("button", { name: /^Gerenciar$/i }));
    const manager = screen.getByRole("dialog", {
      name: /Gerenciar categorias/i,
    });

    // Exclui Lazer, Transporte, Assinaturas e Moradia movendo para Mercado até restar apenas 1 categoria
    for (const name of ["Lazer", "Transporte", "Assinaturas", "Moradia"]) {
      await user.click(
        within(manager).getByRole("button", {
          name: new RegExp(`Excluir ${name}`, "i"),
        }),
      );
      const delDialog = screen.getByRole("dialog", {
        name: new RegExp(`Excluir ${name}`, "i"),
      });
      await user.click(
        within(delDialog).getByRole("radio", { name: /^Mercado$/i }),
      );
      await user.click(
        within(delDialog).getByRole("button", { name: /Mover e excluir/i }),
      );
    }

    // Última categoria fica protegida
    expect(
      within(manager).getByText(
        /Você precisa manter pelo menos uma categoria ativa/i,
      ),
    ).toBeInTheDocument();
    expect(
      within(manager).getByRole("button", { name: /Excluir Mercado/i }),
    ).toBeDisabled();

    // Fecha e confirma que Sobra e gastos totais do Painel continuam idênticos
    await user.click(
      within(manager).getByRole("button", { name: /Fechar categorias/i }),
    );
    expect(screen.getByTestId("demo-sobra-value")).toHaveTextContent(
      "R$ 1.840,00",
    );
    expect(screen.getAllByText("R$ 3.360,00")).toHaveLength(2);
    const demoBreakdown = screen.getByTestId("category-breakdown-list");
    expect(within(demoBreakdown).getByText("Mercado")).toBeInTheDocument();
    expect(within(demoBreakdown).getByText("100%")).toBeInTheDocument();
  });

  it("permite criar categoria pelo atalho + Nova dentro de Lançar Gasto, volta com ela selecionada e salva gasto nela", async () => {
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
        "R$ 2.870,00",
      );
    });

    // Abre Lançar Gasto pelo botão +
    await user.click(screen.getByRole("button", { name: "Novo lançamento" }));
    expect(
      screen.getByRole("button", { name: "Voltar ao painel" }),
    ).toBeInTheDocument();

    // Digita R$ 70,00 no teclado numérico
    const keypad = screen.getByRole("group", { name: "Teclado numérico" });
    await user.click(within(keypad).getByRole("button", { name: "7" }));
    await user.click(within(keypad).getByRole("button", { name: "0" }));
    await user.click(within(keypad).getByRole("button", { name: "00" }));
    expect(screen.getByTestId("quick-add-amount")).toHaveTextContent(
      /R\$\s*70,00/,
    );

    // Clica no atalho + Nova (aria-label="Nova categoria") e cria "Pet"
    await user.click(screen.getByRole("button", { name: "Nova categoria" }));
    const createDialog = screen.getByRole("dialog", {
      name: /Nova categoria/i,
    });
    await user.type(
      within(createDialog).getByLabelText(/Nome da categoria/i),
      "Pet",
    );
    await user.click(
      within(createDialog).getByRole("radio", { name: "Chocolate" }),
    );
    await user.click(within(createDialog).getByRole("button", { name: "Pet" }));
    await user.click(
      within(createDialog).getByRole("button", { name: /Criar categoria/i }),
    );

    // Confirma que Pet volta imediatamente selecionada (aria-pressed="true") na tela de lançamento
    const petChip = await screen.findByRole("button", { name: /^Pet$/i });
    await waitFor(() => {
      expect(petChip).toHaveAttribute("aria-pressed", "true");
    });

    // Salva gasto na nova categoria Pet e confirma atualização no Painel
    const saveBtn = screen.getByRole("button", { name: /Salvar gasto/i });
    expect(saveBtn).toBeEnabled();
    await user.click(saveBtn);

    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 2.800,00",
      );
    });
    const breakdown = screen.getByTestId("category-breakdown-list");
    expect(within(breakdown).getByText("Pet")).toBeInTheDocument();
  });

  it("conta recorrências futuras no Modo Exemplo e lança ApiClientError REASSIGNMENT_REQUIRED em deleteDemoCategory", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient } = await createSeededHarness();
    const {
      createInitialDemoState,
      deleteDemoCategory,
      DEMO_STORAGE_KEY,
    } = await import("./demo/demoStore.ts");
    const { ApiClientError } = await import("./adapters/http.ts");

    const demoState = createInitialDemoState();
    const transporteId = demoState.categories.find(
      (c) => c.name === "Transporte",
    )!.id;
    demoState.entries = demoState.entries.filter(
      (e) => e.categoryId !== transporteId,
    );
    demoState.recurrences.push({
      id: "demo-rec-transp-future",
      userId: demoState.profile.userId,
      kind: "expense",
      amountCents: 20000,
      description: "Passe mensal",
      categoryId: transporteId,
      cardId: null,
      dayOfMonth: 5,
      startMonth: "2027-02",
      endMonth: null,
      createdAt: FIXED_NOW.toISOString(),
      updatedAt: FIXED_NOW.toISOString(),
    });

    // 1. deleteDemoCategory sem reatribuição deve lançar ApiClientError REASSIGNMENT_REQUIRED
    expect(() => deleteDemoCategory(null, demoState, transporteId)).toThrowError(
      ApiClientError,
    );
    try {
      deleteDemoCategory(null, demoState, transporteId);
    } catch (error) {
      expect(error).toBeInstanceOf(ApiClientError);
      expect((error as InstanceType<typeof ApiClientError>).code).toBe(
        "REASSIGNMENT_REQUIRED",
      );
      expect(
        (error as InstanceType<typeof ApiClientError>).linkedEntriesCount,
      ).toBe(1);
    }

    // 2. App no Modo Exemplo exibe a contagem de recorrência no CategoriesManager
    const demoStorage = createMemoryStorage();
    demoStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(demoState));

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
    await user.click(screen.getByRole("button", { name: /^Gerenciar$/i }));
    const manager = screen.getByRole("dialog", {
      name: /Gerenciar categorias/i,
    });
    const transpRow = within(manager)
      .getByText("Transporte")
      .closest("li") as HTMLElement;
    expect(transpRow).toHaveTextContent(/1 lançamento/i);
  });

  it("permite definir, estourar, mascarar no Modo Privacidade e remover teto mensal de categoria no fluxo autenticado", async () => {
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
        "R$ 2.870,00",
      );
    });

    // Sem teto inicialmente -> nenhum indicador de progresso de teto no Painel
    expect(screen.queryByTestId("category-limit-progress")).toBeNull();

    // Abre Gerenciar categorias e edita Mercado para definir teto R$ 1.000,00
    await user.click(screen.getByRole("button", { name: /^Gerenciar$/i }));
    const manager = await screen.findByRole("dialog", {
      name: /Gerenciar categorias/i,
    });

    await user.click(
      within(manager).getByRole("button", { name: /Editar Mercado/i }),
    );
    const editDialog = screen.getByRole("dialog", {
      name: /Editar categoria/i,
    });

    // Valida valor inválido (0 e texto não numérico) sem fechar o modal
    const limitInput = within(editDialog).getByLabelText(/Teto mensal/i);
    await user.type(limitInput, "0");
    await user.click(
      within(editDialog).getByRole("button", { name: /Salvar alterações/i }),
    );
    expect(within(editDialog).getByRole("alert")).toBeInTheDocument();
    expect(
      screen.getByRole("dialog", { name: /Editar categoria/i }),
    ).toBeInTheDocument();

    await user.clear(limitInput);
    await user.type(limitInput, "abc");
    await user.click(
      within(editDialog).getByRole("button", { name: /Salvar alterações/i }),
    );
    expect(within(editDialog).getByRole("alert")).toBeInTheDocument();
    expect(
      screen.getByRole("dialog", { name: /Editar categoria/i }),
    ).toBeInTheDocument();

    // Define teto válido de R$ 1.000,00 (Mercado já tem R$ 780,00 gastos -> 78%)
    await user.clear(limitInput);
    await user.type(limitInput, "1.000,00");
    await user.click(
      within(editDialog).getByRole("button", { name: /Salvar alterações/i }),
    );

    await waitFor(() => {
      const mercadoRow = within(manager)
        .getByText("Mercado")
        .closest("li") as HTMLElement;
      expect(mercadoRow).toHaveTextContent("Teto: R$ 1.000,00/mês");
    });

    // Fecha e confirma barra normal no Painel (de R$ 1.000,00 · 78%)
    await user.click(
      within(manager).getByRole("button", { name: /Fechar categorias/i }),
    );

    const progressNormal = await screen.findByTestId("category-limit-progress");
    expect(progressNormal).toHaveAttribute("data-exceeded", "false");
    expect(progressNormal).toHaveTextContent("de R$ 1.000,00");
    expect(progressNormal).toHaveTextContent("78%");

    // Moradia sem teto continua sem bloco de teto
    const moradiaRow = screen
      .getAllByTestId("category-breakdown-row")
      .find((el) => el.getAttribute("data-category-name") === "Moradia")!;
    expect(within(moradiaRow).queryByTestId("category-limit-progress")).toBeNull();

    // Edita Mercado reduzindo teto para R$ 500,00 (gasto R$ 780,00 -> excedido em R$ 280,00, 156%)
    await user.click(screen.getByRole("button", { name: /^Gerenciar$/i }));
    const manager2 = await screen.findByRole("dialog", {
      name: /Gerenciar categorias/i,
    });
    await user.click(
      within(manager2).getByRole("button", { name: /Editar Mercado/i }),
    );
    const editDialog2 = screen.getByRole("dialog", {
      name: /Editar categoria/i,
    });
    const limitInput2 = within(editDialog2).getByLabelText(/Teto mensal/i);
    await user.clear(limitInput2);
    await user.type(limitInput2, "500");
    await user.click(
      within(editDialog2).getByRole("button", { name: /Salvar alterações/i }),
    );
    await waitFor(() => {
      const mercadoRow = within(manager2)
        .getByText("Mercado")
        .closest("li") as HTMLElement;
      expect(mercadoRow).toHaveTextContent("Teto: R$ 500,00/mês");
    });
    await user.click(
      within(manager2).getByRole("button", { name: /Fechar categorias/i }),
    );

    await waitFor(() => {
      const progressExceeded = screen.getByTestId("category-limit-progress");
      expect(progressExceeded).toHaveAttribute("data-exceeded", "true");
      expect(progressExceeded).toHaveTextContent("Passou R$ 280,00");
      expect(progressExceeded).toHaveTextContent("Teto R$ 500,00");
    });

    // Ativa Modo Privacidade e confirma mascaramento no Painel e em Gerenciar categorias
    await user.click(screen.getByRole("button", { name: /Ocultar valores/i }));
    const progressHidden = screen.getByTestId("category-limit-progress");
    expect(progressHidden).toHaveTextContent("Passou R$ ••••");
    expect(progressHidden).toHaveTextContent("••%");
    expect(progressHidden).not.toHaveTextContent("280");
    expect(progressHidden).not.toHaveTextContent("500");
    expect(progressHidden).not.toHaveTextContent("156%");

    await user.click(screen.getByRole("button", { name: /^Gerenciar$/i }));
    const managerHidden = await screen.findByRole("dialog", {
      name: /Gerenciar categorias/i,
    });
    const mercadoHiddenRow = within(managerHidden)
      .getByText("Mercado")
      .closest("li") as HTMLElement;
    expect(mercadoHiddenRow).toHaveTextContent("Teto: R$ ••••/mês");
    expect(mercadoHiddenRow).not.toHaveTextContent("500");

    // Remove teto deixando campo vazio e salvando -> some de Gerenciar categorias e do Painel
    await user.click(
      within(managerHidden).getByRole("button", { name: /Editar Mercado/i }),
    );
    const editDialog3 = screen.getByRole("dialog", {
      name: /Editar categoria/i,
    });
    const limitInput3 = within(editDialog3).getByLabelText(/Teto mensal/i);
    await user.clear(limitInput3);
    await user.click(
      within(editDialog3).getByRole("button", { name: /Salvar alterações/i }),
    );

    await waitFor(() => {
      const row = within(managerHidden)
        .getByText("Mercado")
        .closest("li") as HTMLElement;
      expect(row).not.toHaveTextContent(/Teto:/i);
    });

    await user.click(
      within(managerHidden).getByRole("button", { name: /Fechar categorias/i }),
    );
    await waitFor(() => {
      expect(screen.queryByTestId("category-limit-progress")).toBeNull();
    });
  });

  it("suporta teto mensal opcional no Modo Exemplo (definir, estourar e remover)", async () => {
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

    await user.click(
      screen.getByRole("button", { name: /Ver painel com exemplo/i }),
    );
    expect(screen.queryByTestId("category-limit-progress")).toBeNull();

    // Edita Mercado no Demo (gastos = R$ 780,00) para teto R$ 500,00
    await user.click(screen.getByRole("button", { name: /^Gerenciar$/i }));
    const manager = screen.getByRole("dialog", {
      name: /Gerenciar categorias/i,
    });
    await user.click(
      within(manager).getByRole("button", { name: /Editar Mercado/i }),
    );
    const editDialog = screen.getByRole("dialog", {
      name: /Editar categoria/i,
    });
    await user.type(
      within(editDialog).getByLabelText(/Teto mensal/i),
      "500,00",
    );
    await user.click(
      within(editDialog).getByRole("button", { name: /Salvar alterações/i }),
    );

    await waitFor(() => {
      const row = within(manager)
        .getByText("Mercado")
        .closest("li") as HTMLElement;
      expect(row).toHaveTextContent("Teto: R$ 500,00/mês");
    });

    await user.click(
      within(manager).getByRole("button", { name: /Fechar categorias/i }),
    );

    const progress = screen.getByTestId("category-limit-progress");
    expect(progress).toHaveAttribute("data-exceeded", "true");
    expect(progress).toHaveTextContent("Passou R$ 280,00");

    // Remove o teto no Demo -> barra desaparece
    await user.click(screen.getByRole("button", { name: /^Gerenciar$/i }));
    const manager2 = screen.getByRole("dialog", {
      name: /Gerenciar categorias/i,
    });
    await user.click(
      within(manager2).getByRole("button", { name: /Editar Mercado/i }),
    );
    const editDialog2 = screen.getByRole("dialog", {
      name: /Editar categoria/i,
    });
    await user.clear(within(editDialog2).getByLabelText(/Teto mensal/i));
    await user.click(
      within(editDialog2).getByRole("button", { name: /Salvar alterações/i }),
    );
    await user.click(
      within(manager2).getByRole("button", { name: /Fechar categorias/i }),
    );
    expect(screen.queryByTestId("category-limit-progress")).toBeNull();
  });
});
