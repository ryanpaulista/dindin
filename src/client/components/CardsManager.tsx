import {
  AlertCircle,
  Check,
  CreditCard,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useId, useState, type FormEvent } from "react";
import {
  CARD_COLORS,
  CARD_COLOR_IDS,
  createCardRequestSchema,
  type Card,
  type CardColorId,
  type CreateCardRequest,
  type DeleteCardResponse,
  type ThemeMode,
  type UpdateCardRequest,
} from "../../shared/index.ts";

export interface CardFormModalProps {
  open: boolean;
  theme: ThemeMode;
  mode: "create" | "edit";
  initialCard?: Card | null;
  existingNames?: readonly string[];
  onClose: () => void;
  onSubmit: (values: { name: string; color: CardColorId }) => Promise<Card>;
  onSaved?: (card: Card) => void;
}

/**
 * Modal para criar ou editar um Cartão com as 6 cores curadas (sem Limão).
 */
export function CardFormModal({
  open,
  theme,
  mode,
  initialCard = null,
  existingNames = [],
  onClose,
  onSubmit,
  onSaved,
}: CardFormModalProps) {
  const nameInputId = useId();
  const [name, setName] = useState("");
  const [color, setColor] = useState<CardColorId>("acai");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    if (mode === "edit" && initialCard) {
      setName(initialCard.name);
      setColor(initialCard.color);
    } else {
      setName("");
      setColor("acai");
    }
    setErrorMessage(null);
    setIsSubmitting(false);
  }, [open, mode, initialCard]);

  if (!open) {
    return null;
  }

  const title = mode === "create" ? "Novo cartão" : "Editar cartão";
  const submitLabel =
    mode === "create" ? "Criar cartão" : "Salvar alterações";
  const selectedColorHex = CARD_COLORS[color][theme];

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    const parsed = createCardRequestSchema.safeParse({ name, color });
    if (!parsed.success) {
      setErrorMessage(
        parsed.error.issues[0]?.message ?? "Informe um nome válido.",
      );
      return;
    }

    const normalizedCandidate = parsed.data.name.toLowerCase();
    const currentOwnName =
      mode === "edit" && initialCard
        ? initialCard.name.trim().toLowerCase()
        : null;

    const isLocalDuplicate = existingNames.some((existing) => {
      const normalized = existing.trim().toLowerCase();
      return normalized !== currentOwnName && normalized === normalizedCandidate;
    });

    if (isLocalDuplicate) {
      setErrorMessage("Já existe um cartão com esse nome.");
      return;
    }

    setIsSubmitting(true);
    try {
      const saved = await onSubmit(parsed.data);
      onSaved?.(saved);
      onClose();
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Não foi possível salvar o cartão.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="dindin-sheet-overlay absolute inset-0 z-30 flex flex-col justify-end bg-ink/40"
    >
      <div className="dindin-safe-bottom-sheet max-h-[90%] overflow-y-auto rounded-t-[30px] border-t border-border bg-surface px-6 pt-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-surface-frost"
              style={{ color: selectedColorHex }}
            >
              <CreditCard className="h-[18px] w-[18px]" strokeWidth={2} />
            </span>
            <h2 className="font-display text-[20px] font-bold tracking-[-0.02em] text-ink">
              {title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar formulário de cartão"
            className="dindin-card-frost inline-flex h-9 w-9 items-center justify-center rounded-full text-ink"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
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
              htmlFor={nameInputId}
              className="mb-1.5 block text-[12px] font-semibold text-ink-muted"
            >
              Nome do cartão
            </label>
            <div
              data-invalid={Boolean(errorMessage)}
              className="dindin-auth-input flex h-12 items-center rounded-[14px] px-3.5"
            >
              <input
                id={nameInputId}
                type="text"
                maxLength={40}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="Ex.: Nubank, Inter, Itaú"
                className="w-full bg-transparent text-[14px] font-medium text-ink placeholder:text-ink-muted focus:outline-none"
              />
            </div>
          </div>

          <div>
            <p className="mb-2 text-[12px] font-semibold text-ink-muted">
              Cor do cartão
            </p>
            <div
              role="radiogroup"
              aria-label="Cor do cartão"
              className="grid grid-cols-2 gap-2"
            >
              {CARD_COLOR_IDS.map((colorId) => {
                const spec = CARD_COLORS[colorId];
                const hex = spec[theme];
                const isSelected = color === colorId;

                return (
                  <button
                    key={colorId}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    aria-label={spec.label}
                    onClick={() => setColor(colorId)}
                    className="flex h-10 items-center justify-between rounded-[12px] px-3 text-left text-[13px] font-semibold transition-colors"
                    style={{
                      backgroundColor: isSelected
                        ? "var(--dindin-surface)"
                        : "var(--dindin-surface-frost)",
                      border: isSelected
                        ? `1.5px solid ${hex}`
                        : "1.5px solid transparent",
                      color: "var(--dindin-ink)",
                    }}
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="h-3 w-3 shrink-0 rounded-full"
                        style={{ backgroundColor: hex }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{spec.label}</span>
                    </span>
                    {isSelected && (
                      <Check
                        className="h-3.5 w-3.5 shrink-0"
                        color={hex}
                        strokeWidth={2.5}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="dindin-cta-primary flex h-[54px] w-full items-center justify-between rounded-full pl-[22px] pr-3 text-[15px] font-semibold transition-opacity hover:opacity-95 disabled:opacity-60"
          >
            <span>{isSubmitting ? "Salvando..." : submitLabel}</span>
            <span className="dindin-cta-badge inline-flex h-8 w-8 items-center justify-center rounded-full">
              <Check className="h-4 w-4" strokeWidth={2.4} />
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}

interface PendingCardDeleteState {
  card: Card;
  linkedCount: number;
  error: string | null;
  isSubmitting: boolean;
}

export interface CardsManagerProps {
  open: boolean;
  theme: ThemeMode;
  cards: readonly Card[];
  entryCounts: Record<string, number>;
  isLoading?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onCreateCard: (input: CreateCardRequest) => Promise<Card>;
  onUpdateCard: (cardId: string, patch: UpdateCardRequest) => Promise<Card>;
  onDeleteCard: (cardId: string) => Promise<DeleteCardResponse>;
}

/**
 * Modal Gerenciar cartões (UC-11):
 * lista cartões do usuário com contagem de gastos, cria, edita e exclui
 * desvinculando lançamentos e recorrências sem perda de histórico.
 */
export function CardsManager({
  open,
  theme,
  cards,
  entryCounts,
  isLoading = false,
  errorMessage = null,
  onClose,
  onCreateCard,
  onUpdateCard,
  onDeleteCard,
}: CardsManagerProps) {
  const [formState, setFormState] = useState<
    | { open: false }
    | { open: true; mode: "create" }
    | { open: true; mode: "edit"; card: Card }
  >({ open: false });
  const [pendingDelete, setPendingDelete] =
    useState<PendingCardDeleteState | null>(null);

  useEffect(() => {
    if (!open) {
      setFormState({ open: false });
      setPendingDelete(null);
    }
  }, [open]);

  if (!open) {
    return null;
  }

  const existingNames = cards.map((card) => card.name);

  const confirmDelete = async () => {
    if (!pendingDelete) {
      return;
    }
    setPendingDelete((prev) =>
      prev ? { ...prev, isSubmitting: true, error: null } : null,
    );

    try {
      await onDeleteCard(pendingDelete.card.id);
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
                  : "Não foi possível excluir o cartão.",
            }
          : null,
      );
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Gerenciar cartões"
      className="dindin-manager absolute inset-0 z-20 flex flex-col bg-ground"
    >
      <header className="flex items-center justify-between px-[22px] pt-6 pb-3">
        <div>
          <h1 className="font-display text-[22px] font-extrabold tracking-[-0.03em] text-ink">
            Gerenciar cartões
          </h1>
          <p className="mt-0.5 text-[12px] font-medium text-ink-muted">
            {cards.length === 1
              ? "1 cartão cadastrado"
              : `${cards.length} cartões cadastrados`}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar cartões"
          className="dindin-card-frost inline-flex h-9 w-9 items-center justify-center rounded-full text-ink"
        >
          <X className="h-4 w-4" strokeWidth={2} />
        </button>
      </header>

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-[22px] pb-6">
        {errorMessage && (
          <div
            role="alert"
            className="dindin-error-banner flex items-center gap-2 rounded-[14px] px-3.5 py-2.5 text-[13px] font-medium"
          >
            <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={2} />
            <span>{errorMessage}</span>
          </div>
        )}

        {isLoading && cards.length === 0 ? (
          <div className="space-y-2" aria-busy="true">
            <div className="h-14 animate-pulse rounded-[15px] bg-surface-frost" />
            <div className="h-14 animate-pulse rounded-[15px] bg-surface-frost" />
          </div>
        ) : cards.length === 0 ? (
          <div className="dindin-card-bordered rounded-[16px] px-5 py-6 text-center">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-[12px] bg-surface-frost text-ink-muted">
              <CreditCard className="h-5 w-5" strokeWidth={2} />
            </div>
            <p className="font-display text-[16px] font-bold text-ink">
              Nenhum cartão cadastrado
            </p>
            <p className="mt-1 text-[13px] leading-[1.45] text-ink-muted">
              Cadastre seus cartões para agrupar compras e assinaturas em uma
              fatura destrinchada por mês, sem dupla contagem.
            </p>
          </div>
        ) : (
          <ul data-testid="cards-manager-list" className="flex flex-col gap-2">
            {cards.map((card) => {
              const colorHex = CARD_COLORS[card.color][theme];
              const count = entryCounts[card.id] ?? 0;

              return (
                <li
                  key={card.id}
                  data-testid="cards-manager-row"
                  data-card-name={card.name}
                  className="dindin-card-bordered flex items-center justify-between rounded-[15px] px-[14px] py-[11px]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-surface-frost"
                      style={{ color: colorHex }}
                    >
                      <CreditCard className="h-4 w-4" strokeWidth={2} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: colorHex }}
                          aria-hidden="true"
                        />
                        <p className="truncate text-[14px] font-semibold leading-tight text-ink">
                          {card.name}
                        </p>
                      </div>
                      <p className="mt-0.5 text-[11px] font-medium text-ink-muted">
                        {count === 0
                          ? "Nenhum gasto vinculado"
                          : count === 1
                            ? "1 gasto vinculado"
                            : `${count} gastos vinculados`}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setFormState({ open: true, mode: "edit", card })
                      }
                      aria-label={`Editar cartão ${card.name}`}
                      className="dindin-card-frost inline-flex h-8 w-8 items-center justify-center rounded-full text-ink-muted transition-colors hover:text-ink"
                    >
                      <Pencil className="h-3.5 w-3.5" strokeWidth={2} />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingDelete({
                          card,
                          linkedCount: count,
                          error: null,
                          isSubmitting: false,
                        })
                      }
                      aria-label={`Excluir cartão ${card.name}`}
                      className="dindin-card-frost inline-flex h-8 w-8 items-center justify-center rounded-full text-ink-muted transition-colors hover:text-[var(--dindin-error-text)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="dindin-safe-bottom-sheet border-t border-border bg-ground px-[22px] pt-3">
        <button
          type="button"
          onClick={() => setFormState({ open: true, mode: "create" })}
          className="dindin-cta-primary flex h-[54px] w-full items-center justify-between rounded-full pl-[22px] pr-3 text-[15px] font-semibold transition-opacity hover:opacity-95"
        >
          <span>Novo cartão</span>
          <span className="dindin-cta-badge inline-flex h-8 w-8 items-center justify-center rounded-full">
            <Plus className="h-4 w-4" strokeWidth={2.4} />
          </span>
        </button>
      </div>

      <CardFormModal
        open={formState.open}
        theme={theme}
        mode={formState.open ? formState.mode : "create"}
        initialCard={
          formState.open && formState.mode === "edit" ? formState.card : null
        }
        existingNames={existingNames}
        onClose={() => setFormState({ open: false })}
        onSubmit={(values) => {
          if (formState.open && formState.mode === "edit") {
            return onUpdateCard(formState.card.id, values);
          }
          return onCreateCard(values);
        }}
      />

      {pendingDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Excluir ${pendingDelete.card.name}`}
          className="dindin-sheet-overlay absolute inset-0 z-30 flex flex-col justify-end bg-ink/40"
        >
          <div className="dindin-safe-bottom-sheet max-h-[85%] overflow-y-auto rounded-t-[30px] border-t border-border bg-surface px-6 pt-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-[19px] font-bold tracking-[-0.02em] text-ink">
                Excluir {pendingDelete.card.name}
              </h3>
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                aria-label="Cancelar exclusão"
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
              {pendingDelete.linkedCount > 0 ? (
                <>
                  Este cartão possui{" "}
                  <strong className="font-semibold text-ink">
                    {pendingDelete.linkedCount}{" "}
                    {pendingDelete.linkedCount === 1
                      ? "gasto vinculado"
                      : "gastos vinculados"}
                  </strong>
                  . Ao excluir, todos os lançamentos e lançamentos fixos serão{" "}
                  <strong className="font-semibold text-ink">
                    preservados como gastos diretos sem perda de histórico
                  </strong>
                  .
                </>
              ) : (
                <>
                  Ao excluir este cartão, eventuais lançamentos fixos ou gastos
                  vinculados serão{" "}
                  <strong className="font-semibold text-ink">
                    preservados como gastos diretos sem perda de histórico
                  </strong>
                  .
                </>
              )}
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
                onClick={() => void confirmDelete()}
                className="dindin-cta-primary h-12 flex-1 rounded-full text-[14px] font-semibold disabled:opacity-60"
              >
                {pendingDelete.isSubmitting
                  ? "Excluindo..."
                  : "Confirmar exclusão"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
