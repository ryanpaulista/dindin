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

function makeBase64Key(fillByte = 0x5a): string {
  const bytes = new Uint8Array(32).fill(fillByte);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

const TEST_ENCRYPTION_KEY = makeBase64Key();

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

async function createInstallmentsHarness(options?: {
  withInstallments?: boolean;
}) {
  const withInstallments = options?.withInstallments ?? true;
  const authAdapter = new InMemoryAuthAdapter();
  const storageAdapter = new InMemoryStorageAdapter();
  const pluggyAdapter = new InMemoryPluggyAdapter();

  pluggyAdapter.registerCredentials("client-ana", "secret-ana");
  pluggyAdapter.seedItem({
    id: "item-ana-nubank",
    connector: { id: 201, name: "Nubank" },
    status: "UPDATED",
  });
  pluggyAdapter.seedAccounts("item-ana-nubank", [
    {
      id: "acc-ana-bank",
      itemId: "item-ana-nubank",
      type: "BANK",
      subtype: "CHECKING_ACCOUNT",
      name: "NuConta",
      number: "1234-5",
      balance: 5000.0,
      currencyCode: "BRL",
    },
    {
      id: "acc-ana-credit",
      itemId: "item-ana-nubank",
      type: "CREDIT",
      subtype: "CREDIT_CARD",
      name: "Cartão Nubank",
      number: "**** 4321",
      balance: -700.0,
      currencyCode: "BRL",
    },
  ]);

  pluggyAdapter.seedBills("acc-ana-credit", [
    {
      id: "bill-dec-2026",
      dueDate: "2026-12-20T00:00:00.000Z",
      totalAmount: 700.0,
    },
  ]);

  pluggyAdapter.seedTransactions("acc-ana-bank", [
    {
      id: "tx-ana-salario",
      accountId: "acc-ana-bank",
      date: "2026-12-05T10:00:00.000Z",
      description: "Salário",
      amount: 5000.0,
      type: "CREDIT",
    },
  ]);

  pluggyAdapter.seedTransactions(
    "acc-ana-credit",
    withInstallments
      ? [
          {
            id: "tx-ana-notebook-2",
            accountId: "acc-ana-credit",
            date: "2026-12-08T12:00:00.000Z",
            description: "Notebook Dell",
            amount: 500.0,
            type: "DEBIT",
            creditCardMetadata: {
              billId: "bill-dec-2026",
              installmentNumber: 2,
              totalInstallments: 6,
            },
          },
          {
            id: "tx-ana-magalu-2",
            accountId: "acc-ana-credit",
            date: "2026-12-09T12:00:00.000Z",
            description: "MAGALU - 2/3",
            amount: 200.0,
            type: "DEBIT",
            creditCardMetadata: {
              billId: "bill-dec-2026",
            },
          },
        ]
      : [
          {
            id: "tx-ana-avulsa",
            accountId: "acc-ana-credit",
            date: "2026-12-08T12:00:00.000Z",
            description: "Cafeteria Central",
            amount: 35.0,
            type: "DEBIT",
            creditCardMetadata: {
              billId: "bill-dec-2026",
            },
          },
        ],
  );

  const honoApp = createApp({
    authAdapter,
    storageAdapter,
    adminStorageAdapter: storageAdapter,
    pluggyAdapter,
    pluggyEncryptionKey: TEST_ENCRYPTION_KEY,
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

  await honoApp.request("/api/me", { headers });
  const connRes = await honoApp.request("/api/pluggy/connections", {
    method: "POST",
    headers,
    body: JSON.stringify({
      label: "Nubank Ana",
      pluggyClientId: "client-ana",
      pluggyClientSecret: "secret-ana",
      pluggyItemId: "item-ana-nubank",
    }),
  });
  expect(connRes.status).toBe(201);

  const syncRes = await honoApp.request("/api/pluggy/sync", {
    method: "POST",
    headers,
  });
  expect(syncRes.status).toBe(200);

  authAdapter.revokeToken("seed-token");

  return { apiClient, authClient, storage };
}

async function loginAndOpenPanel(
  harness: Awaited<ReturnType<typeof createInstallmentsHarness>>,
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

describe("Seam 2 · Parcelas no cartão (Painel, Renda e Modo Privacidade)", () => {
  afterEach(() => {
    cleanup();
  });

  it("exibe badges 2/6 na fatura do Painel e de Renda, projeta Próximas faturas expansíveis e mascara valores no Modo Privacidade", async () => {
    const harness = await createInstallmentsHarness({ withInstallments: true });
    const user = await loginAndOpenPanel(harness);

    // 1. Expande Fatura Cartão Nubank no Painel e verifica badges de parcela
    const invoiceToggle = await screen.findByRole("button", {
      name: /Fatura Cartão Nubank/i,
    });
    await user.click(invoiceToggle);

    const invoiceRows = await screen.findAllByTestId("invoice-entry-row");
    const notebookRow = invoiceRows.find((el) =>
      el.textContent?.includes("Notebook Dell"),
    )!;
    const magaluRow = invoiceRows.find((el) =>
      el.textContent?.includes("MAGALU - 2/3"),
    )!;
    expect(within(notebookRow).getByTestId("installment-badge").textContent).toBe(
      "2/6",
    );
    expect(within(magaluRow).getByTestId("installment-badge").textContent).toBe(
      "2/3",
    );

    // 2. Verifica bloco Próximas faturas com os 4 meses projetados (Jan..Abr 2027)
    expect(screen.getByText(/Próximas faturas/i)).toBeTruthy();
    const upcomingMonths = screen.getAllByTestId("upcoming-installment-month");
    expect(upcomingMonths).toHaveLength(4);
    expect(upcomingMonths[0]?.textContent).toMatch(/Jan 2027/i);
    expect(upcomingMonths[0]?.textContent).toMatch(/2 parcelas/i);
    expect(upcomingMonths[0]?.textContent).toMatch(/700,00/);
    expect(upcomingMonths[1]?.textContent).toMatch(/Fev 2027/i);
    expect(upcomingMonths[1]?.textContent).toMatch(/1 parcela/i);
    expect(upcomingMonths[1]?.textContent).toMatch(/500,00/);

    // Expande Jan 2027 e confere parcela 3/6, nome do cartão e valor
    const janButton = within(upcomingMonths[0]!).getByRole("button");
    await user.click(janButton);

    await waitFor(() => {
      expect(upcomingMonths[0]?.textContent).toMatch(/Notebook Dell/i);
    });
    const upcomingBadges = within(upcomingMonths[0]!).getAllByTestId(
      "installment-badge",
    );
    expect(upcomingBadges.map((b) => b.textContent)).toEqual(["3/6", "3/3"]);
    expect(upcomingMonths[0]?.textContent).toMatch(/Cartão Nubank/i);
    expect(upcomingMonths[0]?.textContent).toMatch(/500,00/);
    expect(upcomingMonths[0]?.textContent).toMatch(/200,00/);

    // 3. Ativa Modo Privacidade: valores mascarados (R$ ••••), mas badges 2/6 e 3/6 e contagem seguem visíveis
    await user.click(screen.getByRole("button", { name: /Ocultar valores/i }));

    await waitFor(() => {
      expect(upcomingMonths[0]?.textContent).toContain("R$ ••••");
    });
    expect(upcomingMonths[0]?.textContent).not.toMatch(/700,00/);
    expect(upcomingMonths[0]?.textContent).not.toMatch(/500,00/);
    expect(upcomingMonths[0]?.textContent).not.toMatch(/200,00/);
    expect(upcomingMonths[0]?.textContent).toMatch(/2 parcelas/i);
    expect(
      within(upcomingMonths[0]!)
        .getAllByTestId("installment-badge")
        .map((b) => b.textContent),
    ).toEqual(["3/6", "3/3"]);
    expect(within(notebookRow).getByTestId("installment-badge").textContent).toBe(
      "2/6",
    );

    // Desativa privacidade e navega para Renda para conferir badge 2/6 na fatura de Renda
    await user.click(screen.getByRole("button", { name: /Mostrar valores/i }));
    await user.click(screen.getByRole("button", { name: /^Renda$/i }));

    const incomeInvoiceSection = await screen.findByTestId("invoices-section");
    const incomeInvoiceBtn = within(incomeInvoiceSection).getByRole("button", {
      name: /Fatura Cartão Nubank/i,
    });
    await user.click(incomeInvoiceBtn);

    const incomeBadges = await within(incomeInvoiceSection).findAllByTestId(
      "installment-badge",
    );
    expect(incomeBadges.map((b) => b.textContent)).toEqual(
      expect.arrayContaining(["2/6", "2/3"]),
    );
  });

  it("exibe Próximas faturas mesmo quando não há faturas no mês atual e oculta o bloco quando não há parcelas", async () => {
    // 1. Com parcelas em Dezembro: navegar para Novembro (sem faturas em Novembro, mas com parcelas em Dez..Abr)
    const harnessWith = await createInstallmentsHarness({
      withInstallments: true,
    });
    const user = await loginAndOpenPanel(harnessWith);

    await user.click(screen.getByRole("button", { name: /Mês anterior/i }));
    await waitFor(() => {
      expect(screen.getByTestId("competencia-label").textContent).toMatch(
        /Novembro/i,
      );
    });

    // Faturas do mês atual não existem em Novembro, mas Próximas faturas deve aparecer
    expect(screen.queryByRole("button", { name: /Fatura Cartão Nubank/i })).toBeNull();
    expect(screen.getByText(/Próximas faturas/i)).toBeTruthy();
    const upcomingInNov = screen.getAllByTestId("upcoming-installment-month");
    expect(upcomingInNov.length).toBeGreaterThanOrEqual(5);
    expect(upcomingInNov[0]?.textContent).toMatch(/Dezembro/i);
    expect(upcomingInNov[0]?.textContent).toMatch(/700,00/);

    cleanup();

    // 2. Sem compras parceladas: bloco Próximas faturas não deve ser renderizado
    const harnessWithout = await createInstallmentsHarness({
      withInstallments: false,
    });
    await loginAndOpenPanel(harnessWithout);

    expect(screen.queryByText(/Próximas faturas/i)).toBeNull();
    expect(screen.queryByTestId("upcoming-installment-month")).toBeNull();
  });
});
