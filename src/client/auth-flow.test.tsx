// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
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
import { App, resolveAllowSignUp } from "./App.tsx";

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

function createTestHarness(options?: { allowedEmails?: readonly string[] }) {
  const authAdapter = new InMemoryAuthAdapter();
  const storageAdapter = new InMemoryStorageAdapter();
  const honoApp = createApp({
    authAdapter,
    storageAdapter,
    allowedEmails: options?.allowedEmails,
    now: () => new Date("2026-12-06T12:00:00.000Z"),
  });
  const apiClient = createAppRequestApiClient(honoApp);
  const authClient = new InMemoryAuthClient({ tokenRegistry: authAdapter });
  const storage = createMemoryStorage();

  return { authAdapter, storageAdapter, apiClient, authClient, storage };
}

afterEach(() => {
  cleanup();
  document.documentElement.dataset.theme = "light";
});

describe("Seam 2 · Autenticação (Cadastro Público e Modo Privado Opcional) e Onboarding (UC-01, UC-12)", () => {
  it("resolveAllowSignUp libera cadastro por padrão e fecha quando VITE_ALLOW_SIGNUP indica false/0/no/off", () => {
    expect(resolveAllowSignUp(undefined)).toBe(true);
    expect(resolveAllowSignUp("")).toBe(true);
    expect(resolveAllowSignUp("true")).toBe(true);
    expect(resolveAllowSignUp("1")).toBe(true);
    expect(resolveAllowSignUp("false")).toBe(false);
    expect(resolveAllowSignUp(" FALSE ")).toBe(false);
    expect(resolveAllowSignUp("0")).toBe(false);
    expect(resolveAllowSignUp("no")).toBe(false);
    expect(resolveAllowSignUp("off")).toBe(false);
  });

  it("em modo privado fechado (allowSignUp = false), oculta Criar conta, exibe selo Acesso privado do casal e permite Esqueci minha senha", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage } = createTestHarness();

    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={storage}
        allowSignUp={false}
      />,
    );

    expect(
      screen.queryByRole("button", { name: /Começar meu mês/i }),
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /Entrar no dindin/i }),
    );

    expect(
      screen.getByRole("heading", { name: "Entrar no dindin" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Acesso privado do casal")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Criar conta/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Cadastre-se/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Criar minha conta/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Seu nome/i)).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/^E-mail/i), "ryan@dindin.app");
    await user.click(
      screen.getByRole("button", { name: /Esqueci minha senha/i }),
    );
    expect(screen.getByLabelText(/E-mail da conta/i)).toHaveValue(
      "ryan@dindin.app",
    );

    await user.click(
      screen.getByRole("button", { name: /Enviar link de recuperação/i }),
    );

    await waitFor(() => {
      expect(
        screen.getByText(
          /Enviamos um link de recuperação para ryan@dindin.app/i,
        ),
      ).toBeInTheDocument();
    });
    expect(authClient.passwordResetRequests).toEqual(["ryan@dindin.app"]);
  });

  it("permite login de conta autorizada com e-mail e senha, alternância de visibilidade da senha e acesso via Continuar com Google", async () => {
    const user = userEvent.setup();
    const authAdapter = new InMemoryAuthAdapter();
    const storageAdapter = new InMemoryStorageAdapter();
    const honoApp = createApp({
      authAdapter,
      storageAdapter,
      allowedEmails: ["carlos@dindin.app", "lia@gmail.com"],
      now: () => new Date("2026-12-06T12:00:00.000Z"),
    });
    const apiClient = createAppRequestApiClient(honoApp);
    const authClient = new InMemoryAuthClient({
      tokenRegistry: authAdapter,
      initialUsers: [
        {
          id: "user-carlos",
          name: "Carlos Lima",
          email: "carlos@dindin.app",
          password: "minhasenha8",
        },
      ],
      googleUser: {
        id: "user-google-lia",
        name: "Lia Google",
        email: "lia@gmail.com",
      },
    });
    await storageAdapter.upsertProfile({
      userId: "user-carlos",
      displayName: "Carlos Lima",
      theme: "dark",
      mascotFlavor: "acai",
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-01T10:00:00.000Z",
    });

    const storage = createMemoryStorage();

    render(
      <App apiClient={apiClient} authClient={authClient} storage={storage} />,
    );

    await user.click(screen.getByRole("button", { name: /^Painel$/i }));

    const passwordInput = screen.getByLabelText(/^Senha/i);
    expect(passwordInput).toHaveAttribute("type", "password");
    await user.click(screen.getByRole("button", { name: /Mostrar senha/i }));
    expect(passwordInput).toHaveAttribute("type", "text");

    await user.type(screen.getByLabelText(/^E-mail/i), "carlos@dindin.app");
    await user.type(passwordInput, "minhasenha8");
    await user.click(screen.getByRole("button", { name: /Entrar no dindin/i }));

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 0,00",
      );
    });
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(
      screen.getByText(/Moradia, Mercado, Transporte, Lazer, Assinaturas/),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /Preferências e conta/i }),
    );
    expect(screen.getByText("Carlos Lima")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Sair da conta/i }));
    await user.click(screen.getByRole("button", { name: /^Painel$/i }));

    await user.click(
      screen.getByRole("button", { name: /Continuar com Google/i }),
    );

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 0,00",
      );
    });
    await user.click(
      screen.getByRole("button", { name: /Preferências e conta/i }),
    );
    expect(screen.getByText("Lia Google")).toBeInTheDocument();
    expect(screen.getByText("lia@gmail.com")).toBeInTheDocument();
  });

  it("bloqueia acesso com 403 ACCESS_RESTRICTED, encerra sessão e exibe banner Goiaba na AuthScreen (e-mail e Google)", async () => {
    const user = userEvent.setup();
    const authAdapter = new InMemoryAuthAdapter();
    const storageAdapter = new InMemoryStorageAdapter();
    const honoApp = createApp({
      authAdapter,
      storageAdapter,
      allowedEmails: ["ryan@dindin.app", "namorada@dindin.app"],
      now: () => new Date("2026-12-06T12:00:00.000Z"),
    });
    const apiClient = createAppRequestApiClient(honoApp);
    const authClient = new InMemoryAuthClient({
      tokenRegistry: authAdapter,
      initialUsers: [
        {
          id: "user-intruso",
          name: "Intruso",
          email: "intruso@externo.com",
          password: "segredo123",
        },
      ],
      googleUser: {
        id: "user-google-intruso",
        name: "Google Intruso",
        email: "intruso.google@externo.com",
      },
    });
    const storage = createMemoryStorage();

    render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={storage}
        allowSignUp={false}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: /Entrar no dindin/i }),
    );
    await user.type(screen.getByLabelText(/^E-mail/i), "intruso@externo.com");
    await user.type(screen.getByLabelText(/^Senha/i), "segredo123");
    await user.click(screen.getByRole("button", { name: /Entrar no dindin/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Acesso restrito às contas autorizadas deste aplicativo.",
      );
    });
    expect(await authClient.getSession()).toBeNull();
    expect(screen.queryByTestId("panel-sobra-value")).not.toBeInTheDocument();

    // Também bloqueia login via Google OAuth fora da allowlist
    await user.click(
      screen.getByRole("button", { name: /Continuar com Google/i }),
    );
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Acesso restrito às contas autorizadas deste aplicativo.",
      );
    });
    expect(await authClient.getSession()).toBeNull();
  });

  it("executa fluxo completo de recuperação de senha (PASSWORD_RECOVERY -> Definir nova senha -> updatePassword -> Painel)", async () => {
    const user = userEvent.setup();
    const authAdapter = new InMemoryAuthAdapter();
    const storageAdapter = new InMemoryStorageAdapter();
    const honoApp = createApp({
      authAdapter,
      storageAdapter,
      allowedEmails: ["ana@dindin.app"],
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

    render(
      <App apiClient={apiClient} authClient={authClient} storage={storage} />,
    );

    // Dispara evento de recuperação de senha (simula retorno do link de e-mail)
    authClient.triggerPasswordRecovery("ana@dindin.app");

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /Definir nova senha/i }),
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("button", { name: /Criar conta/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("panel-sobra-value")).not.toBeInTheDocument();

    // Valida senha < 6 caracteres e divergência na confirmação
    await user.type(screen.getByLabelText(/^Nova senha$/i), "12345");
    await user.type(screen.getByLabelText(/^Confirmar nova senha$/i), "12345");
    await user.click(
      screen.getByRole("button", { name: /Salvar nova senha/i }),
    );
    expect(
      screen.getByText(/A nova senha precisa ter pelo menos 6 caracteres\./i),
    ).toBeInTheDocument();

    await user.clear(screen.getByLabelText(/^Nova senha$/i));
    await user.clear(screen.getByLabelText(/^Confirmar nova senha$/i));
    await user.type(screen.getByLabelText(/^Nova senha$/i), "novaSenha99");
    await user.type(screen.getByLabelText(/^Confirmar nova senha$/i), "outra99");
    await user.click(
      screen.getByRole("button", { name: /Salvar nova senha/i }),
    );
    expect(screen.getByText(/As senhas não coincidem\./i)).toBeInTheDocument();

    // Submete senha válida
    await user.clear(screen.getByLabelText(/^Confirmar nova senha$/i));
    await user.type(
      screen.getByLabelText(/^Confirmar nova senha$/i),
      "novaSenha99",
    );
    await user.click(
      screen.getByRole("button", { name: /Salvar nova senha/i }),
    );

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(
        /Senha atualizada com sucesso/i,
      );
    });

    await user.click(
      screen.getByRole("button", { name: /Continuar no dindin/i }),
    );

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 0,00",
      );
    });

    // Sai e entra novamente usando a nova senha
    await user.click(
      screen.getByRole("button", { name: /Preferências e conta/i }),
    );
    await user.click(screen.getByRole("button", { name: /Sair da conta/i }));
    await user.click(screen.getByRole("button", { name: /^Painel$/i }));
    await user.type(screen.getByLabelText(/^E-mail/i), "ana@dindin.app");
    await user.type(screen.getByLabelText(/^Senha/i), "novaSenha99");
    await user.click(screen.getByRole("button", { name: /Entrar no dindin/i }));

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 0,00",
      );
    });
  });

  it("redireciona para Página Inicial sem tela branca quando onAuthStateChange emite null em tela autenticada", async () => {
    const user = userEvent.setup();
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

    render(
      <App apiClient={apiClient} authClient={authClient} storage={storage} />,
    );

    await user.click(screen.getByRole("button", { name: /^Painel$/i }));
    await user.type(screen.getByLabelText(/^E-mail/i), "ana@dindin.app");
    await user.type(screen.getByLabelText(/^Senha/i), "segredo123");
    await user.click(screen.getByRole("button", { name: /Entrar no dindin/i }));

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toBeInTheDocument();
    });

    // Simula expiração/encerramento externo de sessão emitindo null em onAuthStateChange
    await authClient.signOut();

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Começar meu mês/i }),
      ).toBeInTheDocument();
    });
  });

  it("inicia com cadastro público habilitado por padrão, executa onboarding com 5 sabores (sem Limão) e entra no Painel", async () => {
    const user = userEvent.setup();
    const { apiClient, authClient, storage } = createTestHarness();

    const { container } = render(
      <App
        apiClient={apiClient}
        authClient={authClient}
        storage={storage}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: /Começar meu mês/i }),
    );

    expect(
      screen.getByText(/Já começa com 5 categorias prontas/i),
    ).toBeInTheDocument();

    const dots = Array.from(
      container.querySelectorAll("[data-flavor-dot]"),
    ).map((el) => el.getAttribute("data-flavor-dot"));
    expect(dots).toEqual(["goiaba", "maracuja", "ceu", "acai", "cupuacu"]);
    expect(dots).not.toContain("limao");

    await user.type(screen.getByLabelText(/Seu nome/i), "Maria Souza");
    await user.type(screen.getByLabelText(/^E-mail/i), "maria@dindin.app");
    await user.type(screen.getByLabelText(/^Senha/i), "segredo123");

    await user.click(
      screen.getByRole("button", { name: /Criar minha conta/i }),
    );

    await goToPanel();
    await waitFor(() => {
      expect(screen.getByTestId("panel-sobra-value")).toHaveTextContent(
        "R$ 0,00",
      );
    });
  });
});
