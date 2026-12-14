import { AlertCircle, Check, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  CATEGORY_FLAVORS,
  formatDayMonth,
  RULE_PATTERN_MAX_LENGTH,
  type Category,
  type Entry,
  type ThemeMode,
  type UpdateEntryRequest,
} from "../../shared/index.ts";
import { CategoryIcon } from "./CategoryIcon.tsx";
import {
  formatDisplayCurrency,
  usePrivacyMode,
} from "./PrivacyContext.tsx";

export interface ReviewSheetProps {
  entry: Entry;
  /** Categorias do dono do lançamento (só usadas para gastos). */
  categories: readonly Category[];
  theme: ThemeMode;
  onClose: () => void;
  onSubmit: (patch: UpdateEntryRequest) => Promise<void>;
}

/**
 * Revisão rápida de um Lançamento a revisar (GLOSSARY.md · #28):
 * categoria (gastos), apelido, regra "aplicar sempre" e as ações
 * Salvar, Manter em Outros e Ignorar.
 */
export function ReviewSheet({
  entry,
  categories,
  theme,
  onClose,
  onSubmit,
}: ReviewSheetProps) {
  const { hideValues } = usePrivacyMode();
  const isExpense = entry.kind === "expense";
  const bankText = (entry.originalDescription ?? entry.description).trim();
  const [categoryId, setCategoryId] = useState(entry.categoryId ?? "");
  const [description, setDescription] = useState(entry.description);
  const [pattern, setPattern] = useState(bankText.slice(0, RULE_PATTERN_MAX_LENGTH));
  const [applyAlways, setApplyAlways] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(patch: UpdateEntryRequest) {
    setIsSaving(true);
    setError(null);
    try {
      await onSubmit(patch);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Não foi possível salvar a revisão.",
      );
      setIsSaving(false);
    }
  }

  function handleSave(event: FormEvent) {
    event.preventDefault();
    const trimmed = description.trim();
    const categoryChanged = isExpense && categoryId !== (entry.categoryId ?? "");
    const descriptionChanged = trimmed !== entry.description.trim();
    if (!categoryChanged && !descriptionChanged) {
      void submit({ markReviewed: true });
      return;
    }
    const trimmedPattern = pattern.trim();
    const withRule = applyAlways && trimmedPattern.length >= 2;
    void submit({
      ...(categoryChanged ? { categoryId } : {}),
      ...(descriptionChanged ? { description: trimmed } : {}),
      ...(withRule && categoryChanged ? { applyCategoryRule: true } : {}),
      ...(withRule && descriptionChanged ? { applyDescriptionRule: true } : {}),
      ...(withRule ? { rulePattern: trimmedPattern } : {}),
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Revisar lançamento"
      className="dindin-sheet-overlay absolute inset-0 z-30 flex flex-col justify-end bg-ink/40"
    >
      <div className="dindin-safe-bottom-sheet max-h-[88%] overflow-y-auto rounded-t-[30px] border-t border-border bg-surface px-6 pt-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-[20px] font-bold tracking-[-0.02em] text-ink">
              {isExpense ? "Revisar gasto" : "Revisar ganho"}
            </h2>
            <p className="mt-0.5 text-[12px] font-semibold text-ink-muted tabular-nums">
              {formatDayMonth(entry.occurredOn)} ·{" "}
              {formatDisplayCurrency(entry.amountCents, hideValues)}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-ink-muted">Extrato: {bankText}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar revisão"
            className="dindin-card-frost inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-4 flex flex-col gap-3.5">
          <div>
            <label
              htmlFor="review-description"
              className="mb-1.5 block text-[12px] font-semibold text-ink-muted"
            >
              Apelido
            </label>
            <div className="dindin-auth-input flex h-[46px] items-center rounded-[14px] px-3.5">
              <input
                id="review-description"
                type="text"
                maxLength={120}
                placeholder={isExpense ? "Ex.: Diarista, Feira..." : "Ex.: Aluguel do quarto"}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                className="w-full bg-transparent text-[14px] font-medium text-ink outline-none placeholder:text-ink-muted"
              />
            </div>
          </div>

          {isExpense && (
            <div>
              <span className="mb-2 block text-[12px] font-semibold text-ink-muted">
                Categoria
              </span>
              <div className="grid grid-cols-2 gap-2">
                {categories.map((cat) => {
                  const palette = CATEGORY_FLAVORS[cat.flavor][theme];
                  const isSelected = categoryId === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setCategoryId(cat.id)}
                      className={`flex items-center gap-2.5 rounded-[14px] border px-3 py-2.5 text-left transition-all ${
                        isSelected
                          ? "border-accent-limao bg-accent-limao-soft/50"
                          : "border-border bg-ground hover:border-border-strong"
                      }`}
                    >
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px]"
                        style={{ backgroundColor: palette.softBg }}
                      >
                        <CategoryIcon icon={cat.icon} color={palette.iconColor} className="h-3.5 w-3.5" />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-ink">
                        {cat.name}
                      </span>
                      {isSelected && (
                        <Check className="h-3.5 w-3.5 shrink-0 text-accent-limao-text" strokeWidth={2.5} />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="dindin-card-frost flex flex-col gap-2 rounded-[14px] px-3.5 py-2.5">
            <label className="flex cursor-pointer items-center gap-2.5 text-[13px] font-medium text-ink">
              <input
                type="checkbox"
                checked={applyAlways}
                onChange={(event) => setApplyAlways(event.target.checked)}
                className="h-4 w-4 shrink-0 rounded accent-[var(--dindin-accent-limao)]"
              />
              <span>Aplicar sempre que aparecer</span>
            </label>
            {applyAlways && (
              <div>
                <label
                  htmlFor="review-pattern"
                  className="mb-1 block text-[11px] font-semibold text-ink-muted"
                >
                  Quando a descrição tiver
                </label>
                <input
                  id="review-pattern"
                  type="text"
                  maxLength={RULE_PATTERN_MAX_LENGTH}
                  value={pattern}
                  onChange={(event) => setPattern(event.target.value)}
                  className="dindin-auth-input h-[38px] w-full rounded-[10px] px-3 text-[13px] font-medium text-ink outline-none"
                />
              </div>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="dindin-error-banner flex items-center gap-2 rounded-[14px] px-3.5 py-2.5 text-[12px] font-medium"
            >
              <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={2} />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSaving}
            className="dindin-cta-primary mt-1 flex h-[50px] w-full items-center justify-center rounded-full text-[14px] font-semibold transition-opacity hover:opacity-95 disabled:opacity-60"
          >
            {isSaving ? "Salvando..." : "Salvar"}
          </button>

          <div className="flex items-center justify-center gap-5 pb-1">
            {isExpense && (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void submit({ markReviewed: true })}
                className="text-[13px] font-semibold text-ink disabled:opacity-60"
              >
                Manter em Outros
              </button>
            )}
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void submit({ isIgnored: true })}
              className="text-[13px] font-semibold text-ink-muted disabled:opacity-60"
            >
              Ignorar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
