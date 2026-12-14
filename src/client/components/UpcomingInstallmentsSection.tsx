import { Calendar, ChevronDown, ChevronUp } from "lucide-react";
import { useEffect, useState } from "react";
import {
  CARD_COLORS,
  formatCompetenciaShort,
  type Competencia,
  type ThemeMode,
  type UpcomingInstallmentMonth,
} from "../../shared/index.ts";
import {
  formatDisplayCurrency,
  usePrivacyMode,
} from "./PrivacyContext.tsx";

export interface UpcomingInstallmentsSectionProps {
  months: readonly UpcomingInstallmentMonth[];
  competencia: Competencia;
  theme: ThemeMode;
  referenceDate?: Date;
  className?: string;
}

/**
 * Bloco enxuto "Próximas faturas" exibindo a projeção (até 6 meses)
 * de parcelas de cartão sincronizadas via Open Finance, respeitando
 * Single-Elevation (Gelado Fosco & Companion Noturno) e Modo Privacidade.
 */
export function UpcomingInstallmentsSection({
  months,
  competencia,
  theme,
  referenceDate,
  className = "",
}: UpcomingInstallmentsSectionProps) {
  const { hideValues } = usePrivacyMode();
  const [expandedMonths, setExpandedMonths] = useState<Record<string, boolean>>(
    {},
  );

  useEffect(() => {
    setExpandedMonths({});
  }, [competencia]);

  if (months.length === 0) {
    return null;
  }

  const toggleMonth = (targetCompetencia: Competencia) => {
    setExpandedMonths((prev) => ({
      ...prev,
      [targetCompetencia]: !prev[targetCompetencia],
    }));
  };

  return (
    <div className={className}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3 className="font-display text-[15px] font-bold tracking-[-0.02em] text-ink">
          Próximas faturas
        </h3>
        <span className="shrink-0 text-[11px] font-medium text-ink-muted">
          Parcelas previstas
        </span>
      </div>

      <ul className="dindin-card-bordered divide-y divide-border overflow-hidden rounded-[15px]">
        {months.map((month) => {
          const isExpanded = Boolean(expandedMonths[month.competencia]);
          const monthLabel = formatCompetenciaShort(
            month.competencia,
            referenceDate,
          );
          const countLabel =
            month.installmentCount === 1
              ? "1 parcela"
              : `${month.installmentCount} parcelas`;

          return (
            <li
              key={month.competencia}
              data-testid="upcoming-installment-month"
            >
              <button
                type="button"
                onClick={() => toggleMonth(month.competencia)}
                aria-expanded={isExpanded}
                className="flex w-full items-center justify-between gap-2 px-[14px] py-[11px] text-left transition-colors hover:bg-surface-frost/40"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3 pr-2">
                  <span className="flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-[10px] bg-surface-frost text-ink-muted">
                    <Calendar className="h-3.5 w-3.5" strokeWidth={2} />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold leading-tight text-ink">
                      {monthLabel}
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-ink-muted tabular-nums">
                      {countLabel}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-[13px] font-semibold text-ink tabular-nums">
                    {formatDisplayCurrency(month.totalCents, hideValues)}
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

              {isExpanded && (
                <div className="border-t border-border bg-ground/60 px-[14px] py-1.5">
                  <ul className="flex flex-col divide-y divide-border">
                    {month.items.map((item, index) => {
                      const dotColor = CARD_COLORS[item.cardColor][theme];
                      return (
                        <li
                          key={`${item.cardId}-${item.description}-${item.installmentNumber}-${index}`}
                          className="flex items-center justify-between gap-2 py-2 text-[13px]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: dotColor }}
                                aria-hidden="true"
                              />
                              <span className="truncate font-medium text-ink">
                                {item.description}
                              </span>
                              <span
                                data-testid="installment-badge"
                                className="shrink-0 rounded-full bg-surface-frost px-2 py-0.5 text-[10px] font-semibold text-ink-muted tabular-nums"
                              >
                                {item.installmentNumber}/{item.totalInstallments}
                              </span>
                            </div>
                            <p className="mt-0.5 pl-3.5 text-[11px] font-medium text-ink-muted">
                              {item.cardName}
                            </p>
                          </div>

                          <span className="shrink-0 font-semibold text-ink tabular-nums">
                            {formatDisplayCurrency(
                              item.amountCents,
                              hideValues,
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
