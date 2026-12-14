import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  CreditCard,
  Eye,
  EyeOff,
  Landmark,
  Plus,
  RefreshCw,
  ShieldCheck,
  Tags,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import {
  createPluggyConnectionRequestSchema,
  type Category,
  type CreatePluggyConnectionRequest,
  type PluggyCategoryRule,
  type PluggyConnectionStatus,
  type PluggySyncResponse,
  type PublicPluggyConnection,
} from "../../shared/index.ts";
import {
  formatDisplayCurrency,
  usePrivacyMode,
} from "./PrivacyContext.tsx";

export interface PluggyConnectionFormModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (
    input: CreatePluggyConnectionRequest,
  ) => Promise<PublicPluggyConnection>;
}

/**
 * Modal para conectar uma nova instituição via Meu Pluggy (UC-13).
 * Limpa o clientSecret da memória assim que enviado com sucesso ou fechado.
 */
export function PluggyConnectionFormModal({
  open,
  onClose,
  onSubmit,
}: PluggyConnectionFormModalProps) {
  const labelId = useId();
  const clientIdInputId = useId();
  const clientSecretInputId = useId();
  const itemIdInputId = useId();

  const [label, setLabel] = useState("");
  const [pluggyClientId, setPluggyClientId] = useState("");
  const [pluggyClientSecret, setPluggyClientSecret] = useState("");
  const [pluggyItemId, setPluggyItemId] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      setLabel("");
      setPluggyClientId("");
      setPluggyClientSecret("");
      setPluggyItemId("");
      setShowSecret(false);
      setErrorMessage(null);
      setIsSubmitting(false);
    }
  }, [open]);

  if (!open) {
    return null;
  }

  const handleClose = () => {
    if (isSubmitting) return;
    setPluggyClientSecret("");
    onClose();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;
    setErrorMessage(null);

    const parsed = createPluggyConnectionRequestSchema.safeParse({
      label,
      pluggyClientId,
      pluggyClientSecret,
      pluggyItemId,
    });

    if (!parsed.success) {
      setErrorMessage(
        parsed.error.issues[0]?.message ?? "Verifique os dados da conexão.",
      );
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmit(parsed.data);
      setLabel("");
      setPluggyClientId("");
      setPluggyClientSecret("");
      setPluggyItemId("");
      setShowSecret(false);
      onClose();
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Não foi possível conectar a conta do Meu Pluggy.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Conectar banco"
      className="dindin-sheet-overlay absolute inset-0 z-30 flex flex-col justify-end bg-ink/40"
    >
      <div className="dindin-safe-bottom-sheet max-h-[92%] overflow-y-auto rounded-t-[30px] border-t border-border bg-surface px-6 pt-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-accent-limao-soft text-accent-limao-text">
              <Landmark className="h-[18px] w-[18px]" strokeWidth={2} />
            </span>
            <h2 className="font-display text-[20px] font-bold tracking-[-0.02em] text-ink">
              Conectar banco
            </h2>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Fechar formulário de conexão"
            className="dindin-card-frost inline-flex h-9 w-9 items-center justify-center rounded-full text-ink"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        <div className="dindin-card-frost mt-4 rounded-[16px] p-3.5 text-[12px] leading-[1.45] text-ink-muted">
          <p className="font-semibold text-ink">Como conectar via Meu Pluggy</p>
          <ol className="mt-1.5 list-inside list-decimal space-y-1">
            <li>Conecte seus bancos em meu.pluggy.ai</li>
            <li>Copie Client ID e Client Secret em dashboard.pluggy.ai</li>
            <li>Informe o Item ID da conexão</li>
          </ol>
          <p className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-accent-limao-text">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
            <span>Client Secret cifrado com AES-256-GCM no servidor.</span>
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-3.5">
          {errorMessage && (
            <div
              role="alert"
              className="dindin-error-banner flex items-center gap-2 rounded-[14px] px-3.5 py-2.5 text-[13px] font-medium"
            >
              <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={2} />
              <span>{errorMessage}</span>
            </div>
          )}

          <div>
            <label
              htmlFor={labelId}
              className="mb-1.5 block text-[12px] font-semibold text-ink-muted"
            >
              Apelido da conexão
            </label>
            <div className="dindin-auth-input flex h-12 items-center rounded-[14px] px-3.5">
              <input
                id={labelId}
                type="text"
                maxLength={60}
                placeholder="Ex.: Meu Nubank"
                value={label}
                onChange={(event) => {
                  setLabel(event.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                className="w-full bg-transparent text-[14px] font-medium text-ink placeholder:text-ink-muted focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor={clientIdInputId}
              className="mb-1.5 block text-[12px] font-semibold text-ink-muted"
            >
              Client ID
            </label>
            <div className="dindin-auth-input flex h-12 items-center rounded-[14px] px-3.5">
              <input
                id={clientIdInputId}
                type="text"
                autoComplete="off"
                placeholder="Cole o Client ID do dashboard.pluggy.ai"
                value={pluggyClientId}
                onChange={(event) => {
                  setPluggyClientId(event.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                className="w-full bg-transparent text-[14px] font-medium text-ink placeholder:text-ink-muted focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor={clientSecretInputId}
              className="mb-1.5 block text-[12px] font-semibold text-ink-muted"
            >
              Client Secret
            </label>
            <div className="dindin-auth-input flex h-12 items-center gap-2 rounded-[14px] px-3.5">
              <input
                id={clientSecretInputId}
                type={showSecret ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Cole o Client Secret"
                value={pluggyClientSecret}
                onChange={(event) => {
                  setPluggyClientSecret(event.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                className="w-full bg-transparent text-[14px] font-medium text-ink placeholder:text-ink-muted focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowSecret((prev) => !prev)}
                aria-label={
                  showSecret ? "Ocultar segredo" : "Mostrar segredo"
                }
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors hover:text-ink"
              >
                {showSecret ? (
                  <EyeOff className="h-4 w-4" strokeWidth={2} />
                ) : (
                  <Eye className="h-4 w-4" strokeWidth={2} />
                )}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor={itemIdInputId}
              className="mb-1.5 block text-[12px] font-semibold text-ink-muted"
            >
              Item ID
            </label>
            <div className="dindin-auth-input flex h-12 items-center rounded-[14px] px-3.5">
              <input
                id={itemIdInputId}
                type="text"
                autoComplete="off"
                placeholder="Informe o Item ID da conexão"
                value={pluggyItemId}
                onChange={(event) => {
                  setPluggyItemId(event.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                className="w-full bg-transparent text-[14px] font-medium text-ink placeholder:text-ink-muted focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="dindin-cta-primary flex h-[54px] w-full items-center justify-between rounded-full pl-[22px] pr-3 text-[15px] font-semibold transition-opacity hover:opacity-95 disabled:opacity-60"
          >
            <span>{isSubmitting ? "Conectando..." : "Conectar banco"}</span>
            <span className="dindin-cta-badge inline-flex h-8 w-8 items-center justify-center rounded-full">
              <Check className="h-4 w-4" strokeWidth={2.4} />
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}

interface PendingDeleteConnection {
  connection: PublicPluggyConnection;
  isSubmitting: boolean;
  error: string | null;
}

export interface OpenFinanceManagerProps {
  open: boolean;
  connections: readonly PublicPluggyConnection[];
  rules: readonly PluggyCategoryRule[];
  categories: readonly Category[];
  isLoading?: boolean;
  isSyncing?: boolean;
  errorMessage?: string | null;
  lastSyncResult?: PluggySyncResponse | null;
  onClose: () => void;
  onCreateConnection: (
    input: CreatePluggyConnectionRequest,
  ) => Promise<PublicPluggyConnection>;
  onDeleteConnection: (connectionId: string) => Promise<void>;
  onToggleAccountSync: (
    accountId: string,
    syncEnabled: boolean,
  ) => Promise<void>;
  onSync: (connectionId?: string) => Promise<PluggySyncResponse | void>;
  onDeleteRule: (ruleId: string) => Promise<void>;
}

function getStatusBadgeProps(status: PluggyConnectionStatus): {
  label: string;
  className: string;
} {
  if (status === "error") {
    return {
      label: "Erro",
      className: "dindin-badge-goiaba",
    };
  }
  if (status === "syncing") {
    return {
      label: "Sincronizando",
      className: "bg-surface-frost text-ink-muted",
    };
  }
  return {
    label: "Ativa",
    className: "bg-accent-limao-soft text-accent-limao-text",
  };
}

function formatShortDateTime(date: Date, isoString: string): string {
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch {
    return isoString.slice(0, 10);
  }
}

function formatSyncTimestamp(isoString: string | null): string {
  if (!isoString) {
    return "Ainda não sincronizada";
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return "Sincronizada";
  }
  return `Último sync em ${formatShortDateTime(date, isoString)}`;
}

/** Quando o Meu Pluggy trouxe dados do banco pela última vez (null se desconhecido). */
function formatBankUpdatedAt(isoString: string | null): string | null {
  if (!isoString) {
    return null;
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return `Banco atualizado em ${formatShortDateTime(date, isoString)}`;
}

function BankUpdatedAtLine({ isoString }: { isoString: string | null }) {
  const text = formatBankUpdatedAt(isoString);
  if (!text) {
    return null;
  }
  return (
    <p className="mt-0.5 text-[11px] font-medium text-ink-muted">{text}</p>
  );
}

function formatSyncBannerMessage(result: PluggySyncResponse): {
  text: string;
  isError: boolean;
} {
  const firstError = result.results.find((r) => r.status === "error");
  if (result.syncedConnections === 0 && firstError) {
    return {
      text:
        firstError.errorMessage ||
        "Não foi possível sincronizar a conexão no momento.",
      isError: true,
    };
  }

  const parts: string[] = [];
  if (result.createdCount > 0) {
    parts.push(
      `+${result.createdCount} ${result.createdCount === 1 ? "lançamento" : "lançamentos"}`,
    );
  }
  if (result.updatedCount > 0) {
    parts.push(
      `${result.updatedCount} ${result.updatedCount === 1 ? "atualizado" : "atualizados"}`,
    );
  }
  if (result.ignoredCount > 0) {
    parts.push(
      `${result.ignoredCount} ${result.ignoredCount === 1 ? "ignorado" : "ignorados"}`,
    );
  }

  if (parts.length === 0) {
    return {
      text: "Tudo em dia · nenhum lançamento novo",
      isError: false,
    };
  }

  return {
    text: `Sincronizado · ${parts.join(", ")}`,
    isError: false,
  };
}

/**
 * Tela/modal de gestão do Open Finance (Meu Pluggy) e Regras aprendidas (UC-13).
 */
export function OpenFinanceManager({
  open,
  connections,
  rules,
  categories,
  isLoading = false,
  isSyncing = false,
  errorMessage = null,
  lastSyncResult = null,
  onClose,
  onCreateConnection,
  onDeleteConnection,
  onToggleAccountSync,
  onSync,
  onDeleteRule,
}: OpenFinanceManagerProps) {
  const { hideValues } = usePrivacyMode();
  const [formOpen, setFormOpen] = useState(false);
  const [pendingDelete, setPendingDelete] =
    useState<PendingDeleteConnection | null>(null);
  const [busyAccountIds, setBusyAccountIds] = useState<Record<string, boolean>>(
    {},
  );
  const [busyRuleIds, setBusyRuleIds] = useState<Record<string, boolean>>({});
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setFormOpen(false);
      setPendingDelete(null);
      setLocalError(null);
    }
  }, [open]);

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const cat of categories) {
      map.set(cat.id, cat.name);
    }
    return map;
  }, [categories]);

  if (!open) {
    return null;
  }

  const syncBanner = lastSyncResult
    ? formatSyncBannerMessage(lastSyncResult)
    : null;

  const handleToggleAccount = async (accountId: string, nextValue: boolean) => {
    if (busyAccountIds[accountId]) return;
    setLocalError(null);
    setBusyAccountIds((prev) => ({ ...prev, [accountId]: true }));
    try {
      await onToggleAccountSync(accountId, nextValue);
    } catch (error) {
      setLocalError(
        error instanceof Error
          ? error.message
          : "Não foi possível atualizar a sincronização da conta.",
      );
    } finally {
      setBusyAccountIds((prev) => ({ ...prev, [accountId]: false }));
    }
  };

  const handleDeleteRule = async (ruleId: string) => {
    if (busyRuleIds[ruleId]) return;
    setLocalError(null);
    setBusyRuleIds((prev) => ({ ...prev, [ruleId]: true }));
    try {
      await onDeleteRule(ruleId);
    } catch (error) {
      setLocalError(
        error instanceof Error
          ? error.message
          : "Não foi possível remover a regra de categorização.",
      );
    } finally {
      setBusyRuleIds((prev) => ({ ...prev, [ruleId]: false }));
    }
  };

  const handleConfirmDeleteConnection = async () => {
    if (!pendingDelete || pendingDelete.isSubmitting) return;
    setPendingDelete((prev) =>
      prev ? { ...prev, isSubmitting: true, error: null } : null,
    );
    try {
      await onDeleteConnection(pendingDelete.connection.id);
      setPendingDelete(null);
    } catch (error) {
      setPendingDelete((prev) =>
        prev
          ? {
              ...prev,
              isSubmitting: false,
              error:
                error instanceof Error
                  ? error.message
                  : "Não foi possível remover a conexão.",
            }
          : null,
      );
    }
  };

  const activeError = localError || errorMessage;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Open Finance (Meu Pluggy)"
      className="dindin-manager absolute inset-0 z-20 flex flex-col bg-ground"
    >
      <header className="flex items-center justify-between px-[22px] pt-6 pb-3">
        <div>
          <h1 className="font-display text-[22px] font-extrabold tracking-[-0.03em] text-ink">
            Open Finance
          </h1>
          <p className="mt-0.5 text-[12px] font-medium text-ink-muted">
            Conexões Meu Pluggy
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar Open Finance"
          className="dindin-card-frost inline-flex h-9 w-9 items-center justify-center rounded-full text-ink transition-opacity hover:opacity-85 active:scale-95"
        >
          <X className="h-4 w-4" strokeWidth={2} />
        </button>
      </header>

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-[22px] pb-6">
        {activeError && (
          <div
            role="alert"
            className="dindin-error-banner flex items-center gap-2 rounded-[14px] px-3.5 py-2.5 text-[13px] font-medium"
          >
            <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={2} />
            <span>{activeError}</span>
          </div>
        )}

        {/* Barra de sincronização */}
        {connections.length > 0 && (
          <section className="flex flex-col gap-2">
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => void onSync()}
              className="dindin-cta-primary flex h-12 w-full items-center justify-between rounded-full pl-5 pr-2.5 text-[14px] font-semibold transition-opacity hover:opacity-95 disabled:opacity-60"
            >
              <span>
                {isSyncing ? "Sincronizando..." : "Sincronizar agora"}
              </span>
              <span className="dindin-cta-badge inline-flex h-8 w-8 items-center justify-center rounded-full">
                <RefreshCw
                  className={`h-4 w-4 ${isSyncing ? "animate-spin" : ""}`}
                  strokeWidth={2.2}
                />
              </span>
            </button>

            {syncBanner && (
              <div
                role={syncBanner.isError ? "alert" : "status"}
                className={`flex items-center gap-2 rounded-[14px] px-3.5 py-2.5 text-[12px] font-semibold ${
                  syncBanner.isError
                    ? "dindin-error-banner"
                    : "bg-accent-limao-soft text-accent-limao-text"
                }`}
              >
                {syncBanner.isError ? (
                  <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={2} />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2.1} />
                )}
                <span>{syncBanner.text}</span>
              </div>
            )}
          </section>
        )}

        {/* Lista de conexões */}
        {isLoading && connections.length === 0 ? (
          <div className="space-y-2.5" aria-busy="true">
            <div className="h-24 animate-pulse rounded-[16px] bg-surface-frost" />
            <div className="h-24 animate-pulse rounded-[16px] bg-surface-frost" />
          </div>
        ) : connections.length === 0 ? (
          <div className="dindin-card-bordered rounded-[16px] px-5 py-6 text-center">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-[12px] bg-accent-limao-soft text-accent-limao-text">
              <Landmark className="h-5 w-5" strokeWidth={2} />
            </div>
            <p className="font-display text-[16px] font-bold text-ink">
              Nenhuma conexão Meu Pluggy ainda
            </p>
            <p className="mt-1.5 text-[13px] leading-[1.45] text-ink-muted">
              Conecte suas contas em meu.pluggy.ai e informe seu Client ID,
              Client Secret e Item ID obtidos no dashboard.pluggy.ai para
              importar faturas e lançamentos automaticamente.
            </p>
            <p className="mt-2 text-[12px] leading-[1.4] text-ink-muted">
              Seu Client Secret é cifrado com AES-256-GCM no servidor e nunca
              retorna para o navegador.
            </p>
          </div>
        ) : (
          <ul
            data-testid="pluggy-connections-list"
            className="flex flex-col gap-3"
          >
            {connections.map((conn) => {
              const badge = getStatusBadgeProps(conn.status);
              return (
                <li
                  key={conn.id}
                  data-testid="pluggy-connection-card"
                  className="dindin-card-bordered rounded-[16px] p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate font-display text-[16px] font-bold tracking-[-0.01em] text-ink">
                          {conn.label}
                        </h2>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[12px] font-medium text-ink-muted">
                        <span>
                          {conn.institutionName || "Instituição conectada"}
                        </span>{" "}
                        · <span>ID {conn.clientIdPreview}</span>
                      </p>
                      <p className="mt-0.5 text-[11px] font-medium text-ink-muted">
                        {formatSyncTimestamp(conn.lastSyncedAt)}
                      </p>
                      <BankUpdatedAtLine isoString={conn.bankUpdatedAt} />
                    </div>
                  </div>

                  {conn.status === "error" && conn.lastError && (
                    <div
                      role="alert"
                      className="dindin-error-banner mt-2.5 flex items-center gap-2 rounded-[12px] px-3 py-2 text-[12px] font-medium"
                    >
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                      <span>{conn.lastError}</span>
                    </div>
                  )}

                  {/* Contas conectadas */}
                  {conn.accounts.length > 0 && (
                    <div className="mt-3 border-t border-border pt-3">
                      <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.04em] text-ink-muted">
                        Contas conectadas
                      </p>
                      <ul className="flex flex-col gap-2">
                        {conn.accounts.map((acc) => {
                          const isBusy = Boolean(busyAccountIds[acc.id]);
                          const isCredit = acc.type === "CREDIT";
                          return (
                            <li
                              key={acc.id}
                              className="dindin-card-frost flex items-center justify-between gap-3 rounded-[13px] px-3 py-2.5"
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-surface text-ink-muted">
                                  {isCredit ? (
                                    <CreditCard
                                      className="h-4 w-4"
                                      strokeWidth={2}
                                    />
                                  ) : (
                                    <Building2
                                      className="h-4 w-4"
                                      strokeWidth={2}
                                    />
                                  )}
                                </span>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <p className="truncate text-[13px] font-semibold text-ink">
                                      {acc.name}
                                    </p>
                                    <span className="shrink-0 rounded-full bg-surface px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                                      {isCredit ? "Cartão" : "Conta"}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 text-[11px] font-medium text-ink-muted tabular-nums">
                                    {formatDisplayCurrency(
                                      acc.balanceCents,
                                      hideValues,
                                    )}
                                    {acc.numberMask ? ` · ${acc.numberMask}` : ""}
                                  </p>
                                </div>
                              </div>

                              <button
                                type="button"
                                role="switch"
                                aria-checked={acc.syncEnabled}
                                aria-label={`Sincronizar ${acc.name}`}
                                disabled={isBusy}
                                onClick={() =>
                                  void handleToggleAccount(
                                    acc.id,
                                    !acc.syncEnabled,
                                  )
                                }
                                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors disabled:opacity-50 ${
                                  acc.syncEnabled
                                    ? "bg-accent-limao"
                                    : "bg-border-strong"
                                }`}
                              >
                                <span
                                  className={`h-4 w-4 rounded-full bg-surface transition-transform ${
                                    acc.syncEnabled
                                      ? "translate-x-4"
                                      : "translate-x-0"
                                  }`}
                                />
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}

                  <div className="mt-3 flex items-center gap-2 border-t border-border pt-3">
                    <button
                      type="button"
                      disabled={isSyncing}
                      onClick={() => void onSync(conn.id)}
                      className="dindin-card-frost inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-[12px] font-semibold text-ink transition-opacity hover:opacity-85 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`}
                        strokeWidth={2}
                      />
                      <span>Sincronizar</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setPendingDelete({
                          connection: conn,
                          isSubmitting: false,
                          error: null,
                        })
                      }
                      className="dindin-badge-goiaba inline-flex h-9 items-center justify-center gap-1.5 rounded-full px-3.5 text-[12px] font-semibold transition-opacity hover:opacity-90"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
                      <span>Remover</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* Regras aprendidas (nome e categoria) */}
        <section aria-label="Regras aprendidas">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-display text-[15px] font-bold tracking-[-0.02em] text-ink">
              Regras aprendidas
            </h2>
            <span className="text-[11px] font-medium text-ink-muted">
              {rules.length === 1 ? "1 regra" : `${rules.length} regras`}
            </span>
          </div>

          {rules.length === 0 ? (
            <div className="dindin-card-frost rounded-[14px] px-3.5 py-3 text-[12px] text-ink-muted">
              Ao editar um lançamento importado e marcar para lembrar o nome ou
              a categoria, a regra aparece aqui.
            </div>
          ) : (
            <ul
              data-testid="pluggy-rules-list"
              className="flex flex-col gap-2"
            >
              {rules.map((rule) => {
                const categoryName = rule.categoryId
                  ? (rule.categoryName ??
                    categoryNameById.get(rule.categoryId) ??
                    "Categoria")
                  : null;
                const customDescription =
                  rule.customDescription?.trim() || null;
                const ruleDetailParts = [
                  customDescription ? `Nome: ${customDescription}` : null,
                  categoryName ? `Categoria: ${categoryName}` : null,
                ].filter(Boolean);
                const isBusy = Boolean(busyRuleIds[rule.id]);
                return (
                  <li
                    key={rule.id}
                    className="dindin-card-bordered flex items-center justify-between gap-2 rounded-[14px] px-3.5 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-surface-frost text-ink-muted">
                        <Tags className="h-3.5 w-3.5" strokeWidth={2} />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-ink">
                          {rule.matchPattern}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] font-medium text-accent-limao-text">
                          {ruleDetailParts.join(" · ") || "Regra salva"}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isBusy}
                      aria-label={`Remover regra ${rule.matchPattern}`}
                      onClick={() => void handleDeleteRule(rule.id)}
                      className="dindin-card-frost inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors hover:text-[var(--dindin-error-text)] disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <div className="dindin-safe-bottom-sheet border-t border-border bg-ground px-[22px] pt-3">
        <button
          type="button"
          onClick={() => setFormOpen(true)}
          className="dindin-cta-primary flex h-[54px] w-full items-center justify-between rounded-full pl-[22px] pr-3 text-[15px] font-semibold transition-opacity hover:opacity-95"
        >
          <span>+ Conectar banco</span>
          <span className="dindin-cta-badge inline-flex h-8 w-8 items-center justify-center rounded-full">
            <Plus className="h-4 w-4" strokeWidth={2.4} />
          </span>
        </button>
      </div>

      <PluggyConnectionFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSubmit={onCreateConnection}
      />

      {pendingDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Remover ${pendingDelete.connection.label}`}
          className="dindin-sheet-overlay absolute inset-0 z-30 flex flex-col justify-end bg-ink/40"
        >
          <div className="dindin-safe-bottom-sheet max-h-[85%] overflow-y-auto rounded-t-[30px] border-t border-border bg-surface px-6 pt-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-[19px] font-bold tracking-[-0.02em] text-ink">
                Remover {pendingDelete.connection.label}
              </h3>
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                aria-label="Cancelar remoção"
                className="dindin-card-frost inline-flex h-9 w-9 items-center justify-center rounded-full text-ink"
              >
                <X className="h-4 w-4" strokeWidth={2} />
              </button>
            </div>

            {pendingDelete.error && (
              <div
                role="alert"
                className="dindin-error-banner mt-3 flex items-center gap-2 rounded-[14px] px-3.5 py-2.5 text-[13px] font-medium"
              >
                <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={2} />
                <span>{pendingDelete.error}</span>
              </div>
            )}

            <p className="mt-3 text-[13px] leading-[1.45] text-ink-muted">
              Ao remover esta conexão do Meu Pluggy,{" "}
              <strong className="font-semibold text-ink">
                todos os lançamentos já importados serão preservados sem perda
                de histórico
              </strong>
              . Apenas novas sincronizações automáticas serão interrompidas.
            </p>

            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="dindin-card-frost h-12 flex-1 rounded-full text-[14px] font-semibold text-ink"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={pendingDelete.isSubmitting}
                onClick={() => void handleConfirmDeleteConnection()}
                className="dindin-cta-primary h-12 flex-1 rounded-full text-[14px] font-semibold disabled:opacity-60"
              >
                {pendingDelete.isSubmitting
                  ? "Removendo..."
                  : "Confirmar remoção"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
