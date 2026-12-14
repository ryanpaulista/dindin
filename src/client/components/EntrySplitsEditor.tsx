import { Check, Plus, Split, Trash2, Undo2 } from "lucide-react";
import {
  CATEGORY_FLAVORS,
  type Category,
  type EntrySplit,
  type ThemeMode,
} from "../../shared/index.ts";
import { CategoryIcon } from "./CategoryIcon.tsx";
import { formatDisplayCurrency, usePrivacyMode } from "./PrivacyContext.tsx";

export interface EditableEntrySplit {
  key: string;
  categoryId: string;
  amountInput: string;
}

export function parseSplitAmountToCents(raw: string): number | null {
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
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }
  return Math.round(parsed * 100);
}

export function formatSplitCentsForInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

let nextSplitDraftCounter = 1;
function createDraftKey(): string {
  nextSplitDraftCounter += 1;
  return `split-draft-${nextSplitDraftCounter}`;
}

export function buildInitialEditableSplits(params: {
  totalCents: number;
  existingSplits?: readonly EntrySplit[];
  primaryCategoryId: string | null;
  categories: readonly Category[];
}): EditableEntrySplit[] {
  const { totalCents, existingSplits, primaryCategoryId, categories } = params;

  if (existingSplits && existingSplits.length >= 2) {
    return existingSplits.map((split) => ({
      key: split.id ?? createDraftKey(),
      categoryId: split.categoryId,
      amountInput: formatSplitCentsForInput(split.amountCents),
    }));
  }

  const firstCategory =
    categories.find((cat) => cat.id === primaryCategoryId) ?? categories[0];
  const secondCategory = categories.find((cat) => cat.id !== firstCategory?.id);

  const firstAmount = Math.floor(totalCents / 2);
  const secondAmount = totalCents - firstAmount;

  return [
    {
      key: createDraftKey(),
      categoryId: firstCategory?.id ?? "",
      amountInput: firstAmount > 0 ? formatSplitCentsForInput(firstAmount) : "",
    },
    {
      key: createDraftKey(),
      categoryId: secondCategory?.id ?? "",
      amountInput:
        secondAmount > 0 ? formatSplitCentsForInput(secondAmount) : "",
    },
  ];
}

export function validateEditableSplits(
  parts: readonly EditableEntrySplit[],
  totalCents: number,
): { ok: true; splits: EntrySplit[] } | { ok: false; message: string } {
  if (parts.length < 2) {
    return {
      ok: false,
      message: "Divisão exige ao menos 2 categorias.",
    };
  }

  const seen = new Set<string>();
  const parsedSplits: EntrySplit[] = [];
  let sum = 0;

  for (const part of parts) {
    if (!part.categoryId) {
      return {
        ok: false,
        message: "Escolha a categoria de cada parte da divisão.",
      };
    }
    if (seen.has(part.categoryId)) {
      return {
        ok: false,
        message: "Não repita a mesma categoria na divisão.",
      };
    }
    seen.add(part.categoryId);

    const amountCents = parseSplitAmountToCents(part.amountInput);
    if (amountCents === null) {
      return {
        ok: false,
        message: "Informe um valor maior que zero em cada parte.",
      };
    }

    parsedSplits.push({
      categoryId: part.categoryId,
      amountCents,
    });
    sum += amountCents;
  }

  if (sum !== totalCents) {
    return {
      ok: false,
      message:
        "A soma das categorias precisa fechar exatamente no valor total.",
    };
  }

  return { ok: true, splits: parsedSplits };
}

export interface EntrySplitsEditorProps {
  totalCents: number;
  categories: readonly Category[];
  theme: ThemeMode;
  value: readonly EditableEntrySplit[];
  onChange: (next: EditableEntrySplit[]) => void;
  onUndoSplit: () => void;
  disabled?: boolean;
}

/**
 * Editor modular de Divisão de lançamento em 2+ categorias (Painel do Mês).
 * Segue DESIGN.md (Gelado Fosco / Companion Noturno, Single-Elevation, Accessible Mint, Flavor-Has-Meaning).
 */
export function EntrySplitsEditor({
  totalCents,
  categories,
  theme,
  value,
  onChange,
  onUndoSplit,
  disabled = false,
}: EntrySplitsEditorProps) {
  const { hideValues } = usePrivacyMode();

  const categoryById = new Map(categories.map((cat) => [cat.id, cat]));
  const selectedIds = new Set(value.map((part) => part.categoryId).filter(Boolean));

  let allocatedCents = 0;
  let allPartsPositive = value.length >= 2;
  for (const part of value) {
    const parsed = parseSplitAmountToCents(part.amountInput);
    if (parsed === null) {
      allPartsPositive = false;
    } else {
      allocatedCents += parsed;
    }
  }

  const diffCents = totalCents - allocatedCents;
  const isBalanced = allPartsPositive && diffCents === 0;
  const isExceeded = diffCents < 0;

  const canAddCategory = value.length < categories.length;

  const handleCategoryChange = (index: number, nextCategoryId: string) => {
    const next = value.map((part, i) =>
      i === index ? { ...part, categoryId: nextCategoryId } : part,
    );
    onChange(next);
  };

  const handleAmountChange = (index: number, nextAmountInput: string) => {
    const next = value.map((part, i) =>
      i === index ? { ...part, amountInput: nextAmountInput } : part,
    );

    const lastIndex = next.length - 1;
    if (index < lastIndex) {
      let sumBeforeLast = 0;
      let validBeforeLast = true;
      for (let i = 0; i < lastIndex; i += 1) {
        const parsed = parseSplitAmountToCents(next[i]?.amountInput ?? "");
        if (parsed === null) {
          validBeforeLast = false;
          break;
        }
        sumBeforeLast += parsed;
      }
      if (validBeforeLast) {
        const remaining = totalCents - sumBeforeLast;
        if (remaining > 0) {
          next[lastIndex] = {
            ...next[lastIndex]!,
            amountInput: formatSplitCentsForInput(remaining),
          };
        }
      }
    }

    onChange(next);
  };

  const handleAddPart = () => {
    if (!canAddCategory || disabled) {
      return;
    }
    const available = categories.find((cat) => !selectedIds.has(cat.id));
    if (!available) {
      return;
    }
    const remaining = totalCents - allocatedCents;
    onChange([
      ...value,
      {
        key: createDraftKey(),
        categoryId: available.id,
        amountInput: remaining > 0 ? formatSplitCentsForInput(remaining) : "",
      },
    ]);
  };

  const handleRemovePart = (index: number) => {
    if (value.length <= 2 || disabled) {
      return;
    }
    const next = value.filter((_, i) => i !== index);
    const lastIndex = next.length - 1;
    let sumBeforeLast = 0;
    let validBeforeLast = true;
    for (let i = 0; i < lastIndex; i += 1) {
      const parsed = parseSplitAmountToCents(next[i]?.amountInput ?? "");
      if (parsed === null) {
        validBeforeLast = false;
        break;
      }
      sumBeforeLast += parsed;
    }
    if (validBeforeLast) {
      const remaining = totalCents - sumBeforeLast;
      if (remaining > 0) {
        next[lastIndex] = {
          ...next[lastIndex]!,
          amountInput: formatSplitCentsForInput(remaining),
        };
      }
    }
    onChange(next);
  };

  return (
    <div data-testid="entry-splits-editor" className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink-muted">
          <Split className="h-3.5 w-3.5" strokeWidth={2.2} />
          <span>Divisão em categorias</span>
        </span>
        <button
          type="button"
          disabled={disabled}
          onClick={onUndoSplit}
          className="inline-flex items-center gap-1 text-[12px] font-semibold text-ink-muted transition-colors hover:text-ink disabled:opacity-50"
        >
          <Undo2 className="h-3 w-3" strokeWidth={2.2} />
          <span>Desfazer divisão</span>
        </button>
      </div>

      <div className="flex flex-col gap-2">
        {value.map((part, index) => {
          const selectedCategory = categoryById.get(part.categoryId);
          const palette = selectedCategory
            ? CATEGORY_FLAVORS[selectedCategory.flavor][theme]
            : null;
          const usedByOtherParts = new Set(
            value
              .filter((_, i) => i !== index)
              .map((item) => item.categoryId)
              .filter(Boolean),
          );
          const partNumber = index + 1;

          return (
            <div
              key={part.key}
              className="flex items-center gap-2 rounded-[14px] border border-border bg-ground p-2"
            >
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]"
                style={{
                  backgroundColor: palette?.softBg ?? "var(--dindin-surface-frost)",
                }}
              >
                {selectedCategory && palette ? (
                  <CategoryIcon
                    icon={selectedCategory.icon}
                    color={palette.iconColor}
                    className="h-3.5 w-3.5"
                  />
                ) : (
                  <Split className="h-3.5 w-3.5 text-ink-soft" strokeWidth={2} />
                )}
              </span>

              <select
                aria-label={`Categoria da parte ${partNumber}`}
                disabled={disabled}
                value={part.categoryId}
                onChange={(event) =>
                  handleCategoryChange(index, event.target.value)
                }
                className="min-w-0 flex-1 rounded-[10px] bg-transparent py-1.5 text-[13px] font-semibold text-ink outline-none disabled:opacity-60"
              >
                {categories.map((cat) => (
                  <option
                    key={cat.id}
                    value={cat.id}
                    disabled={usedByOtherParts.has(cat.id)}
                  >
                    {cat.name}
                  </option>
                ))}
              </select>

              <div className="dindin-auth-input flex h-9 w-[108px] shrink-0 items-center gap-1 rounded-[10px] px-2.5">
                <span className="text-[11px] font-semibold text-ink-soft">
                  R$
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label={`Valor da parte ${partNumber}`}
                  disabled={disabled}
                  placeholder="0,00"
                  value={part.amountInput}
                  onChange={(event) =>
                    handleAmountChange(index, event.target.value)
                  }
                  className="w-full bg-transparent text-right text-[13px] font-semibold text-ink tabular-nums outline-none placeholder:text-ink-soft"
                />
              </div>

              {value.length > 2 && (
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={`Remover parte ${partNumber}`}
                  onClick={() => handleRemovePart(index)}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-surface-frost hover:text-[var(--dindin-error-text)] disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 pt-0.5">
        <div
          data-testid="splits-sum-status"
          className={`inline-flex items-center gap-1 text-[12px] font-semibold tabular-nums ${
            isBalanced
              ? "text-accent-limao-text"
              : isExceeded
                ? "text-[var(--dindin-error-text)]"
                : "text-ink-muted"
          }`}
        >
          {isBalanced ? (
            <>
              <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
              <span>Soma fechada</span>
            </>
          ) : isExceeded ? (
            <span>
              Passou {formatDisplayCurrency(Math.abs(diffCents), hideValues)}
            </span>
          ) : (
            <span>
              Restante: {formatDisplayCurrency(diffCents, hideValues)}
            </span>
          )}
        </div>

        {canAddCategory && (
          <button
            type="button"
            disabled={disabled}
            onClick={handleAddPart}
            className="inline-flex items-center gap-1 text-[12px] font-semibold text-accent-limao-text transition-opacity hover:opacity-80 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2.4} />
            <span>Adicionar categoria</span>
          </button>
        )}
      </div>
    </div>
  );
}
