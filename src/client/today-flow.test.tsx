// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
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

const FIXED_NOW = new Date("2026-12-15T14:00:00.000Z");
const ENCRYPTION_KEY = btoa(String.fromCharCode(...new Uint8Array(32).fill(0x5a)));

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

async function setupTodayE2E(
  extraTransactions: Array<{ id: string; date: string; description: string; amount: number; type: "DEBIT" | "CREDIT" }> = [],
) {
  const authAdapter = new InMemoryAuthAdapter();
  const storageAdapter = new InMemoryStorageAdapter();
  const pluggyAdapter = new InMemoryPluggyAdapter();

  pluggyAdapter.registerCredentials("client-ryan", "secret-ryan");
  pluggyAdapter.seedItem({ id: "item-ryan", connector: { id: 201, name: "Nubank" }, status: "UPDATED" });
  pluggyAdapter.seedAccounts("item-ryan", [
    {
      id: "acc-ryan-bank",
      itemId: "item-ryan",
      type: "BANK",
      subtype: "CHECKING_ACCOUNT",
      name: "NuConta",
      number: "1234-5",
      balance: 3000,
      currencyCode: "BRL",
    },
  ]);
  pluggyAdapter.seedTransactions("acc-ryan-bank", [
    {
      id: "tx-pix-joao",
      accountId: "acc-ryan-bank",
      date: "2026-12-10T12:00:00.000Z",
      description: "PIX ENVIADO JOAO SILVA",
      amount: 100,
      type: "DEBIT",
    },
    ...extraTransactions.map((tx) => ({ ...tx, accountId: "acc-ryan-bank" })),
  ]);

  const honoApp = createApp({
    authAdapter,
    storageAdapter,
    adminStorageAdapter: storageAdapter,
    pluggyAdapter,
    pluggyEncryptionKey: ENCRYPTION_KEY,
    now: () => FIXED_NOW,
  });

  // Prepara a conta como se o usuário já tivesse conectado o banco antes.
  authAdapter.registerToken("token-setup", {
    id: "user-ryan",
    email: "ryan@dindin.app",
    displayName: "Ryan Paulista",
  });
  const headers = { Authorization: "Bearer token-setup", "Content-Type": "application/json" };
  const connected = await honoApp.request("/api/pluggy/connections", {
    method: "POST",
    headers,
    body: JSON.stringify({
      label: "Nubank Ryan",
      pluggyClientId: "client-ryan",
      pluggyClientSecret: "secret-ryan",
      pluggyItemId: "item-ryan",
    }),
  });
  expect(connected.status).toBe(201);
  const synced = await honoApp.request("/api/pluggy/sync", { method: "POST", headers });
  expect(synced.status).toBe(200);

  const authClient = new InMemoryAuthClient({
    tokenRegistry: authAdapter,
    initialUsers: [
      { id: "user-ryan", name: "Ryan Paulista", email: "ryan@dindin.app", password: "segredo123" },
    ],
  });

  return { apiClient: createAppRequestApiClient(honoApp), authClient, storage: createMemoryStorage() };
}

afterEach(() => {
  cleanup();
  document.documentElement.dataset.theme = "light";
});

describe("Hoje · fluxo de interface (#27)", () => {
  it("após o login abre em Hoje com sobra e Para revisar, e a apresentação volta só depois de sair", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage } = await setupTodayE2E();

    render(
      <App apiClient={apiClient} authClient={authClient} storage={storage} now={() => FIXED_NOW} allowSignUp={false} />,
    );

    await user.click(screen.getByRole("button", { name: /Entrar no dindin/i }));
    await user.type(screen.getByLabelText(/^E-mail/i), "ryan@dindin.app");
    await user.type(screen.getByLabelText(/^Senha/i), "segredo123");
    await user.click(screen.getByRole("button", { name: /Entrar no dindin/i }));

    const hoje = await screen.findByRole("region", { name: /^Hoje$/i });
    const nav = screen.getByRole("navigation", { name: /Navegação principal/i });
    expect(within(nav).getByRole("button", { name: /Hoje/i })).toHaveAttribute("aria-current", "page");

    expect(within(hoje).getByText(/Mês no vermelho em R\$\s?100,00/)).toBeInTheDocument();
    const toReview = within(hoje).getByRole("list", { name: /Para revisar/i });
    expect(within(toReview).getByText("PIX ENVIADO JOAO SILVA")).toBeInTheDocument();

    await user.click(within(hoje).getByRole("button", { name: /Ver no Painel/i }));
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toBeInTheDocument();
    });

    const panelNav = screen.getByRole("navigation", { name: /Navegação principal/i });
    await user.click(within(panelNav).getByRole("button", { name: /Hoje/i }));
    expect(await screen.findByRole("region", { name: /^Hoje$/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ver painel com exemplo/i })).not.toBeInTheDocument();
  });

  it("revisa pelo sheet: aplicar sempre tira o mesmo recebedor da lista e Manter em Outros esvazia (#28)", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage } = await setupTodayE2E([
      { id: "tx-pix-joao-2", date: "2026-12-11T12:00:00.000Z", description: "PIX ENVIADO JOAO SILVA", amount: 100, type: "DEBIT" },
      { id: "tx-feira", date: "2026-12-12T12:00:00.000Z", description: "FEIRA DO BAIRRO", amount: 40, type: "DEBIT" },
    ]);

    render(
      <App apiClient={apiClient} authClient={authClient} storage={storage} now={() => FIXED_NOW} allowSignUp={false} />,
    );
    await user.click(screen.getByRole("button", { name: /Entrar no dindin/i }));
    await user.type(screen.getByLabelText(/^E-mail/i), "ryan@dindin.app");
    await user.type(screen.getByLabelText(/^Senha/i), "segredo123");
    await user.click(screen.getByRole("button", { name: /Entrar no dindin/i }));

    const hoje = await screen.findByRole("region", { name: /^Hoje$/i });
    const list = within(hoje).getByRole("list", { name: /Para revisar/i });
    expect(within(list).getAllByText("PIX ENVIADO JOAO SILVA")).toHaveLength(2);

    await user.click(within(list).getAllByRole("button", { name: /PIX ENVIADO JOAO SILVA/i })[0]!);
    const sheet = await screen.findByRole("dialog", { name: /Revisar lançamento/i });
    expect(within(sheet).getByRole("checkbox", { name: /Aplicar sempre que aparecer/i })).toBeChecked();
    const pattern = within(sheet).getByLabelText(/Quando a descrição tiver/i);
    await user.clear(pattern);
    await user.type(pattern, "JOAO SILVA");
    await user.click(within(sheet).getByRole("button", { name: /Moradia/i }));
    await user.click(within(sheet).getByRole("button", { name: /^Salvar$/i }));

    await waitFor(() => {
      expect(screen.queryByText("PIX ENVIADO JOAO SILVA")).not.toBeInTheDocument();
    });
    expect(screen.getByText("FEIRA DO BAIRRO")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /FEIRA DO BAIRRO/i }));
    const sheet2 = await screen.findByRole("dialog", { name: /Revisar lançamento/i });
    await user.click(within(sheet2).getByRole("button", { name: /Manter em Outros/i }));

    expect(await screen.findByText(/Tudo em dia/i)).toBeInTheDocument();
  });

  it("contador na aba Hoje diminui a cada revisão, aparece no Painel e some com Tudo em dia (#29)", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage } = await setupTodayE2E([
      { id: "tx-feira", date: "2026-12-12T12:00:00.000Z", description: "FEIRA DO BAIRRO", amount: 40, type: "DEBIT" },
    ]);
    render(
      <App apiClient={apiClient} authClient={authClient} storage={storage} now={() => FIXED_NOW} allowSignUp={false} />,
    );
    await user.click(screen.getByRole("button", { name: /Entrar no dindin/i }));
    await user.type(screen.getByLabelText(/^E-mail/i), "ryan@dindin.app");
    await user.type(screen.getByLabelText(/^Senha/i), "segredo123");
    await user.click(screen.getByRole("button", { name: /Entrar no dindin/i }));

    const nav = () => screen.getByRole("navigation", { name: /Navegação principal/i });
    expect(
      await within(nav()).findByRole("button", { name: /Hoje.*2 para revisar/i }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /FEIRA DO BAIRRO/i }));
    await user.click(
      within(await screen.findByRole("dialog", { name: /Revisar lançamento/i })).getByRole("button", { name: /Manter em Outros/i }),
    );
    expect(
      await within(nav()).findByRole("button", { name: /Hoje.*1 para revisar/i }),
    ).toBeInTheDocument();

    await user.click(within(nav()).getByRole("button", { name: /Painel/i }));
    await screen.findByTestId("panel-sobra-value");
    expect(within(nav()).getByRole("button", { name: /Hoje.*1 para revisar/i })).toBeInTheDocument();
    await user.click(within(nav()).getByRole("button", { name: /Hoje/i }));

    await user.click(await screen.findByRole("button", { name: /PIX ENVIADO JOAO SILVA/i }));
    await user.click(
      within(await screen.findByRole("dialog", { name: /Revisar lançamento/i })).getByRole("button", { name: /Ignorar/i }),
    );

    const empty = await screen.findByText(/Tudo em dia/i);
    expect(within(empty.parentElement!).getByTestId("today-empty-bot")).toBeInTheDocument();
    expect(within(nav()).getByRole("button", { name: /^Hoje$/i })).toBeInTheDocument();
  });
});
