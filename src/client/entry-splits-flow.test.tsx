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
import { createApp } from "../server/app.ts";
import { InMemoryAuthClient } from "./adapters/auth.ts";
import { createAppRequestApiClient } from "./adapters/http.ts";
import { App } from "./App.tsx";
import { goToPanel } from "./test-helpers.ts";

const FIXED_NOW = new Date("2026-12-18T12:00:00.000Z");

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key) => store.get(key) ?? null,
    key: (index) => Array.from(store.keys())[index] ?? null,
    removeItem: (key) => void store.delete(key),
    setItem: (key, value) => void store.set(key, value),
  };
}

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
  const headers = {
    Authorization: "Bearer seed-token",
    "Content-Type": "application/json",
  };

  const meRes = await honoApp.request("/api/me", { headers });
  const me = (await meRes.json()) as {
    categories: Array<{ id: string; name: string; flavor: string }>;
  };
  const catByFlavor = new Map(me.categories.map((c) => [c.flavor, c.id]));
  const mercadoId = catByFlavor.get("maracuja")!;
  const moradiaId = catByFlavor.get("goiaba")!;
  const lazerId = catByFlavor.get("acai")!;

  // Define teto mensal em Lazer (R$ 150,00) para verificar impacto do split no teto
  await honoApp.request(`/api/categories/${lazerId}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ monthlyLimitCents: 15000 }),
  });

  // Cria cartão Nubank
  const cardRes = await honoApp.request("/api/cards", {
    method: "POST",
    headers,
    body: JSON.stringify({ name: "Nubank", color: "acai" }),
  });
  const { card: nubankCard } = (await cardRes.json()) as {
    card: { id: string };
  };

  // Cria renda R$ 2.000,00
  await honoApp.request("/api/entries", {
    method: "POST",
    headers,
    body: JSON.stringify({
      kind: "income",
      amountCents: 200000,
      occurredOn: "2026-12-05",
      description: "Salário",
    }),
  });

  // Gasto da conta R$ 600,00 em Mercado (será dividido em 2 e depois 3 categorias)
  await honoApp.request("/api/entries", {
    method: "POST",
    headers,
    body: JSON.stringify({
      kind: "expense",
      amountCents: 60000,
      occurredOn: "2026-12-08",
      categoryId: mercadoId,
      description: "Hipermercado Mix",
    }),
  });

  // Gasto simples em Moradia R$ 400,00
  await honoApp.request("/api/entries", {
    method: "POST",
    headers,
    body: JSON.stringify({
      kind: "expense",
      amountCents: 40000,
      occurredOn: "2026-12-06",
      categoryId: moradiaId,
      description: "Condomínio",
    }),
  });

  // Gasto na fatura Nubank R$ 300,00 em Mercado (será dividido entre Mercado e Lazer)
  await honoApp.request("/api/entries", {
    method: "POST",
    headers,
    body: JSON.stringify({
      kind: "expense",
      amountCents: 30000,
      occurredOn: "2026-12-10",
      categoryId: mercadoId,
      cardId: nubankCard.id,
      description: "Compra Amazon",
    }),
  });

  authAdapter.revokeToken("seed-token");

  return {
    apiClient,
    authClient,
    storage,
    categories: { mercadoId, moradiaId, lazerId },
  };
}

async function loginAndOpenPanel(
  harness: Awaited<ReturnType<typeof createSeededHarness>>,
) {
  const user = userEvent.setup();
  render(
    <App
      apiClient={harness.apiClient}
      authClient={harness.authClient}
      storage={harness.storage}
      now={() => FIXED_NOW}
    />,
  );

  await user.click(await screen.findByRole("button", { name: /^Painel$/i }));
  await user.type(screen.getByLabelText(/^E-mail/i), "ana@dindin.app");
  await user.type(screen.getByLabelText(/^Senha/i), "segredo123");
  await user.click(screen.getByRole("button", { name: /Entrar no dindin/i }));

  await goToPanel();
  await waitFor(() => {
    expect(screen.getByTestId("panel-sobra-value")).toBeTruthy();
  });
  return user;
}

function getCategoryRow(name: string): HTMLElement {
  const rows = screen.getAllByTestId("category-breakdown-row");
  const match = rows.find((row) => row.dataset.categoryName === name);
  if (!match) {
    throw new Error(`Linha da categoria "${name}" não encontrada.`);
  }
  return match;
}

describe("Seam 2 · Dividir lançamento entre categorias (Painel, Fatura, Privacidade e Demo)", () => {
  afterEach(() => {
    cleanup();
  });

  it("divide gasto da conta em 2 e 3 categorias, atualiza totais, Tubo, Teto e badge Dividido, respeita Modo Privacidade e desfaz divisão", async () => {
    const harness = await createSeededHarness();
    const user = await loginAndOpenPanel(harness);

    // Expande Mercado e abre "Hipermercado Mix" (R$ 600,00)
    await user.click(
      within(getCategoryRow("Mercado")).getByRole("button", {
        expanded: false,
      }),
    );
    await user.click(
      await screen.findByRole("button", { name: /Hipermercado Mix/i }),
    );

    const dialog = await screen.findByRole("dialog", {
      name: /Categorizar gasto/i,
    });

    // Ativa divisão em categorias
    await user.click(
      within(dialog).getByRole("button", { name: /Dividir em categorias/i }),
    );

    // Parte 1 = Mercado R$ 350,00; Parte 2 seleciona Lazer e autocompleta R$ 250,00
    const part1Amount = within(dialog).getByLabelText("Valor da parte 1");
    await user.clear(part1Amount);
    await user.type(part1Amount, "350,00");

    const part2Cat = within(dialog).getByLabelText("Categoria da parte 2");
    await user.selectOptions(part2Cat, harness.categories.lazerId);

    // Adiciona 3ª parte (Moradia R$ 50,00) ajustando Parte 2 para R$ 200,00
    await user.click(
      within(dialog).getByRole("button", { name: /Adicionar categoria/i }),
    );
    const part2Amount = within(dialog).getByLabelText("Valor da parte 2");
    await user.clear(part2Amount);
    await user.type(part2Amount, "200,00");

    const part3Cat = within(dialog).getByLabelText("Categoria da parte 3");
    await user.selectOptions(part3Cat, harness.categories.moradiaId);

    // Soma fechada em R$ 600,00 (350 + 200 + 50)
    expect(within(dialog).getByTestId("splits-sum-status").textContent).toMatch(
      /Soma fechada/i,
    );

    // Testa feedback de soma excedida ("Passou") e bloqueio de salvamento antes de corrigir
    const part3Amount = within(dialog).getByLabelText("Valor da parte 3");
    await user.clear(part3Amount);
    await user.type(part3Amount, "80,00");
    expect(within(dialog).getByTestId("splits-sum-status").textContent).toMatch(
      /Passou.*30,00/i,
    );
    await user.click(within(dialog).getByRole("button", { name: /^Salvar$/i }));
    expect(within(dialog).getByRole("alert").textContent).toMatch(/soma/i);

    // Corrige Parte 3 de volta para R$ 50,00 -> Soma fechada
    await user.clear(part3Amount);
    await user.type(part3Amount, "50,00");
    expect(within(dialog).getByTestId("splits-sum-status").textContent).toMatch(
      /Soma fechada/i,
    );

    await user.click(within(dialog).getByRole("button", { name: /^Salvar$/i }));

    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: /Categorizar gasto/i }),
      ).toBeNull();
    });

    // Confere totais atualizados:
    // - Mercado: R$ 350,00
    // - Moradia: R$ 400,00 + R$ 50,00 = R$ 450,00
    // - Lazer: R$ 200,00 (passou do teto de R$ 150,00!)
    // - Total de gastos segue R$ 1.000,00 e Sobra R$ 1.000,00 sem dupla contagem
    await waitFor(() => {
      expect(getCategoryRow("Mercado").textContent).toContain("350,00");
      expect(getCategoryRow("Moradia").textContent).toContain("450,00");
      expect(getCategoryRow("Lazer").textContent).toContain("200,00");
    });

    const lazerRow = getCategoryRow("Lazer");
    const limitProgress = within(lazerRow).getByTestId("category-limit-progress");
    expect(limitProgress.dataset.exceeded).toBe("true");
    expect(limitProgress.textContent).toContain("Passou");

    // Tubo de Sobra tem segmentos das 3 categorias + sobra livre
    const tube = screen.getByTestId("tubo-de-sobra");
    expect(tube.querySelectorAll("[data-segment-flavor]").length).toBe(4);

    // Expande Lazer e confirma badge Dividido, valor da parte (R$ 200,00) e "de R$ 600,00"
    await user.click(
      within(getCategoryRow("Lazer")).getByRole("button", { expanded: false }),
    );
    const lazerExpanded = getCategoryRow("Lazer");
    expect(lazerExpanded.textContent).toContain("Hipermercado Mix");
    expect(lazerExpanded.textContent).toContain("Dividido");
    expect(lazerExpanded.textContent).toContain("de R$ 600,00");

    // Ativa Modo Privacidade e confirma mascaramento da parte e do total "de R$ ••••"
    await user.click(screen.getByRole("button", { name: "Ocultar valores" }));
    const lazerMasked = getCategoryRow("Lazer");
    expect(lazerMasked.textContent).toContain("Dividido");
    expect(lazerMasked.textContent).toContain("de R$ ••••");
    expect(lazerMasked.textContent).not.toContain("600,00");
    expect(lazerMasked.textContent).not.toContain("200,00");

    // Restaura valores visíveis
    await user.click(screen.getByRole("button", { name: "Mostrar valores" }));

    // Clica na parte dentro de Lazer -> abre sheet já em modo de divisão -> desfaz divisão
    await user.click(
      within(getCategoryRow("Lazer")).getByRole("button", {
        name: /Hipermercado Mix/i,
      }),
    );
    const editDialog = await screen.findByRole("dialog", {
      name: /Categorizar gasto/i,
    });
    expect(within(editDialog).getByLabelText("Valor da parte 1")).toBeTruthy();

    await user.click(
      within(editDialog).getByRole("button", { name: /Desfazer divisão/i }),
    );
    await user.click(
      within(editDialog).getByRole("button", { name: /^Salvar$/i }),
    );

    await waitFor(() => {
      expect(getCategoryRow("Mercado").textContent).toContain("600,00");
      expect(getCategoryRow("Moradia").textContent).toContain("400,00");
      expect(
        screen
          .getAllByTestId("category-breakdown-row")
          .find((r) => r.dataset.categoryName === "Lazer"),
      ).toBeUndefined();
    });
  });

  it("divide gasto de fatura de cartão, atualiza breakdown/filtro da fatura com valor da parte e permite desfazer", async () => {
    const harness = await createSeededHarness();
    const user = await loginAndOpenPanel(harness);

    // Expande Fatura Nubank
    await user.click(
      screen.getByRole("button", { name: /Fatura Nubank/i }),
    );
    await user.click(
      await screen.findByRole("button", { name: /Compra Amazon/i }),
    );

    const dialog = await screen.findByRole("dialog", {
      name: /Categorizar gasto/i,
    });
    await user.click(
      within(dialog).getByRole("button", { name: /Dividir em categorias/i }),
    );

    const part1Amount = within(dialog).getByLabelText("Valor da parte 1");
    await user.clear(part1Amount);
    await user.type(part1Amount, "180,00");

    const part2Cat = within(dialog).getByLabelText("Categoria da parte 2");
    await user.selectOptions(part2Cat, harness.categories.lazerId);

    await user.click(within(dialog).getByRole("button", { name: /^Salvar$/i }));

    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: /Categorizar gasto/i }),
      ).toBeNull();
    });

    // Breakdown da fatura mostra Mercado (R$ 180,00) e Lazer (R$ 120,00)
    const invoiceBreakdown = screen.getByTestId("invoice-category-breakdown");
    await waitFor(() => {
      expect(invoiceBreakdown.textContent).toContain("Mercado");
      expect(invoiceBreakdown.textContent).toContain("180,00");
      expect(invoiceBreakdown.textContent).toContain("Lazer");
      expect(invoiceBreakdown.textContent).toContain("120,00");
    });

    // Item da fatura exibe badge Dividido
    const invoiceRow = screen.getByTestId("invoice-entry-row");
    expect(invoiceRow.textContent).toContain("Dividido");

    // Filtrar fatura por Lazer mostra Compra Amazon com valor da parte (R$ 120,00)
    const lazerFilterBtn = within(invoiceBreakdown)
      .getAllByTestId("invoice-category-row")
      .find((el) => el.dataset.categoryName === "Lazer")!;
    await user.click(lazerFilterBtn);

    const filteredRow = screen.getByTestId("invoice-entry-row");
    expect(filteredRow.textContent).toContain("Compra Amazon");
    expect(filteredRow.textContent).toContain("120,00");
    expect(filteredRow.textContent).toContain("de R$ 300,00");

    // Abre o item filtrado e desfaz a divisão -> volta a ser categoria única (Mercado R$ 300,00)
    await user.click(filteredRow);
    const editDialog = await screen.findByRole("dialog", {
      name: /Categorizar gasto/i,
    });
    await user.click(
      within(editDialog).getByRole("button", { name: /Desfazer divisão/i }),
    );
    await user.click(
      within(editDialog).getByRole("button", { name: /^Salvar$/i }),
    );

    await waitFor(() => {
      const updatedBreakdown = screen.getByTestId("invoice-category-breakdown");
      expect(updatedBreakdown.textContent).toContain("Mercado");
      expect(updatedBreakdown.textContent).toContain("300,00");
      expect(updatedBreakdown.textContent).not.toContain("Lazer");
    });
    expect(screen.getByTestId("invoice-entry-row").textContent).not.toContain(
      "Dividido",
    );
  });

  it("funciona no Modo Exemplo (dividir gasto da conta e desfazer divisão)", async () => {
    const authAdapter = new InMemoryAuthAdapter();
    const storageAdapter = new InMemoryStorageAdapter();
    const honoApp = createApp({
      authAdapter,
      storageAdapter,
      now: () => FIXED_NOW,
    });
    const apiClient = createAppRequestApiClient(honoApp);
    const authClient = new InMemoryAuthClient({ tokenRegistry: authAdapter });
    const storage = createMemoryStorage();
    const user = userEvent.setup();

    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={storage}
        now={() => FIXED_NOW}
      />,
    );

    await user.click(
      await screen.findByRole("button", { name: /Ver painel com exemplo/i }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("demo-sobra-value")).toBeTruthy();
    });

    // Expande Mercado (R$ 780,00 = Supermercado do mês 520 + Feira e padaria 260)
    await user.click(
      within(getCategoryRow("Mercado")).getByRole("button", {
        expanded: false,
      }),
    );
    await user.click(
      await screen.findByRole("button", { name: /Supermercado do mês/i }),
    );

    const dialog = await screen.findByRole("dialog", {
      name: /Categorizar gasto/i,
    });
    await user.click(
      within(dialog).getByRole("button", { name: /Dividir em categorias/i }),
    );

    // Divide R$ 520,00 em R$ 320,00 Mercado + R$ 200,00 Lazer
    const part1Amount = within(dialog).getByLabelText("Valor da parte 1");
    await user.clear(part1Amount);
    await user.type(part1Amount, "320,00");

    const part2Cat = within(dialog).getByLabelText("Categoria da parte 2");
    await user.selectOptions(part2Cat, "demo-cat-acai");

    await user.click(within(dialog).getByRole("button", { name: /^Salvar$/i }));

    await waitFor(() => {
      // Mercado cai de R$ 780,00 para R$ 580,00 (320 + 260); Lazer sobe de R$ 120,00 para R$ 320,00
      expect(getCategoryRow("Mercado").textContent).toContain("580,00");
      expect(getCategoryRow("Lazer").textContent).toContain("320,00");
    });

    // Confirma badge Dividido em Lazer e depois desfaz divisão no Modo Exemplo
    await user.click(
      within(getCategoryRow("Lazer")).getByRole("button", { expanded: false }),
    );
    expect(getCategoryRow("Lazer").textContent).toContain("Dividido");
    expect(getCategoryRow("Lazer").textContent).toContain("de R$ 520,00");

    await user.click(
      within(getCategoryRow("Lazer")).getByRole("button", {
        name: /Supermercado do mês/i,
      }),
    );
    const demoEditDialog = await screen.findByRole("dialog", {
      name: /Categorizar gasto/i,
    });
    await user.click(
      within(demoEditDialog).getByRole("button", { name: /Desfazer divisão/i }),
    );
    await user.click(
      within(demoEditDialog).getByRole("button", { name: /^Salvar$/i }),
    );

    await waitFor(() => {
      expect(getCategoryRow("Mercado").textContent).toContain("780,00");
      expect(getCategoryRow("Lazer").textContent).toContain("120,00");
    });
  });
});
