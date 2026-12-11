// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { AuthAdapterClient, AuthSession } from "./adapters/auth.ts";
import type { ApiClient } from "./adapters/http.ts";
import { App } from "./App.tsx";

const SESSION: AuthSession = {
  accessToken: "token-boot",
  user: { id: "user-boot", email: "boot@dindin.app", name: "Boot" },
} as AuthSession;

function createAuthClient(session: AuthSession | null): AuthAdapterClient {
  return new Proxy(
    {
      async getSession() {
        return session;
      },
      mayRestoreSession() {
        return session !== null;
      },
      onAuthStateChange() {
        return () => {};
      },
      onPasswordRecovery() {
        return () => {};
      },
    },
    {
      get(target, prop) {
        if (prop in target) {
          return target[prop as keyof typeof target];
        }
        return async () => {
          throw new Error(`Não esperado: ${String(prop)}`);
        };
      },
    },
  ) as unknown as AuthAdapterClient;
}

/** Toda chamada de API fica pendente até `release` ser chamado com erro. */
function createPendingApiClient() {
  const rejecters: Array<(error: Error) => void> = [];
  const apiClient = new Proxy(
    {},
    {
      get(_target, prop) {
        // Não finge ser uma Promise: `await apiClient` não deve travar o teste.
        if (prop === "then") {
          return undefined;
        }
        return () =>
          new Promise((_, reject) => {
            rejecters.push(reject);
          });
      },
    },
  ) as ApiClient;
  return {
    apiClient,
    failAll() {
      for (const reject of rejecters.splice(0)) {
        reject(new Error("falha de rede"));
      }
    },
  };
}

afterEach(() => {
  cleanup();
});

describe("Carregamento inicial (restauração de sessão)", () => {
  it("mostra a tela de carregamento enquanto a sessão salva é restaurada, sem piscar a página inicial", async () => {
    const { apiClient } = createPendingApiClient();

    render(<App apiClient={apiClient} authClient={createAuthClient(SESSION)} />);

    const loading = await screen.findByTestId("boot-loading");
    expect(loading).toHaveTextContent(/Entrando/i);
    expect(screen.getByRole("status")).toBe(loading);
    // O leitor de tela anuncia só o status, não o mascote decorativo
    expect(within(loading).queryByRole("img")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Ver painel com exemplo/i }),
    ).not.toBeInTheDocument();
  });

  it("sem sessão salva, sai do carregamento e mostra a página inicial", async () => {
    const { apiClient } = createPendingApiClient();

    render(<App apiClient={apiClient} authClient={createAuthClient(null)} />);

    expect(
      await screen.findByRole("button", { name: /Ver painel com exemplo/i }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("boot-loading")).not.toBeInTheDocument();
  });

  it("se a restauração falhar, sai do carregamento e volta para a página inicial", async () => {
    const pending = createPendingApiClient();

    render(
      <App
        apiClient={pending.apiClient}
        authClient={createAuthClient(SESSION)}
      />,
    );
    await screen.findByTestId("boot-loading");

    pending.failAll();

    expect(
      await screen.findByRole("button", { name: /Ver painel com exemplo/i }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("boot-loading")).not.toBeInTheDocument();
  });
});
