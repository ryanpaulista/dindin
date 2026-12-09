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
import { InMemoryPluggyAdapter } from "../server/adapters/pluggy.ts";
import { createApp } from "../server/app.ts";
import { InMemoryAuthClient } from "./adapters/auth.ts";
import { createAppRequestApiClient } from "./adapters/http.ts";
import { App } from "./App.tsx";

/** Após o login o app abre em Hoje (#27); navega ao Painel pelo atalho do card de sobra. */
async function goToPanel() {
  fireEvent.click(await screen.findByRole("button", { name: /Ver no Painel/i }));
}

const TEST_ENCRYPTION_KEY = Buffer.from(
  "0123456789abcdef0123456789abcdef",
  "utf8",
).toString("base64");

const FIXED_NOW = new Date("2026-12-18T12:00:00.000Z");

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

afterEach(() => {
  cleanup();
  document.documentElement.dataset.theme = "light";
});

describe("Seam 2 · Reservas & Cofrinhos (Open Finance + Manual + Modo Exemplo)", () => {
  it("sincroniza cofrinho/RDB via Pluggy, permite apelidar, definir meta e criar reserva manual em 04 · Ganho & Fechamento", async () => {
    const user = userEvent.setup();
    const authAdapter = new InMemoryAuthAdapter();
    const storageAdapter = new InMemoryStorageAdapter();
    const pluggyAdapter = new InMemoryPluggyAdapter();

    pluggyAdapter.registerCredentials("client-res", "secret-res");
    pluggyAdapter.seedItem({
      id: "item-res-1",
      connector: { id: 201, name: "Nubank" },
    });
    pluggyAdapter.seedAccounts("item-res-1", [
      {
        id: "acc-bank-res",
        itemId: "item-res-1",
        type: "BANK",
        subtype: "CHECKING_ACCOUNT",
        name: "Conta Nubank",
        number: "1234",
        balance: 2000,
        currencyCode: "BRL",
      },
    ]);
    pluggyAdapter.seedInvestments("item-res-1", [
      {
        id: "inv-caixinha-1",
        itemId: "item-res-1",
        type: "FIXED_INCOME",
        subtype: "RDB",
        name: "RDB Resgate Imediato",
        balance: 4000,
        rate: 100,
        rateType: "CDI",
        status: "ACTIVE",
        institution: { name: "Nubank" },
      },
    ]);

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
          id: "user-ryan",
          name: "Ryan",
          email: "ryan@dindin.app",
          password: "segredo123",
        },
      ],
    });

    await authClient.signInWithEmail({
      email: "ryan@dindin.app",
      password: "segredo123",
    });
    const session = (await authClient.getSession())!;
    await apiClient.createPluggyConnection(session.accessToken, {
      label: "Nubank",
      pluggyClientId: "client-res",
      pluggyClientSecret: "secret-res",
      pluggyItemId: "item-res-1",
    });
    await apiClient.syncPluggy(session.accessToken);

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
      expect(screen.getByTestId("panel-sobra-value")).toBeInTheDocument();
    });

    // Navega para 04 · Ganho & Fechamento
    await user.click(screen.getByRole("button", { name: /^Renda$/i }));

    const reservesSection = await screen.findByTestId("reserves-section");
    await waitFor(() => {
      expect(
        within(reservesSection).getByTestId("reserves-total-value"),
      ).toHaveTextContent("R$ 4.000,00");
    });
    expect(
      within(reservesSection).getByText("RDB Resgate Imediato"),
    ).toBeInTheDocument();
    expect(
      within(reservesSection).getByText("Nubank · 100% CDI"),
    ).toBeInTheDocument();

    // Toca na reserva Pluggy para dar apelido amigável + definir meta de R$ 10.000,00
    await user.click(
      within(reservesSection).getByRole("button", {
        name: /RDB Resgate Imediato/i,
      }),
    );

    const editDialog = await screen.findByRole("dialog", {
      name: "Editar reserva",
    });
    const nameInput = within(editDialog).getByLabelText(/Apelido amigável/i);
    await user.clear(nameInput);
    await user.type(nameInput, "Reserva de emergência");
    await user.type(
      within(editDialog).getByLabelText(/Meta opcional/i),
      "10000,00",
    );
    await user.click(
      within(editDialog).getByRole("button", { name: /Salvar alterações/i }),
    );

    await waitFor(() => {
      expect(
        within(reservesSection).getByText("Reserva de emergência"),
      ).toBeInTheDocument();
    });
    expect(within(reservesSection).getByText("40% da meta")).toBeInTheDocument();

    // Cria reserva manual "Viagem" com R$ 1.500,00
    await user.click(
      within(reservesSection).getByRole("button", { name: /Nova reserva/i }),
    );
    const createDialog = await screen.findByRole("dialog", {
      name: "Nova reserva",
    });
    await user.type(
      within(createDialog).getByLabelText(/Nome da reserva/i),
      "Viagem",
    );
    await user.type(
      within(createDialog).getByLabelText(/Saldo atual/i),
      "1500,00",
    );
    await user.click(
      within(createDialog).getByRole("button", { name: /Criar reserva/i }),
    );

    await waitFor(() => {
      expect(
        within(reservesSection).getByTestId("reserves-total-value"),
      ).toHaveTextContent("R$ 5.500,00");
    });
    expect(within(reservesSection).getByText("Viagem")).toBeInTheDocument();
  });

  it("exibe e permite gerenciar reservas no Modo Exemplo localmente", async () => {
    const user = userEvent.setup();
    const honoApp = createApp({
      authAdapter: new InMemoryAuthAdapter(),
      storageAdapter: new InMemoryStorageAdapter(),
      now: () => FIXED_NOW,
    });

    render(
      <App
        apiClient={createAppRequestApiClient(honoApp)}
        storage={createMemoryStorage()}
        now={() => FIXED_NOW}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: /Ver painel com exemplo/i }),
    );
    await user.click(screen.getByRole("button", { name: /^Renda$/i }));

    const reservesSection = await screen.findByTestId("reserves-section");
    expect(
      within(reservesSection).getByTestId("reserves-total-value"),
    ).toHaveTextContent("R$ 15.650,00");
    expect(
      within(reservesSection).getByText("Reserva de emergência"),
    ).toBeInTheDocument();
    expect(
      within(reservesSection).getByText("Viagem do casal"),
    ).toBeInTheDocument();
  });
});
