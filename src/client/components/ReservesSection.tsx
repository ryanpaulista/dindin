import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  EyeOff,
  Landmark,
  PiggyBank,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  CATEGORY_FLAVORS,
  CATEGORY_FLAVOR_IDS,
  type CategoryFlavorId,
  type CreateReserveRequest,
  type MonthOwnerScope,
  type Reserve,
  type ReservesListResponse,
  type ThemeMode,
  type UpdateReserveRequest,
} from "../../shared/index.ts";
import { CurrencyDisplay } from "./CurrencyDisplay.tsx";
import {
  MASKED_PERCENT,
  formatDisplayCurrency,
  usePrivacyMode,
} from "./PrivacyContext.tsx";

export interface ReservesSectionProps {
  reservesSummary: ReservesListResponse | null;
  theme: ThemeMode;
  ownerScope?: MonthOwnerScope;
  onCreateReserve?: (input: CreateReserveRequest) => Promise<void>;
  onUpdateReserve?: (
    reserveId: string,
    patch: UpdateReserveRequest,
  ) => Promise<void>;
  onDeleteReserve?: (reserveId: string) => Promise<void>;
}

function parseBrAmountToCents(raw: string): number | null {
  const cleaned = raw.trim().replace(/^R\$\s*/i, "").replace(/\s+/g, "");
  if (!cleaned) {
    return null;
  }
  let normalized = cleaned;
  if (cleaned.includes(",")) {
    normalized = cleaned.replace(/\./g, "").replace(",", ".");
    if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
      return null;
    }
  } else if (cleaned.includes(".")) {
    if (/^\d+\.\d{1,2}$/.test(cleaned)) {
      normalized = cleaned;
    } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
      normalized = cleaned.replace(/\./g, "");
    } else {
      return null;
    }
  } else if (!/^\d+$/.test(cleaned)) {
    return null;
  }
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return null;
  }
  return Math.round(parsed * 100);
}

function formatCentsForInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

function formatInvestmentTypeLabel(reserve: Reserve): string {
  if (reserve.externalSource !== "pluggy") {
    return reserve.institutionName || "Reserva manual";
  }
  const parts: string[] = [];
  if (reserve.institutionName) {
    parts.push(reserve.institutionName);
  }
  if (reserve.rateLabel) {
    parts.push(reserve.rateLabel);
  } else if (reserve.investmentSubtype) {
    parts.push(reserve.investmentSubtype);
  } else if (reserve.investmentType === "FIXED_INCOME") {
    parts.push("Renda Fixa");
  } else if (reserve.investmentType === "MUTUAL_FUND") {
    parts.push("Fundo");
  }
  return parts.join(" · ") || "Open Finance";
}

type ReserveModalState =
  | { kind: "closed" }
  | { kind: "create" }
  | { kind: "edit"; reserve: Reserve };

/**
 * Seção de Reservas & Cofrinhos (sincronizados via Pluggy /investments + manuais).
 * Mantém patrimônio guardado separado da Sobra mensal (DESIGN.md · Single-Elevation).
 */
export function ReservesSection({
  reservesSummary,
  theme,
  ownerScope = "all",
  onCreateReserve,
  onUpdateReserve,
  onDeleteReserve,
}: ReservesSectionProps) {
  const { hideValues } = usePrivacyMode();
  const [showHidden, setShowHidden] = useState(false);
  const [modal, setModal] = useState<ReserveModalState>({ kind: "closed" });
  const [formName, setFormName] = useState("");
  const [formInstitution, setFormInstitution] = useState("");
  const [formBalance, setFormBalance] = useState("");
  const [formGoal, setFormGoal] = useState("");
  const [formFlavor, setFormFlavor] = useState<CategoryFlavorId>("ceu");
  const [formHidden, setFormHidden] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const reserves = reservesSummary?.reserves ?? [];
  const visibleReserves = reserves.filter((r) => !r.isHidden);
  const hiddenReserves = reserves.filter((r) => r.isHidden);
  const totalBalanceCents = reservesSummary?.totalBalanceCents ?? 0;
  const memberLabels = reservesSummary?.memberLabels ?? {};
  const showOwnerBadge =
    ownerScope === "all" && Object.keys(memberLabels).length > 1;

  const openCreateModal = () => {
    setFormName("");
    setFormInstitution("");
    setFormBalance("");
    setFormGoal("");
    setFormFlavor("ceu");
    setFormHidden(false);
    setFormError(null);
    setModal({ kind: "create" });
  };

  const openEditModal = (reserve: Reserve) => {
    setFormName(reserve.customName ?? reserve.name);
    setFormInstitution(reserve.institutionName);
    setFormBalance(formatCentsForInput(reserve.balanceCents));
    setFormGoal(reserve.goalCents ? formatCentsForInput(reserve.goalCents) : "");
    setFormFlavor(reserve.flavor);
    setFormHidden(reserve.isHidden);
    setFormError(null);
    setModal({ kind: "edit", reserve });
  };

  const closeModal = () => {
    if (isSubmitting) return;
    setModal({ kind: "closed" });
    setFormError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;

    const trimmedName = formName.trim();
    const goalTrimmed = formGoal.trim();
    const parsedGoalCents = goalTrimmed
      ? parseBrAmountToCents(goalTrimmed)
      : null;

    if (goalTrimmed && (parsedGoalCents === null || parsedGoalCents <= 0)) {
      setFormError("Informe uma meta válida maior que zero ou deixe vazio.");
      return;
    }

    if (modal.kind === "create") {
      if (!onCreateReserve) return;
      if (!trimmedName) {
        setFormError("Dê um nome para sua reserva ou cofrinho.");
        return;
      }
      const parsedBalance = formBalance.trim()
        ? parseBrAmountToCents(formBalance)
        : 0;
      if (parsedBalance === null || parsedBalance < 0) {
        setFormError("Informe um saldo válido (ex.: 1.500,00).");
        return;
      }

      setIsSubmitting(true);
      setFormError(null);
      try {
        await onCreateReserve({
          name: trimmedName,
          balanceCents: parsedBalance,
          goalCents: parsedGoalCents,
          flavor: formFlavor,
          institutionName: formInstitution.trim() || undefined,
        });
        setModal({ kind: "closed" });
      } catch (error) {
        setFormError(
          error instanceof Error
            ? error.message
            : "Não foi possível criar a reserva.",
        );
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (modal.kind === "edit") {
      if (!onUpdateReserve) return;
      const target = modal.reserve;
      const isPluggy = target.externalSource === "pluggy";

      let parsedBalance: number | undefined;
      if (!isPluggy) {
        const balanceVal = parseBrAmountToCents(formBalance);
        if (balanceVal === null || balanceVal < 0) {
          setFormError("Informe um saldo válido.");
          return;
        }
        parsedBalance = balanceVal;
      }

      const customName =
        trimmedName && trimmedName !== target.name
          ? trimmedName
          : isPluggy
            ? null
            : trimmedName || target.name;

      setIsSubmitting(true);
      setFormError(null);
      try {
        await onUpdateReserve(target.id, {
          customName,
          goalCents: parsedGoalCents,
          flavor: formFlavor,
          isHidden: formHidden,
          ...(!isPluggy && parsedBalance !== undefined
            ? { balanceCents: parsedBalance }
            : {}),
          ...(!isPluggy ? { institutionName: formInstitution.trim() } : {}),
        });
        setModal({ kind: "closed" });
      } catch (error) {
        setFormError(
          error instanceof Error
            ? error.message
            : "Não foi possível salvar a reserva.",
        );
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  const handleDelete = async (reserveId: string) => {
    if (!onDeleteReserve || isSubmitting) return;
    setIsSubmitting(true);
    setFormError(null);
    try {
      await onDeleteReserve(reserveId);
      setModal({ kind: "closed" });
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "Não foi possível excluir a reserva.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section data-testid="reserves-section">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-display text-[16px] font-bold tracking-[-0.02em] text-ink">
          Reservas & Cofrinhos
        </h2>
        {onCreateReserve && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1 text-[12px] font-semibold text-accent-limao-text hover:opacity-80"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2.4} />
            <span>Nova reserva</span>
          </button>
        )}
      </div>

      <div className="dindin-card-bordered rounded-[18px] p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold text-ink-muted">
              Total guardado
            </p>
            <div className="mt-0.5">
              <CurrencyDisplay
                cents={totalBalanceCents}
                testId="reserves-total-value"
                className="text-[26px] leading-tight text-ink"
              />
            </div>
            <p className="mt-1 text-[11px] font-medium text-ink-soft">
              Fora da Sobra do mês ·{" "}
              {visibleReserves.length === 1
                ? "1 reserva ativa"
                : `${visibleReserves.length} reservas ativas`}
            </p>
          </div>

          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-surface-frost text-ink">
            <PiggyBank className="h-5 w-5" strokeWidth={2} />
          </span>
        </div>

        {visibleReserves.length > 0 ? (
          <ul
            data-testid="reserves-list"
            className="mt-3 flex flex-col divide-y divide-border border-t border-border pt-1"
          >
            {visibleReserves.map((reserve) => {
              const palette = CATEGORY_FLAVORS[reserve.flavor][theme];
              const displayName = reserve.customName || reserve.name;
              const ownerLabel = showOwnerBadge
                ? memberLabels[reserve.userId]
                : undefined;
              const goalPercent =
                reserve.goalCents && reserve.goalCents > 0
                  ? Math.min(
                      100,
                      Math.round((reserve.balanceCents / reserve.goalCents) * 100),
                    )
                  : null;
              const goalReached =
                reserve.goalCents !== null &&
                reserve.balanceCents >= reserve.goalCents;

              return (
                <li key={reserve.id}>
                  <button
                    type="button"
                    data-testid="reserve-row"
                    onClick={() => openEditModal(reserve)}
                    className="flex w-full flex-col gap-2 py-2.5 text-left transition-opacity hover:opacity-80"
                  >
                    <div className="flex w-full items-center justify-between gap-2.5">
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <span
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]"
                          style={{
                            backgroundColor: palette.softBg,
                            color: palette.iconColor,
                          }}
                        >
                          {reserve.externalSource === "pluggy" ? (
                            <Landmark className="h-4 w-4" strokeWidth={2} />
                          ) : (
                            <PiggyBank className="h-4 w-4" strokeWidth={2} />
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-[13px] font-semibold text-ink">
                              {displayName}
                            </p>
                            {ownerLabel && (
                              <span className="inline-flex shrink-0 items-center rounded-full bg-surface-frost px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                                {ownerLabel}
                              </span>
                            )}
                          </div>
                          <p className="truncate text-[11px] font-medium text-ink-muted">
                            {formatInvestmentTypeLabel(reserve)}
                          </p>
                        </div>
                      </div>

                      <span className="shrink-0 text-[13px] font-semibold text-ink tabular-nums">
                        {formatDisplayCurrency(reserve.balanceCents, hideValues)}
                      </span>
                    </div>

                    {goalPercent !== null && reserve.goalCents !== null && (
                      <div className="pl-[42px]">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-tube-track">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${Math.max(goalPercent, 2)}%`,
                              backgroundColor: goalReached
                                ? "var(--dindin-accent-limao)"
                                : palette.color,
                            }}
                          />
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[10px] font-medium text-ink-soft tabular-nums">
                          <span>
                            {hideValues
                              ? `${MASKED_PERCENT} da meta`
                              : goalReached
                                ? "Meta atingida"
                                : `${goalPercent}% da meta`}
                          </span>
                          <span>
                            {formatDisplayCurrency(
                              reserve.goalCents,
                              hideValues,
                            )}
                          </span>
                        </div>
                      </div>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-3 border-t border-border pt-3 text-[12px] leading-[1.45] text-ink-muted">
            Seus RDBs, CDBs e caixinhas conectados no Meu Pluggy aparecem aqui
            automaticamente — ou crie uma reserva manual para acompanhar suas
            metas.
          </p>
        )}

        {hiddenReserves.length > 0 && (
          <div className="mt-2 border-t border-border pt-2">
            <button
              type="button"
              onClick={() => setShowHidden((prev) => !prev)}
              aria-expanded={showHidden}
              className="flex w-full items-center justify-between py-1 text-[11px] font-semibold text-ink-muted hover:text-ink"
            >
              <span className="inline-flex items-center gap-1.5">
                <EyeOff className="h-3.5 w-3.5" strokeWidth={2} />
                Ocultas ({hiddenReserves.length})
              </span>
              {showHidden ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>

            {showHidden && (
              <ul className="mt-1 flex flex-col divide-y divide-border">
                {hiddenReserves.map((reserve) => (
                  <li key={reserve.id}>
                    <button
                      type="button"
                      onClick={() => openEditModal(reserve)}
                      className="flex w-full items-center justify-between py-2 text-left text-[12px] text-ink-muted hover:text-ink"
                    >
                      <span className="truncate font-medium">
                        {reserve.customName || reserve.name}
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums">
                        {formatDisplayCurrency(reserve.balanceCents, hideValues)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Bottom Sheet: Nova reserva / Editar reserva */}
      {modal.kind !== "closed" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={
            modal.kind === "create" ? "Nova reserva" : "Editar reserva"
          }
          className="dindin-sheet-overlay fixed inset-0 z-40 flex flex-col justify-end bg-ink/40 sm:absolute"
        >
          <div className="dindin-safe-bottom-sheet max-h-[88%] overflow-y-auto rounded-t-[30px] border-t border-border bg-surface px-6 pt-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-[19px] font-bold tracking-[-0.02em] text-ink">
                  {modal.kind === "create" ? "Nova reserva" : "Editar reserva"}
                </h3>
                {modal.kind === "edit" &&
                  modal.reserve.externalSource === "pluggy" && (
                    <p className="mt-0.5 text-[12px] text-ink-muted">
                      Sincronizado via Open Finance ·{" "}
                      {modal.reserve.name}
                    </p>
                  )}
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Fechar reserva"
                className="dindin-card-frost inline-flex h-8 w-8 items-center justify-center rounded-full text-ink-muted hover:text-ink"
              >
                <X className="h-4 w-4" strokeWidth={2.2} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3.5">
              <div>
                <label
                  htmlFor="reserve-name"
                  className="mb-1 block text-[12px] font-semibold text-ink-muted"
                >
                  {modal.kind === "edit" &&
                  modal.reserve.externalSource === "pluggy"
                    ? "Apelido amigável"
                    : "Nome da reserva"}
                </label>
                <input
                  id="reserve-name"
                  type="text"
                  maxLength={80}
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Ex.: Reserva de emergência, Viagem"
                  className="w-full rounded-[12px] border border-border bg-ground px-3.5 py-2.5 text-[14px] text-ink outline-none focus:border-border-strong"
                />
              </div>

              {(modal.kind === "create" ||
                modal.reserve.externalSource === null) && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="reserve-balance"
                      className="mb-1 block text-[12px] font-semibold text-ink-muted"
                    >
                      Saldo atual (R$)
                    </label>
                    <input
                      id="reserve-balance"
                      type="text"
                      inputMode="decimal"
                      value={formBalance}
                      onChange={(e) => setFormBalance(e.target.value)}
                      placeholder="0,00"
                      className="w-full rounded-[12px] border border-border bg-ground px-3.5 py-2.5 text-[14px] text-ink tabular-nums outline-none focus:border-border-strong"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="reserve-institution"
                      className="mb-1 block text-[12px] font-semibold text-ink-muted"
                    >
                      Onde está (opcional)
                    </label>
                    <input
                      id="reserve-institution"
                      type="text"
                      maxLength={80}
                      value={formInstitution}
                      onChange={(e) => setFormInstitution(e.target.value)}
                      placeholder="Ex.: Nubank, Inter"
                      className="w-full rounded-[12px] border border-border bg-ground px-3.5 py-2.5 text-[14px] text-ink outline-none focus:border-border-strong"
                    />
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="reserve-goal"
                  className="mb-1 block text-[12px] font-semibold text-ink-muted"
                >
                  Meta opcional (R$)
                </label>
                <input
                  id="reserve-goal"
                  type="text"
                  inputMode="decimal"
                  value={formGoal}
                  onChange={(e) => setFormGoal(e.target.value)}
                  placeholder="Ex.: 10.000,00"
                  className="w-full rounded-[12px] border border-border bg-ground px-3.5 py-2.5 text-[14px] text-ink tabular-nums outline-none focus:border-border-strong"
                />
              </div>

              <div>
                <span className="mb-1.5 block text-[12px] font-semibold text-ink-muted">
                  Sabor
                </span>
                <div
                  role="radiogroup"
                  aria-label="Sabor da reserva"
                  className="flex flex-wrap gap-2"
                >
                  {CATEGORY_FLAVOR_IDS.map((flavorId) => {
                    const spec = CATEGORY_FLAVORS[flavorId];
                    const selected = formFlavor === flavorId;
                    return (
                      <button
                        key={flavorId}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        aria-label={spec.label}
                        onClick={() => setFormFlavor(flavorId)}
                        className={`flex h-8 w-8 items-center justify-center rounded-full transition-transform active:scale-95 ${
                          selected
                            ? "ring-2 ring-ink ring-offset-2 ring-offset-surface"
                            : ""
                        }`}
                        style={{ backgroundColor: spec[theme].color }}
                      >
                        {selected && (
                          <Check
                            className="h-4 w-4 text-white"
                            strokeWidth={2.8}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {modal.kind === "edit" && (
                <label className="flex cursor-pointer items-center justify-between rounded-[12px] border border-border bg-ground px-3.5 py-2.5 text-[13px] font-medium text-ink">
                  <span>Ocultar do total guardado</span>
                  <input
                    type="checkbox"
                    checked={formHidden}
                    onChange={(e) => setFormHidden(e.target.checked)}
                    className="h-4 w-4 accent-accent-limao"
                  />
                </label>
              )}

              {formError && (
                <div
                  role="alert"
                  className="dindin-error-banner flex items-center gap-2 rounded-[12px] px-3 py-2 text-[12px] font-medium"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="mt-1 flex items-center gap-2">
                {modal.kind === "edit" &&
                  modal.reserve.externalSource === null &&
                  onDeleteReserve && (
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => void handleDelete(modal.reserve.id)}
                      aria-label="Excluir reserva"
                      className="dindin-badge-goiaba inline-flex h-12 items-center justify-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span>Excluir</span>
                    </button>
                  )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="dindin-cta-primary flex h-12 flex-1 items-center justify-center rounded-full px-5 text-[14px] font-semibold transition-opacity hover:opacity-95 disabled:opacity-60"
                >
                  {isSubmitting
                    ? "Salvando..."
                    : modal.kind === "create"
                      ? "Criar reserva"
                      : "Salvar alterações"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
