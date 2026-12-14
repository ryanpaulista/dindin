import {
  CATEGORY_FLAVORS,
  type CategoryBreakdownItem,
  type ThemeMode,
} from "../../shared/index.ts";
import { CategoryIcon } from "./CategoryIcon.tsx";
import {
  formatDisplayCurrency,
  formatDisplayPercent,
  usePrivacyMode,
} from "./PrivacyContext.tsx";

export interface InvoiceCategoryBreakdownProps {
  breakdown: readonly CategoryBreakdownItem[];
  totalCents: number;
  theme: ThemeMode;
  selectedCategoryKey: string | null;
  onSelectCategoryKey: (nextKey: string | null) => void;
}

function normalizeCategoryKey(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * Resumo visual de gastos por categoria dentro de uma Fatura expandida.
 * Usa exclusivamente os Sabores das Categorias (nunca Limão) e permite
 * filtrar os lançamentos da fatura por categoria com 1 toque.
 */
export function InvoiceCategoryBreakdown({
  breakdown,
  totalCents,
  theme,
  selectedCategoryKey,
  onSelectCategoryKey,
}: InvoiceCategoryBreakdownProps) {
  const { hideValues } = usePrivacyMode();

  if (breakdown.length === 0 || totalCents <= 0) {
    return null;
  }

  return (
    <div
      data-testid="invoice-category-breakdown"
      className="mb-2 border-b border-border pb-2.5 pt-1"
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-ink-muted">
          Por categoria na fatura
        </span>
        {selectedCategoryKey && (
          <button
            type="button"
            onClick={() => onSelectCategoryKey(null)}
            className="text-[11px] font-semibold text-accent-limao-text hover:opacity-80"
          >
            Mostrar tudo
          </button>
        )}
      </div>

      {/* Mini barra proporcional por Sabor da categoria (sem Limão) */}
      <div
        data-testid="invoice-category-bar"
        className="mb-2 flex h-2 w-full gap-[2px] overflow-hidden rounded-full bg-tube-track p-[1.5px]"
        aria-hidden="true"
      >
        {breakdown.map((item) => {
          const widthPercent = Math.max(
            2,
            (item.amountCents / totalCents) * 100,
          );
          const color = CATEGORY_FLAVORS[item.category.flavor][theme].color;
          const key = normalizeCategoryKey(item.category.name);
          const isDimmed =
            selectedCategoryKey !== null && selectedCategoryKey !== key;
          return (
            <div
              key={item.category.id}
              data-invoice-segment-flavor={item.category.flavor}
              className="h-full rounded-full transition-opacity"
              style={{
                width: `${widthPercent}%`,
                backgroundColor: color,
                opacity: isDimmed ? 0.3 : 1,
              }}
            />
          );
        })}
      </div>

      {/* Ranking compacto e clicável (tocar filtra os itens da fatura abaixo) */}
      <div className="flex flex-col gap-1">
        {breakdown.map((item) => {
          const palette = CATEGORY_FLAVORS[item.category.flavor][theme];
          const key = normalizeCategoryKey(item.category.name);
          const isSelected = selectedCategoryKey === key;
          return (
            <button
              key={item.category.id}
              type="button"
              data-testid="invoice-category-row"
              data-category-name={item.category.name}
              aria-pressed={isSelected}
              onClick={() => onSelectCategoryKey(isSelected ? null : key)}
              className={`flex w-full items-center justify-between gap-2 rounded-[10px] px-2 py-1.5 text-left text-[12px] transition-colors ${
                isSelected
                  ? "border border-border-strong bg-surface text-ink"
                  : "border border-transparent hover:bg-surface/70 text-ink"
              }`}
            >
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <span
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px]"
                  style={{
                    backgroundColor: palette.softBg,
                    color: palette.iconColor,
                  }}
                >
                  <CategoryIcon
                    icon={item.category.icon}
                    className="h-3.5 w-3.5"
                    strokeWidth={2}
                  />
                </span>
                <span className="truncate font-semibold text-ink">
                  {item.category.name}
                </span>
                <span className="shrink-0 text-[11px] font-medium text-ink-soft tabular-nums">
                  {formatDisplayPercent(item.percentOfExpenses, hideValues)}
                </span>
              </div>

              <span className="shrink-0 font-semibold text-ink tabular-nums">
                {formatDisplayCurrency(item.amountCents, hideValues)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
