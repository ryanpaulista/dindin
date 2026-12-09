// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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

function seedPwaHeadMetas() {
  document.head
    .querySelectorAll('meta[name="theme-color"], meta[name="apple-mobile-web-app-status-bar-style"]')
    .forEach((node) => node.remove());

  const themeMeta = document.createElement("meta");
  themeMeta.setAttribute("name", "theme-color");
  themeMeta.setAttribute("content", "#F6F8FA");
  document.head.appendChild(themeMeta);

  const appleStatusMeta = document.createElement("meta");
  appleStatusMeta.setAttribute("name", "apple-mobile-web-app-status-bar-style");
  appleStatusMeta.setAttribute("content", "default");
  document.head.appendChild(appleStatusMeta);
}

function createTestHarness() {
  const authAdapter = new InMemoryAuthAdapter();
  const storageAdapter = new InMemoryStorageAdapter();
  const honoApp = createApp({
    authAdapter,
    storageAdapter,
    now: () => new Date("2026-12-06T12:00:00.000Z"),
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
  return { apiClient, authClient, storage };
}

beforeEach(() => {
  seedPwaHeadMetas();
});

afterEach(() => {
  cleanup();
  document.documentElement.dataset.theme = "light";
});

describe("Seam 2 · Sincronia de Tema PWA & Contenção Visual 390×844", () => {
  it("alterna tema na HomeScreen sincronizando meta theme-color, apple-mobile-web-app-status-bar-style, data-theme e localStorage", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage } = createTestHarness();

    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={storage}
        now={() => new Date("2026-12-06T12:00:00.000Z")}
      />,
    );

    const themeColorMeta = () =>
      document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content");
    const appleStatusMeta = () =>
      document.head
        .querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')
        ?.getAttribute("content");

    expect(document.documentElement.dataset.theme).toBe("light");
    expect(themeColorMeta()).toBe("#F6F8FA");
    expect(appleStatusMeta()).toBe("default");

    await user.click(
      screen.getByRole("button", { name: /Alternar para tema escuro/i }),
    );

    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(storage.getItem("dindin:theme")).toBe("dark");
    expect(themeColorMeta()).toBe("#0D1015");
    expect(appleStatusMeta()).toBe("black-translucent");

    await user.click(
      screen.getByRole("button", { name: /Alternar para tema claro/i }),
    );

    expect(document.documentElement.dataset.theme).toBe("light");
    expect(storage.getItem("dindin:theme")).toBe("light");
    expect(themeColorMeta()).toBe("#F6F8FA");
    expect(appleStatusMeta()).toBe("default");
  });

  it("alterna tema via PreferencesSheet mantendo meta theme-color, apple-mobile-web-app-status-bar-style e storage sincronizados", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage } = createTestHarness();

    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={storage}
        now={() => new Date("2026-12-06T12:00:00.000Z")}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Painel" }));
    await user.type(screen.getByLabelText("E-mail"), "ana@dindin.app");
    await user.type(screen.getByLabelText("Senha"), "segredo123");
    await user.click(screen.getByRole("button", { name: /Entrar no dindin/i }));

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole("button", { name: /Preferências e conta/i }),
    );

    await user.click(
      screen.getByRole("button", {
        name: /Alternar para tema escuro \(Companion Noturno\)/i,
      }),
    );

    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(storage.getItem("dindin:theme")).toBe("dark");
    expect(
      document.head
        .querySelector('meta[name="theme-color"]')
        ?.getAttribute("content"),
    ).toBe("#0D1015");
    expect(
      document.head
        .querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')
        ?.getAttribute("content"),
    ).toBe("black-translucent");

    await user.click(
      screen.getByRole("button", {
        name: /Alternar para tema claro \(Gelado Fosco\)/i,
      }),
    );

    expect(document.documentElement.dataset.theme).toBe("light");
    expect(storage.getItem("dindin:theme")).toBe("light");
    expect(
      document.head
        .querySelector('meta[name="theme-color"]')
        ?.getAttribute("content"),
    ).toBe("#F6F8FA");
    expect(
      document.head
        .querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')
        ?.getAttribute("content"),
    ).toBe("default");
  });

  it("mantém o modal da IncomeScreen contido dentro do AppShell e QuickAddScreen com área intermediária rolável", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage } = createTestHarness();

    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={storage}
        now={() => new Date("2026-12-06T12:00:00.000Z")}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: /Ver painel com exemplo/i }),
    );
    await user.click(screen.getByRole("button", { name: /Renda/i }));
    await user.click(screen.getByRole("button", { name: /\+ Fonte/i }));

    const shell = screen.getByTestId("dindin-shell");
    expect(shell.className).toContain("overflow-x-hidden");
    const dialog = screen.getByRole("dialog");
    expect(shell).toContainElement(dialog);
    expect(dialog.className).toContain("max-h-[90%]");
    expect(dialog.className).toContain("overflow-y-auto");
    expect(dialog.parentElement?.className).toContain("absolute");
    expect(dialog.parentElement?.className).not.toContain("fixed");

    await user.click(screen.getByRole("button", { name: /Fechar modal/i }));
    await user.click(screen.getByRole("button", { name: /Novo lançamento/i }));

    const scrollArea = screen.getByTestId("quick-add-scroll-area");
    expect(scrollArea.className).toContain("overflow-y-auto");
    expect(
      screen.getByRole("button", { name: /Salvar gasto/i }),
    ).toBeInTheDocument();
  });
});
