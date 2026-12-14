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
import { InMemoryPluggyAdapter } from "../server/adapters/pluggy.ts";
import { createApp } from "../server/app.ts";
import { InMemoryAuthClient } from "./adapters/auth.ts";
import { createAppRequestApiClient } from "./adapters/http.ts";
import { App } from "./App.tsx";
import { goToPanel } from "./test-helpers.ts";

const FIXED_NOW = new Date("2026-12-18T12:00:00.000Z");
const ENCRYPTION_KEY = btoa(
  String.fromCharCode(...new Uint8Array(32).fill(0x5a)),
);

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
  const pluggyAdapter = new InMemoryPluggyAdapter();

  pluggyAdapter.registerCredentials("client-ana", "secret-ana");
  pluggyAdapter.seedItem({
    id: "item-ana",
    connector: { id: 201, name: "Nubank" },
    status: "UPDATED",
  });
  pluggyAdapter.seedAccounts("item-ana", [
    {
      id: "acc-ana-bank",
      itemId: "item-ana",
      type: "BANK",
      subtype: "CHECKING_ACCOUNT",
      name: "NuConta",
      number: "1234-5",
      balance: 2500,
      currencyCode: "BRL",
    },
  ]);
  pluggyAdapter.seedTransactions("acc-ana-bank", [
    {
      id: "tx-pix-review",
      accountId: "acc-ana-bank",
      date: "2026-12-12T10:00:00.000Z",
      description: "PIX ENVIADO JOAO SILVA",
      amount: 55.0,
      type: "DEBIT",
    },
  ]);

  const honoApp = createApp({
    authAdapter,
    storageAdapter,
    adminStorageAdapter: storageAdapter,
    pluggyAdapter,
    pluggyEncryptionKey: ENCRYPTION_KEY,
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
    categories: Array<{ id: string; flavor: string }>;
  };

  // Conecta Pluggy e sincroniza para ter item em "Para revisar" em Hoje e conta em Open Finance
  await honoApp.request("/api/pluggy/connections", {
    method: "POST",
    headers,
    body: JSON.stringify({
      label: "Nubank Ana",
      pluggyClientId: "client-ana",
      pluggyClientSecret: "secret-ana",
      pluggyItemId: "item-ana",
    }),
  });
  await honoApp.request("/api/pluggy/sync", { method: "POST", headers });

  // Cria reserva manual para testar ocultação em Reservas & Cofrinhos
  await honoApp.request("/api/reserves", {
    method: "POST",
    headers,
    body: JSON.stringify({
      name: "Reserva de emergência",
      balanceCents: 1000000,
      goalCents: 2000000,
      flavor: "acai",
      institutionName: "Nubank",
    }),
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

  authAdapter.revokeToken("seed-token");

  const catByFlavor = new Map(me.categories.map((c) => [c.flavor, c.id]));
  const ts = "2026-12-01T10:00:00.000Z";

  await storageAdapter.createRecurrence(
    "user-ana",
    {
      kind: "income",
      amountCents: 460000,
      description: "Salário Fixo",
      categoryId: null,
      cardId: null,
      dayOfMonth: 5,
      startMonth: "2026-12",
      endMonth: null,
    },
    FIXED_NOW,
  );
  await storageAdapter.createRecurrence(
    "user-ana",
    {
      kind: "expense",
      amountCents: 150000,
      description: "Aluguel Fixo",
      categoryId: catByFlavor.get("goiaba")!,
      cardId: null,
      dayOfMonth: 5,
      startMonth: "2026-12",
      endMonth: null,
    },
    FIXED_NOW,
  );

  storageAdapter.seedEntries([
    {
      id: "dec-extra",
      userId: "user-ana",
      kind: "income",
      amountCents: 60000,
      occurredOn: "2026-12-29",
      competencia: "2026-12",
      description: "Freelance Extra",
      categoryId: null,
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
      amountCents: 50000,
      occurredOn: "2026-12-28",
      competencia: "2026-12",
      description: "Compras de fim de ano",
      categoryId: catByFlavor.get("maracuja")!,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: "dec-fatura-item",
      userId: "user-ana",
      kind: "expense",
      amountCents: 22000,
      occurredOn: "2026-12-27",
      competencia: "2026-12",
      description: "Jantar Cartão",
      categoryId: catByFlavor.get("acai")!,
      cardId: nubankCard.id,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: "dec-pag-fatura",
      userId: "user-ana",
      kind: "expense",
      amountCents: 40000,
      occurredOn: "2026-12-16",
      competencia: "2026-12",
      description: "Pagamento fatura Nubank",
      categoryId: null,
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

describe("Funcionalidade 1 · Transferir lançamento de Competência (UI autenticada e Demo)", () => {
  it("transfere gasto normal e gasto de fatura no Painel preservando data, oculta controle em gasto fixo, e transfere ganho em Renda", async () => {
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

    // 1. Confirma que ReviewSheet (Hoje) NÃO exibe controle de transferência de competência
    const hoje = await screen.findByRole("region", { name: /^Hoje$/i });
    await user.click(
      await within(hoje).findByRole("button", {
        name: /PIX ENVIADO JOAO SILVA/i,
      }),
    );
    const reviewDialog = await screen.findByRole("dialog", {
      name: /Revisar lançamento/i,
    });
    expect(
      within(reviewDialog).queryByTestId("entry-competencia-field"),
    ).not.toBeInTheDocument();
    await user.click(
      within(reviewDialog).getByRole("button", { name: /Fechar revisão/i }),
    );

    // 2. Vai para o Painel e verifica que Total pago aparece no cabeçalho de Faturas sem botão de expandir
    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toBeInTheDocument();
    });
    const invoiceTotal = screen.getByTestId("invoice-payments-total");
    expect(invoiceTotal).toHaveTextContent(/Total pago:/i);
    expect(invoiceTotal).toHaveTextContent(/R\$\s?400,00/);
    expect(invoiceTotal.closest("button")).toBeNull();

    // 3. Expande Moradia -> clica em "Aluguel Fixo" (recorrente) -> NÃO mostra controle de competência
    const breakdownList = screen.getByTestId("category-breakdown-list");
    await user.click(
      within(breakdownList).getByRole("button", { name: /Moradia/i }),
    );
    await user.click(
      within(breakdownList).getByRole("button", { name: /Aluguel Fixo/i }),
    );
    const fixedSheet = await screen.findByRole("dialog", {
      name: /Categorizar gasto/i,
    });
    expect(
      within(fixedSheet).queryByTestId("entry-competencia-field"),
    ).not.toBeInTheDocument();
    await user.click(
      within(fixedSheet).getByRole("button", { name: /Fechar categorização/i }),
    );

    // 4. Expande Mercado -> transfere "Compras de fim de ano" (28/12) para Janeiro/27
    await user.click(
      within(breakdownList).getByRole("button", { name: /Mercado/i }),
    );
    await user.click(
      within(breakdownList).getByRole("button", {
        name: /Compras de fim de ano/i,
      }),
    );
    const expenseSheet = await screen.findByRole("dialog", {
      name: /Categorizar gasto/i,
    });
    const compField = within(expenseSheet).getByTestId("entry-competencia-field");
    expect(
      within(compField).getByTestId("entry-competencia-label"),
    ).toHaveTextContent(/Dezembro/i);
    await user.click(
      within(compField).getByRole("button", { name: /Próximo mês/i }),
    );
    expect(
      within(compField).getByTestId("entry-competencia-label"),
    ).toHaveTextContent(/Jan/i);
    expect(
      within(compField).getByText(/A data original \(28\/12\) será mantida\./i),
    ).toBeInTheDocument();

    await user.click(
      within(expenseSheet).getByRole("button", { name: /^Salvar$/i }),
    );

    // 5. Gasto some de Dezembro (Mercado desaparece do ranking)
    await waitFor(() => {
      const rows = screen.getAllByTestId("category-breakdown-row");
      expect(
        rows.find((r) => r.getAttribute("data-category-name") === "Mercado"),
      ).toBeUndefined();
    });

    // 6. Transfere também um gasto de fatura de cartão ("Jantar Cartão", 27/12) para Jan/27
    await user.click(
      screen.getByRole("button", { name: /Fatura Nubank/i }),
    );
    await user.click(
      screen.getByRole("button", { name: /Jantar Cartão/i }),
    );
    const invoiceSheet = await screen.findByRole("dialog", {
      name: /Categorizar gasto/i,
    });
    const invCompField = within(invoiceSheet).getByTestId(
      "entry-competencia-field",
    );
    await user.click(
      within(invCompField).getByRole("button", { name: /Próximo mês/i }),
    );
    expect(
      within(invCompField).getByText(/A data original \(27\/12\) será mantida\./i),
    ).toBeInTheDocument();
    await user.click(
      within(invoiceSheet).getByRole("button", { name: /^Salvar$/i }),
    );

    await waitFor(() => {
      expect(
        screen.queryByRole("button", { name: /Fatura Nubank/i }),
      ).not.toBeInTheDocument();
    });

    // 7. Navega para Janeiro/27 no Painel e confirma ambos com as datas originais 28/12 e 27/12
    await user.click(screen.getByRole("button", { name: /Próximo mês/i }));
    await waitFor(() => {
      expect(screen.getByTestId("competencia-label")).toHaveTextContent(/Jan/i);
    });
    const janList = screen.getByTestId("category-breakdown-list");
    await waitFor(() => {
      expect(
        within(janList).getByText("Compras de fim de ano"),
      ).toBeInTheDocument();
    });
    expect(within(janList).getByText(/28\/12/)).toBeInTheDocument();

    expect(screen.getByText("Jantar Cartão")).toBeInTheDocument();
    expect(screen.getByText(/27\/12/)).toBeInTheDocument();

    // 8. Volta para Dezembro e abre Renda ("Você ganha"): transfere ganho não recorrente e confirma ausência no fixo
    await user.click(screen.getByRole("button", { name: /Mês anterior/i }));
    await waitFor(() => {
      expect(screen.getByTestId("competencia-label")).toHaveTextContent(
        /Dezembro/i,
      );
    });
    await user.click(screen.getByRole("button", { name: /Você ganha/i }));
    await waitFor(() => {
      expect(screen.getByTestId("income-sources-list")).toBeInTheDocument();
    });

    // Ganho fixo (Salário Fixo) NÃO mostra seletor de competência
    const sourcesList = screen.getByTestId("income-sources-list");
    await user.click(
      within(sourcesList).getByRole("button", { name: /Salário Fixo/i }),
    );
    const fixedIncomeModal = await screen.findByRole("dialog");
    expect(
      within(fixedIncomeModal).queryByTestId("entry-competencia-field"),
    ).not.toBeInTheDocument();
    await user.click(
      within(fixedIncomeModal).getByRole("button", { name: /Fechar modal/i }),
    );

    // Ganho avulso (Freelance Extra, 29/12) transfere para Jan/27 preservando 29/12
    await user.click(
      within(sourcesList).getByRole("button", { name: /Freelance Extra/i }),
    );
    const extraModal = await screen.findByRole("dialog");
    const incCompField = within(extraModal).getByTestId(
      "entry-competencia-field",
    );
    await user.click(
      within(incCompField).getByRole("button", { name: /Próximo mês/i }),
    );
    expect(
      within(incCompField).getByText(/A data original \(29\/12\) será mantida\./i),
    ).toBeInTheDocument();
    await user.click(
      within(extraModal).getByRole("button", { name: /^Salvar$/i }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("income-total-value")).toHaveTextContent(
        "R$ 4.600,00",
      );
    });

    // Navega para Janeiro/27 em Renda e confirma Freelance Extra com 29/12
    await user.click(screen.getByRole("button", { name: /Próximo mês/i }));
    await waitFor(() => {
      expect(screen.getByTestId("income-total-value")).toHaveTextContent(
        "R$ 5.200,00",
      );
    });
    const janSources = screen.getByTestId("income-sources-list");
    expect(within(janSources).getByText("Freelance Extra")).toBeInTheDocument();
    expect(within(janSources).getByText(/29\/12/)).toBeInTheDocument();
  });

  it("funciona no Modo Exemplo (Demo): transfere gasto no Painel e ganho em Renda preservando data", async () => {
    const user = userEvent.setup();
    const storage = createMemoryStorage();
    const { apiClient, authClient } = await createSeededHarness();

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
    await waitFor(() => {
      expect(screen.getByTestId("demo-sobra-value")).toHaveTextContent(
        "R$ 1.840,00",
      );
    });

    // Transfere "Supermercado do mês" (08/12, R$ 520,00) para Janeiro/27
    const breakdownList = screen.getByTestId("category-breakdown-list");
    await user.click(
      within(breakdownList).getByRole("button", { name: /Mercado/i }),
    );
    await user.click(
      within(breakdownList).getByRole("button", { name: /Supermercado do mês/i }),
    );
    const sheet = await screen.findByRole("dialog", {
      name: /Categorizar gasto/i,
    });
    const compField = within(sheet).getByTestId("entry-competencia-field");
    await user.click(
      within(compField).getByRole("button", { name: /Próximo mês/i }),
    );
    await user.click(within(sheet).getByRole("button", { name: /^Salvar$/i }));

    // Sobra de dezembro sobe em R$ 520,00 (1.840 + 520 = 2.360)
    await waitFor(() => {
      expect(screen.getByTestId("demo-sobra-value")).toHaveTextContent(
        "R$ 2.360,00",
      );
    });

    // Em Renda (Demo), transfere "Extra" (R$ 600,00, 12/12) para Janeiro/27
    await user.click(screen.getByRole("button", { name: /Você ganha/i }));
    const demoSources = await screen.findByTestId("income-sources-list");
    await user.click(
      within(demoSources).getByRole("button", { name: /Extra/i }),
    );
    const modal = await screen.findByRole("dialog");
    const incComp = within(modal).getByTestId("entry-competencia-field");
    await user.click(
      within(incComp).getByRole("button", { name: /Próximo mês/i }),
    );
    await user.click(within(modal).getByRole("button", { name: /^Salvar$/i }));

    await waitFor(() => {
      expect(screen.getByTestId("income-total-value")).toHaveTextContent(
        "R$ 4.600,00",
      );
    });

    // Em Janeiro/27 (Demo) ambos aparecem
    await user.click(screen.getByRole("button", { name: /Próximo mês/i }));
    await waitFor(() => {
      expect(screen.getByTestId("income-total-value")).toHaveTextContent(
        "R$ 5.200,00",
      );
    });
    expect(screen.getByText(/12\/12/)).toBeInTheDocument();
  });
});

describe("Funcionalidade 2 · Modo Privacidade / Discreto (Opção B)", () => {
  it("alterna pelo cabeçalho em Hoje/Painel/Renda e por Preferências, oculta valores/percentuais/reservas/Open Finance/prévia do QuickAdd, persiste no storage e restaura", async () => {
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

    // 1. Hoje: ativa modo privacidade pelo botão de olho no cabeçalho
    const hoje = await screen.findByRole("region", { name: /^Hoje$/i });
    await within(hoje).findByRole("button", {
      name: /PIX ENVIADO JOAO SILVA/i,
    });
    const todayToggle = screen.getByRole("button", { name: "Ocultar valores" });
    expect(todayToggle).toHaveAttribute("aria-pressed", "false");

    await user.click(todayToggle);
    expect(storage.getItem("dindin:hide-values")).toBe("true");
    expect(
      screen.getByRole("button", { name: "Mostrar valores" }),
    ).toHaveAttribute("aria-pressed", "true");

    // Sobra, sobra/dia e itens "Para revisar" ocultos em Hoje
    expect(within(hoje).getByText(/R\$ ••••\/dia/i)).toBeInTheDocument();
    expect(within(hoje).queryByText(/55,00/)).not.toBeInTheDocument();

    // ReviewSheet também oculta o valor
    await user.click(
      within(hoje).getByRole("button", { name: /PIX ENVIADO JOAO SILVA/i }),
    );
    const reviewSheet = await screen.findByRole("dialog", {
      name: /Revisar lançamento/i,
    });
    expect(within(reviewSheet).getByText(/R\$ ••••/)).toBeInTheDocument();
    expect(within(reviewSheet).queryByText(/55,00/)).not.toBeInTheDocument();
    await user.click(
      within(reviewSheet).getByRole("button", { name: /Fechar revisão/i }),
    );

    // 2. Painel: Sobra, badges de %, TuboDeSobra aria-label, poços, categorias, Total pago e fatura ocultos
    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ ••••",
      );
    });
    expect(screen.getByText("••% livre")).toBeInTheDocument();
    expect(screen.getByText(/••% usado em/i)).toBeInTheDocument();
    expect(screen.getByText("Livre: R$ ••••")).toBeInTheDocument();
    expect(screen.getByTestId("tubo-de-sobra")).toHaveAttribute(
      "aria-label",
      "Tubo de Sobra (valores ocultos)",
    );
    expect(screen.getByTestId("invoice-payments-total")).toHaveTextContent(
      "Total pago: R$ ••••",
    );
    expect(screen.queryByText(/5\.200,00/)).not.toBeInTheDocument();
    expect(screen.queryByText(/400,00/)).not.toBeInTheDocument();

    // Fatura expandida + InvoiceCategoryBreakdown também mascarados
    await user.click(screen.getByRole("button", { name: /Fatura Nubank/i }));
    const invBreakdown = screen.getByTestId("invoice-category-breakdown");
    expect(within(invBreakdown).getByText("••%")).toBeInTheDocument();
    expect(within(invBreakdown).getByText("R$ ••••")).toBeInTheDocument();
    expect(screen.queryByText(/220,00/)).not.toBeInTheDocument();

    // 3. QuickAdd: mantém valor digitado visível, mas oculta prévia "Sobra após lançar"
    await user.click(screen.getByRole("button", { name: /Novo lançamento/i }));
    await user.click(screen.getByRole("button", { name: "1" }));
    await user.click(screen.getByRole("button", { name: "5" }));
    await user.click(screen.getByRole("button", { name: "00" }));
    expect(screen.getByTestId("quick-add-amount")).toHaveTextContent(
      "R$ 15,00",
    );
    expect(screen.getByTestId("quick-add-preview")).toHaveTextContent(
      "Sobra após lançar: R$ ••••",
    );
    await user.click(screen.getByRole("button", { name: /Voltar ao painel/i }));

    // 4. Renda & Fechamento + Reservas + Open Finance
    await user.click(screen.getByRole("button", { name: /^Renda$/i }));
    await waitFor(() => {
      expect(screen.getByTestId("income-total-value")).toHaveTextContent(
        "R$ ••••",
      );
    });
    expect(screen.getByTestId("closing-daily-average")).toHaveTextContent(
      "R$ ••••",
    );
    expect(screen.getByTestId("closing-committed-percent")).toHaveTextContent(
      "••%",
    );
    expect(screen.getByTestId("closing-projected-sobra")).toHaveTextContent(
      "R$ ••••",
    );
    expect(screen.getByTestId("reserves-total-value")).toHaveTextContent(
      "R$ ••••",
    );
    const reservesSection = screen.getByTestId("reserves-section");
    expect(within(reservesSection).getByText("••% da meta")).toBeInTheDocument();
    expect(within(reservesSection).queryByText(/10\.000,00/)).not.toBeInTheDocument();
    expect(within(reservesSection).queryByText(/20\.000,00/)).not.toBeInTheDocument();

    // Open Finance saldo mascarado
    await user.click(
      screen.getByRole("button", { name: /Open Finance \(Meu Pluggy\)/i }),
    );
    const ofDialog = await screen.findByRole("dialog", {
      name: /Open Finance \(Meu Pluggy\)/i,
    });
    await waitFor(() => {
      expect(within(ofDialog).getByText(/R\$ ••••/)).toBeInTheDocument();
    });
    expect(within(ofDialog).queryByText(/2\.500,00/)).not.toBeInTheDocument();
    await user.click(
      within(ofDialog).getByRole("button", { name: /Fechar Open Finance/i }),
    );

    // 5. Remonta o App e confirma persistência via storage
    unmount();
    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={storage}
        now={() => FIXED_NOW}
      />,
    );
    await screen.findByRole("region", { name: /^Hoje$/i });
    expect(
      screen.getByRole("button", { name: "Mostrar valores" }),
    ).toHaveAttribute("aria-pressed", "true");

    // 6. Desativa via Preferências ("Ocultar valores") e confirma restauração
    await user.click(
      screen.getByRole("button", { name: /Preferências e conta/i }),
    );
    const prefsDialog = await screen.findByRole("dialog", {
      name: /Preferências e conta/i,
    });
    const privacySwitch = within(prefsDialog).getByRole("switch", {
      name: /Ocultar valores/i,
    });
    expect(privacySwitch).toHaveAttribute("aria-checked", "true");
    await user.click(privacySwitch);
    expect(privacySwitch).toHaveAttribute("aria-checked", "false");
    expect(storage.getItem("dindin:hide-values")).toBe("false");
    await user.click(
      within(prefsDialog).getByRole("button", { name: /Fechar preferências/i }),
    );

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        /R\$\s?2\.745,00/,
      );
    });
    expect(screen.getByTestId("invoice-payments-total")).toHaveTextContent(
      /Total pago:\s*R\$\s?400,00/,
    );
  });

  it("funciona no Modo Exemplo (Demo) no Painel e em Renda", async () => {
    const user = userEvent.setup();
    const storage = createMemoryStorage();
    const { apiClient, authClient } = await createSeededHarness();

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
    await waitFor(() => {
      expect(screen.getByTestId("demo-sobra-value")).toHaveTextContent(
        "R$ 1.840,00",
      );
    });

    await user.click(screen.getByRole("button", { name: "Ocultar valores" }));
    expect(screen.getByTestId("demo-sobra-value")).toHaveTextContent("R$ ••••");
    expect(screen.getByText("••% livre")).toBeInTheDocument();

    // Vai para Renda no Modo Exemplo e desativa pelo cabeçalho de Renda
    await user.click(screen.getByRole("button", { name: /^Renda$/i }));
    expect(screen.getByTestId("income-total-value")).toHaveTextContent(
      "R$ ••••",
    );
    expect(screen.getByTestId("reserves-total-value")).toHaveTextContent(
      "R$ ••••",
    );

    await user.click(screen.getByRole("button", { name: "Mostrar valores" }));
    expect(screen.getByTestId("income-total-value")).toHaveTextContent(
      "R$ 5.200,00",
    );
  });
});
