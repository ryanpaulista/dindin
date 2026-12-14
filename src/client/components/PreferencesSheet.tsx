import { AlertCircle, Check, ChevronRight, Copy, Eye, EyeOff, Landmark, LogOut, Moon, Sun, Users, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  MASCOT_FLAVORS,
  MASCOT_FLAVOR_IDS,
  type Household,
  type MascotFlavorId,
  type ThemeMode,
} from "../../shared/index.ts";
import { DindinBot } from "./DindinBot.tsx";
import { usePrivacyMode } from "./PrivacyContext.tsx";

export interface PreferencesSheetProps {
  open: boolean;
  theme: ThemeMode;
  mascotFlavor: MascotFlavorId;
  displayName: string;
  email?: string;
  isAuthenticated: boolean;
  isSigningOut?: boolean;
  errorMessage?: string | null;
  household?: Household | null;
  isHouseholdBusy?: boolean;
  householdError?: string | null;
  pluggyConnectionsCount?: number;
  onOpenOpenFinance?: () => void;
  onCreateHousehold?: (name?: string) => Promise<void> | void;
  onJoinHousehold?: (inviteCode: string) => Promise<void> | void;
  onLeaveHousehold?: () => Promise<void> | void;
  onSelectTheme: (theme: ThemeMode) => void;
  onSelectFlavor: (flavor: MascotFlavorId) => void;
  onSignOut: () => void;
  onClose: () => void;
}

/**
 * Sheet de Preferências e Conta (UC-10 / UC-01 A3 / DESIGN.md).
 * Permite alternar entre Gelado Fosco (Claro) e Companion Noturno (Escuro),
 * personalizar entre os 10 Sabores oficiais do Dindin Bot e encerrar a sessão.
 */
export function PreferencesSheet({
  open,
  theme,
  mascotFlavor,
  displayName,
  email,
  isAuthenticated,
  isSigningOut = false,
  errorMessage = null,
  household = null,
  isHouseholdBusy = false,
  householdError = null,
  pluggyConnectionsCount = 0,
  onOpenOpenFinance,
  onCreateHousehold,
  onJoinHousehold,
  onLeaveHousehold,
  onSelectTheme,
  onSelectFlavor,
  onSignOut,
  onClose,
}: PreferencesSheetProps) {
  const [inviteCodeInput, setInviteCodeInput] = useState("");
  const [copiedCode, setCopiedCode] = useState(false);
  const { hideValues, toggleHideValues } = usePrivacyMode();

  if (!open) {
    return null;
  }

  const currentFlavorSpec = MASCOT_FLAVORS[mascotFlavor];

  const handleJoinSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = inviteCodeInput.trim().toUpperCase();
    if (!trimmed || !onJoinHousehold || isHouseholdBusy) {
      return;
    }
    await onJoinHousehold(trimmed);
    setInviteCodeInput("");
  };

  const handleCopyInviteCode = () => {
    if (!household) return;
    try {
      void navigator.clipboard?.writeText(household.inviteCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Ignora erro caso clipboard não esteja disponível.
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Preferências e conta"
      className="dindin-sheet-overlay absolute inset-0 z-20 flex flex-col justify-end bg-ink/35"
    >
      <div className="dindin-safe-bottom-sheet max-h-[88%] overflow-y-auto rounded-t-[30px] border-t border-border bg-surface px-6 pt-5">
        {/* Cabeçalho com prévia ao vivo do Dindin Bot + conta */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="dindin-card-frost dindin-emerald-mist flex h-16 w-14 shrink-0 items-center justify-center rounded-[16px]">
              <DindinBot flavor={mascotFlavor} theme={theme} size="compact" />
            </div>

            <div className="min-w-0">
              <p className="truncate font-display text-[18px] font-bold tracking-[-0.02em] text-ink">
                {displayName}
              </p>
              <p className="mt-0.5 truncate text-[12px] text-ink-muted">
                {isAuthenticated && email ? email : "Exploração local sem conta"}
              </p>
              <p className="mt-1 text-[11px] font-semibold text-accent-limao-text">
                Sabor {currentFlavorSpec.label}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar preferências"
            className="dindin-card-frost inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink transition-opacity hover:opacity-85 active:scale-95"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="dindin-error-banner mt-4 flex items-center gap-2 rounded-[14px] px-3.5 py-2.5 text-[12px] font-medium"
          >
            <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={2} />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Seletor de tema Claro (Gelado Fosco) / Escuro (Companion Noturno) */}
        <section className="mt-5">
          <p className="text-[12px] font-semibold text-ink-muted">
            Tema do app
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onSelectTheme("light")}
              aria-pressed={theme === "light"}
              aria-label={
                theme === "light"
                  ? "Tema claro (Gelado Fosco)"
                  : "Alternar para tema claro (Gelado Fosco)"
              }
              className={`flex items-center justify-between rounded-[14px] px-3.5 py-3 text-left transition-colors ${
                theme === "light"
                  ? "border-[1.5px] border-accent-limao bg-accent-limao-soft text-ink"
                  : "dindin-card-frost text-ink hover:opacity-85"
              }`}
            >
              <div>
                <p className="text-[13px] font-semibold leading-tight text-ink">
                  Claro
                </p>
                <p
                  className={`mt-0.5 text-[11px] font-medium ${
                    theme === "light"
                      ? "text-accent-limao-text"
                      : "text-ink-muted"
                  }`}
                >
                  Gelado Fosco
                </p>
              </div>
              <Sun
                className={`h-4 w-4 shrink-0 ${
                  theme === "light"
                    ? "text-accent-limao-text"
                    : "text-ink-muted"
                }`}
                strokeWidth={2}
              />
            </button>

            <button
              type="button"
              onClick={() => onSelectTheme("dark")}
              aria-pressed={theme === "dark"}
              aria-label={
                theme === "dark"
                  ? "Tema escuro (Companion Noturno)"
                  : "Alternar para tema escuro (Companion Noturno)"
              }
              className={`flex items-center justify-between rounded-[14px] px-3.5 py-3 text-left transition-colors ${
                theme === "dark"
                  ? "border-[1.5px] border-accent-limao bg-accent-limao-soft text-ink"
                  : "dindin-card-frost text-ink hover:opacity-85"
              }`}
            >
              <div>
                <p className="text-[13px] font-semibold leading-tight text-ink">
                  Escuro
                </p>
                <p
                  className={`mt-0.5 text-[11px] font-medium ${
                    theme === "dark"
                      ? "text-accent-limao-text"
                      : "text-ink-muted"
                  }`}
                >
                  Companion Noturno
                </p>
              </div>
              <Moon
                className={`h-4 w-4 shrink-0 ${
                  theme === "dark" ? "text-accent-limao-text" : "text-ink-muted"
                }`}
                strokeWidth={2}
              />
            </button>
          </div>
        </section>

        {/* Modo Privacidade (Ocultar valores) */}
        <section className="mt-5">
          <p className="text-[12px] font-semibold text-ink-muted">
            Privacidade
          </p>
          <button
            type="button"
            role="switch"
            aria-checked={hideValues}
            aria-label="Ocultar valores"
            onClick={toggleHideValues}
            className={`mt-2 flex w-full items-center justify-between rounded-[14px] px-3.5 py-3 text-left transition-colors ${
              hideValues
                ? "bg-accent-limao-soft text-accent-limao-text"
                : "dindin-card-frost text-ink hover:opacity-85"
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5 pr-2">
              {hideValues ? (
                <EyeOff
                  className="h-4 w-4 shrink-0 text-accent-limao-text"
                  strokeWidth={2.1}
                />
              ) : (
                <Eye
                  className="h-4 w-4 shrink-0 text-ink-muted"
                  strokeWidth={2.1}
                />
              )}
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold leading-tight text-ink">
                  Ocultar valores
                </span>
                <span className="mt-0.5 block text-[11px] font-medium text-ink-muted">
                  Esconde valores e percentuais nas telas
                </span>
              </span>
            </span>

            <span
              aria-hidden="true"
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                hideValues ? "bg-accent-limao" : "bg-border-strong"
              }`}
            >
              <span
                className={`h-4 w-4 rounded-full bg-surface transition-transform ${
                  hideValues ? "translate-x-4" : "translate-x-0"
                }`}
              />
            </span>
          </button>
        </section>

        {/* Seletor dos 10 Sabores oficiais do Dindin Bot */}
        <section className="mt-5">
          <div className="flex items-baseline justify-between">
            <p className="text-[12px] font-semibold text-ink-muted">
              Sabores do Dindin Bot
            </p>
            <span className="text-[11px] font-medium text-ink-muted">
              10 sabores
            </span>
          </div>

          <div
            role="group"
            aria-label="Sabores do Dindin Bot"
            className="mt-2 grid grid-cols-2 gap-2"
          >
            {MASCOT_FLAVOR_IDS.map((flavorId) => {
              const spec = MASCOT_FLAVORS[flavorId];
              const isSelected = mascotFlavor === flavorId;

              return (
                <button
                  key={flavorId}
                  type="button"
                  onClick={() => onSelectFlavor(flavorId)}
                  aria-pressed={isSelected}
                  data-mascot-flavor={flavorId}
                  className={`flex h-11 items-center justify-between gap-2 rounded-[13px] px-3 text-left transition-colors ${
                    isSelected
                      ? "border-[1.5px] border-accent-limao bg-accent-limao-soft text-ink"
                      : "dindin-card-frost text-ink hover:opacity-85"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="h-4 w-4 shrink-0 rounded-full border border-border-strong"
                      style={{ backgroundColor: spec.swatch }}
                      aria-hidden="true"
                    />
                    <span className="truncate text-[12px] font-semibold leading-tight text-ink">
                      {spec.label}
                    </span>
                  </span>

                  {isSelected && (
                    <Check
                      className="h-3.5 w-3.5 shrink-0 text-accent-limao-text"
                      strokeWidth={2.5}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Seção Open Finance (Meu Pluggy) (visível quando autenticado) */}
        {isAuthenticated && onOpenOpenFinance && (
          <section className="mt-5" aria-label="Open Finance">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenOpenFinance();
              }}
              className="dindin-card-bordered flex w-full items-center justify-between rounded-[16px] px-3.5 py-3 text-left transition-colors hover:border-border-strong active:scale-[0.99]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-accent-limao-soft text-accent-limao-text">
                  <Landmark className="h-4 w-4" strokeWidth={2.1} />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-semibold leading-tight text-ink">
                    Open Finance (Meu Pluggy)
                  </p>
                  <p className="mt-0.5 truncate text-[11px] font-medium text-ink-muted">
                    {pluggyConnectionsCount === 1
                      ? "1 conexão ativa"
                      : pluggyConnectionsCount > 1
                        ? `${pluggyConnectionsCount} conexões ativas`
                        : "Conectar bancos e cartões"}
                  </p>
                </div>
              </div>
              <ChevronRight
                className="h-4 w-4 shrink-0 text-ink-muted"
                strokeWidth={2}
              />
            </button>
          </section>
        )}

        {/* Seção Espaço do casal (visível quando autenticado) */}
        {isAuthenticated && (
          <section className="mt-5" aria-label="Espaço do casal">
            <div className="flex items-center justify-between">
              <p className="text-[12px] font-semibold text-ink-muted">
                Espaço do casal
              </p>
              {household && (
                <span className="text-[11px] font-medium text-ink-muted">
                  {household.members.length}/2 pessoas
                </span>
              )}
            </div>

            {householdError && (
              <div
                role="alert"
                className="dindin-error-banner mt-2 flex items-center gap-2 rounded-[12px] px-3 py-2 text-[12px] font-medium"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                <span>{householdError}</span>
              </div>
            )}

            {household === null ? (
              <div className="dindin-card-frost mt-2 flex flex-col gap-3 rounded-[16px] p-3.5">
                <button
                  type="button"
                  disabled={isHouseholdBusy}
                  onClick={() => void onCreateHousehold?.()}
                  className="dindin-cta-primary flex h-11 w-full items-center justify-center gap-2 rounded-full px-4 text-[13px] font-semibold transition-opacity hover:opacity-95 disabled:opacity-60"
                >
                  <Users className="h-4 w-4" strokeWidth={2.1} />
                  <span>
                    {isHouseholdBusy ? "Criando..." : "Criar espaço do casal"}
                  </span>
                </button>

                <form
                  onSubmit={(event) => void handleJoinSubmit(event)}
                  className="flex flex-col gap-1.5 border-t border-border pt-3"
                >
                  <label
                    htmlFor="household-invite-code-input"
                    className="text-[11px] font-semibold text-ink-muted"
                  >
                    Entrar com código
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="dindin-auth-input flex h-10 flex-1 items-center rounded-[12px] px-3">
                      <input
                        id="household-invite-code-input"
                        type="text"
                        aria-label="Código do convite"
                        placeholder="Ex.: A7K9M2"
                        maxLength={12}
                        value={inviteCodeInput}
                        onChange={(event) =>
                          setInviteCodeInput(event.target.value.toUpperCase())
                        }
                        className="w-full bg-transparent text-[13px] font-semibold uppercase tracking-[0.06em] text-ink outline-none placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-ink-muted"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={isHouseholdBusy || inviteCodeInput.trim().length < 6}
                      className="h-10 shrink-0 rounded-[12px] bg-accent-limao-soft px-4 text-[13px] font-semibold text-accent-limao-text transition-opacity hover:opacity-85 disabled:opacity-50"
                    >
                      Entrar
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              <div className="dindin-card-bordered mt-2 flex flex-col gap-3 rounded-[16px] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-accent-limao-soft text-accent-limao-text">
                      <Users className="h-4 w-4" strokeWidth={2.1} />
                    </span>
                    <p className="truncate font-display text-[15px] font-bold tracking-[-0.01em] text-ink">
                      {household.name}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isHouseholdBusy}
                    onClick={() => void onLeaveHousehold?.()}
                    className="shrink-0 text-[11px] font-semibold text-ink-muted transition-colors hover:text-ink disabled:opacity-50"
                  >
                    Sair do espaço
                  </button>
                </div>

                <ul className="flex flex-col gap-1.5">
                  {household.members.map((member) => {
                    const spec = MASCOT_FLAVORS[member.mascotFlavor];
                    return (
                      <li
                        key={member.userId}
                        className="dindin-card-frost flex items-center justify-between rounded-[12px] px-3 py-2"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-3 w-3 shrink-0 rounded-full border border-border-strong"
                            style={{ backgroundColor: spec.swatch }}
                            aria-hidden="true"
                          />
                          <span className="truncate text-[13px] font-semibold text-ink">
                            {member.displayName || "Sem nome"}
                          </span>
                        </span>
                        <span className="shrink-0 text-[11px] font-medium text-ink-muted">
                          {member.role === "owner" ? "Criador" : "Parceiro(a)"}
                        </span>
                      </li>
                    );
                  })}
                </ul>

                {household.members.length < 2 && (
                  <div className="flex items-center justify-between gap-2 rounded-[12px] bg-accent-limao-soft px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-accent-limao-text">
                        Código para convidar seu parceiro(a)
                      </p>
                      <p
                        data-testid="household-invite-code"
                        className="mt-0.5 font-display text-[17px] font-extrabold tracking-[0.12em] text-ink"
                      >
                        {household.inviteCode}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyInviteCode}
                      aria-label="Copiar código do convite"
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-surface px-3 text-[11px] font-semibold text-ink transition-opacity hover:opacity-85"
                    >
                      {copiedCode ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-accent-limao-text" strokeWidth={2.4} />
                          <span>Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" strokeWidth={2} />
                          <span>Copiar</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* Ação de logout (visível quando autenticado) */}
        {isAuthenticated && (
          <button
            type="button"
            onClick={onSignOut}
            disabled={isSigningOut}
            aria-label="Sair da conta"
            className="dindin-error-banner mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-[14px] px-4 text-[14px] font-semibold transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            <LogOut className="h-4 w-4" strokeWidth={2} />
            <span>{isSigningOut ? "Saindo..." : "Sair da conta"}</span>
          </button>
        )}
      </div>
    </div>
  );
}
