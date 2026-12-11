import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import type { AuthenticatedSessionUser } from "../../shared/index.ts";

export interface AuthSession {
  accessToken: string;
  user: AuthenticatedSessionUser;
}

export type AuthErrorCode =
  | "INVALID_CREDENTIALS"
  | "EMAIL_ALREADY_IN_USE"
  | "WEAK_PASSWORD"
  | "INVALID_EMAIL"
  | "OAUTH_UNAVAILABLE"
  | "NOT_CONFIGURED"
  | "UNKNOWN";

export class AuthClientError extends Error {
  readonly code: AuthErrorCode;

  constructor(code: AuthErrorCode, message: string) {
    super(message);
    this.name = "AuthClientError";
    this.code = code;
  }
}

export interface SignUpInput {
  name: string;
  email: string;
  password: string;
}

export interface SignInInput {
  email: string;
  password: string;
}

export interface AuthAdapterClient {
  getSession(): Promise<AuthSession | null>;
  signUpWithEmail(input: SignUpInput): Promise<AuthSession>;
  signInWithEmail(input: SignInInput): Promise<AuthSession>;
  signInWithGoogle(): Promise<AuthSession | null>;
  requestPasswordReset(email: string): Promise<void>;
  updatePassword(newPassword: string): Promise<void>;
  signOut(): Promise<void>;
  onAuthStateChange(listener: (session: AuthSession | null) => void): () => void;
  onPasswordRecovery?: (callback: () => void) => () => void;
  /**
   * Indica, sem esperar a rede, se há uma sessão salva (ou um retorno de login
   * social na URL) que será restaurada. Usado para mostrar a tela de
   * carregamento só quando há login em andamento.
   */
  hasPendingSession?: () => boolean;
}

/** Sessão do Supabase salva no navegador (`sb-<projeto>-auth-token`) ou retorno OAuth na URL. */
function hasStoredSupabaseSession(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    const { hash, search } = window.location;
    if (hash.includes("access_token=") || /[?&]code=/.test(search)) {
      return true;
    }
    const storage = window.localStorage;
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key && /^sb-.+-auth-token$/.test(key)) {
        return true;
      }
    }
  } catch {
    // Storage indisponível: segue sem tela de carregamento.
  }
  return false;
}

export interface SupabaseAuthConfig {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  redirectTo?: string;
}

function mapSupabaseSession(session: Session | null): AuthSession | null {
  if (!session || !session.access_token || !session.user?.email) {
    return null;
  }
  const metadataName =
    session.user.user_metadata?.["full_name"] ??
    session.user.user_metadata?.["name"];
  return {
    accessToken: session.access_token,
    user: {
      id: session.user.id,
      email: session.user.email,
      displayName: typeof metadataName === "string" ? metadataName : undefined,
    },
  };
}

function mapSupabaseError(message: string): AuthClientError {
  const normalized = message.toLowerCase();
  if (
    normalized.includes("already registered") ||
    normalized.includes("already been registered") ||
    normalized.includes("user already exists")
  ) {
    return new AuthClientError(
      "EMAIL_ALREADY_IN_USE",
      "Este e-mail já está cadastrado. Tente entrar ou recuperar sua senha.",
    );
  }
  if (
    normalized.includes("invalid login credentials") ||
    normalized.includes("invalid credentials")
  ) {
    return new AuthClientError(
      "INVALID_CREDENTIALS",
      "E-mail ou senha incorretos. Confira seus dados e tente novamente.",
    );
  }
  if (normalized.includes("password") && normalized.includes("least")) {
    return new AuthClientError(
      "WEAK_PASSWORD",
      "A senha precisa ter pelo menos 8 caracteres.",
    );
  }
  if (normalized.includes("invalid email") || normalized.includes("email")) {
    return new AuthClientError(
      "INVALID_EMAIL",
      "Digite um endereço de e-mail válido.",
    );
  }
  return new AuthClientError(
    "UNKNOWN",
    "Não foi possível concluir a autenticação. Tente novamente.",
  );
}

function createUnconfiguredAuthClient(): AuthAdapterClient {
  const notConfigured = () =>
    new AuthClientError(
      "NOT_CONFIGURED",
      "Autenticação ainda não configurada neste ambiente.",
    );

  return {
    async getSession() {
      return null;
    },
    async signUpWithEmail() {
      throw notConfigured();
    },
    async signInWithEmail() {
      throw notConfigured();
    },
    async signInWithGoogle() {
      throw notConfigured();
    },
    async requestPasswordReset() {
      throw notConfigured();
    },
    async updatePassword() {
      throw notConfigured();
    },
    async signOut() {
      // Sem sessão ativa quando não configurado.
    },
    onAuthStateChange() {
      return () => {};
    },
    onPasswordRecovery() {
      return () => {};
    },
  };
}

export function createSupabaseAuthClient(
  config: SupabaseAuthConfig = {},
): AuthAdapterClient {
  const env = (import.meta as ImportMeta & {
    env?: Record<string, string | undefined>;
  }).env;

  const supabaseUrl = config.supabaseUrl ?? env?.VITE_SUPABASE_URL;
  const supabaseAnonKey = config.supabaseAnonKey ?? env?.VITE_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return createUnconfiguredAuthClient();
  }

  const client: SupabaseClient = createClient(supabaseUrl, supabaseAnonKey);
  const redirectTo =
    config.redirectTo ??
    (typeof window !== "undefined" ? window.location.origin : undefined);

  return {
    hasPendingSession: hasStoredSupabaseSession,
    async getSession() {
      const { data, error } = await client.auth.getSession();
      if (error) {
        return null;
      }
      return mapSupabaseSession(data.session);
    },

    async signUpWithEmail({ name, email, password }) {
      const { data, error } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { full_name: name.trim() },
          emailRedirectTo: redirectTo,
        },
      });
      if (error) {
        throw mapSupabaseError(error.message);
      }
      const mapped = mapSupabaseSession(data.session);
      if (!mapped) {
        throw new AuthClientError(
          "UNKNOWN",
          "Conta criada. Confirme seu e-mail para continuar.",
        );
      }
      return mapped;
    },

    async signInWithEmail({ email, password }) {
      const { data, error } = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        throw mapSupabaseError(error.message);
      }
      const mapped = mapSupabaseSession(data.session);
      if (!mapped) {
        throw new AuthClientError(
          "INVALID_CREDENTIALS",
          "E-mail ou senha incorretos. Confira seus dados e tente novamente.",
        );
      }
      return mapped;
    },

    async signInWithGoogle() {
      const { error } = await client.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo },
      });
      if (error) {
        throw new AuthClientError(
          "OAUTH_UNAVAILABLE",
          "Não foi possível iniciar o acesso com Google. Tente novamente.",
        );
      }
      return null;
    },

    async requestPasswordReset(email) {
      const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
        redirectTo,
      });
      if (error) {
        throw mapSupabaseError(error.message);
      }
    },

    async updatePassword(newPassword) {
      if (newPassword.length < 6) {
        throw new AuthClientError(
          "WEAK_PASSWORD",
          "A nova senha precisa ter pelo menos 6 caracteres.",
        );
      }
      const { error } = await client.auth.updateUser({
        password: newPassword,
      });
      if (error) {
        throw mapSupabaseError(error.message);
      }
    },

    async signOut() {
      await client.auth.signOut();
    },

    onAuthStateChange(listener) {
      const { data } = client.auth.onAuthStateChange((event, session) => {
        if (event === "PASSWORD_RECOVERY") {
          return;
        }
        listener(mapSupabaseSession(session));
      });
      return () => {
        data.subscription.unsubscribe();
      };
    },

    onPasswordRecovery(callback) {
      const { data } = client.auth.onAuthStateChange((event) => {
        if (event === "PASSWORD_RECOVERY") {
          callback();
        }
      });
      return () => {
        data.subscription.unsubscribe();
      };
    },
  };
}

export interface TokenRegistry {
  registerToken(token: string, user: AuthenticatedSessionUser): void;
  revokeToken(token: string): void;
}

export interface InMemoryUserSeed {
  id?: string;
  name: string;
  email: string;
  password: string;
}

export interface InMemoryAuthClientOptions {
  tokenRegistry?: TokenRegistry;
  initialUsers?: readonly InMemoryUserSeed[];
  googleUser?: {
    id?: string;
    name: string;
    email: string;
  };
  googleError?: string;
}

interface StoredMemoryUser {
  id: string;
  name: string;
  email: string;
  password: string;
}

const EMAIL_CHECK_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Adapter de autenticação em memória para testes da Seam 2.
 * Emite tokens Bearer compatíveis com `InMemoryAuthAdapter`.
 */
export class InMemoryAuthClient implements AuthAdapterClient {
  private readonly usersByEmail = new Map<string, StoredMemoryUser>();
  private readonly listeners = new Set<(session: AuthSession | null) => void>();
  private readonly recoveryListeners = new Set<() => void>();
  private readonly tokenRegistry?: TokenRegistry;
  private readonly googleUser: { id: string; name: string; email: string };
  private readonly googleError?: string;
  private currentSession: AuthSession | null = null;
  private pendingRecoveryEmail: string | null = null;
  readonly passwordResetRequests: string[] = [];

  constructor(options: InMemoryAuthClientOptions = {}) {
    this.tokenRegistry = options.tokenRegistry;
    this.googleError = options.googleError;
    this.googleUser = {
      id: options.googleUser?.id ?? "google-user-1",
      name: options.googleUser?.name ?? "Usuário Google",
      email: options.googleUser?.email ?? "google@dindin.app",
    };

    for (const seed of options.initialUsers ?? []) {
      const normalizedEmail = seed.email.trim().toLowerCase();
      this.usersByEmail.set(normalizedEmail, {
        id: seed.id ?? crypto.randomUUID(),
        name: seed.name.trim(),
        email: normalizedEmail,
        password: seed.password,
      });
    }
  }

  private notify(session: AuthSession | null): void {
    for (const listener of this.listeners) {
      listener(session);
    }
  }

  private issueSession(
    user: {
      id: string;
      email: string;
      displayName?: string;
    },
    options?: { silent?: boolean },
  ): AuthSession {
    if (this.currentSession) {
      this.tokenRegistry?.revokeToken(this.currentSession.accessToken);
    }

    const token = `mem-token-${crypto.randomUUID()}`;
    const sessionUser: AuthenticatedSessionUser = {
      id: user.id,
      email: user.email,
      ...(user.displayName ? { displayName: user.displayName } : {}),
    };
    this.tokenRegistry?.registerToken(token, sessionUser);

    const session: AuthSession = {
      accessToken: token,
      user: sessionUser,
    };
    this.currentSession = session;
    if (!options?.silent) {
      this.notify(session);
    }
    return session;
  }

  async getSession(): Promise<AuthSession | null> {
    return this.currentSession;
  }

  hasPendingSession(): boolean {
    return this.currentSession !== null;
  }

  async signUpWithEmail({ name, email, password }: SignUpInput): Promise<AuthSession> {
    const normalizedEmail = email.trim().toLowerCase();
    const trimmedName = name.trim();

    if (!EMAIL_CHECK_REGEX.test(normalizedEmail)) {
      throw new AuthClientError(
        "INVALID_EMAIL",
        "Digite um endereço de e-mail válido.",
      );
    }

    if (password.length < 8) {
      throw new AuthClientError(
        "WEAK_PASSWORD",
        "A senha precisa ter pelo menos 8 caracteres.",
      );
    }

    if (this.usersByEmail.has(normalizedEmail)) {
      throw new AuthClientError(
        "EMAIL_ALREADY_IN_USE",
        "Este e-mail já está cadastrado. Tente entrar ou recuperar sua senha.",
      );
    }

    const created: StoredMemoryUser = {
      id: crypto.randomUUID(),
      name: trimmedName,
      email: normalizedEmail,
      password,
    };
    this.usersByEmail.set(normalizedEmail, created);

    return this.issueSession({
      id: created.id,
      email: created.email,
      displayName: created.name,
    });
  }

  async signInWithEmail({ email, password }: SignInInput): Promise<AuthSession> {
    const normalizedEmail = email.trim().toLowerCase();
    const existing = this.usersByEmail.get(normalizedEmail);

    if (!existing || existing.password !== password) {
      throw new AuthClientError(
        "INVALID_CREDENTIALS",
        "E-mail ou senha incorretos. Confira seus dados e tente novamente.",
      );
    }

    return this.issueSession({
      id: existing.id,
      email: existing.email,
      displayName: existing.name,
    });
  }

  async signInWithGoogle(): Promise<AuthSession | null> {
    if (this.googleError) {
      throw new AuthClientError("OAUTH_UNAVAILABLE", this.googleError);
    }

    const normalizedEmail = this.googleUser.email.trim().toLowerCase();
    let existing = this.usersByEmail.get(normalizedEmail);
    if (!existing) {
      existing = {
        id: this.googleUser.id,
        name: this.googleUser.name,
        email: normalizedEmail,
        password: crypto.randomUUID(),
      };
      this.usersByEmail.set(normalizedEmail, existing);
    }

    return this.issueSession({
      id: existing.id,
      email: existing.email,
      displayName: existing.name,
    });
  }

  async requestPasswordReset(email: string): Promise<void> {
    const normalizedEmail = email.trim().toLowerCase();
    if (!EMAIL_CHECK_REGEX.test(normalizedEmail)) {
      throw new AuthClientError(
        "INVALID_EMAIL",
        "Digite um endereço de e-mail válido.",
      );
    }
    this.passwordResetRequests.push(normalizedEmail);
  }

  triggerPasswordRecovery(email: string): void {
    const normalizedEmail = email.trim().toLowerCase();
    const existing = this.usersByEmail.get(normalizedEmail);
    if (!existing) {
      throw new AuthClientError(
        "INVALID_EMAIL",
        "Nenhuma conta encontrada para este e-mail.",
      );
    }
    this.pendingRecoveryEmail = normalizedEmail;
    this.issueSession(
      {
        id: existing.id,
        email: existing.email,
        displayName: existing.name,
      },
      { silent: true },
    );
    for (const callback of this.recoveryListeners) {
      callback();
    }
  }

  async updatePassword(newPassword: string): Promise<void> {
    if (newPassword.length < 6) {
      throw new AuthClientError(
        "WEAK_PASSWORD",
        "A nova senha precisa ter pelo menos 6 caracteres.",
      );
    }
    const targetEmail =
      this.pendingRecoveryEmail ??
      this.currentSession?.user.email.trim().toLowerCase();
    const existing = targetEmail ? this.usersByEmail.get(targetEmail) : undefined;
    if (!existing) {
      throw new AuthClientError(
        "INVALID_CREDENTIALS",
        "Sessão de recuperação inválida ou expirada.",
      );
    }
    existing.password = newPassword;
    this.pendingRecoveryEmail = null;
    if (!this.currentSession) {
      this.issueSession(
        {
          id: existing.id,
          email: existing.email,
          displayName: existing.name,
        },
        { silent: true },
      );
    }
  }

  async signOut(): Promise<void> {
    if (this.currentSession) {
      this.tokenRegistry?.revokeToken(this.currentSession.accessToken);
    }
    this.currentSession = null;
    this.pendingRecoveryEmail = null;
    this.notify(null);
  }

  onAuthStateChange(listener: (session: AuthSession | null) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  onPasswordRecovery(callback: () => void): () => void {
    this.recoveryListeners.add(callback);
    return () => {
      this.recoveryListeners.delete(callback);
    };
  }
}
