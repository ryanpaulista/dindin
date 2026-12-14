import { AlertCircle, ArrowDownLeft, ArrowUpRight, ChevronRight } from "lucide-react";
import { useState } from "react";
import {
  formatCurrencyBRL,
  formatDayMonth,
  lastDayOfCompetencia,
  type Category,
  type Competencia,
  type Entry,
  type MascotFlavorId,
  type ThemeMode,
  type TodayResponse,
  type UpdateEntryRequest,
} from "../../shared/index.ts";
import { CurrencyDisplay } from "../components/CurrencyDisplay.tsx";
import { DindinBot } from "../components/DindinBot.tsx";
import { FloatingDock, type DockTab } from "../components/FloatingDock.tsx";
import {
  MASKED_CURRENCY,
  PrivacyToggleButton,
  formatDisplayCurrency,
  usePrivacyMode,
} from "../components/PrivacyContext.tsx";
import { ReviewSheet } from "../components/ReviewSheet.tsx";

export interface TodayScreenProps {
  today: TodayResponse | null;
  isLoading?: boolean;
  errorMessage?: string | null;
  theme: ThemeMode;
  mascotFlavor: MascotFlavorId;
  /** Lista completa de Lançamentos a revisar já carregada ("Ver todos"). */
  showingAllToReview?: boolean;
  onOpenPreferences?: () => void;
  onOpenPanel: () => void;
  onShowAllToReview?: () => void;
  onRetry?: () => void;
  onSelectTab: (tab: DockTab) => void;
  onQuickAdd: () => void;
  /** Categorias do próprio usuário, para revisar gastos. */
  categories: readonly Category[];
  /** Revisa um Lançamento a revisar; recarrega Hoje ao concluir. */
  onReviewEntry: (entryId: string, patch: UpdateEntryRequest) => Promise<void>;
}

function formatCompetenciaEnd(competencia: Competencia): string {
  const month = competencia.slice(5, 7);
  return `${String(lastDayOfCompetencia(competencia)).padStart(2, "0")}/${month}`;
}

function ToReviewItem({
  entry,
  hideValues,
  onOpen,
}: {
  entry: Entry;
  hideValues: boolean;
  onOpen: () => void;
}) {
  const isIncome = entry.kind === "income";
  const Icon = isIncome ? ArrowDownLeft : ArrowUpRight;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-label={entry.description}
        className="flex w-full items-center gap-3 py-2.5 text-left transition-opacity hover:opacity-85"
      >
      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-frost text-ink-muted">
        <Icon className="h-4 w-4" strokeWidth={2.1} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-semibold text-ink">
          {entry.description}
        </span>
        <span className="block text-[12px] font-medium text-ink-muted">
          {formatDayMonth(entry.occurredOn)} · {isIncome ? "Ganho sem apelido" : "Em Outros"}
        </span>
      </span>
      <span
        className={`shrink-0 text-[14px] font-semibold tabular-nums ${isIncome ? "text-accent-limao-text" : "text-ink"}`}
      >
        {hideValues
          ? MASKED_CURRENCY
          : `${isIncome ? "+" : "−"}${formatCurrencyBRL(entry.amountCents)}`}
      </span>
      </button>
    </li>
  );
}

/**
 * Hoje (GLOSSARY.md): superfície inicial de quem está logado, com a Sobra do mês
 * e os Lançamentos a revisar.
 */
export function TodayScreen({
  today,
  isLoading = false,
  errorMessage = null,
  theme,
  mascotFlavor,
  showingAllToReview = false,
  onOpenPreferences,
  onOpenPanel,
  onShowAllToReview,
  onRetry,
  onSelectTab,
  onQuickAdd,
  categories,
  onReviewEntry,
}: TodayScreenProps) {
  const { hideValues } = usePrivacyMode();
  const [reviewing, setReviewing] = useState<Entry | null>(null);
  const sobra = today?.sobra ?? null;
  const hiddenCount = today ? today.toReviewTotal - today.toReview.length : 0;

  return (
    <div className="dindin-dashboard flex min-h-0 flex-1 flex-col">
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

        <PrivacyToggleButton />
      </header>

      <section
        aria-labelledby="today-title"
        className="dindin-dashboard-content flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-[22px] pt-2 pb-4"
      >
        <h1
          id="today-title"
          className="font-display text-[28px] font-extrabold tracking-[-0.035em] text-ink"
        >
          Hoje
        </h1>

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
              <button type="button" onClick={onRetry} className="shrink-0 font-semibold underline">
                Tentar novamente
              </button>
            )}
          </div>
        )}

        {isLoading && !today ? (
          <div className="flex flex-col gap-4" aria-busy="true">
            <div className="h-24 animate-pulse rounded-[22px] bg-surface-frost" />
            <div className="h-40 animate-pulse rounded-[22px] bg-surface-frost" />
          </div>
        ) : today && sobra ? (
          <>
            <div className="rounded-[22px] border border-border bg-surface p-4">
              <span className="text-[12px] font-semibold text-ink-muted">
                {sobra.scope === "casal" ? "Sobra do casal no mês" : "Sobra no mês"}
              </span>
              {sobra.dailyAllowanceCents !== null ? (
                <>
                  <div className="mt-1">
                    <CurrencyDisplay cents={sobra.sobraCents} className="text-[34px] leading-[1.08]" />
                  </div>
                  <p className="mt-1 text-[13px] font-medium text-ink-muted">
                    {formatDisplayCurrency(sobra.dailyAllowanceCents, hideValues)}/dia até{" "}
                    {formatCompetenciaEnd(sobra.competencia)}
                  </p>
                </>
              ) : sobra.sobraCents === 0 ? (
                <p className="mt-1 text-[18px] font-bold text-ink">Nada sobrando no mês</p>
              ) : (
                <p className="mt-1 text-[18px] font-bold text-ink">
                  Mês no vermelho em{" "}
                  {formatDisplayCurrency(Math.abs(sobra.sobraCents), hideValues)}
                </p>
              )}
              <button
                type="button"
                onClick={onOpenPanel}
                className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-ink"
              >
                Ver no Painel
                <ChevronRight className="h-4 w-4" strokeWidth={2.2} />
              </button>
            </div>

            <div>
              <h2
                id="to-review-title"
                className="text-[15px] font-bold text-ink"
              >
                Para revisar
              </h2>
              {today.toReviewTotal === 0 ? (
                <p className="mt-2 text-[13px] font-medium text-ink-muted">Tudo em dia.</p>
              ) : (
                <>
                  <ul aria-labelledby="to-review-title" className="mt-1 divide-y divide-border">
                    {today.toReview.map((entry) => (
                      <ToReviewItem
                        key={entry.id}
                        entry={entry}
                        hideValues={hideValues}
                        onOpen={() => setReviewing(entry)}
                      />
                    ))}
                  </ul>
                  {!showingAllToReview && hiddenCount > 0 && onShowAllToReview && (
                    <button
                      type="button"
                      onClick={onShowAllToReview}
                      className="mt-2 text-[13px] font-semibold text-ink"
                    >
                      Ver todos ({today.toReviewTotal})
                    </button>
                  )}
                </>
              )}
            </div>
          </>
        ) : null}
      </section>

      {reviewing && (
        <ReviewSheet
          entry={reviewing}
          categories={categories}
          theme={theme}
          onClose={() => setReviewing(null)}
          onSubmit={async (patch) => {
            await onReviewEntry(reviewing.id, patch);
            setReviewing(null);
          }}
        />
      )}

      <FloatingDock
        activeTab="home"
        onSelectTab={onSelectTab}
        onQuickAdd={onQuickAdd}
        homeLabel="Hoje"
        homeBadgeCount={today?.toReviewTotal ?? 0}
      />
    </div>
  );
}
