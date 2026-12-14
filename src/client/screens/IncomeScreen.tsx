import {
  AlertCircle,
  ArrowDownLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CreditCard,
  Eye,
  EyeOff,
  Landmark,
  Pencil,
  Plus,
  Repeat,
  RotateCcw,
  Tags,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import {
  CARD_COLORS,
  CATEGORY_FLAVORS,
  formatCompetenciaShort,
  formatCurrencyBRL,
  getCurrentCompetencia,
  type Card,
  type Category,
  type Competencia,
  type CreateEntryRequest,
  type CreateReserveRequest,
  type Entry,
  type MascotFlavorId,
  type MonthOwnerScope,
  type MonthSummaryResponse,
  type RecurrenceScope,
  type ReservesListResponse,
  type ThemeMode,
  type UpdateEntryRequest,
  type UpdateReserveRequest,
} from "../../shared/index.ts";
import { CategoryIcon } from "../components/CategoryIcon.tsx";
import { CurrencyDisplay } from "../components/CurrencyDisplay.tsx";
import { DindinBot } from "../components/DindinBot.tsx";
import { EntryCompetenciaField } from "../components/EntryCompetenciaField.tsx";
import {
  EntryOriginBanner,
  formatEntryOriginTag,
} from "../components/EntryOriginBanner.tsx";
import { FloatingDock, type DockTab } from "../components/FloatingDock.tsx";
import { InvoiceCategoryBreakdown } from "../components/InvoiceCategoryBreakdown.tsx";
import { OwnerScopeSelector } from "../components/OwnerScopeSelector.tsx";
import {
  MASKED_CURRENCY,
  PrivacyToggleButton,
  formatDisplayCurrency,
  formatDisplayPercent,
  usePrivacyMode,
} from "../components/PrivacyContext.tsx";
import { ReservesSection } from "../components/ReservesSection.tsx";

export interface IncomeScreenProps {
  /** Total de Lançamentos a revisar, para o contador da aba Hoje (#29). */
  toReviewCount?: number;
  summary: MonthSummaryResponse | null;
  cards?: readonly Card[];
  competencia: Competencia;
  theme: ThemeMode;
  mascotFlavor: MascotFlavorId;
  referenceDate?: Date;
  isDemo?: boolean;
  isLoading?: boolean;
  errorMessage?: string | null;
  ownerScope?: MonthOwnerScope;
  partnerLabel?: string | null;
  onChangeOwnerScope?: (scope: MonthOwnerScope) => void;
  onRetry?: () => void;
  onPreviousCompetencia: () => void;
  onNextCompetencia: () => void;
  onOpenPreferences?: () => void;
  onOpenQuickAdd?: () => void;
  onOpenCategories?: () => void;
  onOpenCards?: () => void;
  onOpenOpenFinance?: () => void;
  pluggyConnectionsCount?: number;
  onAddToInvoice?: (cardId: string) => void;
  onSelectTab?: (tab: DockTab) => void;
  onCreateAccount?: () => void;
  demoAuthLabel?: string;
  onResetDemo?: () => void;
  onBackHome?: () => void;
  onCreateIncome: (payload: CreateEntryRequest) => Promise<void>;
  onUpdateEntry: (entryId: string, patch: UpdateEntryRequest) => Promise<void>;
  onDeleteEntry: (entryId: string, scope?: RecurrenceScope) => Promise<void>;
  onCopyPreviousIncome: () => Promise<void>;
  reservesSummary?: ReservesListResponse | null;
  onCreateReserve?: (input: CreateReserveRequest) => Promise<void>;
  onUpdateReserve?: (
    reserveId: string,
    patch: UpdateReserveRequest,
  ) => Promise<void>;
  onDeleteReserve?: (reserveId: string) => Promise<void>;
}

const RECENT_ENTRIES_LIMIT = 5;

function toIsoDateUTC(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getDefaultDateForCompetencia(
  competencia: Competencia,
  referenceDate?: Date,
): string {
  const ref = referenceDate ?? new Date();
  if (competencia === getCurrentCompetencia(ref)) {
    return toIsoDateUTC(ref);
  }
  return `${competencia}-05`;
}

function formatShortBrDate(isoDate: string): string {
  const [, month, day] = isoDate.split("-");
  if (!day || !month) return isoDate;
  return `${day}/${month}`;
}

function getIgnoreReasonLabel(reason: string | null | undefined): string {
  if (reason === "credit_card_payment") {
    return "Pagamento de fatura";
  }
  if (reason === "internal_transfer") {
    return "Transferência própria";
  }
  if (reason === "credit_card_credit") {
    return "Crédito no cartão";
  }
  if (reason === "account_yield") {
    return "Rendimento diário";
  }
  if (reason === "refund") {
    return "Estorno / Reembolso";
  }
  return "Ignorado manualmente";
}

function formatCentsForInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

function parseBRLInputToCents(raw: string): number | null {
  const cleaned = raw
    .trim()
    .replace(/R\$/gi, "")
    .replace(/[\s\u00A0]/g, "");
  if (!cleaned) {
    return null;
  }

  let normalized = cleaned;
  if (cleaned.includes(",")) {
    normalized = cleaned.replace(/\./g, "").replace(",", ".");
    if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) {
      return null;
    }
  } else if (cleaned.includes(".")) {
    if (/^-?\d+\.\d{1,2}$/.test(cleaned)) {
      normalized = cleaned;
    } else if (/^-?\d{1,3}(\.\d{3})+$/.test(cleaned)) {
      normalized = cleaned.replace(/\./g, "");
    } else {
      return null;
    }
  } else if (!/^-?\d+$/.test(cleaned)) {
    return null;
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  return Math.round(parsed * 100);
}

type ModalState =
  | { kind: "closed" }
  | { kind: "create-income" }
  | { kind: "edit-entry"; entry: Entry };

/**
 * 04 · Ganho & Fechamento (Gelado Fosco & Companion Noturno) — UC-03 / UC-08 / DESIGN.md.
 */
export function IncomeScreen({
  toReviewCount,
  summary,
  cards,
  competencia,
  theme,
  mascotFlavor,
  referenceDate,
  isDemo = false,
  isLoading = false,
  errorMessage = null,
  ownerScope = "all",
  partnerLabel = null,
  onChangeOwnerScope,
  onRetry,
  onPreviousCompetencia,
  onNextCompetencia,
  onOpenPreferences,
  onOpenQuickAdd,
  onOpenCategories,
  onOpenCards,
  onOpenOpenFinance,
  pluggyConnectionsCount = 0,
  onAddToInvoice,
  onSelectTab,
  onCreateAccount,
  demoAuthLabel = "Criar conta",
  onResetDemo,
  onBackHome,
  onCreateIncome,
  onUpdateEntry,
  onDeleteEntry,
  onCopyPreviousIncome,
  reservesSummary = null,
  onCreateReserve,
  onUpdateReserve,
  onDeleteReserve,
}: IncomeScreenProps) {
  const { hideValues } = usePrivacyMode();
  const [showAllEntries, setShowAllEntries] = useState(false);
  const [showIgnoredEntries, setShowIgnoredEntries] = useState(false);
  const [expandedCardIds, setExpandedCardIds] = useState<
    Record<string, boolean>
  >({});
  const [invoiceCategoryFilterByCard, setInvoiceCategoryFilterByCard] =
    useState<Record<string, string | null>>({});
  const [modal, setModal] = useState<ModalState>({ kind: "closed" });
  const [isCopyingPrevious, setIsCopyingPrevious] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [includingEntryIds, setIncludingEntryIds] = useState<
    Record<string, boolean>
  >({});

  // Estado controlado do modal (criação de fonte ou edição de lançamento)
  const [formAmount, setFormAmount] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formOccurredOn, setFormOccurredOn] = useState("");
  const [formCompetencia, setFormCompetencia] =
    useState<Competencia>(competencia);
  const [formCategoryId, setFormCategoryId] = useState("");
  const [formCardId, setFormCardId] = useState("");
  const [formIsFixed, setFormIsFixed] = useState(false);
  const [formIsIgnored, setFormIsIgnored] = useState(false);
  const [formApplyRule, setFormApplyRule] = useState(false);
  const [formRestoreOriginal, setFormRestoreOriginal] = useState(false);
  const [formScope, setFormScope] = useState<RecurrenceScope>("single_month");
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmittingModal, setIsSubmittingModal] = useState(false);

  const competenciaLabel = formatCompetenciaShort(competencia, referenceDate);

  const activeCards = useMemo(
    () => cards ?? summary?.cards ?? [],
    [cards, summary?.cards],
  );

  const cardById = useMemo(() => {
    const map = new Map<string, Card>();
    for (const card of summary?.cards ?? []) {
      map.set(card.id, card);
    }
    for (const card of activeCards) {
      map.set(card.id, card);
    }
    return map;
  }, [activeCards, summary?.cards]);

  const lookupCategories = useMemo(
    () => summary?.categoryCatalog ?? summary?.categories ?? [],
    [summary?.categoryCatalog, summary?.categories],
  );

  const categoryById = useMemo(() => {
    const map = new Map<string, Category>();
    for (const cat of lookupCategories) {
      map.set(cat.id, cat);
    }
    return map;
  }, [lookupCategories]);

  const memberLabels = summary?.memberLabels ?? {};
  const accountOrigins = summary?.accountOrigins;
  const hasMixedOrigins =
    !isDemo &&
    (pluggyConnectionsCount > 0 ||
      Boolean(accountOrigins && Object.keys(accountOrigins).length > 0));
  const showOwnerBadge =
    ownerScope === "all" && Object.keys(memberLabels).length > 1;

  const incomeEntries = useMemo(
    () => (summary?.entries ?? []).filter((entry) => entry.kind === "income"),
    [summary?.entries],
  );

  const invoiceCardIds = useMemo(
    () => new Set((summary?.invoices ?? []).map((inv) => inv.card.id)),
    [summary?.invoices],
  );
  const emptyCards = useMemo(
    () => activeCards.filter((card) => !invoiceCardIds.has(card.id)),
    [activeCards, invoiceCardIds],
  );

  const toggleInvoice = (cardId: string) => {
    setExpandedCardIds((prev) => ({
      ...prev,
      [cardId]: !prev[cardId],
    }));
  };

  const allEntries = summary?.entries ?? [];
  const ignoredEntries = summary?.ignoredEntries ?? [];
  const visibleEntries = showAllEntries
    ? allEntries
    : allEntries.slice(0, RECENT_ENTRIES_LIMIT);
  const hasMoreEntries = allEntries.length > RECENT_ENTRIES_LIMIT;

  const openCreateIncomeModal = () => {
    setFormAmount("");
    setFormDescription("");
    setFormOccurredOn(getDefaultDateForCompetencia(competencia, referenceDate));
    setFormCompetencia(competencia);
    setFormCategoryId("");
    setFormCardId("");
    setFormIsFixed(false);
    setFormIsIgnored(false);
    setFormApplyRule(false);
    setFormRestoreOriginal(false);
    setFormError(null);
    setModal({ kind: "create-income" });
  };

  const openEditEntryModal = (entry: Entry) => {
    setFormAmount(formatCentsForInput(entry.amountCents));
    setFormDescription(entry.description);
    setFormOccurredOn(entry.occurredOn);
    setFormCompetencia(entry.competencia);
    setFormCategoryId(entry.categoryId ?? "");
    setFormCardId(entry.cardId ?? "");
    setFormIsIgnored(Boolean(entry.isIgnored));
    setFormApplyRule(false);
    setFormRestoreOriginal(false);
    setFormScope("single_month");
    setFormError(null);
    setModal({ kind: "edit-entry", entry });
  };

  const handleIncludeIgnoredEntry = async (entryId: string) => {
    if (includingEntryIds[entryId]) return;
    setIncludingEntryIds((prev) => ({ ...prev, [entryId]: true }));
    try {
      await onUpdateEntry(entryId, { isIgnored: false });
    } finally {
      setIncludingEntryIds((prev) => ({ ...prev, [entryId]: false }));
    }
  };

  const closeModal = () => {
    if (isSubmittingModal) return;
    setModal({ kind: "closed" });
    setFormError(null);
  };

  const handleEditPrimaryIncome = () => {
    const primary = incomeEntries[0];
    if (primary) {
      openEditEntryModal(primary);
    } else {
      openCreateIncomeModal();
    }
  };

  const handleCopyPrevious = async () => {
    if (isCopyingPrevious) return;
    setIsCopyingPrevious(true);
    setCopyError(null);
    try {
      await onCopyPreviousIncome();
    } catch (error) {
      setCopyError(
        error instanceof Error
          ? error.message
          : "Não foi possível repetir a renda do mês anterior.",
      );
    } finally {
      setIsCopyingPrevious(false);
    }
  };

  const handleSubmitModal = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (modal.kind === "closed" || isSubmittingModal) return;

    const amountCents = parseBRLInputToCents(formAmount);
    if (amountCents === null || amountCents <= 0) {
      setFormError("Informe um valor maior que zero.");
      return;
    }

    if (!formOccurredOn) {
      setFormError("Informe a data do lançamento.");
      return;
    }

    setIsSubmittingModal(true);
    setFormError(null);

    try {
      if (modal.kind === "create-income") {
        const trimmedDescription = formDescription.trim();
        await onCreateIncome({
          kind: "income",
          amountCents,
          occurredOn: formOccurredOn,
          ...(trimmedDescription ? { description: trimmedDescription } : {}),
          ...(formIsFixed ? { isFixed: true } : {}),
        });
      } else {
        const entry = modal.entry;
        const trimmedDesc = formDescription.trim();
        const baselineDesc = (
          entry.originalDescription ?? entry.description
        ).trim();
        const shouldRestore =
          formRestoreOriginal &&
          Boolean(entry.originalDescription) &&
          trimmedDesc === entry.originalDescription?.trim();
        const isCustomAlias =
          !shouldRestore &&
          trimmedDesc.length > 0 &&
          trimmedDesc !== baselineDesc;
        const categoryChanged =
          entry.kind === "expense" &&
          formCategoryId.length > 0 &&
          formCategoryId !== (entry.categoryId ?? "");
        const occurredOnChanged = formOccurredOn !== entry.occurredOn;
        const canEditCompetencia =
          entry.kind === "income" && entry.recurrenceId === null;
        const shouldSendCompetencia =
          canEditCompetencia &&
          (formCompetencia !== entry.competencia ||
            (occurredOnChanged &&
              formCompetencia !== formOccurredOn.slice(0, 7)));

        const patch: UpdateEntryRequest = {
          amountCents,
          ...(occurredOnChanged ? { occurredOn: formOccurredOn } : {}),
          ...(shouldSendCompetencia ? { competencia: formCompetencia } : {}),
          ...(shouldRestore
            ? { restoreOriginalDescription: true }
            : { description: trimmedDesc }),
          ...(entry.kind === "expense" && formCategoryId
            ? { categoryId: formCategoryId }
            : {}),
          ...(entry.kind === "expense"
            ? { cardId: formCardId ? formCardId : null }
            : {}),
          ...(formIsIgnored !== Boolean(entry.isIgnored)
            ? { isIgnored: formIsIgnored }
            : {}),
          ...(!isDemo &&
          entry.externalSource != null &&
          formApplyRule &&
          entry.kind === "expense" &&
          (categoryChanged || !isCustomAlias)
            ? { applyCategoryRule: true }
            : {}),
          ...(!isDemo &&
          entry.externalSource != null &&
          formApplyRule &&
          isCustomAlias
            ? { applyDescriptionRule: true }
            : {}),
          ...(entry.recurrenceId !== null ? { scope: formScope } : {}),
        };
        await onUpdateEntry(entry.id, patch);
      }
      setModal({ kind: "closed" });
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "Não foi possível salvar as alterações.",
      );
    } finally {
      setIsSubmittingModal(false);
    }
  };

  const handleDeleteFromModal = async () => {
    if (modal.kind !== "edit-entry" || isSubmittingModal) return;
    setIsSubmittingModal(true);
    setFormError(null);
    try {
      await onDeleteEntry(
        modal.entry.id,
        modal.entry.recurrenceId !== null ? formScope : undefined,
      );
      setModal({ kind: "closed" });
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "Não foi possível excluir o lançamento.",
      );
    } finally {
      setIsSubmittingModal(false);
    }
  };

  const handleSelectTab = (tab: DockTab) => {
    if (onSelectTab) {
      onSelectTab(tab);
      return;
    }
    if (tab === "home") {
      onBackHome?.();
    }
  };

  return (
    <div className="dindin-dashboard flex min-h-0 flex-1 flex-col">
      {isDemo && (
        <div className="dindin-demo-banner flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-frost px-4 py-2 text-[11px] lg:px-8 lg:text-xs">
          <div className="inline-flex items-center gap-1.5 font-semibold text-ink-muted">
            <Eye className="h-3.5 w-3.5" strokeWidth={2.2} />
            <span>Modo exemplo</span>
          </div>

          <div className="flex items-center gap-2.5">
            {onCreateAccount && (
              <button
                type="button"
                onClick={onCreateAccount}
                className="font-semibold text-accent-limao-text hover:underline"
              >
                {demoAuthLabel}
              </button>
            )}
            {onResetDemo && (
              <button
                type="button"
                onClick={onResetDemo}
                className="inline-flex items-center gap-1 font-medium text-ink-muted hover:text-ink"
              >
                <RotateCcw className="h-3 w-3" strokeWidth={2.2} />
                Reiniciar exemplo
              </button>
            )}
            {onBackHome && (
              <button
                type="button"
                onClick={onBackHome}
                className="font-medium text-ink-muted hover:text-ink"
              >
                Voltar ao início
              </button>
            )}
          </div>
        </div>
      )}

      {/* Cabeçalho: mini Dindin Bot + wordmark + seletor < Competência > */}
      <header className="mx-auto flex w-full max-w-[1240px] items-center justify-between px-[22px] pt-6 pb-2 lg:px-8 lg:pt-8 lg:pb-4">
        <button
          type="button"
          onClick={onOpenPreferences}
          aria-label="Preferências e conta"
          className="flex items-center gap-2 rounded-full py-1 pr-2 text-left transition-opacity hover:opacity-85 active:scale-[0.98]"
        >
          <DindinBot flavor={mascotFlavor} theme={theme} size="mini" />
          <span className="font-display text-[20px] font-extrabold tracking-[-0.03em] text-ink">
            dindin
          </span>
        </button>

        <div className="flex items-center gap-1.5">
          <PrivacyToggleButton />

          <div className="dindin-card-frost inline-flex h-9 items-center gap-0.5 rounded-full px-1">
            <button
              type="button"
              onClick={onPreviousCompetencia}
              aria-label="Mês anterior"
              className="inline-flex h-7 w-7 items-center justify-center rounded-full text-ink-muted transition-colors hover:text-ink active:scale-95"
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={2.2} />
            </button>

            <span
              data-testid="competencia-label"
              className="min-w-[78px] px-1 text-center text-[12px] font-semibold text-ink"
            >
              {competenciaLabel}
            </span>

            <button
              type="button"
              onClick={onNextCompetencia}
              aria-label="Próximo mês"
              className="inline-flex h-7 w-7 items-center justify-center rounded-full text-ink-muted transition-colors hover:text-ink active:scale-95"
            >
              <ChevronRight className="h-4 w-4" strokeWidth={2.2} />
            </button>
          </div>
        </div>
      </header>

      <div className="dindin-dashboard-content flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-[22px] pt-2 pb-4">
        {partnerLabel && onChangeOwnerScope && (
          <OwnerScopeSelector
            ownerScope={ownerScope}
            partnerLabel={partnerLabel}
            onChange={onChangeOwnerScope}
          />
        )}

        {errorMessage && (
          <div
            role="alert"
            className="dindin-error-banner flex items-center justify-between gap-2 rounded-[14px] px-3.5 py-2.5 text-[13px] font-medium"
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={2} />
              <span>{errorMessage}</span>
            </span>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="shrink-0 font-semibold underline"
              >
                Tentar novamente
              </button>
            )}
          </div>
        )}

        {isLoading && !summary ? (
          <div className="flex flex-col gap-4 py-2" aria-busy="true">
            <div className="h-40 w-full animate-pulse rounded-[22px] bg-surface-frost" />
            <div className="h-20 w-full animate-pulse rounded-[16px] bg-surface-frost" />
            <div className="h-32 w-full animate-pulse rounded-[16px] bg-surface-frost" />
          </div>
        ) : summary ? (
          <>
            {/* Cartão-âncora de renda mensal (#11151C claro / #151B23 Emerald Mist escuro) */}
            <section
              aria-label="Renda mensal"
              className="dindin-income-anchor rounded-[22px] px-5 py-[18px]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-white/75">
                  Renda de {competenciaLabel}
                </span>

                <div className="flex items-center gap-1.5">
                  {incomeEntries.length > 0 && (
                    <button
                      type="button"
                      onClick={handleEditPrimaryIncome}
                      className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-white/15"
                    >
                      <Pencil className="h-3 w-3" strokeWidth={2.2} />
                      <span>Editar</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={openCreateIncomeModal}
                    className="inline-flex items-center gap-1 rounded-full bg-[#2CE08B]/15 px-2.5 py-1 text-[11px] font-semibold text-[#2CE08B] transition-colors hover:bg-[#2CE08B]/25"
                  >
                    <span>+ Fonte</span>
                  </button>
                </div>
              </div>

              <div className="mt-2">
                <CurrencyDisplay
                  testId="income-total-value"
                  cents={summary.incomeCents}
                  className="text-[36px] leading-[1.06]"
                  integerClassName="text-white"
                  mutedClassName="text-white/65"
                />
              </div>

              {incomeEntries.length > 0 ? (
                <ul
                  data-testid="income-sources-list"
                  className="mt-4 flex flex-col gap-1.5 border-t border-white/10 pt-3"
                >
                  {incomeEntries.map((entry) => {
                    const ownerLabel = showOwnerBadge
                      ? memberLabels[entry.userId]
                      : undefined;
                    const originTag = formatEntryOriginTag(
                      entry,
                      accountOrigins,
                      { showManual: hasMixedOrigins },
                    );
                    return (
                      <li key={entry.id}>
                        <button
                          type="button"
                          onClick={() => openEditEntryModal(entry)}
                          className="flex w-full items-center justify-between rounded-[11px] bg-white/6 px-3 py-2 text-left transition-colors hover:bg-white/10"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="truncate text-[13px] font-semibold text-white">
                                {entry.description}
                              </p>
                              {ownerLabel && (
                                <span className="inline-flex shrink-0 items-center rounded-full bg-white/12 px-2 py-0.5 text-[10px] font-semibold text-white/90">
                                  {ownerLabel}
                                </span>
                              )}
                              {entry.recurrenceId !== null && (
                                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/12 px-2 py-0.5 text-[10px] font-semibold text-white/90">
                                  <Repeat
                                    className="h-2.5 w-2.5"
                                    strokeWidth={2.2}
                                  />
                                  Fixo
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] font-medium text-white/75">
                              {formatShortBrDate(entry.occurredOn)}
                              {originTag ? ` · ${originTag}` : ""}
                            </p>
                          </div>
                          <span className="ml-3 shrink-0 text-[13px] font-semibold text-[#2CE08B] tabular-nums">
                            {formatDisplayCurrency(entry.amountCents, hideValues)}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="mt-4 flex flex-col gap-2 border-t border-white/10 pt-3">
                  {copyError && (
                    <p
                      role="alert"
                      className="rounded-[10px] bg-white/10 px-3 py-1.5 text-[12px] font-medium text-[#FF7D93]"
                    >
                      {copyError}
                    </p>
                  )}

                  {summary.previousMonthIncomeCents > 0 ? (
                    <button
                      type="button"
                      disabled={isCopyingPrevious}
                      onClick={() => void handleCopyPrevious()}
                      className="flex w-full items-center justify-between rounded-full bg-[#2CE08B] px-4 py-2.5 text-[13px] font-semibold text-[#0D1015] transition-opacity hover:opacity-95 disabled:opacity-60"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Repeat className="h-4 w-4" strokeWidth={2.2} />
                        <span>
                          {isCopyingPrevious
                            ? "Repetindo renda..."
                            : "Repetir renda do mês anterior"}
                        </span>
                      </span>
                      <span className="tabular-nums">
                        {formatDisplayCurrency(
                          summary.previousMonthIncomeCents,
                          hideValues,
                        )}
                      </span>
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={openCreateIncomeModal}
                    className={`flex w-full items-center justify-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-semibold transition-colors ${
                      summary.previousMonthIncomeCents > 0
                        ? "bg-white/10 text-white hover:bg-white/15"
                        : "bg-[#2CE08B] text-[#0D1015] hover:opacity-95"
                    }`}
                  >
                    <Plus className="h-4 w-4" strokeWidth={2.2} />
                    <span>Informar renda do mês</span>
                  </button>
                </div>
              )}
            </section>

            {/* Barra de Fechamento */}
            <section
              aria-label="Fechamento"
              className="dindin-card-bordered rounded-[16px] px-[14px] py-[13px]"
            >
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="font-display text-[15px] font-bold tracking-[-0.02em] text-ink">
                  Fechamento
                </h2>
                <span className="text-[11px] font-medium text-ink-muted">
                  Ritmo do mês
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="dindin-card-frost rounded-[12px] px-2.5 py-2">
                  <p className="text-[11px] font-medium text-ink-muted">
                    Média por dia
                  </p>
                  <p
                    data-testid="closing-daily-average"
                    className="mt-1 font-display text-[14px] font-bold text-ink tabular-nums"
                  >
                    {formatDisplayCurrency(
                      summary.closing.dailyAverageCents,
                      hideValues,
                    )}
                  </p>
                </div>

                <div className="dindin-card-frost rounded-[12px] px-2.5 py-2">
                  <p className="text-[11px] font-medium text-ink-muted">
                    Comprometido
                  </p>
                  <p
                    data-testid="closing-committed-percent"
                    className="mt-1 font-display text-[14px] font-bold text-ink tabular-nums"
                  >
                    {formatDisplayPercent(
                      summary.closing.committedPercent,
                      hideValues,
                    )}
                  </p>
                </div>

                <div className="dindin-card-frost rounded-[12px] px-2.5 py-2">
                  <p className="text-[11px] font-medium text-ink-muted">
                    Sobra prevista
                  </p>
                  <p
                    data-testid="closing-projected-sobra"
                    className={`mt-1 font-display text-[14px] font-bold tabular-nums ${
                      summary.closing.projectedSobraCents < 0
                        ? "text-[var(--dindin-error-text)]"
                        : "text-accent-limao-text"
                    }`}
                  >
                    {formatDisplayCurrency(
                      summary.closing.projectedSobraCents,
                      hideValues,
                    )}
                  </p>
                </div>
              </div>
            </section>

            {/* Faturas do mês (expansível sem dupla contagem) */}
            <section data-testid="invoices-section">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="font-display text-[16px] font-bold tracking-[-0.02em] text-ink">
                  Faturas do mês
                </h2>
                {onOpenCards && (
                  <button
                    type="button"
                    onClick={onOpenCards}
                    className="text-[12px] font-semibold text-accent-limao-text hover:opacity-80"
                  >
                    Gerenciar cartões
                  </button>
                )}
              </div>

              {summary.invoices.length > 0 || emptyCards.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {summary.invoices.map((invoice) => {
                    const isExpanded = Boolean(
                      expandedCardIds[invoice.card.id],
                    );
                    const cardColor = CARD_COLORS[invoice.card.color][theme];
                    const fixedLabel =
                      invoice.fixedCount === 1
                        ? "1 fixo"
                        : `${invoice.fixedCount} fixos`;
                    const itemsLabel =
                      invoice.items.length === 1
                        ? "1 item"
                        : `${invoice.items.length} itens`;

                    return (
                      <div
                        key={invoice.card.id}
                        className="dindin-card-bordered overflow-hidden rounded-[15px]"
                      >
                        <button
                          type="button"
                          onClick={() => toggleInvoice(invoice.card.id)}
                          aria-expanded={isExpanded}
                          className="flex w-full items-center justify-between px-[14px] py-[12px] text-left"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-3 pr-2">
                            <span
                              className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-surface-frost"
                              style={{ color: cardColor }}
                            >
                              <CreditCard
                                className="h-4 w-4"
                                strokeWidth={2}
                              />
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-[14px] font-semibold leading-tight text-ink">
                                Fatura {invoice.card.name}
                              </p>
                              <p className="mt-0.5 text-[11px] font-medium text-ink-muted">
                                {fixedLabel} · {itemsLabel}
                              </p>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            <span className="text-[14px] font-semibold text-ink tabular-nums">
                              {formatDisplayCurrency(
                                invoice.totalCents,
                                hideValues,
                              )}
                            </span>
                            {isExpanded ? (
                              <ChevronUp
                                className="h-4 w-4 text-ink-muted"
                                strokeWidth={2}
                              />
                            ) : (
                              <ChevronDown
                                className="h-4 w-4 text-ink-muted"
                                strokeWidth={2}
                              />
                            )}
                          </div>
                        </button>

                        {isExpanded && (() => {
                          const rawFilter =
                            invoiceCategoryFilterByCard[invoice.card.id] ?? null;
                          const hasFilterMatch =
                            rawFilter !== null &&
                            invoice.items.some(
                              ({ category }) =>
                                category !== null &&
                                category.name.trim().toLowerCase() === rawFilter,
                            );
                          const activeCategoryFilter = hasFilterMatch
                            ? rawFilter
                            : null;
                          const visibleItems = activeCategoryFilter
                            ? invoice.items.filter(
                                ({ category }) =>
                                  category !== null &&
                                  category.name.trim().toLowerCase() ===
                                    activeCategoryFilter,
                              )
                            : invoice.items;

                          return (
                            <div className="border-t border-border bg-ground/60 px-[14px] py-2">
                              <InvoiceCategoryBreakdown
                                breakdown={invoice.categoryBreakdown}
                                totalCents={invoice.totalCents}
                                theme={theme}
                                selectedCategoryKey={activeCategoryFilter}
                                onSelectCategoryKey={(nextKey) =>
                                  setInvoiceCategoryFilterByCard((prev) => ({
                                    ...prev,
                                    [invoice.card.id]: nextKey,
                                  }))
                                }
                              />

                              <ul className="flex flex-col divide-y divide-border">
                                {visibleItems.map(
                                  ({ entry, category, isFixed }) => {
                                    const dotColor = category
                                      ? CATEGORY_FLAVORS[category.flavor][theme]
                                          .color
                                      : "var(--dindin-ink-soft)";
                                    const ownerLabel = showOwnerBadge
                                      ? memberLabels[entry.userId]
                                      : undefined;
                                    return (
                                      <li key={entry.id}>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            openEditEntryModal(entry)
                                          }
                                          className="flex w-full items-center justify-between py-2 text-left transition-opacity hover:opacity-80"
                                        >
                                          <div className="min-w-0 pr-3">
                                            <div className="flex items-center gap-2">
                                              <span
                                                className="h-2 w-2 shrink-0 rounded-full"
                                                style={{
                                                  backgroundColor: dotColor,
                                                }}
                                                aria-hidden="true"
                                              />
                                              <span className="truncate text-[13px] font-semibold text-ink">
                                                {entry.description}
                                              </span>
                                              {entry.installmentNumber != null &&
                                                entry.totalInstallments != null && (
                                                  <span
                                                    data-testid="installment-badge"
                                                    className="shrink-0 rounded-full bg-surface-frost px-2 py-0.5 text-[10px] font-semibold text-ink-muted tabular-nums"
                                                  >
                                                    {entry.installmentNumber}/
                                                    {entry.totalInstallments}
                                                  </span>
                                                )}
                                              {ownerLabel && (
                                                <span className="inline-flex shrink-0 items-center rounded-full bg-surface-frost px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                                                  {ownerLabel}
                                                </span>
                                              )}
                                              {isFixed && (
                                                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-frost px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                                                  <Repeat
                                                    className="h-2.5 w-2.5"
                                                    strokeWidth={2.2}
                                                  />
                                                  Fixo
                                                </span>
                                              )}
                                            </div>
                                            <p className="mt-0.5 pl-4 text-[11px] font-medium text-ink-muted">
                                              {category?.name ?? "Gasto"} ·{" "}
                                              {formatShortBrDate(
                                                entry.occurredOn,
                                              )}
                                            </p>
                                          </div>
                                          <span className="shrink-0 text-[13px] font-semibold text-ink tabular-nums">
                                            {formatDisplayCurrency(
                                              entry.amountCents,
                                              hideValues,
                                            )}
                                          </span>
                                        </button>
                                      </li>
                                    );
                                  },
                                )}
                              </ul>

                              {onAddToInvoice && (
                                <div className="mt-2 border-t border-border pt-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onAddToInvoice(invoice.card.id)
                                    }
                                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-accent-limao-soft px-3 py-2 text-[12px] font-semibold text-accent-limao-text transition-opacity hover:opacity-85"
                                  >
                                    <Plus
                                      className="h-3.5 w-3.5"
                                      strokeWidth={2.4}
                                    />
                                    <span>Adicionar na fatura</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}

                  {emptyCards.map((card) => {
                    const cardColor = CARD_COLORS[card.color][theme];
                    return (
                      <div
                        key={card.id}
                        className="dindin-card-bordered flex items-center justify-between gap-2 rounded-[15px] px-[14px] py-[11px]"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <span
                            className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-surface-frost"
                            style={{ color: cardColor }}
                          >
                            <CreditCard className="h-4 w-4" strokeWidth={2} />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-[14px] font-semibold leading-tight text-ink">
                              Fatura {card.name}
                            </p>
                            <p className="mt-0.5 text-[11px] font-medium text-ink-muted">
                              Sem gastos em {competenciaLabel}
                            </p>
                          </div>
                        </div>

                        {onAddToInvoice ? (
                          <button
                            type="button"
                            onClick={() => onAddToInvoice(card.id)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent-limao-soft px-3 py-1.5 text-[11px] font-semibold text-accent-limao-text transition-opacity hover:opacity-85"
                          >
                            <Plus className="h-3 w-3" strokeWidth={2.4} />
                            <span>Adicionar na fatura</span>
                          </button>
                        ) : (
                          <span className="text-[13px] font-semibold text-ink-muted tabular-nums">
                            {formatDisplayCurrency(0, hideValues)}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="dindin-card-bordered rounded-[15px] px-4 py-4 text-center">
                  <p className="text-[13px] font-medium text-ink-muted">
                    Nenhum cartão cadastrado em {competenciaLabel}.
                  </p>
                  {onOpenCards && (
                    <button
                      type="button"
                      onClick={onOpenCards}
                      className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-accent-limao-soft px-3.5 py-1.5 text-[12px] font-semibold text-accent-limao-text transition-opacity hover:opacity-85"
                    >
                      <CreditCard className="h-3.5 w-3.5" strokeWidth={2.2} />
                      <span>Cadastrar cartão</span>
                    </button>
                  )}
                </div>
              )}
            </section>

            {/* Reservas & Cofrinhos (Pluggy /investments + manuais) */}
            {(reservesSummary !== null || onCreateReserve) && (
              <ReservesSection
                reservesSummary={reservesSummary}
                theme={theme}
                ownerScope={ownerScope}
                onCreateReserve={onCreateReserve}
                onUpdateReserve={onUpdateReserve}
                onDeleteReserve={onDeleteReserve}
              />
            )}

            {/* Últimos lançamentos */}
            <section>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="font-display text-[16px] font-bold tracking-[-0.02em] text-ink">
                  Últimos lançamentos
                </h2>
                {hasMoreEntries && (
                  <button
                    type="button"
                    onClick={() => setShowAllEntries((prev) => !prev)}
                    className="text-[12px] font-semibold text-accent-limao-text hover:opacity-80"
                  >
                    {showAllEntries ? "Ver menos" : "Ver todos"}
                  </button>
                )}
              </div>

              {visibleEntries.length > 0 ? (
                <ul
                  data-testid="recent-entries-list"
                  className="flex flex-col gap-2"
                >
                  {visibleEntries.map((entry) => {
                    const category = entry.categoryId
                      ? categoryById.get(entry.categoryId)
                      : undefined;
                    const card = entry.cardId
                      ? cardById.get(entry.cardId)
                      : undefined;
                    const palette = category
                      ? CATEGORY_FLAVORS[category.flavor][theme]
                      : null;
                    const ownerLabel = showOwnerBadge
                      ? memberLabels[entry.userId]
                      : undefined;

                    return (
                      <li key={entry.id}>
                        <button
                          type="button"
                          onClick={() => openEditEntryModal(entry)}
                          className="dindin-card-bordered flex w-full items-center justify-between rounded-[15px] px-[14px] py-[10px] text-left transition-colors hover:border-border-strong active:scale-[0.99]"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            {entry.kind === "income" ? (
                              <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-accent-limao-soft text-accent-limao-text">
                                <ArrowDownLeft
                                  className="h-4 w-4"
                                  strokeWidth={2.2}
                                />
                              </span>
                            ) : (
                              <span
                                className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px]"
                                style={{
                                  backgroundColor:
                                    palette?.softBg ?? "var(--dindin-surface-frost)",
                                }}
                              >
                                <CategoryIcon
                                  icon={category?.icon ?? "tag"}
                                  color={
                                    palette?.iconColor ?? "var(--dindin-ink-muted)"
                                  }
                                  className="h-4 w-4"
                                />
                              </span>
                            )}

                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="truncate text-[14px] font-semibold leading-tight text-ink">
                                  {entry.description}
                                </p>
                                {ownerLabel && (
                                  <span className="inline-flex shrink-0 items-center rounded-full bg-surface-frost px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                                    {ownerLabel}
                                  </span>
                                )}
                                {entry.recurrenceId !== null && (
                                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-frost px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                                    <Repeat
                                      className="h-2.5 w-2.5"
                                      strokeWidth={2.2}
                                    />
                                    Fixo
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 truncate text-[11px] font-medium text-ink-muted">
                                {[
                                  entry.kind === "income"
                                    ? "Renda"
                                    : `${category?.name ?? "Gasto"}${card ? ` · ${card.name}` : ""}`,
                                  formatEntryOriginTag(entry, accountOrigins, {
                                    showManual: hasMixedOrigins,
                                    skipIfEquals: card?.name,
                                  }),
                                  formatShortBrDate(entry.occurredOn),
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            </div>
                          </div>

                          <span
                            className={`ml-3 shrink-0 text-[14px] font-semibold tabular-nums ${
                              entry.kind === "income"
                                ? "text-accent-limao-text"
                                : "text-ink"
                            }`}
                          >
                            {hideValues
                              ? MASKED_CURRENCY
                              : `${entry.kind === "income" ? "+ " : ""}${formatCurrencyBRL(entry.amountCents)}`}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="dindin-card-bordered rounded-[15px] px-4 py-5 text-center">
                  <p className="text-[13px] font-medium text-ink-muted">
                    Nenhum lançamento em {competenciaLabel}.
                  </p>
                </div>
              )}
            </section>

            {/* Seção expansível Ignorados / Transferências */}
            {ignoredEntries.length > 0 && (
              <section aria-label="Ignorados e transferências">
                <div className="dindin-card-bordered overflow-hidden rounded-[15px]">
                  <button
                    type="button"
                    aria-expanded={showIgnoredEntries}
                    onClick={() => setShowIgnoredEntries((prev) => !prev)}
                    className="flex w-full items-center justify-between px-[14px] py-[12px] text-left transition-colors hover:bg-surface-frost/50"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-surface-frost text-ink-muted">
                        <EyeOff className="h-4 w-4" strokeWidth={2} />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-semibold leading-tight text-ink">
                          Ignorados / Transferências ({ignoredEntries.length})
                        </p>
                        <p className="mt-0.5 text-[11px] font-medium text-ink-muted">
                          Fora dos totais para evitar dupla contagem
                        </p>
                      </div>
                    </div>
                    {showIgnoredEntries ? (
                      <ChevronUp
                        className="h-4 w-4 shrink-0 text-ink-muted"
                        strokeWidth={2}
                      />
                    ) : (
                      <ChevronDown
                        className="h-4 w-4 shrink-0 text-ink-muted"
                        strokeWidth={2}
                      />
                    )}
                  </button>

                  {showIgnoredEntries && (
                    <ul
                      data-testid="ignored-entries-list"
                      className="flex flex-col divide-y divide-border border-t border-border bg-ground/60 px-[14px] py-1"
                    >
                      {ignoredEntries.map((entry) => {
                        const isBusy = Boolean(includingEntryIds[entry.id]);
                        const ownerLabel = showOwnerBadge
                          ? memberLabels[entry.userId]
                          : undefined;
                        return (
                          <li
                            key={entry.id}
                            className="flex items-center justify-between gap-2 py-2.5"
                          >
                            <button
                              type="button"
                              onClick={() => openEditEntryModal(entry)}
                              className="min-w-0 flex-1 text-left transition-opacity hover:opacity-80"
                            >
                              <div className="flex items-center gap-1.5">
                                <p className="truncate text-[13px] font-semibold text-ink">
                                  {entry.description}
                                </p>
                                {ownerLabel && (
                                  <span className="inline-flex shrink-0 items-center rounded-full bg-surface-frost px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                                    {ownerLabel}
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 text-[11px] font-medium text-ink-muted">
                                <span>
                                  {getIgnoreReasonLabel(entry.ignoreReason)}
                                </span>{" "}
                                · {formatShortBrDate(entry.occurredOn)} ·{" "}
                                <span className="tabular-nums">
                                  {formatDisplayCurrency(
                                    entry.amountCents,
                                    hideValues,
                                  )}
                                </span>
                              </p>
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleIncludeIgnoredEntry(entry.id)
                              }
                              className="shrink-0 rounded-full bg-accent-limao-soft px-3 py-1.5 text-[11px] font-semibold text-accent-limao-text transition-opacity hover:opacity-85 disabled:opacity-50"
                            >
                              {isBusy ? "Incluindo..." : "Incluir"}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </section>
            )}

            {/* Barra Gerenciar categorias */}
            <button
              type="button"
              onClick={onOpenCategories}
              className="dindin-card-bordered flex items-center justify-between rounded-[15px] px-[14px] py-[12px] text-left transition-colors hover:border-border-strong active:scale-[0.99]"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-surface-frost text-ink-muted">
                  <Tags className="h-4 w-4" strokeWidth={2} />
                </span>
                <div>
                  <p className="text-[14px] font-semibold leading-tight text-ink">
                    Gerenciar categorias
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium text-ink-muted">
                    {summary.categories.length} categorias ativas
                  </p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-ink-muted" strokeWidth={2} />
            </button>

            {/* Barra Open Finance (Meu Pluggy) (visível no modo autenticado) */}
            {!isDemo && onOpenOpenFinance && (
              <button
                type="button"
                onClick={onOpenOpenFinance}
                className="dindin-card-bordered flex items-center justify-between rounded-[15px] px-[14px] py-[12px] text-left transition-colors hover:border-border-strong active:scale-[0.99]"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-accent-limao-soft text-accent-limao-text">
                    <Landmark className="h-4 w-4" strokeWidth={2} />
                  </span>
                  <div>
                    <p className="text-[14px] font-semibold leading-tight text-ink">
                      Open Finance (Meu Pluggy)
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-ink-muted">
                      {pluggyConnectionsCount === 1
                        ? "1 conexão ativa"
                        : pluggyConnectionsCount > 1
                          ? `${pluggyConnectionsCount} conexões ativas`
                          : "Conectar bancos e cartões"}
                    </p>
                  </div>
                </div>
                <ChevronRight
                  className="h-4 w-4 text-ink-muted"
                  strokeWidth={2}
                />
              </button>
            )}
          </>
        ) : null}
      </div>

      <FloatingDock
        activeTab="income"
        onSelectTab={handleSelectTab}
        onQuickAdd={() => onOpenQuickAdd?.()}
        homeLabel={isDemo ? "Início" : "Hoje"}
        homeBadgeCount={isDemo ? 0 : toReviewCount}
      />

      {/* Modal: Adicionar fonte de renda ou Editar lançamento (contido no AppShell) */}
      {modal.kind !== "closed" && (
        <div
          className="dindin-sheet-overlay absolute inset-0 z-30 flex flex-col justify-end bg-ink/40"
          onClick={closeModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="income-modal-title"
            className="dindin-safe-bottom-sheet max-h-[90%] w-full overflow-y-auto rounded-t-[30px] border-t border-border bg-surface px-6 pt-5 text-ink"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2
                id="income-modal-title"
                className="font-display text-[19px] font-bold tracking-[-0.02em] text-ink"
              >
                {modal.kind === "create-income"
                  ? "Adicionar fonte de renda"
                  : "Editar lançamento"}
              </h2>
              <button
                type="button"
                aria-label="Fechar modal"
                onClick={closeModal}
                className="dindin-card-frost inline-flex h-8 w-8 items-center justify-center rounded-full text-ink-muted hover:text-ink"
              >
                <X className="h-4 w-4" strokeWidth={2.2} />
              </button>
            </div>

            <form
              onSubmit={(event) => void handleSubmitModal(event)}
              className="mt-4 flex flex-col gap-3.5"
            >
              {modal.kind === "edit-entry" && (
                <EntryOriginBanner
                  entry={modal.entry}
                  accountOrigins={accountOrigins}
                  cardName={
                    modal.entry.cardId
                      ? cardById.get(modal.entry.cardId)?.name
                      : undefined
                  }
                  ownerLabel={
                    showOwnerBadge
                      ? memberLabels[modal.entry.userId]
                      : undefined
                  }
                />
              )}

              <div>
                <label
                  htmlFor="income-modal-amount"
                  className="mb-1.5 block text-[12px] font-semibold text-ink-muted"
                >
                  Valor (R$)
                </label>
                <div className="dindin-auth-input flex h-[48px] items-center rounded-[14px] px-3.5">
                  <input
                    id="income-modal-amount"
                    type="text"
                    inputMode="decimal"
                    placeholder="Ex.: 4.600,00"
                    value={formAmount}
                    onChange={(event) => {
                      setFormError(null);
                      setFormAmount(event.target.value);
                    }}
                    className="w-full bg-transparent font-display text-[17px] font-bold text-ink outline-none placeholder:font-sans placeholder:text-[14px] placeholder:font-normal placeholder:text-ink-muted"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="income-modal-description"
                  className="mb-1.5 block text-[12px] font-semibold text-ink-muted"
                >
                  Descrição
                </label>
                <div className="dindin-auth-input flex h-[48px] items-center rounded-[14px] px-3.5">
                  <input
                    id="income-modal-description"
                    type="text"
                    maxLength={120}
                    placeholder={
                      modal.kind === "create-income"
                        ? "Ex.: Salário, Extra"
                        : "Descrição do lançamento"
                    }
                    value={formDescription}
                    onChange={(event) => {
                      setFormError(null);
                      setFormDescription(event.target.value);
                      setFormRestoreOriginal(false);
                    }}
                    className="w-full bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-muted"
                  />
                </div>
                {modal.kind === "edit-entry" &&
                  modal.entry.originalDescription &&
                  modal.entry.originalDescription.trim() !==
                    formDescription.trim() && (
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                      <span className="min-w-0 truncate">
                        Extrato: {modal.entry.originalDescription}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setFormDescription(
                            modal.entry.originalDescription ?? "",
                          );
                          setFormRestoreOriginal(true);
                          setFormError(null);
                        }}
                        className="shrink-0 font-semibold text-accent-limao-text hover:underline"
                      >
                        Restaurar
                      </button>
                    </div>
                  )}
              </div>

              {modal.kind === "edit-entry" &&
                modal.entry.kind === "expense" && (
                  <>
                    <div>
                      <label
                        htmlFor="income-modal-category"
                        className="mb-1.5 block text-[12px] font-semibold text-ink-muted"
                      >
                        Categoria
                      </label>
                      <div className="dindin-auth-input flex h-[48px] items-center rounded-[14px] px-3.5">
                        <select
                          id="income-modal-category"
                          value={formCategoryId}
                          onChange={(event) => {
                            setFormError(null);
                            setFormCategoryId(event.target.value);
                          }}
                          className="w-full bg-transparent text-[14px] font-medium text-ink outline-none"
                        >
                          {(lookupCategories.some(
                            (c) => c.userId === modal.entry.userId,
                          )
                            ? lookupCategories.filter(
                                (c) => c.userId === modal.entry.userId,
                              )
                            : (summary?.categories ?? [])
                          ).map((cat) => (
                            <option
                              key={cat.id}
                              value={cat.id}
                              className="bg-surface text-ink"
                            >
                              {cat.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="income-modal-card"
                        className="mb-1.5 block text-[12px] font-semibold text-ink-muted"
                      >
                        Cartão
                      </label>
                      <div className="dindin-auth-input flex h-[48px] items-center rounded-[14px] px-3.5">
                        <select
                          id="income-modal-card"
                          value={formCardId}
                          onChange={(event) => {
                            setFormError(null);
                            setFormCardId(event.target.value);
                          }}
                          className="w-full bg-transparent text-[14px] font-medium text-ink outline-none"
                        >
                          <option value="" className="bg-surface text-ink">
                            Sem cartão
                          </option>
                          {Array.from(
                            new Map(
                              [...(summary?.cards ?? []), ...activeCards]
                                .filter(
                                  (card) => card.userId === modal.entry.userId,
                                )
                                .map((card) => [card.id, card]),
                            ).values(),
                          ).map((card) => (
                            <option
                              key={card.id}
                              value={card.id}
                              className="bg-surface text-ink"
                            >
                              {card.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </>
                )}

              {modal.kind === "edit-entry" &&
                !isDemo &&
                modal.entry.externalSource != null &&
                (() => {
                  const trimmedDesc = formDescription.trim();
                  const baselineDesc = (
                    modal.entry.originalDescription ?? modal.entry.description
                  ).trim();
                  const isCustomAlias =
                    trimmedDesc.length > 0 && trimmedDesc !== baselineDesc;
                  const categoryChanged =
                    modal.entry.kind === "expense" &&
                    formCategoryId.length > 0 &&
                    formCategoryId !== (modal.entry.categoryId ?? "");
                  const label =
                    modal.entry.kind === "income"
                      ? "Lembrar este nome para próximos lançamentos iguais"
                      : isCustomAlias && categoryChanged
                        ? "Lembrar nome e categoria para lançamentos iguais"
                        : isCustomAlias
                          ? "Lembrar este nome para próximos lançamentos iguais"
                          : "Lembrar esta categoria para este estabelecimento";

                  return (
                    <label className="dindin-card-frost flex cursor-pointer items-center gap-2.5 rounded-[14px] px-3.5 py-2.5 text-[13px] font-medium text-ink">
                      <input
                        type="checkbox"
                        checked={formApplyRule}
                        onChange={(event) =>
                          setFormApplyRule(event.target.checked)
                        }
                        className="h-4 w-4 shrink-0 rounded accent-[var(--dindin-accent-limao)]"
                      />
                      <span>{label}</span>
                    </label>
                  );
                })()}

              <div>
                <label
                  htmlFor="income-modal-date"
                  className="mb-1.5 block text-[12px] font-semibold text-ink-muted"
                >
                  Data
                </label>
                <div className="dindin-auth-input flex h-[48px] items-center rounded-[14px] px-3.5">
                  <input
                    id="income-modal-date"
                    type="date"
                    value={formOccurredOn}
                    onChange={(event) => {
                      const nextDate = event.target.value;
                      setFormError(null);
                      if (
                        modal.kind === "edit-entry" &&
                        modal.entry.kind === "income" &&
                        modal.entry.recurrenceId === null &&
                        formCompetencia === formOccurredOn.slice(0, 7) &&
                        /^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(nextDate)
                      ) {
                        setFormCompetencia(nextDate.slice(0, 7) as Competencia);
                      }
                      setFormOccurredOn(nextDate);
                    }}
                    className="w-full bg-transparent text-[14px] font-medium text-ink outline-none"
                  />
                </div>
              </div>

              {modal.kind === "edit-entry" &&
                modal.entry.kind === "income" &&
                modal.entry.recurrenceId === null && (
                  <EntryCompetenciaField
                    value={formCompetencia}
                    originalCompetencia={modal.entry.competencia}
                    occurredOn={formOccurredOn || modal.entry.occurredOn}
                    referenceDate={referenceDate}
                    onChange={(next) => {
                      setFormError(null);
                      setFormCompetencia(next);
                    }}
                  />
                )}

              {modal.kind === "create-income" && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={formIsFixed}
                  onClick={() => setFormIsFixed((prev) => !prev)}
                  className={`flex h-[46px] w-full items-center justify-between rounded-[14px] px-3.5 text-left transition-colors ${
                    formIsFixed
                      ? "bg-accent-limao-soft text-accent-limao-text"
                      : "dindin-card-frost text-ink"
                  }`}
                >
                  <span className="inline-flex items-center gap-2 text-[13px] font-semibold">
                    <Repeat
                      className={`h-4 w-4 shrink-0 ${
                        formIsFixed
                          ? "text-accent-limao-text"
                          : "text-ink-muted"
                      }`}
                      strokeWidth={2.1}
                    />
                    <span>Fixo (repete todo mês)</span>
                  </span>

                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                      formIsFixed ? "bg-accent-limao" : "bg-border-strong"
                    }`}
                  >
                    <span
                      className={`h-4 w-4 rounded-full bg-surface transition-transform ${
                        formIsFixed ? "translate-x-4" : "translate-x-0"
                      }`}
                    />
                  </span>
                </button>
              )}

              {modal.kind === "edit-entry" && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={formIsIgnored}
                  onClick={() => setFormIsIgnored((prev) => !prev)}
                  className={`flex w-full items-center justify-between rounded-[14px] px-3.5 py-2.5 text-left transition-colors ${
                    formIsIgnored
                      ? "bg-accent-limao-soft text-accent-limao-text"
                      : "dindin-card-frost text-ink"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5 pr-2">
                    <EyeOff
                      className={`h-4 w-4 shrink-0 ${
                        formIsIgnored
                          ? "text-accent-limao-text"
                          : "text-ink-muted"
                      }`}
                      strokeWidth={2.1}
                    />
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold leading-tight text-ink">
                        Ignorar nos totais
                      </span>
                      <span className="mt-0.5 block text-[11px] font-medium text-ink-muted">
                        Transferência própria ou estorno
                      </span>
                    </span>
                  </span>

                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                      formIsIgnored ? "bg-accent-limao" : "bg-border-strong"
                    }`}
                  >
                    <span
                      className={`h-4 w-4 rounded-full bg-surface transition-transform ${
                        formIsIgnored ? "translate-x-4" : "translate-x-0"
                      }`}
                    />
                  </span>
                </button>
              )}

              {modal.kind === "edit-entry" &&
                modal.entry.recurrenceId !== null && (
                  <div className="dindin-card-frost rounded-[14px] p-3">
                    <p className="mb-2 text-[12px] font-semibold text-ink">
                      Aplicar alteração ou exclusão
                    </p>
                    <div
                      role="radiogroup"
                      aria-label="Escopo da recorrência"
                      className="grid grid-cols-2 gap-2"
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={formScope === "single_month"}
                        onClick={() => setFormScope("single_month")}
                        className={`rounded-[12px] px-3 py-2 text-[12px] font-semibold transition-colors ${
                          formScope === "single_month"
                            ? "bg-accent-limao-soft text-accent-limao-text"
                            : "bg-surface text-ink-muted hover:text-ink"
                        }`}
                      >
                        Só neste mês
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={formScope === "this_and_future"}
                        onClick={() => setFormScope("this_and_future")}
                        className={`rounded-[12px] px-3 py-2 text-[12px] font-semibold transition-colors ${
                          formScope === "this_and_future"
                            ? "bg-accent-limao-soft text-accent-limao-text"
                            : "bg-surface text-ink-muted hover:text-ink"
                        }`}
                      >
                        Deste mês em diante
                      </button>
                    </div>
                    <p className="mt-2 text-[11px] leading-[1.35] text-ink-muted">
                      Meses passados nunca são alterados — a mudança vale apenas
                      para este mês ou a partir dele.
                    </p>
                  </div>
                )}

              {formError && (
                <div
                  role="alert"
                  className="dindin-error-banner rounded-[12px] px-3.5 py-2.5 text-[12px] font-semibold"
                >
                  {formError}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmittingModal}
                className="dindin-cta-primary mt-1 flex h-[50px] w-full items-center justify-center rounded-full text-[14px] font-semibold transition-opacity hover:opacity-95 disabled:opacity-60"
              >
                {isSubmittingModal ? "Salvando..." : "Salvar"}
              </button>

              {modal.kind === "edit-entry" && (
                <button
                  type="button"
                  disabled={isSubmittingModal}
                  onClick={() => void handleDeleteFromModal()}
                  className="dindin-badge-goiaba inline-flex h-[44px] w-full items-center justify-center gap-2 rounded-full text-[13px] font-semibold transition-opacity hover:opacity-90 disabled:opacity-60"
                >
                  <Trash2 className="h-4 w-4" strokeWidth={2} />
                  <span>Excluir lançamento</span>
                </button>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
