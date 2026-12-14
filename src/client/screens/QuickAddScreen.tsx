import {
  Check,
  ChevronLeft,
  CreditCard,
  Delete,
  Plus,
  Repeat,
} from "lucide-react";
import { useEffect, useState, type KeyboardEvent } from "react";
import {
  CARD_COLORS,
  CATEGORY_FLAVORS,
  type Card,
  type Category,
  type CreateEntryRequest,
  type EntryKind,
  type ThemeMode,
} from "../../shared/index.ts";
import { CategoryIcon } from "../components/CategoryIcon.tsx";
import { CurrencyDisplay } from "../components/CurrencyDisplay.tsx";
import {
  formatDisplayCurrency,
  usePrivacyMode,
} from "../components/PrivacyContext.tsx";

export interface QuickAddScreenProps {
  categories: readonly Category[];
  cards?: readonly Card[];
  currentSobraCents: number;
  theme: ThemeMode;
  referenceDate?: Date;
  initialSelectedCategoryId?: string | null;
  initialSelectedCardId?: string | null;
  onCreateCategory?: () => void;
  onBack: () => void;
  onSubmit: (payload: CreateEntryRequest) => Promise<void> | void;
}

const MAX_DIGITS = 9;

const KEYPAD_KEYS = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "00",
  "0",
  "backspace",
] as const;

function toIsoDateUTC(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function appendKeypadDigits(current: string, input: string): string {
  if (current.length >= MAX_DIGITS) {
    return current;
  }
  if (current === "" && (input === "0" || input === "00")) {
    return "";
  }
  const combined = `${current}${input}`.slice(0, MAX_DIGITS);
  return combined.replace(/^0+/, "");
}

/**
 * 03 · Lançar Gasto / Ganho Extra com prévia ao vivo da Sobra (UC-04, UC-05 / DESIGN.md).
 */
export function QuickAddScreen({
  categories,
  cards = [],
  currentSobraCents,
  theme,
  referenceDate,
  initialSelectedCategoryId = null,
  initialSelectedCardId = null,
  onCreateCategory,
  onBack,
  onSubmit,
}: QuickAddScreenProps) {
  const { hideValues } = usePrivacyMode();
  const todayIso = toIsoDateUTC(referenceDate ?? new Date());

  const [kind, setKind] = useState<EntryKind>("expense");
  const [digits, setDigits] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(
    initialSelectedCategoryId,
  );
  const [selectedCardId, setSelectedCardId] = useState<string | null>(
    initialSelectedCardId,
  );
  const [description, setDescription] = useState("");
  const [occurredOn, setOccurredOn] = useState(todayIso);
  const [isFixed, setIsFixed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (initialSelectedCategoryId) {
      setSelectedCategoryId(initialSelectedCategoryId);
    }
  }, [initialSelectedCategoryId]);

  useEffect(() => {
    setSelectedCardId(initialSelectedCardId ?? null);
  }, [initialSelectedCardId]);

  const amountCents = digits ? Number(digits) : 0;
  const isCardInvoiceExpense = kind === "expense" && selectedCardId !== null;
  const projectedSobraCents =
    kind === "expense"
      ? isCardInvoiceExpense
        ? currentSobraCents
        : currentSobraCents - amountCents
      : currentSobraCents + amountCents;
  const isNegativePreview = projectedSobraCents < 0;

  const canSave =
    !isSubmitting &&
    amountCents > 0 &&
    Boolean(occurredOn) &&
    (kind === "income" || Boolean(selectedCategoryId));

  const handleKeypadPress = (key: (typeof KEYPAD_KEYS)[number]) => {
    setErrorMessage(null);
    if (key === "backspace") {
      setDigits((prev) => prev.slice(0, -1));
      return;
    }
    setDigits((prev) => appendKeypadDigits(prev, key));
  };

  const handleContainerKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT")
    ) {
      return;
    }

    if (/^\d$/.test(event.key)) {
      event.preventDefault();
      setErrorMessage(null);
      setDigits((prev) => appendKeypadDigits(prev, event.key));
    } else if (event.key === "Backspace") {
      event.preventDefault();
      setErrorMessage(null);
      setDigits((prev) => prev.slice(0, -1));
    }
  };

  const handleKindChange = (nextKind: EntryKind) => {
    setKind(nextKind);
    setErrorMessage(null);
  };

  const handleSubmit = async () => {
    if (!canSave) {
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const trimmedDescription = description.trim();
      const payload: CreateEntryRequest =
        kind === "expense"
          ? {
              kind: "expense",
              amountCents,
              occurredOn,
              categoryId: selectedCategoryId,
              ...(selectedCardId ? { cardId: selectedCardId } : {}),
              ...(trimmedDescription
                ? { description: trimmedDescription }
                : {}),
              ...(isFixed ? { isFixed: true } : {}),
            }
          : {
              kind: "income",
              amountCents,
              occurredOn,
              ...(trimmedDescription
                ? { description: trimmedDescription }
                : {}),
              ...(isFixed ? { isFixed: true } : {}),
            };

      await onSubmit(payload);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Não foi possível salvar o lançamento.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const sortedCategories = [...categories].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );
  const isToday = occurredOn === todayIso;

  return (
    <div
      className="dindin-safe-bottom-dock mx-auto flex w-full max-w-[900px] min-h-0 flex-1 flex-col px-[22px] pt-5 md:grid md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] md:grid-rows-[auto_auto_minmax(0,1fr)] md:gap-x-8 md:px-8 md:pt-8"
      onKeyDown={handleContainerKeyDown}
    >
      {/* Cabeçalho: Voltar + Chave segmentada Gasto | Ganho */}
      <header className="flex shrink-0 items-center justify-between gap-3 md:col-span-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="Voltar ao painel"
          className="dindin-card-frost inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink transition-opacity hover:opacity-85 active:scale-95"
        >
          <ChevronLeft className="h-[18px] w-[18px]" strokeWidth={2.2} />
        </button>

        <div
          role="tablist"
          aria-label="Tipo de lançamento"
          className="dindin-card-frost inline-flex rounded-full p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={kind === "expense"}
            onClick={() => handleKindChange("expense")}
            className={`rounded-full px-5 py-1.5 text-[13px] font-semibold transition-colors ${
              kind === "expense"
                ? "bg-surface text-ink"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            Gasto
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={kind === "income"}
            onClick={() => handleKindChange("income")}
            className={`rounded-full px-5 py-1.5 text-[13px] font-semibold transition-colors ${
              kind === "income"
                ? "bg-surface text-ink"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            Ganho
          </button>
        </div>

        <div className="w-9 shrink-0" aria-hidden="true" />
      </header>

      {/* Valor monumental com Centavos Recede + cursor Limão + pílula ao vivo */}
      <section className="mt-4 flex shrink-0 flex-col items-center pb-2 md:col-span-2 md:mb-6">
        <div className="flex items-center justify-center gap-1.5">
          <CurrencyDisplay
            cents={amountCents}
            testId="quick-add-amount"
            masked={false}
            className="text-[52px] leading-none tracking-[-0.04em]"
          />
          <span
            aria-hidden="true"
            className="h-[44px] w-[2px] rounded-full bg-accent-limao"
          />
        </div>

        <div
          data-testid="quick-add-preview"
          data-negative={isNegativePreview ? "true" : "false"}
          className={`mt-3 inline-flex items-center rounded-full px-3.5 py-1.5 text-[12px] font-semibold tabular-nums transition-colors ${
            isNegativePreview
              ? "dindin-badge-goiaba"
              : "bg-accent-limao-soft text-accent-limao-text"
          }`}
        >
          <span>
            Sobra após lançar:{" "}
            {formatDisplayCurrency(projectedSobraCents, hideValues)}
          </span>
        </div>
      </section>

      {/* Área intermediária rolável em 390×844 para nunca cortar Salvar gasto com 6+ categorias e cartões */}
      <div
        data-testid="quick-add-scroll-area"
        className="min-h-0 flex-1 overflow-y-auto py-1"
      >
        {/* Grade 3x2 de chips de Categoria (exibida apenas em Gasto) */}
        {kind === "expense" && (
          <section className="mt-2" aria-label="Categorias">
          <div className="grid grid-cols-3 gap-2">
            {sortedCategories.map((category) => {
              const isSelected = selectedCategoryId === category.id;
              const palette = CATEGORY_FLAVORS[category.flavor][theme];

              return (
                <button
                  key={category.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    setErrorMessage(null);
                    setSelectedCategoryId(category.id);
                  }}
                  style={
                    isSelected
                      ? {
                          backgroundColor: palette.softBg,
                          border: `1.5px solid ${palette.color}`,
                        }
                      : undefined
                  }
                  className={`flex h-[42px] items-center gap-1.5 rounded-[13px] px-2.5 text-left text-[12px] transition-colors active:scale-[0.98] ${
                    isSelected
                      ? "font-bold text-ink"
                      : "dindin-card-bordered font-semibold text-ink hover:border-border-strong"
                  }`}
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: palette.color }}
                    aria-hidden="true"
                  />
                  <CategoryIcon
                    icon={category.icon}
                    color={palette.iconColor}
                    className="h-3.5 w-3.5 shrink-0"
                    strokeWidth={2}
                  />
                  <span className="min-w-0 flex-1 truncate">
                    {category.name}
                  </span>
                  {isSelected && (
                    <Check
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: palette.iconColor }}
                      strokeWidth={2.4}
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}

            {onCreateCategory && (
              <button
                type="button"
                onClick={onCreateCategory}
                aria-label="Nova categoria"
                className="flex h-[42px] items-center justify-center gap-1 rounded-[13px] border border-border-strong bg-surface-frost px-2.5 text-[12px] font-semibold text-ink transition-opacity hover:opacity-85 active:scale-[0.98]"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
                <span>Nova</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* Descrição opcional + Seletor de data (padrão Hoje) */}
      <section className="mt-3.5 flex items-center gap-2">
        <div className="dindin-auth-input flex h-[44px] min-w-0 flex-1 items-center rounded-[14px] px-3.5">
          <input
            type="text"
            aria-label="Descrição"
            placeholder="Descrição (opcional)"
            maxLength={120}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className="w-full bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-muted"
          />
        </div>

        <div className="dindin-auth-input flex h-[44px] shrink-0 items-center gap-1.5 rounded-[14px] px-3">
          {isToday ? (
            <span className="rounded-full bg-accent-limao-soft px-2 py-0.5 text-[11px] font-semibold text-accent-limao-text">
              Hoje
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setOccurredOn(todayIso)}
              className="rounded-full bg-surface-frost px-2 py-0.5 text-[11px] font-semibold text-ink-muted hover:text-ink"
            >
              Hoje
            </button>
          )}
          <input
            type="date"
            aria-label="Data do lançamento"
            value={occurredOn}
            onChange={(event) => {
              if (event.target.value) {
                setOccurredOn(event.target.value);
              }
            }}
            className="w-[106px] bg-transparent text-[12px] font-semibold text-ink outline-none"
          />
        </div>
      </section>

      {/* Seletor opcional de Cartão (exibido em Gasto quando há cartões cadastrados) */}
      {kind === "expense" && cards.length > 0 && (
        <section className="mt-2.5" aria-label="Cartão">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-pressed={selectedCardId === null}
              onClick={() => {
                setErrorMessage(null);
                setSelectedCardId(null);
              }}
              className={`inline-flex h-[34px] items-center gap-1.5 rounded-full px-3 text-[12px] transition-colors ${
                selectedCardId === null
                  ? "dindin-card-frost font-bold text-ink"
                  : "dindin-card-bordered font-medium text-ink-muted hover:text-ink"
              }`}
            >
              <CreditCard className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
              <span>Sem cartão</span>
            </button>

            {cards.map((card) => {
              const isSelected = selectedCardId === card.id;
              const cardColor = CARD_COLORS[card.color][theme];
              return (
                <button
                  key={card.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    setErrorMessage(null);
                    setSelectedCardId(card.id);
                  }}
                  style={
                    isSelected
                      ? {
                          border: `1.5px solid ${cardColor}`,
                          backgroundColor: "var(--dindin-surface)",
                        }
                      : undefined
                  }
                  className={`inline-flex h-[34px] items-center gap-1.5 rounded-full px-3 text-[12px] transition-colors ${
                    isSelected
                      ? "font-bold text-ink"
                      : "dindin-card-bordered font-semibold text-ink hover:border-border-strong"
                  }`}
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: cardColor }}
                    aria-hidden="true"
                  />
                  <span className="truncate max-w-[110px]">{card.name}</span>
                  {isSelected && (
                    <Check
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: cardColor }}
                      strokeWidth={2.4}
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Controle Fixo (repete todo mês) disponível em Gasto e Ganho */}
      <section className="mt-2.5">
        <button
          type="button"
          role="switch"
          aria-checked={isFixed}
          onClick={() => setIsFixed((prev) => !prev)}
          className={`flex h-[44px] w-full items-center justify-between rounded-[14px] px-3.5 text-left transition-colors active:scale-[0.99] ${
            isFixed
              ? "bg-accent-limao-soft text-accent-limao-text"
              : "dindin-card-frost text-ink"
          }`}
        >
          <span className="inline-flex items-center gap-2 text-[13px] font-semibold">
            <Repeat
              className={`h-4 w-4 shrink-0 ${
                isFixed ? "text-accent-limao-text" : "text-ink-muted"
              }`}
              strokeWidth={2.1}
            />
            <span>Fixo (repete todo mês)</span>
          </span>

          <span
            aria-hidden="true"
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
              isFixed ? "bg-accent-limao" : "bg-border-strong"
            }`}
          >
            <span
              className={`h-4 w-4 rounded-full bg-surface transition-transform ${
                isFixed ? "translate-x-4" : "translate-x-0"
              }`}
            />
          </span>
        </button>
      </section>

      {errorMessage && (
        <div
          role="alert"
          className="dindin-error-banner mt-2.5 rounded-[14px] px-3.5 py-2.5 text-[12px] font-semibold"
        >
          {errorMessage}
        </div>
      )}
      </div>

      {/* Teclado numérico tátil + CTA fixados na base do shell 390×844 */}
      <div className="shrink-0 pt-2.5 md:overflow-y-auto">
        <section
          role="group"
          aria-label="Teclado numérico"
          className="grid grid-cols-3 gap-1.5"
        >
          {KEYPAD_KEYS.map((key) => {
            if (key === "backspace") {
              return (
                <button
                  key={key}
                  type="button"
                  aria-label="Apagar dígito"
                  onClick={() => handleKeypadPress("backspace")}
                  className="dindin-card-frost flex h-[46px] items-center justify-center rounded-[14px] text-ink transition-transform active:scale-95"
                >
                  <Delete className="h-5 w-5" strokeWidth={2} />
                </button>
              );
            }

            return (
              <button
                key={key}
                type="button"
                onClick={() => handleKeypadPress(key)}
                className="dindin-card-frost flex h-[46px] items-center justify-center rounded-[14px] font-display text-[20px] font-bold text-ink transition-transform active:scale-95"
              >
                {key}
              </button>
            );
          })}
        </section>

        {/* CTA Primário */}
        <button
          type="button"
          disabled={!canSave}
          onClick={() => void handleSubmit()}
          className="dindin-cta-primary mt-2.5 flex h-[54px] w-full items-center justify-center rounded-full text-[15px] font-semibold transition-opacity hover:opacity-95 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
        >
          {isSubmitting
            ? "Salvando..."
            : kind === "expense"
              ? "Salvar gasto"
              : "Salvar ganho"}
        </button>
      </div>
    </div>
  );
}
