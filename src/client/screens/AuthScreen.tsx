import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  User,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  DEFAULT_CATEGORIES,
  type MascotFlavorId,
  type ThemeMode,
} from "../../shared/index.ts";
import {
  AuthClientError,
  type AuthAdapterClient,
  type AuthSession,
} from "../adapters/auth.ts";
import { DindinBot } from "../components/DindinBot.tsx";

export type AuthScreenMode = "login" | "signup" | "recovery";

export interface AuthScreenProps {
  mode: AuthScreenMode;
  theme: ThemeMode;
  mascotFlavor?: MascotFlavorId;
  allowSignUp?: boolean;
  authClient: AuthAdapterClient;
  onModeChange: (nextMode: AuthScreenMode) => void;
  onBack: () => void;
  onAuthenticated: (
    session: AuthSession,
    options?: { isSignUp?: boolean; displayName?: string },
  ) => Promise<void> | void;
}

interface FieldErrors {
  name?: string;
  email?: string;
  password?: string;
  newPassword?: string;
  confirmPassword?: string;
}

const EMAIL_FORMAT_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function GoogleMark() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M17.64 9.2045C17.64 8.5664 17.5827 7.9527 17.4764 7.3636H9V10.845H13.8436C13.635 11.97 13.0009 12.9232 12.0477 13.5614V15.8195H14.9564C16.6582 14.2527 17.64 11.9455 17.64 9.2045Z"
        fill="#4285F4"
      />
      <path
        d="M9 18C11.43 18 13.4673 17.1941 14.9564 15.8195L12.0477 13.5614C11.2418 14.1014 10.2109 14.4205 9 14.4205C6.65591 14.4205 4.67182 12.8373 3.96409 10.71H0.957275V13.0418C2.43818 15.9832 5.48182 18 9 18Z"
        fill="#34A853"
      />
      <path
        d="M3.96409 10.71C3.78409 10.17 3.68182 9.5932 3.68182 9C3.68182 8.4068 3.78409 7.83 3.96409 7.29V4.9582H0.957275C0.347727 6.1732 0 7.5477 0 9C0 10.4523 0.347727 11.8268 0.957275 13.0418L3.96409 10.71Z"
        fill="#FBBC05"
      />
      <path
        d="M9 3.5795C10.3214 3.5795 11.5077 4.0336 12.4405 4.9255L15.0218 2.3441C13.4632 0.8918 11.4259 0 9 0C5.48182 0 2.43818 2.0168 0.957275 4.9582L3.96409 7.29C4.67182 5.1627 6.65591 3.5795 9 3.5795Z"
        fill="#EA4335"
      />
    </svg>
  );
}

function validateAuthForm(
  mode: AuthScreenMode,
  name: string,
  email: string,
  password: string,
): FieldErrors {
  const errors: FieldErrors = {};
  const trimmedName = name.trim();
  const trimmedEmail = email.trim();

  if (mode === "signup" && !trimmedName) {
    errors.name = "Informe seu nome.";
  }

  if (!trimmedEmail) {
    errors.email = "Informe seu e-mail.";
  } else if (!EMAIL_FORMAT_REGEX.test(trimmedEmail)) {
    errors.email = "Digite um e-mail válido.";
  }

  if (!password) {
    errors.password = "Informe sua senha.";
  } else if (mode === "signup" && password.length < 8) {
    errors.password = "A senha precisa ter pelo menos 8 caracteres.";
  }

  return errors;
}

function resolveAuthErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof AuthClientError) {
    return error.message;
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

export function AuthScreen({
  mode,
  theme,
  mascotFlavor = "limao",
  allowSignUp = true,
  authClient,
  onModeChange,
  onBack,
  onAuthenticated,
}: AuthScreenProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordUpdated, setPasswordUpdated] = useState(false);
  const [recoveredSession, setRecoveredSession] = useState<AuthSession | null>(
    null,
  );

  const [isRecoveryOpen, setIsRecoveryOpen] = useState(false);
  const [recoverySentEmail, setRecoverySentEmail] = useState<string | null>(
    null,
  );

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<
    "idle" | "email" | "google" | "recovery" | "update-password"
  >("idle");

  const effectiveMode: AuthScreenMode =
    !allowSignUp && mode === "signup" ? "login" : mode;
  const isSignup = effectiveMode === "signup";
  const isPasswordResetMode = effectiveMode === "recovery";
  const isBusy = submitting !== "idle";

  const switchMode = (nextMode: AuthScreenMode) => {
    const resolvedNextMode: AuthScreenMode =
      !allowSignUp && nextMode === "signup" ? "login" : nextMode;
    setFieldErrors({});
    setFormError(null);
    setIsRecoveryOpen(false);
    setRecoverySentEmail(null);
    setPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setPasswordUpdated(false);
    setRecoveredSession(null);
    setShowPassword(false);
    onModeChange(resolvedNextMode);
  };

  const handleGoogleAuth = async () => {
    if (isBusy) {
      return;
    }
    setFormError(null);
    setFieldErrors({});
    setSubmitting("google");

    try {
      const session = await authClient.signInWithGoogle();
      if (session) {
        await onAuthenticated(session, {
          isSignUp: isSignup,
          displayName: session.user.displayName,
        });
      }
    } catch (error) {
      setFormError(
        resolveAuthErrorMessage(
          error,
          "Não foi possível entrar com Google. Tente novamente.",
        ),
      );
    } finally {
      setSubmitting("idle");
    }
  };

  const handleEmailSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (isBusy) {
      return;
    }

    setFormError(null);
    const errors = validateAuthForm(effectiveMode, name, email, password);
    if (errors.name || errors.email || errors.password) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    setSubmitting("email");

    try {
      if (isSignup) {
        const trimmedName = name.trim();
        const session = await authClient.signUpWithEmail({
          name: trimmedName,
          email: email.trim(),
          password,
        });
        await onAuthenticated(session, {
          isSignUp: true,
          displayName: trimmedName,
        });
      } else {
        const session = await authClient.signInWithEmail({
          email: email.trim(),
          password,
        });
        await onAuthenticated(session, {
          isSignUp: false,
          displayName: session.user.displayName,
        });
      }
    } catch (error) {
      setFormError(
        resolveAuthErrorMessage(
          error,
          "Não foi possível concluir o acesso. Tente novamente.",
        ),
      );
    } finally {
      setSubmitting("idle");
    }
  };

  const handleRecoverySubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (isBusy) {
      return;
    }

    setFormError(null);
    setRecoverySentEmail(null);
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      setFieldErrors({ email: "Informe seu e-mail." });
      return;
    }
    if (!EMAIL_FORMAT_REGEX.test(trimmedEmail)) {
      setFieldErrors({ email: "Digite um e-mail válido." });
      return;
    }

    setFieldErrors({});
    setSubmitting("recovery");

    try {
      await authClient.requestPasswordReset(trimmedEmail);
      setRecoverySentEmail(trimmedEmail);
    } catch (error) {
      setFormError(
        resolveAuthErrorMessage(
          error,
          "Não foi possível enviar o link de recuperação.",
        ),
      );
    } finally {
      setSubmitting("idle");
    }
  };

  const openRecovery = () => {
    setFieldErrors({});
    setFormError(null);
    setRecoverySentEmail(null);
    setIsRecoveryOpen(true);
  };

  const closeRecovery = () => {
    setFieldErrors({});
    setFormError(null);
    setRecoverySentEmail(null);
    setIsRecoveryOpen(false);
  };

  const handleUpdatePasswordSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (isBusy) {
      return;
    }

    setFormError(null);
    const errors: FieldErrors = {};
    if (!newPassword) {
      errors.newPassword = "Informe a nova senha.";
    } else if (newPassword.length < 6) {
      errors.newPassword =
        "A nova senha precisa ter pelo menos 6 caracteres.";
    }

    if (!confirmPassword) {
      errors.confirmPassword = "Confirme a nova senha.";
    } else if (confirmPassword !== newPassword) {
      errors.confirmPassword = "As senhas não coincidem.";
    }

    if (errors.newPassword || errors.confirmPassword) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setSubmitting("update-password");

    try {
      await authClient.updatePassword(newPassword);
      const session = await authClient.getSession();
      setRecoveredSession(session);
      setPasswordUpdated(true);
    } catch (error) {
      setFormError(
        resolveAuthErrorMessage(
          error,
          "Não foi possível atualizar sua senha. Tente novamente.",
        ),
      );
    } finally {
      setSubmitting("idle");
    }
  };

  const handleContinueAfterRecovery = async () => {
    if (isBusy) {
      return;
    }
    if (recoveredSession) {
      setSubmitting("email");
      try {
        await onAuthenticated(recoveredSession, {
          isSignUp: false,
          displayName: recoveredSession.user.displayName,
        });
      } catch (error) {
        setFormError(
          resolveAuthErrorMessage(
            error,
            "Não foi possível abrir o painel. Tente entrar novamente.",
          ),
        );
      } finally {
        setSubmitting("idle");
      }
      return;
    }
    switchMode("login");
  };

  const showTopAction = allowSignUp || isPasswordResetMode;
  const topActionLabel =
    isSignup || isPasswordResetMode ? "Entrar" : "Criar conta";
  const topActionTarget: AuthScreenMode =
    isSignup || isPasswordResetMode ? "login" : "signup";

  return (
    <div className="dindin-split-screen flex min-h-0 flex-1 flex-col overflow-y-auto">
      {/* Barra superior minimalista: voltar + alternância oposta */}
      <header className="flex items-center justify-between px-[22px] pt-6 pb-2">
        <button
          type="button"
          onClick={isRecoveryOpen ? closeRecovery : onBack}
          aria-label={isRecoveryOpen ? "Voltar para entrar" : "Voltar ao início"}
          className="dindin-card-frost inline-flex h-10 w-10 items-center justify-center rounded-full text-ink transition-opacity hover:opacity-85 active:scale-95"
        >
          <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={2} />
        </button>

        {showTopAction && (
          <button
            type="button"
            onClick={() => switchMode(topActionTarget)}
            className="text-[13px] font-semibold text-accent-limao-text transition-opacity hover:opacity-80"
          >
            {topActionLabel}
          </button>
        )}
      </header>

      {/* Mascote silencioso + título sobre névoa esmeralda sutil */}
      <section className="dindin-auth-mist flex flex-col items-center justify-center px-6 pt-1 pb-5 text-center">
        <DindinBot
          flavor={mascotFlavor}
          theme={theme}
          size={isSignup || isPasswordResetMode ? "compact" : "auth"}
        />

        <h1 className="mt-3.5 font-display text-[26px] font-extrabold md:text-4xl leading-[1.08] tracking-[-0.03em] text-ink">
          {isPasswordResetMode
            ? "Definir nova senha"
            : isRecoveryOpen
              ? "Recuperar acesso"
              : isSignup
                ? "Criar conta"
                : "Entrar no dindin"}
        </h1>

        <p className="mt-1.5 max-w-[310px] text-[14px] leading-[1.4] text-ink-muted">
          {isPasswordResetMode
            ? "Escolha uma nova senha para voltar ao seu dindin."
            : isRecoveryOpen
              ? "Enviaremos um link para você redefinir sua senha."
              : isSignup
                ? "Organize seu ganho, seus gastos e sua sobra do mês."
                : "Seu mês salvo e suas categorias esperando por você."}
        </p>

        {isSignup && !isRecoveryOpen && !isPasswordResetMode && (
          <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-surface-frost px-3 py-1.5">
            <span className="flex items-center gap-1" aria-hidden="true">
              {DEFAULT_CATEGORIES.map((category) => (
                <span
                  key={category.name}
                  data-flavor-dot={category.flavor}
                  className="h-2 w-2 rounded-full"
                  style={{
                    backgroundColor: `var(--dindin-flavor-${category.flavor})`,
                  }}
                />
              ))}
            </span>
            <span className="text-[11px] font-semibold text-ink-muted">
              Já começa com 5 categorias prontas
            </span>
          </div>
        )}
      </section>

      {/* Bottom sheet ancorado (30px top radius, borda hairline única) */}
      <section className="dindin-split-card dindin-safe-bottom-sheet mt-auto rounded-t-[30px] border-t border-border bg-surface px-6 pt-[22px]">
        {isPasswordResetMode ? (
          passwordUpdated ? (
            <div className="flex flex-col gap-4">
              <div
                role="status"
                className="flex items-start gap-2 rounded-[14px] bg-accent-limao-soft px-3.5 py-3 text-[13px] font-medium text-accent-limao-text"
              >
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0"
                  strokeWidth={2}
                />
                <span>
                  Senha atualizada com sucesso! Agora você já pode continuar.
                </span>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="dindin-error-banner flex items-start gap-2 rounded-[14px] px-3.5 py-2.5 text-[13px] font-medium"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    strokeWidth={2}
                  />
                  <span>{formError}</span>
                </div>
              )}

              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleContinueAfterRecovery()}
                className="dindin-cta-primary flex h-[54px] w-full items-center justify-between rounded-full pr-3 pl-[22px] text-[15px] font-semibold transition-opacity hover:opacity-95 active:scale-[0.99] disabled:opacity-60"
              >
                <span>
                  {recoveredSession
                    ? "Continuar para o painel"
                    : "Ir para entrar"}
                </span>
                <span className="dindin-cta-badge inline-flex h-8 w-8 items-center justify-center rounded-full">
                  {submitting === "email" ? (
                    <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2.2} />
                  ) : (
                    <ArrowRight className="h-4 w-4" strokeWidth={2.2} />
                  )}
                </span>
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleUpdatePasswordSubmit}
              noValidate
              className="flex flex-col gap-3.5"
            >
              <div>
                <label
                  htmlFor="auth-new-password"
                  className="mb-1.5 block text-[12px] font-semibold text-ink-muted"
                >
                  Nova senha
                </label>
                <div
                  className="dindin-auth-input flex h-12 items-center gap-2.5 rounded-[14px] px-3.5"
                  data-invalid={Boolean(fieldErrors.newPassword)}
                >
                  <Lock
                    className="dindin-auth-input-icon h-4 w-4 shrink-0"
                    strokeWidth={2}
                  />
                  <input
                    id="auth-new-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Crie uma nova senha"
                    value={newPassword}
                    onChange={(event) => {
                      setNewPassword(event.target.value);
                      if (fieldErrors.newPassword) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          newPassword: undefined,
                        }));
                      }
                    }}
                    className="w-full bg-transparent text-[14px] text-ink placeholder:text-ink-muted focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full text-ink-muted transition-colors hover:text-ink"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" strokeWidth={2} />
                    ) : (
                      <Eye className="h-4 w-4" strokeWidth={2} />
                    )}
                  </button>
                </div>
                {fieldErrors.newPassword ? (
                  <p className="mt-1 text-[12px] font-medium text-[var(--dindin-error-text)]">
                    {fieldErrors.newPassword}
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] font-medium text-ink-muted">
                    Mínimo de 6 caracteres
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="mb-1.5 block text-[12px] font-semibold text-ink-muted"
                >
                  Confirmar nova senha
                </label>
                <div
                  className="dindin-auth-input flex h-12 items-center gap-2.5 rounded-[14px] px-3.5"
                  data-invalid={Boolean(fieldErrors.confirmPassword)}
                >
                  <Lock
                    className="dindin-auth-input-icon h-4 w-4 shrink-0"
                    strokeWidth={2}
                  />
                  <input
                    id="auth-confirm-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Repita a nova senha"
                    value={confirmPassword}
                    onChange={(event) => {
                      setConfirmPassword(event.target.value);
                      if (fieldErrors.confirmPassword) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          confirmPassword: undefined,
                        }));
                      }
                    }}
                    className="w-full bg-transparent text-[14px] text-ink placeholder:text-ink-muted focus:outline-none"
                  />
                </div>
                {fieldErrors.confirmPassword && (
                  <p className="mt-1 text-[12px] font-medium text-[var(--dindin-error-text)]">
                    {fieldErrors.confirmPassword}
                  </p>
                )}
              </div>

              {formError && (
                <div
                  role="alert"
                  className="dindin-error-banner flex items-start gap-2 rounded-[14px] px-3.5 py-2.5 text-[13px] font-medium"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    strokeWidth={2}
                  />
                  <span>{formError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isBusy}
                className="dindin-cta-primary mt-1 flex h-[54px] w-full items-center justify-between rounded-full pr-3 pl-[22px] text-[15px] font-semibold transition-opacity hover:opacity-95 active:scale-[0.99] disabled:opacity-60"
              >
                <span>Salvar nova senha</span>
                <span className="dindin-cta-badge inline-flex h-8 w-8 items-center justify-center rounded-full">
                  {submitting === "update-password" ? (
                    <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2.2} />
                  ) : (
                    <ArrowRight className="h-4 w-4" strokeWidth={2.2} />
                  )}
                </span>
              </button>
            </form>
          )
        ) : isRecoveryOpen ? (
          <form
            onSubmit={handleRecoverySubmit}
            noValidate
            className="flex flex-col gap-3.5"
          >
            <div>
              <label
                htmlFor="auth-recovery-email"
                className="mb-1.5 block text-[12px] font-semibold text-ink-muted"
              >
                E-mail da conta
              </label>
              <div
                className="dindin-auth-input flex h-12 items-center gap-2.5 rounded-[14px] px-3.5"
                data-invalid={Boolean(fieldErrors.email)}
              >
                <Mail
                  className="dindin-auth-input-icon h-4 w-4 shrink-0"
                  strokeWidth={2}
                />
                <input
                  id="auth-recovery-email"
                  type="email"
                  autoComplete="email"
                  placeholder="voce@exemplo.com"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    if (fieldErrors.email) {
                      setFieldErrors((prev) => ({ ...prev, email: undefined }));
                    }
                  }}
                  className="w-full bg-transparent text-[14px] text-ink placeholder:text-ink-muted focus:outline-none"
                />
              </div>
              {fieldErrors.email && (
                <p className="mt-1 text-[12px] font-medium text-[var(--dindin-error-text)]">
                  {fieldErrors.email}
                </p>
              )}
            </div>

            {formError && (
              <div
                role="alert"
                className="dindin-error-banner flex items-start gap-2 rounded-[14px] px-3.5 py-2.5 text-[13px] font-medium"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
                <span>{formError}</span>
              </div>
            )}

            {recoverySentEmail && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-[14px] bg-accent-limao-soft px-3.5 py-2.5 text-[13px] font-medium text-accent-limao-text"
              >
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0"
                  strokeWidth={2}
                />
                <span>
                  Enviamos um link de recuperação para {recoverySentEmail}.
                  Verifique sua caixa de entrada.
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={isBusy}
              className="dindin-cta-primary mt-1 flex h-[54px] w-full items-center justify-between rounded-full pr-3 pl-[22px] text-[15px] font-semibold transition-opacity hover:opacity-95 active:scale-[0.99] disabled:opacity-60"
            >
              <span>Enviar link de recuperação</span>
              <span className="dindin-cta-badge inline-flex h-8 w-8 items-center justify-center rounded-full">
                {submitting === "recovery" ? (
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2.2} />
                ) : (
                  <ArrowRight className="h-4 w-4" strokeWidth={2.2} />
                )}
              </span>
            </button>

            <button
              type="button"
              onClick={closeRecovery}
              className="mt-1 self-center text-[13px] font-semibold text-accent-limao-text hover:opacity-80"
            >
              Voltar para entrar
            </button>
          </form>
        ) : (
          <>
            {/* Botão Google OAuth */}
            <button
              type="button"
              onClick={handleGoogleAuth}
              disabled={isBusy}
              className="dindin-google-btn flex h-12 w-full items-center justify-center gap-2.5 rounded-[14px] px-4 text-[14px] font-semibold text-ink transition-opacity hover:opacity-90 active:scale-[0.99] disabled:opacity-60"
            >
              {submitting === "google" ? (
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
              ) : (
                <GoogleMark />
              )}
              <span>Continuar com Google</span>
            </button>

            {/* Divisor hairline */}
            <div className="my-4 flex items-center gap-3">
              <span className="h-px flex-1 bg-border" />
              <span className="text-[12px] font-medium text-ink-muted">
                ou com e-mail
              </span>
              <span className="h-px flex-1 bg-border" />
            </div>

            {/* Formulário e-mail/senha */}
            <form
              onSubmit={handleEmailSubmit}
              noValidate
              className="flex flex-col gap-3"
            >
              {isSignup && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="mb-1.5 block text-[12px] font-semibold text-ink-muted"
                  >
                    Seu nome
                  </label>
                  <div
                    className="dindin-auth-input flex h-12 items-center gap-2.5 rounded-[14px] px-3.5"
                    data-invalid={Boolean(fieldErrors.name)}
                  >
                    <User
                      className="dindin-auth-input-icon h-4 w-4 shrink-0"
                      strokeWidth={2}
                    />
                    <input
                      id="auth-name"
                      type="text"
                      autoComplete="name"
                      placeholder="Como quer ser chamado"
                      value={name}
                      onChange={(event) => {
                        setName(event.target.value);
                        if (fieldErrors.name) {
                          setFieldErrors((prev) => ({
                            ...prev,
                            name: undefined,
                          }));
                        }
                      }}
                      className="w-full bg-transparent text-[14px] text-ink placeholder:text-ink-muted focus:outline-none"
                    />
                  </div>
                  {fieldErrors.name && (
                    <p className="mt-1 text-[12px] font-medium text-[var(--dindin-error-text)]">
                      {fieldErrors.name}
                    </p>
                  )}
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="mb-1.5 block text-[12px] font-semibold text-ink-muted"
                >
                  E-mail
                </label>
                <div
                  className="dindin-auth-input flex h-12 items-center gap-2.5 rounded-[14px] px-3.5"
                  data-invalid={Boolean(fieldErrors.email)}
                >
                  <Mail
                    className="dindin-auth-input-icon h-4 w-4 shrink-0"
                    strokeWidth={2}
                  />
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    placeholder="voce@exemplo.com"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      if (fieldErrors.email) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          email: undefined,
                        }));
                      }
                    }}
                    className="w-full bg-transparent text-[14px] text-ink placeholder:text-ink-muted focus:outline-none"
                  />
                </div>
                {fieldErrors.email && (
                  <p className="mt-1 text-[12px] font-medium text-[var(--dindin-error-text)]">
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="auth-password"
                    className="text-[12px] font-semibold text-ink-muted"
                  >
                    Senha
                  </label>
                  {!isSignup && (
                    <button
                      type="button"
                      onClick={openRecovery}
                      className="text-[12px] font-semibold text-accent-limao-text hover:opacity-80"
                    >
                      Esqueci minha senha
                    </button>
                  )}
                </div>

                <div
                  className="dindin-auth-input flex h-12 items-center gap-2.5 rounded-[14px] px-3.5"
                  data-invalid={Boolean(fieldErrors.password)}
                >
                  <Lock
                    className="dindin-auth-input-icon h-4 w-4 shrink-0"
                    strokeWidth={2}
                  />
                  <input
                    id="auth-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={
                      isSignup ? "new-password" : "current-password"
                    }
                    placeholder={isSignup ? "Crie uma senha" : "Sua senha"}
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      if (fieldErrors.password) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          password: undefined,
                        }));
                      }
                    }}
                    className="w-full bg-transparent text-[14px] text-ink placeholder:text-ink-muted focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full text-ink-muted transition-colors hover:text-ink"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" strokeWidth={2} />
                    ) : (
                      <Eye className="h-4 w-4" strokeWidth={2} />
                    )}
                  </button>
                </div>

                {fieldErrors.password ? (
                  <p className="mt-1 text-[12px] font-medium text-[var(--dindin-error-text)]">
                    {fieldErrors.password}
                  </p>
                ) : (
                  isSignup && (
                    <p className="mt-1 text-[11px] font-medium text-ink-muted">
                      Mínimo de 8 caracteres
                    </p>
                  )
                )}
              </div>

              {formError && (
                <div
                  role="alert"
                  className="dindin-error-banner flex items-start gap-2 rounded-[14px] px-3.5 py-2.5 text-[13px] font-medium"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    strokeWidth={2}
                  />
                  <span>{formError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isBusy}
                className="dindin-cta-primary mt-1.5 flex h-[54px] w-full items-center justify-between rounded-full pr-3 pl-[22px] text-[15px] font-semibold transition-opacity hover:opacity-95 active:scale-[0.99] disabled:opacity-60"
              >
                <span>
                  {isSignup ? "Criar minha conta" : "Entrar no dindin"}
                </span>
                <span className="dindin-cta-badge inline-flex h-8 w-8 items-center justify-center rounded-full">
                  {submitting === "email" ? (
                    <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2.2} />
                  ) : (
                    <ArrowRight className="h-4 w-4" strokeWidth={2.2} />
                  )}
                </span>
              </button>
            </form>

            {/* Alternância inferior (somente quando cadastro aberto) ou selo de acesso privado */}
            {allowSignUp ? (
              <p className="mt-4 text-center text-[13px] text-ink-muted">
                {isSignup ? "Já tem uma conta? " : "Ainda não tem conta? "}
                <button
                  type="button"
                  onClick={() => switchMode(topActionTarget)}
                  className="font-semibold text-accent-limao-text hover:opacity-80"
                >
                  {topActionLabel}
                </button>
              </p>
            ) : (
              <div className="mt-4 flex justify-center">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-frost px-3 py-1 text-[11px] font-semibold text-ink-muted">
                  <Lock className="h-3 w-3" strokeWidth={2.2} />
                  <span>Acesso privado do casal</span>
                </span>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
