import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CreditCard,
  Eye,
  Pencil,
  RefreshCw,
  Repeat,
  RotateCcw,
  Split,
  Tag,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  CARD_COLORS,
  CATEGORY_FLAVORS,
  formatCompetenciaShort,
  formatDayMonth,
  type Category,
  type Competencia,
  type Entry,
  type MascotFlavorId,
  type MonthOwnerScope,
  type MonthSummaryResponse,
  type ThemeMode,
  type UpdateEntryRequest,
} from "../../shared/index.ts";
import { CategoryIcon } from "../components/CategoryIcon.tsx";
import { CurrencyDisplay } from "../components/CurrencyDisplay.tsx";
import { DindinBot } from "../components/DindinBot.tsx";
import { EntryCompetenciaField } from "../components/EntryCompetenciaField.tsx";
import {
  EntryOriginBanner,
  formatEntryOriginTag,
} from "../components/EntryOriginBanner.tsx";
import {
  EntrySplitsEditor,
  buildInitialEditableSplits,
  validateEditableSplits,
  type EditableEntrySplit,
} from "../components/EntrySplitsEditor.tsx";
import { FloatingDock, type DockTab } from "../components/FloatingDock.tsx";
import { InvoiceCategoryBreakdown } from "../components/InvoiceCategoryBreakdown.tsx";
import { OwnerScopeSelector } from "../components/OwnerScopeSelector.tsx";
import {
  PrivacyToggleButton,
  formatDisplayCurrency,
  formatDisplayPercent,
  usePrivacyMode,
} from "../components/PrivacyContext.tsx";
import { TuboDeSobra } from "../components/TuboDeSobra.tsx";
import { UpcomingInstallmentsSection } from "../components/UpcomingInstallmentsSection.tsx";

export interface PanelScreenProps {
  /** Total de Lançamentos a revisar, para o contador da aba Hoje (#29). */
  toReviewCount?: number;
  summary: MonthSummaryResponse | null;
  competencia: Competencia;
  theme: ThemeMode;
  mascotFlavor: MascotFlavorId;
  referenceDate?: Date;
  isDemo?: boolean;
  isLoading?: boolean;
  errorMessage?: string | null;
  ownerScope?: MonthOwnerScope;
  partnerLabel?: string | null;
  hasPluggyConnections?: boolean;
  isSyncingPluggy?: boolean;
  onSyncPluggy?: () => void;
  onChangeOwnerScope?: (scope: MonthOwnerScope) => void;
  onRetry?: () => void;
  onPreviousCompetencia: () => void;
  onNextCompetencia: () => void;
  onOpenPreferences?: () => void;
  onOpenIncome?: () => void;
  onCopyPreviousIncome?: () => Promise<void> | void;
  onOpenQuickAdd?: () => void;
  onOpenCategories?: () => void;
  onUpdateEntry?: (
    entryId: string,
    patch: UpdateEntryRequest,
  ) => Promise<void> | void;
  onSelectTab?: (tab: DockTab) => void;
  onCreateAccount?: () => void;
  demoAuthLabel?: string;
  onResetDemo?: () => void;
  onBackHome?: () => void;
}

function normalizeCategoryKey(name: string): string {
  return name.trim().toLowerCase();
}

function getStatusBadge(
  summary: MonthSummaryResponse,
  hideValues: boolean,
): {
  label: string;
  className: string;
} {
  if (summary.status === "exceeded") {
    return {
      label: `Excedido em ${formatDisplayPercent(summary.exceededPercent, hideValues)}`,
      className: "dindin-badge-goiaba",
    };
  }
  if (summary.status === "no_income") {
    return {
      label: "Informe sua renda",
      className: "bg-surface-frost text-ink-muted",
    };
  }
  return {
    label: `${formatDisplayPercent(summary.freePercent, hideValues)} livre`,
    className: "bg-accent-limao-soft text-accent-limao-text",
  };
}

/**
 * 02 · Painel do Mês (Gelado Fosco & Companion Noturno) — UC-06 / UC-09 / DESIGN.md.
 */
export function PanelScreen({
  toReviewCount,
  summary,
  competencia,
  theme,
  mascotFlavor,
  referenceDate,
  isDemo = false,
  isLoading = false,
  errorMessage = null,
  ownerScope = "all",
  partnerLabel = null,
  hasPluggyConnections = false,
  isSyncingPluggy = false,
  onSyncPluggy,
  onChangeOwnerScope,
  onRetry,
  onPreviousCompetencia,
  onNextCompetencia,
  onOpenPreferences,
  onOpenIncome,
  onCopyPreviousIncome,
  onOpenQuickAdd,
  onOpenCategories,
  onUpdateEntry,
  onSelectTab,
  onCreateAccount,
  demoAuthLabel = "Criar conta",
  onResetDemo,
  onBackHome,
}: PanelScreenProps) {
  const { hideValues } = usePrivacyMode();
  const [expandedCategoryKeys, setExpandedCategoryKeys] = useState<
    Record<string, boolean>
  >({});
  const [expandedCardIds, setExpandedCardIds] = useState<
    Record<string, boolean>
  >({});
  const [invoiceCategoryFilterByCard, setInvoiceCategoryFilterByCard] =
    useState<Record<string, string | null>>({});
  const [categorizingEntry, setCategorizingEntry] = useState<Entry | null>(
    null,
  );
  const [entryDescription, setEntryDescription] = useState<string>("");
  const [restoreOriginal, setRestoreOriginal] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("");
  const [isSplitMode, setIsSplitMode] = useState(false);
  const [editableSplits, setEditableSplits] = useState<EditableEntrySplit[]>(
    [],
  );
  const [selectedCompetencia, setSelectedCompetencia] =
    useState<Competencia>(competencia);
  const [rememberRule, setRememberRule] = useState(false);
  const [ignoreInTotals, setIgnoreInTotals] = useState(false);
  const [categorizeError, setCategorizeError] = useState<string | null>(null);
  const [isSavingCategory, setIsSavingCategory] = useState(false);
  const [isCopyingPrevious, setIsCopyingPrevious] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  useEffect(() => {
    setCopyError(null);
    setCategorizingEntry(null);
    setInvoiceCategoryFilterByCard({});
  }, [competencia]);

  const allCategories = useMemo<readonly Category[]>(
    () => summary?.categoryCatalog ?? summary?.categories ?? [],
    [summary],
  );

  const categoryById = useMemo(() => {
    const map = new Map<string, Category>();
    for (const cat of allCategories) {
      map.set(cat.id, cat);
    }
    return map;
  }, [allCategories]);

  const categoryKeyById = useMemo(() => {
    const map = new Map<string, string>();
    for (const cat of allCategories) {
      map.set(cat.id, normalizeCategoryKey(cat.name));
    }
    return map;
  }, [allCategories]);

  const cardNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const card of summary?.cards ?? []) {
      map.set(card.id, card.name);
    }
    return map;
  }, [summary]);

  const expensesByCategoryKey = useMemo(() => {
    const grouped = new Map<
      string,
      Array<{ entry: Entry; partAmountCents: number; isSplit: boolean }>
    >();
    if (!summary) {
      return grouped;
    }
    const invoicePaymentIds = new Set(
      (summary.invoicePayments?.entries ?? []).map((entry) => entry.id),
    );
    for (const entry of summary.entries) {
      if (
        entry.kind !== "expense" ||
        entry.isIgnored === true ||
        entry.cardId !== null ||
        invoicePaymentIds.has(entry.id)
      ) {
        continue;
      }
      if (entry.splits && entry.splits.length >= 2) {
        for (const split of entry.splits) {
          const key = categoryKeyById.get(split.categoryId);
          if (!key) continue;
          const list = grouped.get(key) ?? [];
          list.push({ entry, partAmountCents: split.amountCents, isSplit: true });
          grouped.set(key, list);
        }
        continue;
      }
      if (!entry.categoryId) {
        continue;
      }
      const key = categoryKeyById.get(entry.categoryId);
      if (!key) continue;
      const list = grouped.get(key) ?? [];
      list.push({ entry, partAmountCents: entry.amountCents, isSplit: false });
      grouped.set(key, list);
    }
    for (const list of grouped.values()) {
      list.sort(
        (a, b) =>
          b.entry.occurredOn.localeCompare(a.entry.occurredOn) ||
          b.entry.createdAt.localeCompare(a.entry.createdAt),
      );
    }
    return grouped;
  }, [summary, categoryKeyById]);

  const ownerCategoriesForSheet = useMemo(() => {
    if (!categorizingEntry) {
      return [];
    }
    const owned = allCategories.filter(
      (cat) => cat.userId === categorizingEntry.userId,
    );
    return owned.length > 0 ? owned : (summary?.categories ?? []);
  }, [allCategories, categorizingEntry, summary]);

  const toggleCategory = (categoryKey: string) => {
    setExpandedCategoryKeys((prev) => ({
      ...prev,
      [categoryKey]: !prev[categoryKey],
    }));
  };

  const openCategorizeSheet = (entry: Entry, fromOutros: boolean) => {
    if (!onUpdateEntry) {
      return;
    }
    const hasSplits = Boolean(entry.splits && entry.splits.length >= 2);
    const owned = allCategories.filter((cat) => cat.userId === entry.userId);
    const sheetCats = owned.length > 0 ? owned : (summary?.categories ?? []);

    setCategorizingEntry(entry);
    setEntryDescription(entry.description);
    setRestoreOriginal(false);
    setSelectedCategoryId(entry.categoryId ?? "");
    setIsSplitMode(hasSplits);
    setEditableSplits(
      hasSplits
        ? buildInitialEditableSplits({
            totalCents: entry.amountCents,
            existingSplits: entry.splits,
            primaryCategoryId: entry.categoryId,
            categories: sheetCats,
          })
        : [],
    );
    setSelectedCompetencia(entry.competencia);
    setRememberRule(
      !isDemo && !hasSplits && fromOutros && entry.externalSource != null,
    );
    setIgnoreInTotals(Boolean(entry.isIgnored));
    setCategorizeError(null);
  };

  const handleStartSplitMode = () => {
    if (!categorizingEntry || ownerCategoriesForSheet.length < 2) {
      return;
    }
    setEditableSplits(
      buildInitialEditableSplits({
        totalCents: categorizingEntry.amountCents,
        primaryCategoryId: selectedCategoryId || categorizingEntry.categoryId,
        categories: ownerCategoriesForSheet,
      }),
    );
    setIsSplitMode(true);
    setRememberRule(false);
    setCategorizeError(null);
  };

  const handleUndoSplitMode = () => {
    const fallbackCategoryId =
      selectedCategoryId ||
      categorizingEntry?.categoryId ||
      editableSplits[0]?.categoryId ||
      ownerCategoriesForSheet[0]?.id ||
      "";
    setSelectedCategoryId(fallbackCategoryId);
    setIsSplitMode(false);
    setCategorizeError(null);
  };

  const closeCategorizeSheet = () => {
    if (isSavingCategory) {
      return;
    }
    setCategorizingEntry(null);
    setIsSplitMode(false);
    setEditableSplits([]);
    setCategorizeError(null);
  };

  const handleSaveCategorization = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!categorizingEntry || !onUpdateEntry || isSavingCategory) {
      return;
    }
    const trimmedDescription = entryDescription.trim();
    const baselineDescription = (
      categorizingEntry.originalDescription ?? categorizingEntry.description
    ).trim();
    const shouldRestore =
      restoreOriginal &&
      Boolean(categorizingEntry.originalDescription) &&
      trimmedDescription === categorizingEntry.originalDescription?.trim() &&
      categorizingEntry.description.trim() !==
        categorizingEntry.originalDescription?.trim();
    const descriptionChanged =
      !shouldRestore &&
      trimmedDescription.length > 0 &&
      trimmedDescription !== categorizingEntry.description.trim();
    const isCustomAlias =
      !shouldRestore &&
      trimmedDescription.length > 0 &&
      trimmedDescription !== baselineDescription;

    const hadInitialSplits = Boolean(
      categorizingEntry.splits && categorizingEntry.splits.length >= 2,
    );
    let splitsToSave: ReturnType<typeof validateEditableSplits> | null = null;
    let splitsChanged = false;
    const undoSplits = hadInitialSplits && !isSplitMode;

    if (isSplitMode) {
      splitsToSave = validateEditableSplits(
        editableSplits,
        categorizingEntry.amountCents,
      );
      if (!splitsToSave.ok) {
        setCategorizeError(splitsToSave.message);
        return;
      }
      const prevSplits = categorizingEntry.splits ?? [];
      splitsChanged =
        !hadInitialSplits ||
        prevSplits.length !== splitsToSave.splits.length ||
        splitsToSave.splits.some(
          (part, idx) =>
            prevSplits[idx]?.categoryId !== part.categoryId ||
            prevSplits[idx]?.amountCents !== part.amountCents,
        );
    }

    const categoryChanged =
      !isSplitMode &&
      selectedCategoryId.length > 0 &&
      selectedCategoryId !== (categorizingEntry.categoryId ?? "");
    const competenciaChanged =
      categorizingEntry.recurrenceId === null &&
      selectedCompetencia !== categorizingEntry.competencia;
    const ignoreChanged = ignoreInTotals !== Boolean(categorizingEntry.isIgnored);

    if (
      !categoryChanged &&
      !splitsChanged &&
      !undoSplits &&
      !competenciaChanged &&
      !ignoreChanged &&
      !descriptionChanged &&
      !shouldRestore
    ) {
      setCategorizingEntry(null);
      return;
    }

    setIsSavingCategory(true);
    setCategorizeError(null);
    try {
      const patch: UpdateEntryRequest = {
        ...(shouldRestore
          ? { restoreOriginalDescription: true }
          : descriptionChanged
            ? { description: trimmedDescription }
            : {}),
        ...(isSplitMode && splitsChanged && splitsToSave?.ok
          ? { splits: splitsToSave.splits }
          : {}),
        ...(undoSplits
          ? {
              splits: null,
              ...(selectedCategoryId ? { categoryId: selectedCategoryId } : {}),
            }
          : !isSplitMode && categoryChanged
            ? { categoryId: selectedCategoryId }
            : {}),
        ...(competenciaChanged ? { competencia: selectedCompetencia } : {}),
        ...(ignoreChanged ? { isIgnored: ignoreInTotals } : {}),
        ...(!isDemo &&
        !isSplitMode &&
        categorizingEntry.externalSource != null &&
        categoryChanged &&
        rememberRule
          ? { applyCategoryRule: true }
          : {}),
        ...(!isDemo &&
        !isSplitMode &&
        categorizingEntry.externalSource != null &&
        isCustomAlias &&
        rememberRule
          ? { applyDescriptionRule: true }
          : {}),
        ...(categorizingEntry.recurrenceId !== null
          ? { scope: "single_month" }
          : {}),
      };
      await onUpdateEntry(categorizingEntry.id, patch);
      setCategorizingEntry(null);
      setIsSplitMode(false);
      setEditableSplits([]);
    } catch (error) {
      setCategorizeError(
        error instanceof Error
          ? error.message
          : "Não foi possível salvar as alterações.",
      );
    } finally {
      setIsSavingCategory(false);
    }
  };

  const handleCopyPrevious = async () => {
    if (!onCopyPreviousIncome || isCopyingPrevious) {
      return;
    }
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

  const competenciaLabel = formatCompetenciaShort(competencia, referenceDate);

  const toggleInvoice = (cardId: string) => {
    setExpandedCardIds((prev) => ({
      ...prev,
      [cardId]: !prev[cardId],
    }));
  };

  const handleSelectTab = (tab: DockTab) => {
    if (onSelectTab) {
      onSelectTab(tab);
      return;
    }
    if (tab === "home") {
      onBackHome?.();
    } else if (tab === "income") {
      onOpenIncome?.();
    }
  };

  const statusBadge = summary ? getStatusBadge(summary, hideValues) : null;
  const memberLabels = summary?.memberLabels ?? {};
  const accountOrigins = summary?.accountOrigins;
  const hasMixedOrigins =
    !isDemo &&
    (hasPluggyConnections ||
      Boolean(accountOrigins && Object.keys(accountOrigins).length > 0));
  const showOwnerBadge =
    ownerScope === "all" && Object.keys(memberLabels).length > 1;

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

          {hasPluggyConnections && onSyncPluggy && (
            <button
              type="button"
              disabled={isSyncingPluggy}
              onClick={onSyncPluggy}
              aria-label="Sincronizar bancos"
              className="dindin-card-frost inline-flex h-9 w-9 items-center justify-center rounded-full text-ink transition-opacity hover:opacity-85 active:scale-95 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 ${isSyncingPluggy ? "animate-spin" : ""}`}
                strokeWidth={2.1}
              />
            </button>
          )}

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

      {/* Conteúdo principal do Painel */}
      <div className="dindin-dashboard-content flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-[22px] pt-2 pb-4">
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
            <div className="h-14 w-3/4 animate-pulse rounded-[14px] bg-surface-frost" />
            <div className="h-6 w-full animate-pulse rounded-full bg-surface-frost" />
            <div className="grid grid-cols-2 gap-2.5">
              <div className="h-20 animate-pulse rounded-[16px] bg-surface-frost" />
              <div className="h-20 animate-pulse rounded-[16px] bg-surface-frost" />
            </div>
          </div>
        ) : summary ? (
          <>
            {/* Bloco de Sobra + Tubo de Sobra */}
            <section className="lg:rounded-[22px] lg:border lg:border-border lg:bg-surface lg:p-5">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold text-ink-muted">
                  Sobra no fim do mês
                </span>
                {statusBadge && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusBadge.className}`}
                  >
                    {statusBadge.label}
                  </span>
                )}
              </div>

              <div className="mt-1">
                <CurrencyDisplay
                  testId={isDemo ? "demo-sobra-value" : "panel-sobra-value"}
                  cents={summary.sobraCents}
                  className="text-[44px] leading-[1.08]"
                />
              </div>

              <div className="mt-3">
                <TuboDeSobra
                  segments={summary.tubeSegments}
                  size="panel"
                />
              </div>

              <div className="mt-2 flex items-center justify-between text-[12px]">
                {summary.status === "no_income" ? (
                  <>
                    <span className="font-medium text-ink-muted">
                      Informe sua renda para calcular a sobra
                    </span>
                    {summary.expenseCents > 0 && (
                      <span className="font-semibold text-ink-muted tabular-nums">
                        Gastos:{" "}
                        {formatDisplayCurrency(summary.expenseCents, hideValues)}
                      </span>
                    )}
                  </>
                ) : summary.status === "exceeded" ? (
                  <>
                    <span className="font-medium text-ink-muted">
                      {formatDisplayPercent(
                        summary.committedPercent,
                        hideValues,
                      )}{" "}
                      usado em {summary.categoryBreakdown.length}{" "}
                      {summary.categoryBreakdown.length === 1
                        ? "categoria"
                        : "categorias"}
                    </span>
                    <span className="font-semibold text-[var(--dindin-error-text)] tabular-nums">
                      Excedido:{" "}
                      {formatDisplayCurrency(
                        Math.abs(summary.sobraCents),
                        hideValues,
                      )}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="font-medium text-ink-muted">
                      {formatDisplayPercent(
                        summary.committedPercent,
                        hideValues,
                      )}{" "}
                      usado em {summary.categoryBreakdown.length}{" "}
                      {summary.categoryBreakdown.length === 1
                        ? "categoria"
                        : "categorias"}
                    </span>
                    <span className="font-semibold text-accent-limao-text tabular-nums">
                      Livre:{" "}
                      {formatDisplayCurrency(summary.sobraCents, hideValues)}
                    </span>
                  </>
                )}
              </div>
            </section>

            {/* Poços Você ganha / Você gastou (Single-Elevation: superfície fosca sem borda) */}
            <section className="grid grid-cols-2 gap-2.5 lg:grid-cols-1">
              <button
                type="button"
                onClick={onOpenIncome}
                className="dindin-card-frost rounded-[16px] px-[15px] py-[13px] text-left transition-opacity hover:opacity-90 active:scale-[0.99]"
              >
                <div className="flex items-center justify-between text-[12px] font-semibold text-ink-muted">
                  <span>Você ganha</span>
                  <Pencil className="h-3.5 w-3.5 text-ink-soft" strokeWidth={2} />
                </div>
                <p className="mt-1 font-display text-[19px] font-bold tracking-[-0.02em] text-ink tabular-nums">
                  {formatDisplayCurrency(summary.incomeCents, hideValues)}
                </p>
                <p className="mt-0.5 text-[11px] font-medium text-ink-muted">
                  {summary.incomeCount}{" "}
                  {summary.incomeCount === 1 ? "entrada" : "entradas"}
                </p>
              </button>

              <div className="dindin-card-frost rounded-[16px] px-[15px] py-[13px]">
                <p className="text-[12px] font-semibold text-ink-muted">
                  Você gastou
                </p>
                <p className="mt-1 font-display text-[19px] font-bold tracking-[-0.02em] text-ink tabular-nums">
                  {formatDisplayCurrency(summary.expenseCents, hideValues)}
                </p>
                <p className="mt-0.5 text-[11px] font-medium text-ink-muted">
                  {summary.expenseCount}{" "}
                  {summary.expenseCount === 1 ? "item" : "itens"}
                </p>
              </div>
            </section>

            {/* Ranking de Gastos por categoria ou Estado Vazio acolhedor */}
            <section className="min-w-0 lg:last:col-span-2">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="font-display text-[16px] font-bold tracking-[-0.02em] text-ink">
                  Gastos por categoria
                </h2>
                {onOpenCategories ? (
                  <button
                    type="button"
                    onClick={onOpenCategories}
                    className="text-[12px] font-semibold text-accent-limao-text hover:opacity-80"
                  >
                    Gerenciar
                  </button>
                ) : (
                  summary.categoryBreakdown.length > 0 && (
                    <span className="text-[11px] font-medium text-ink-muted">
                      {summary.categoryBreakdown.length} categorias
                    </span>
                  )
                )}
              </div>

              {summary.categoryBreakdown.length > 0 ? (
                <ul
                  data-testid="category-breakdown-list"
                  className="flex flex-col gap-2"
                >
                  {summary.categoryBreakdown.map(
                    ({
                      category,
                      amountCents,
                      percentOfExpenses,
                      monthlyLimitCents,
                      limitUsagePercent,
                    }) => {
                      const palette = CATEGORY_FLAVORS[category.flavor][theme];
                      const categoryKey = normalizeCategoryKey(category.name);
                      const isExpanded = Boolean(
                        expandedCategoryKeys[categoryKey],
                      );
                      const isOutros = categoryKey === "outros";
                      const categoryEntries =
                        expensesByCategoryKey.get(categoryKey) ?? [];
                      const hasLimit = monthlyLimitCents != null;
                      const isExceeded =
                        hasLimit && amountCents > monthlyLimitCents;
                      const usagePercent = limitUsagePercent ?? 0;

                      return (
                        <li
                          key={category.id}
                          data-testid="category-breakdown-row"
                          data-category-name={category.name}
                          className="dindin-card-bordered overflow-hidden rounded-[15px]"
                        >
                          <button
                            type="button"
                            onClick={() => toggleCategory(categoryKey)}
                            aria-expanded={isExpanded}
                            className="flex w-full flex-col px-[14px] py-[11px] text-left transition-colors hover:bg-surface-frost/40"
                          >
                            <div className="flex w-full items-center justify-between">
                              <div className="flex min-w-0 flex-1 items-center gap-3 pr-3">
                                <span
                                  className="h-7 w-[5px] shrink-0 rounded-full"
                                  style={{ backgroundColor: palette.color }}
                                  aria-hidden="true"
                                />
                                <span
                                  className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px]"
                                  style={{ backgroundColor: palette.softBg }}
                                >
                                  <CategoryIcon
                                    icon={category.icon}
                                    color={palette.iconColor}
                                    className="h-4 w-4"
                                  />
                                </span>
                                <div className="min-w-0">
                                  <span className="block truncate text-[14px] font-semibold leading-tight text-ink">
                                    {category.name}
                                  </span>
                                  <span className="mt-0.5 block text-[11px] font-medium text-ink-muted">
                                    {categoryEntries.length}{" "}
                                    {categoryEntries.length === 1
                                      ? "lançamento"
                                      : "lançamentos"}
                                  </span>
                                </div>
                              </div>

                              <div className="flex shrink-0 items-center gap-2">
                                <div className="text-right">
                                  <p className="text-[14px] font-semibold leading-tight text-ink tabular-nums">
                                    {formatDisplayCurrency(
                                      amountCents,
                                      hideValues,
                                    )}
                                  </p>
                                  <p className="mt-0.5 text-[11px] font-medium text-ink-muted tabular-nums">
                                    {formatDisplayPercent(
                                      percentOfExpenses,
                                      hideValues,
                                    )}
                                  </p>
                                </div>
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
                            </div>

                            {hasLimit && (
                              <div
                                data-testid="category-limit-progress"
                                data-exceeded={isExceeded ? "true" : "false"}
                                className="mt-2.5 w-full"
                              >
                                <div
                                  className="h-1.5 w-full overflow-hidden rounded-full bg-tube-track"
                                  aria-hidden="true"
                                >
                                  <div
                                    className="h-full rounded-full transition-all"
                                    style={{
                                      width: `${Math.min(100, usagePercent)}%`,
                                      backgroundColor: isExceeded
                                        ? "var(--dindin-flavor-goiaba)"
                                        : palette.color,
                                    }}
                                  />
                                </div>
                                <div className="mt-1 flex items-center justify-between gap-2 text-[11px] font-medium tabular-nums">
                                  {isExceeded ? (
                                    <>
                                      <span className="font-semibold text-[var(--dindin-error-text)]">
                                        Passou{" "}
                                        {formatDisplayCurrency(
                                          amountCents - monthlyLimitCents,
                                          hideValues,
                                        )}
                                      </span>
                                      <span className="text-ink-muted">
                                        Teto{" "}
                                        {formatDisplayCurrency(
                                          monthlyLimitCents,
                                          hideValues,
                                        )}{" "}
                                        ·{" "}
                                        {formatDisplayPercent(
                                          usagePercent,
                                          hideValues,
                                        )}
                                      </span>
                                    </>
                                  ) : (
                                    <>
                                      <span className="text-ink-muted">
                                        de{" "}
                                        {formatDisplayCurrency(
                                          monthlyLimitCents,
                                          hideValues,
                                        )}
                                      </span>
                                      <span className="text-ink-muted">
                                        {formatDisplayPercent(
                                          usagePercent,
                                          hideValues,
                                        )}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            )}
                          </button>

                          {isExpanded && categoryEntries.length > 0 && (
                            <div className="border-t border-border bg-ground/60 px-[14px] py-1.5">
                              <ul className="flex flex-col divide-y divide-border">
                                {categoryEntries.map(
                                  ({ entry, partAmountCents, isSplit }) => {
                                    const cardName = entry.cardId
                                      ? cardNameById.get(entry.cardId)
                                      : undefined;
                                    const ownerLabel = showOwnerBadge
                                      ? memberLabels[entry.userId]
                                      : undefined;
                                    const originTag = formatEntryOriginTag(
                                      entry,
                                      accountOrigins,
                                      {
                                        showManual: hasMixedOrigins,
                                        skipIfEquals: cardName,
                                      },
                                    );
                                    const splitSubtitle = isSplit
                                      ? `de ${formatDisplayCurrency(entry.amountCents, hideValues)}`
                                      : undefined;
                                    const metaParts = [
                                      formatDayMonth(entry.occurredOn),
                                      splitSubtitle,
                                      cardName,
                                      originTag,
                                    ].filter(Boolean);

                                    const content = (
                                      <>
                                        <div className="min-w-0 flex-1 pr-2 text-left">
                                          <div className="flex items-center gap-1.5">
                                            <span className="truncate text-[13px] font-medium text-ink">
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
                                            {isSplit && (
                                              <span className="shrink-0 rounded-full bg-surface-frost px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                                                Dividido
                                              </span>
                                            )}
                                            {ownerLabel && (
                                              <span className="inline-flex shrink-0 items-center rounded-full bg-surface-frost px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                                                {ownerLabel}
                                              </span>
                                            )}
                                            {entry.recurrenceId !== null && (
                                              <span className="shrink-0 rounded-full bg-surface-frost px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                                                Fixo
                                              </span>
                                            )}
                                          </div>
                                          <p className="mt-0.5 text-[11px] font-medium text-ink-muted tabular-nums">
                                            {metaParts.join(" · ")}
                                          </p>
                                        </div>

                                        <div className="flex shrink-0 flex-col items-end gap-0.5">
                                          <span className="text-[13px] font-semibold leading-tight text-ink tabular-nums">
                                            {formatDisplayCurrency(
                                              partAmountCents,
                                              hideValues,
                                            )}
                                          </span>
                                          {onUpdateEntry &&
                                            (isOutros && !isSplit ? (
                                              <span className="inline-flex items-center gap-1 rounded-full bg-accent-limao-soft px-2 py-0.5 text-[10px] font-semibold leading-none text-accent-limao-text">
                                                <Tag
                                                  className="h-2.5 w-2.5"
                                                  strokeWidth={2.2}
                                                />
                                                Categorizar
                                              </span>
                                            ) : (
                                              <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-ink-soft">
                                                Editar
                                                <ChevronRight
                                                  className="h-3 w-3"
                                                  strokeWidth={2}
                                                />
                                              </span>
                                            ))}
                                        </div>
                                      </>
                                    );

                                    return (
                                      <li key={`${entry.id}-${categoryKey}`}>
                                        {onUpdateEntry ? (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              openCategorizeSheet(
                                                entry,
                                                isOutros,
                                              )
                                            }
                                            className="flex w-full items-center justify-between gap-2 py-2.5 transition-opacity hover:opacity-80"
                                          >
                                            {content}
                                          </button>
                                        ) : (
                                          <div className="flex items-center justify-between gap-2 py-2.5">
                                            {content}
                                          </div>
                                        )}
                                      </li>
                                    );
                                  },
                                )}
                              </ul>
                            </div>
                          )}
                        </li>
                      );
                    },
                  )}
                </ul>
              ) : (
                <div className="dindin-card-bordered rounded-[16px] px-5 py-5 text-center">
                  <p className="font-display text-[16px] font-bold tracking-[-0.02em] text-ink">
                    {summary.incomeCount === 0
                      ? `Nenhum lançamento em ${competenciaLabel}`
                      : `Sem gastos em ${competenciaLabel}`}
                  </p>
                  <p className="mt-1.5 text-[13px] leading-[1.45] text-ink-muted">
                    {summary.incomeCount === 0
                      ? "Informe sua renda mensal ou toque no botão + para registrar seu primeiro gasto."
                      : `Sua renda de ${formatDisplayCurrency(summary.incomeCents, hideValues)} está livre. Toque no botão + para lançar seu primeiro gasto.`}
                  </p>

                  {summary.categories.length > 0 && (
                    <p className="mt-2.5 text-[11px] font-medium text-ink-muted">
                      Categorias prontas:{" "}
                      {summary.categories
                        .slice(0, 5)
                        .map((c) => c.name)
                        .join(", ")}
                    </p>
                  )}

                  {summary.incomeCents === 0 &&
                    summary.expenseCents === 0 &&
                    summary.previousMonthIncomeCents > 0 &&
                    onCopyPreviousIncome && (
                      <div className="mt-4 flex flex-col gap-2">
                        {copyError && (
                          <div
                            role="alert"
                            className="dindin-error-banner flex items-center justify-center gap-2 rounded-[14px] px-3.5 py-2 text-[12px] font-medium"
                          >
                            <AlertCircle
                              className="h-3.5 w-3.5 shrink-0"
                              strokeWidth={2}
                            />
                            <span>{copyError}</span>
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={isCopyingPrevious}
                          onClick={() => void handleCopyPrevious()}
                          className="dindin-cta-primary flex w-full items-center justify-between gap-2 rounded-full px-4 py-2.5 text-[12px] font-semibold transition-opacity hover:opacity-95 disabled:opacity-60"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Repeat className="h-3.5 w-3.5" strokeWidth={2.2} />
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
                      </div>
                    )}

                  <div className="mt-4 flex items-center justify-center gap-2">
                    {summary.incomeCount === 0 && onOpenIncome && (
                      <button
                        type="button"
                        onClick={onOpenIncome}
                        className="dindin-card-frost rounded-full px-3.5 py-2 text-[12px] font-semibold text-ink transition-opacity hover:opacity-85"
                      >
                        Informar renda
                      </button>
                    )}
                    {onOpenQuickAdd && (
                      <button
                        type="button"
                        onClick={onOpenQuickAdd}
                        className="rounded-full bg-accent-limao-soft px-3.5 py-2 text-[12px] font-semibold text-accent-limao-text transition-opacity hover:opacity-85"
                      >
                        Lançar gasto
                      </button>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* Faturas do mês e Próximas faturas (parcelas previstas) */}
            {(summary.invoices.length > 0 ||
              (summary.invoicePayments?.totalCents ?? 0) > 0 ||
              (summary.upcomingInstallments?.length ?? 0) > 0) && (
              <section>
                {(summary.invoices.length > 0 ||
                  (summary.invoicePayments?.totalCents ?? 0) > 0) && (
                  <div className="mb-2 flex items-baseline justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="font-display text-[16px] font-bold tracking-[-0.02em] text-ink">
                        Faturas do mês
                      </h2>
                      {summary.invoices.length > 0 &&
                        (summary.invoicePayments?.totalCents ?? 0) > 0 && (
                          <p className="mt-0.5 text-[11px] font-medium text-ink-muted">
                            Compras fora do total do mês
                          </p>
                        )}
                    </div>
                    {(summary.invoicePayments?.totalCents ?? 0) > 0 ? (
                      <span
                        data-testid="invoice-payments-total"
                        className="shrink-0 text-[12px] font-semibold text-ink-muted tabular-nums"
                      >
                        Total pago:{" "}
                        <span className="text-ink">
                          {formatDisplayCurrency(
                            summary.invoicePayments.totalCents,
                            hideValues,
                          )}
                        </span>
                      </span>
                    ) : (
                      summary.invoices.length > 0 && (
                        <span className="shrink-0 text-[11px] font-medium text-ink-muted">
                          Compras fora do total do mês
                        </span>
                      )
                    )}
                  </div>
                )}

                {summary.invoices.length > 0 && (
                <div className="flex flex-col gap-2">
                  {summary.invoices.map((invoice) => {
                    const isExpanded = Boolean(
                      expandedCardIds[invoice.card.id],
                    );
                    const cardColor = CARD_COLORS[invoice.card.color][theme];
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
                                {invoice.fixedCount} fixos ·{" "}
                                {invoice.items.length} itens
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
                          const findSplitPartForKey = (
                            entry: Entry,
                            targetKey: string,
                          ): {
                            amountCents: number;
                            category: Category | null;
                          } | null => {
                            if (!entry.splits || entry.splits.length < 2) {
                              return null;
                            }
                            let sum = 0;
                            let matchedCategory: Category | null = null;
                            for (const split of entry.splits) {
                              if (
                                categoryKeyById.get(split.categoryId) ===
                                targetKey
                              ) {
                                sum += split.amountCents;
                                matchedCategory =
                                  matchedCategory ??
                                  categoryById.get(split.categoryId) ??
                                  null;
                              }
                            }
                            return sum > 0
                              ? { amountCents: sum, category: matchedCategory }
                              : null;
                          };
                          const matchesInvoiceFilter = (
                            item: (typeof invoice.items)[number],
                            targetKey: string,
                          ): boolean => {
                            if (
                              item.entry.splits &&
                              item.entry.splits.length >= 2
                            ) {
                              return (
                                findSplitPartForKey(item.entry, targetKey) !==
                                null
                              );
                            }
                            return (
                              item.category !== null &&
                              normalizeCategoryKey(item.category.name) ===
                                targetKey
                            );
                          };
                          const hasFilterMatch =
                            rawFilter !== null &&
                            invoice.items.some((item) =>
                              matchesInvoiceFilter(item, rawFilter),
                            );
                          const activeCategoryFilter = hasFilterMatch
                            ? rawFilter
                            : null;
                          const visibleItems = activeCategoryFilter
                            ? invoice.items.filter((item) =>
                                matchesInvoiceFilter(item, activeCategoryFilter),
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
                                    const isSplit = Boolean(
                                      entry.splits && entry.splits.length >= 2,
                                    );
                                    const filteredPart =
                                      activeCategoryFilter && isSplit
                                        ? findSplitPartForKey(
                                            entry,
                                            activeCategoryFilter,
                                          )
                                        : null;
                                    const effectiveCategory =
                                      filteredPart?.category ?? category;
                                    const displayedAmountCents =
                                      filteredPart?.amountCents ??
                                      entry.amountCents;
                                    const dotColor = effectiveCategory
                                      ? CATEGORY_FLAVORS[
                                          effectiveCategory.flavor
                                        ][theme].color
                                      : "var(--dindin-ink-soft)";
                                    const ownerLabel = showOwnerBadge
                                      ? memberLabels[entry.userId]
                                      : undefined;
                                    const isOutrosItem =
                                      !isSplit &&
                                      category !== null &&
                                      normalizeCategoryKey(category.name) ===
                                        "outros";
                                    const splitCategoryNames = isSplit
                                      ? (entry.splits ?? [])
                                          .map(
                                            (split) =>
                                              categoryById.get(split.categoryId)
                                                ?.name,
                                          )
                                          .filter(Boolean)
                                      : [];
                                    const invoiceSubtitle = filteredPart
                                      ? `${effectiveCategory?.name ?? "Gasto"} · de ${formatDisplayCurrency(entry.amountCents, hideValues)} · ${formatDayMonth(entry.occurredOn)}`
                                      : isSplit && splitCategoryNames.length > 0
                                        ? `${splitCategoryNames.join(" + ")} · ${formatDayMonth(entry.occurredOn)}`
                                        : `${category?.name ?? "Gasto"} · ${formatDayMonth(entry.occurredOn)}`;
                                    const canCategorize = Boolean(onUpdateEntry);
                                    const rowInner = (
                                      <>
                                        <div className="min-w-0 flex-1">
                                          <div className="flex items-center gap-2">
                                            <span
                                              className="h-2 w-2 shrink-0 rounded-full"
                                              style={{
                                                backgroundColor: dotColor,
                                              }}
                                              aria-hidden="true"
                                            />
                                            <span className="truncate font-medium text-ink">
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
                                            {isSplit && (
                                              <span className="shrink-0 rounded-full bg-surface-frost px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                                                Dividido
                                              </span>
                                            )}
                                            {ownerLabel && (
                                              <span className="inline-flex shrink-0 items-center rounded-full bg-surface-frost px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                                                {ownerLabel}
                                              </span>
                                            )}
                                            {isFixed && (
                                              <span className="shrink-0 rounded-full bg-surface-frost px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                                                Fixo
                                              </span>
                                            )}
                                          </div>
                                          <p className="mt-0.5 pl-4 text-[11px] font-medium text-ink-muted tabular-nums">
                                            {invoiceSubtitle}
                                          </p>
                                        </div>
                                        <div className="flex shrink-0 flex-col items-end gap-1">
                                          <span className="font-semibold text-ink tabular-nums">
                                            {formatDisplayCurrency(
                                              displayedAmountCents,
                                              hideValues,
                                            )}
                                          </span>
                                          {canCategorize && isOutrosItem && (
                                            <span className="inline-flex items-center gap-1 rounded-full bg-accent-limao-soft px-2 py-0.5 text-[10px] font-semibold text-accent-limao-text">
                                              <Tag
                                                className="h-2.5 w-2.5"
                                                strokeWidth={2.3}
                                              />
                                              Categorizar
                                            </span>
                                          )}
                                        </div>
                                      </>
                                    );
                                    return (
                                      <li key={entry.id}>
                                        {canCategorize ? (
                                          <button
                                            type="button"
                                            data-testid="invoice-entry-row"
                                            onClick={() =>
                                              openCategorizeSheet(
                                                entry,
                                                isOutrosItem,
                                              )
                                            }
                                            className="flex w-full items-center justify-between gap-2 py-2 text-left text-[13px] transition-opacity hover:opacity-80"
                                          >
                                            {rowInner}
                                          </button>
                                        ) : (
                                          <div
                                            data-testid="invoice-entry-row"
                                            className="flex items-center justify-between gap-2 py-2 text-[13px]"
                                          >
                                            {rowInner}
                                          </div>
                                        )}
                                      </li>
                                    );
                                  },
                                )}
                              </ul>
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}
                </div>
                )}

                {(summary.upcomingInstallments?.length ?? 0) > 0 && (
                  <UpcomingInstallmentsSection
                    months={summary.upcomingInstallments}
                    competencia={competencia}
                    theme={theme}
                    referenceDate={referenceDate}
                    className={
                      summary.invoices.length > 0 ||
                      (summary.invoicePayments?.totalCents ?? 0) > 0
                        ? "mt-4"
                        : ""
                    }
                  />
                )}
              </section>
            )}
          </>
        ) : null}
      </div>

      <FloatingDock
        activeTab="panel"
        onSelectTab={handleSelectTab}
        onQuickAdd={() => onOpenQuickAdd?.()}
        homeLabel={isDemo ? "Início" : "Hoje"}
        homeBadgeCount={isDemo ? 0 : toReviewCount}
      />

      {/* Bottom Sheet de Edição e Categorização rápida de gasto no Painel */}
      {categorizingEntry && (() => {
        const trimmedDesc = entryDescription.trim();
        const baselineDesc = (
          categorizingEntry.originalDescription ?? categorizingEntry.description
        ).trim();
        const isCustomAlias =
          trimmedDesc.length > 0 && trimmedDesc !== baselineDesc;
        const categoryChanged =
          selectedCategoryId.length > 0 &&
          selectedCategoryId !== (categorizingEntry.categoryId ?? "");
        const showOriginalCaption = Boolean(
          categorizingEntry.originalDescription &&
            categorizingEntry.originalDescription.trim() !== trimmedDesc,
        );
        const rememberLabel =
          isCustomAlias && categoryChanged
            ? "Lembrar nome e categoria para lançamentos iguais"
            : isCustomAlias
              ? "Lembrar este nome para próximos lançamentos iguais"
              : "Lembrar esta categoria para este estabelecimento";

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Categorizar gasto"
            className="dindin-sheet-overlay absolute inset-0 z-30 flex flex-col justify-end bg-ink/40"
          >
            <div className="dindin-safe-bottom-sheet max-h-[88%] overflow-y-auto rounded-t-[30px] border-t border-border bg-surface px-6 pt-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display text-[20px] font-bold tracking-[-0.02em] text-ink">
                    Editar gasto
                  </h2>
                  <p className="mt-0.5 text-[12px] font-semibold text-ink-muted tabular-nums">
                    {formatDayMonth(categorizingEntry.occurredOn)}
                    {categorizingEntry.cardId &&
                    cardNameById.get(categorizingEntry.cardId)
                      ? ` · ${cardNameById.get(categorizingEntry.cardId)}`
                      : ""}{" "}
                    ·{" "}
                    {formatDisplayCurrency(
                      categorizingEntry.amountCents,
                      hideValues,
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeCategorizeSheet}
                  aria-label="Fechar categorização"
                  className="dindin-card-frost inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink"
                >
                  <X className="h-4 w-4" strokeWidth={2} />
                </button>
              </div>

              <form
                onSubmit={(event) => void handleSaveCategorization(event)}
                className="mt-4 flex flex-col gap-3.5"
              >
                <EntryOriginBanner
                  entry={categorizingEntry}
                  accountOrigins={accountOrigins}
                  cardName={
                    categorizingEntry.cardId
                      ? cardNameById.get(categorizingEntry.cardId)
                      : undefined
                  }
                  ownerLabel={
                    showOwnerBadge
                      ? memberLabels[categorizingEntry.userId]
                      : undefined
                  }
                />

                <div>
                  <label
                    htmlFor="panel-entry-description"
                    className="mb-1.5 block text-[12px] font-semibold text-ink-muted"
                  >
                    Nome
                  </label>
                  <div className="dindin-auth-input flex h-[46px] items-center rounded-[14px] px-3.5">
                    <input
                      id="panel-entry-description"
                      type="text"
                      maxLength={120}
                      placeholder="Ex.: Barbearia, Almoço, Mercado..."
                      value={entryDescription}
                      onChange={(event) => {
                        setEntryDescription(event.target.value);
                        setRestoreOriginal(false);
                        setCategorizeError(null);
                      }}
                      className="w-full bg-transparent text-[14px] font-medium text-ink outline-none placeholder:text-ink-muted"
                    />
                  </div>
                  {showOriginalCaption &&
                    categorizingEntry.originalDescription && (
                      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                        <span className="min-w-0 truncate">
                          Extrato: {categorizingEntry.originalDescription}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEntryDescription(
                              categorizingEntry.originalDescription ?? "",
                            );
                            setRestoreOriginal(true);
                            setCategorizeError(null);
                          }}
                          className="shrink-0 font-semibold text-accent-limao-text hover:underline"
                        >
                          Restaurar
                        </button>
                      </div>
                    )}
                </div>

                {isSplitMode ? (
                  <EntrySplitsEditor
                    totalCents={categorizingEntry.amountCents}
                    categories={ownerCategoriesForSheet}
                    theme={theme}
                    value={editableSplits}
                    onChange={(next) => {
                      setEditableSplits(next);
                      setCategorizeError(null);
                    }}
                    onUndoSplit={handleUndoSplitMode}
                    disabled={isSavingCategory}
                  />
                ) : (
                  <div>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-[12px] font-semibold text-ink-muted">
                        Categoria
                      </span>
                      <div className="flex items-center gap-3">
                        {ownerCategoriesForSheet.length >= 2 && (
                          <button
                            type="button"
                            onClick={handleStartSplitMode}
                            className="inline-flex items-center gap-1 text-[12px] font-semibold text-ink-muted transition-colors hover:text-ink"
                          >
                            <Split className="h-3 w-3" strokeWidth={2.2} />
                            <span>Dividir em categorias</span>
                          </button>
                        )}
                        {onOpenCategories && (
                          <button
                            type="button"
                            onClick={() => {
                              setCategorizingEntry(null);
                              onOpenCategories();
                            }}
                            className="text-[12px] font-semibold text-accent-limao-text hover:opacity-80"
                          >
                            + Gerenciar
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {ownerCategoriesForSheet.map((cat) => {
                        const catPalette = CATEGORY_FLAVORS[cat.flavor][theme];
                        const isSelected = selectedCategoryId === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => {
                              setSelectedCategoryId(cat.id);
                              setCategorizeError(null);
                            }}
                            className={`flex items-center gap-2.5 rounded-[14px] border px-3 py-2.5 text-left transition-all ${
                              isSelected
                                ? "border-accent-limao bg-accent-limao-soft/50"
                                : "border-border bg-ground hover:border-border-strong"
                            }`}
                          >
                            <span
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px]"
                              style={{ backgroundColor: catPalette.softBg }}
                            >
                              <CategoryIcon
                                icon={cat.icon}
                                color={catPalette.iconColor}
                                className="h-3.5 w-3.5"
                              />
                            </span>
                            <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-ink">
                              {cat.name}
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
                  </div>
                )}

                {categorizingEntry.recurrenceId === null && (
                  <EntryCompetenciaField
                    value={selectedCompetencia}
                    originalCompetencia={categorizingEntry.competencia}
                    occurredOn={categorizingEntry.occurredOn}
                    referenceDate={referenceDate}
                    onChange={(next) => {
                      setSelectedCompetencia(next);
                      setCategorizeError(null);
                    }}
                  />
                )}

                {!isDemo &&
                  !isSplitMode &&
                  categorizingEntry.externalSource != null && (
                    <label className="dindin-card-frost flex cursor-pointer items-center gap-2.5 rounded-[14px] px-3.5 py-2.5 text-[13px] font-medium text-ink">
                      <input
                        type="checkbox"
                        checked={rememberRule}
                        onChange={(event) =>
                          setRememberRule(event.target.checked)
                        }
                        className="h-4 w-4 shrink-0 rounded accent-[var(--dindin-accent-limao)]"
                      />
                      <span>{rememberLabel}</span>
                    </label>
                  )}

                <label className="dindin-card-frost flex cursor-pointer items-center gap-2.5 rounded-[14px] px-3.5 py-2.5 text-[13px] font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={ignoreInTotals}
                    onChange={(event) =>
                      setIgnoreInTotals(event.target.checked)
                    }
                    className="h-4 w-4 shrink-0 rounded accent-[var(--dindin-accent-limao)]"
                  />
                  <span>Ignorar nos totais (transferência ou estorno)</span>
                </label>

                {categorizeError && (
                  <div
                    role="alert"
                    className="dindin-error-banner flex items-center gap-2 rounded-[14px] px-3.5 py-2.5 text-[12px] font-medium"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={2} />
                    <span>{categorizeError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSavingCategory}
                  className="dindin-cta-primary mt-1 flex h-[50px] w-full items-center justify-center rounded-full text-[14px] font-semibold transition-opacity hover:opacity-95 disabled:opacity-60"
                >
                  {isSavingCategory ? "Salvando..." : "Salvar"}
                </button>
              </form>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
