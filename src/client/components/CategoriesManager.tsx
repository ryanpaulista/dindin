import {
  AlertCircle,
  Check,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useId, useState, type FormEvent } from "react";
import {
  CATEGORY_FLAVORS,
  CATEGORY_FLAVOR_IDS,
  CURATED_CATEGORY_ICONS,
  createCategoryRequestSchema,
  type Category,
  type CategoryFlavorId,
  type CategoryIconId,
  type CreateCategoryRequest,
  type DeleteCategoryRequest,
  type DeleteCategoryResponse,
  type ThemeMode,
  type UpdateCategoryRequest,
} from "../../shared/index.ts";
import { ApiClientError } from "../adapters/http.ts";
import { CategoryIcon } from "./CategoryIcon.tsx";
import { formatDisplayCurrency, usePrivacyMode } from "./PrivacyContext.tsx";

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
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }
  return Math.round(parsed * 100);
}

function formatCentsForInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

const ICON_LABELS: Record<CategoryIconId, string> = {
  home: "Casa",
  "shopping-cart": "Mercado",
  car: "Carro",
  sparkles: "Brilho",
  repeat: "Repetir",
  utensils: "Alimentação",
  "heart-pulse": "Saúde",
  "graduation-cap": "Educação",
  shirt: "Roupas",
  "paw-print": "Pet",
  "gamepad-2": "Jogos",
  gift: "Presente",
  plane: "Viagem",
  smartphone: "Celular",
  briefcase: "Trabalho",
  coffee: "Café",
  dumbbell: "Academia",
  wrench: "Ferramentas",
  tag: "Etiqueta",
};

export interface CategoryFormModalProps {
  open: boolean;
  theme: ThemeMode;
  mode: "create" | "edit";
  initialCategory?: Category | null;
  existingNames?: readonly string[];
  onClose: () => void;
  onSubmit: (values: {
    name: string;
    icon: CategoryIconId;
    flavor: CategoryFlavorId;
    monthlyLimitCents?: number | null;
  }) => Promise<Category>;
  onSaved?: (category: Category) => void;
}

/**
 * Modal reutilizável para criar (+ Nova / + Nova categoria) ou editar uma Categoria.
 * Respeita estritamente a Flavor-Has-Meaning Rule (8 Sabores permitidos, nunca Limão).
 */
export function CategoryFormModal({
  open,
  theme,
  mode,
  initialCategory = null,
  existingNames = [],
  onClose,
  onSubmit,
  onSaved,
}: CategoryFormModalProps) {
  const nameInputId = useId();
  const limitInputId = useId();
  const [name, setName] = useState("");
  const [monthlyLimitInput, setMonthlyLimitInput] = useState("");
  const [icon, setIcon] = useState<CategoryIconId>("tag");
  const [flavor, setFlavor] = useState<CategoryFlavorId>("goiaba");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    if (mode === "edit" && initialCategory) {
      setName(initialCategory.name);
      setMonthlyLimitInput(
        initialCategory.monthlyLimitCents != null
          ? formatCentsForInput(initialCategory.monthlyLimitCents)
          : "",
      );
      setIcon(initialCategory.icon);
      setFlavor(initialCategory.flavor);
    } else {
      setName("");
      setMonthlyLimitInput("");
      setIcon("tag");
      setFlavor("goiaba");
    }
    setErrorMessage(null);
    setIsSubmitting(false);
  }, [open, mode, initialCategory]);

  if (!open) {
    return null;
  }

  const title = mode === "create" ? "Nova categoria" : "Editar categoria";
  const submitLabel =
    mode === "create" ? "Criar categoria" : "Salvar alterações";
  const selectedPalette = CATEGORY_FLAVORS[flavor][theme];

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedLimit = monthlyLimitInput.trim();
    let parsedLimitCents: number | null = null;
    if (trimmedLimit) {
      parsedLimitCents = parseBrAmountToCents(trimmedLimit);
      if (parsedLimitCents === null || parsedLimitCents <= 0) {
        setErrorMessage(
          "Informe um teto válido maior que zero ou deixe vazio.",
        );
        return;
      }
    }

    const limitField =
      mode === "edit"
        ? { monthlyLimitCents: parsedLimitCents }
        : parsedLimitCents !== null
          ? { monthlyLimitCents: parsedLimitCents }
          : {};

    const parsed = createCategoryRequestSchema.safeParse({
      name,
      icon,
      flavor,
      ...limitField,
    });
    if (!parsed.success) {
      setErrorMessage(
        parsed.error.issues[0]?.message ?? "Informe um nome válido.",
      );
      return;
    }

    const normalizedCandidate = parsed.data.name.toLowerCase();
    const currentOwnName =
      mode === "edit" && initialCategory
        ? initialCategory.name.trim().toLowerCase()
        : null;

    const isLocalDuplicate = existingNames.some((existing) => {
      const normalized = existing.trim().toLowerCase();
      return normalized !== currentOwnName && normalized === normalizedCandidate;
    });

    if (isLocalDuplicate) {
      setErrorMessage("Já existe uma categoria com esse nome.");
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
          : "Não foi possível salvar a categoria.",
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
              className="flex h-9 w-9 items-center justify-center rounded-[10px]"
              style={{ backgroundColor: selectedPalette.softBg }}
            >
              <CategoryIcon
                icon={icon}
                color={selectedPalette.iconColor}
                className="h-[18px] w-[18px]"
              />
            </span>
            <h2 className="font-display text-[20px] font-bold tracking-[-0.02em] text-ink">
              {title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar formulário de categoria"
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
              Nome da categoria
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
                placeholder="Ex.: Pet, Saúde, Educação"
                className="w-full bg-transparent text-[14px] font-medium text-ink placeholder:text-ink-muted focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor={limitInputId}
              className="mb-1.5 block text-[12px] font-semibold text-ink-muted"
            >
              Teto mensal (opcional)
            </label>
            <div className="dindin-auth-input flex h-12 items-center gap-2 rounded-[14px] px-3.5">
              <span
                aria-hidden="true"
                className="text-[13px] font-semibold text-ink-soft"
              >
                R$
              </span>
              <input
                id={limitInputId}
                type="text"
                inputMode="decimal"
                value={monthlyLimitInput}
                onChange={(event) => {
                  setMonthlyLimitInput(event.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="Ex.: 1.200,00"
                className="w-full bg-transparent text-[14px] font-medium text-ink tabular-nums placeholder:text-ink-muted focus:outline-none"
              />
            </div>
          </div>

          <div>
            <p className="mb-2 text-[12px] font-semibold text-ink-muted">
              Sabor
            </p>
            <div
              role="radiogroup"
              aria-label="Sabor"
              className="grid grid-cols-2 gap-2"
            >
              {CATEGORY_FLAVOR_IDS.map((flavorId) => {
                const spec = CATEGORY_FLAVORS[flavorId];
                const palette = spec[theme];
                const isSelected = flavor === flavorId;

                return (
                  <button
                    key={flavorId}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    aria-label={spec.label}
                    onClick={() => setFlavor(flavorId)}
                    className="flex h-10 items-center justify-between rounded-[12px] px-3 text-left text-[13px] font-semibold transition-colors"
                    style={{
                      backgroundColor: isSelected
                        ? palette.softBg
                        : "var(--dindin-surface-frost)",
                      border: isSelected
                        ? `1.5px solid ${palette.color}`
                        : "1.5px solid transparent",
                      color: "var(--dindin-ink)",
                    }}
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="h-3 w-3 shrink-0 rounded-full"
                        style={{ backgroundColor: palette.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{spec.label}</span>
                    </span>
                    {isSelected && (
                      <Check
                        className="h-3.5 w-3.5 shrink-0"
                        color={palette.iconColor}
                        strokeWidth={2.5}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="mb-2 text-[12px] font-semibold text-ink-muted">
              Ícone
            </p>
            <div className="grid grid-cols-6 gap-2">
              {CURATED_CATEGORY_ICONS.map((iconId) => {
                const isSelected = icon === iconId;
                return (
                  <button
                    key={iconId}
                    type="button"
                    aria-label={ICON_LABELS[iconId]}
                    aria-pressed={isSelected}
                    onClick={() => setIcon(iconId)}
                    className="flex h-10 items-center justify-center rounded-[11px] transition-colors"
                    style={{
                      backgroundColor: isSelected
                        ? selectedPalette.softBg
                        : "var(--dindin-surface-frost)",
                      border: isSelected
                        ? `1.5px solid ${selectedPalette.color}`
                        : "1.5px solid transparent",
                    }}
                  >
                    <CategoryIcon
                      icon={iconId}
                      color={
                        isSelected
                          ? selectedPalette.iconColor
                          : "var(--dindin-ink-muted)"
                      }
                      className="h-[17px] w-[17px]"
                    />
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

type DeleteTargetSelection =
  | { kind: "category"; categoryId: string }
  | { kind: "outros" };

interface PendingDeleteState {
  category: Category;
  linkedCount: number;
  selection: DeleteTargetSelection | null;
  error: string | null;
  isSubmitting: boolean;
}

export interface CategoriesManagerProps {
  open: boolean;
  theme: ThemeMode;
  categories: readonly Category[];
  entryCounts: Record<string, number>;
  isLoading?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onCreateCategory: (input: CreateCategoryRequest) => Promise<Category>;
  onUpdateCategory: (
    categoryId: string,
    patch: UpdateCategoryRequest,
  ) => Promise<Category>;
  onDeleteCategory: (
    categoryId: string,
    options?: DeleteCategoryRequest,
  ) => Promise<DeleteCategoryResponse>;
}

/**
 * Tela/Modal Gerenciar categorias (UC-07):
 * lista categorias com contagem, cria, edita e exclui com reatribuição atômica.
 */
export function CategoriesManager({
  open,
  theme,
  categories,
  entryCounts,
  isLoading = false,
  errorMessage = null,
  onClose,
  onCreateCategory,
  onUpdateCategory,
  onDeleteCategory,
}: CategoriesManagerProps) {
  const { hideValues } = usePrivacyMode();
  const [formState, setFormState] = useState<
    | { open: false }
    | { open: true; mode: "create" }
    | { open: true; mode: "edit"; category: Category }
  >({ open: false });

  const [pendingDelete, setPendingDelete] = useState<PendingDeleteState | null>(
    null,
  );

  useEffect(() => {
    if (!open) {
      setFormState({ open: false });
      setPendingDelete(null);
    }
  }, [open]);

  if (!open) {
    return null;
  }

  const isLastCategory = categories.length <= 1;
  const existingNames = categories.map((cat) => cat.name);

  const openDeleteDialog = (category: Category) => {
    if (isLastCategory) {
      return;
    }
    const linkedCount = entryCounts[category.id] ?? 0;
    const otherCategories = categories.filter((c) => c.id !== category.id);
    const existingOutros = otherCategories.find(
      (c) => c.name.trim().toLowerCase() === "outros",
    );

    const defaultSelection: DeleteTargetSelection | null =
      linkedCount > 0
        ? existingOutros
          ? { kind: "category", categoryId: existingOutros.id }
          : category.name.trim().toLowerCase() !== "outros"
            ? { kind: "outros" }
            : otherCategories[0]
              ? { kind: "category", categoryId: otherCategories[0].id }
              : null
        : null;

    setPendingDelete({
      category,
      linkedCount,
      selection: defaultSelection,
      error: null,
      isSubmitting: false,
    });
  };

  const confirmDelete = async () => {
    if (!pendingDelete) {
      return;
    }

    const { category, linkedCount, selection } = pendingDelete;
    let options: DeleteCategoryRequest | undefined;

    if (linkedCount > 0) {
      if (!selection) {
        setPendingDelete((prev) =>
          prev
            ? {
                ...prev,
                error:
                  "Escolha outra categoria ou Outros antes de excluir esta categoria.",
              }
            : null,
        );
        return;
      }
      options =
        selection.kind === "outros"
          ? { useOutros: true }
          : { reassignToCategoryId: selection.categoryId };
    }

    setPendingDelete((prev) =>
      prev ? { ...prev, isSubmitting: true, error: null } : null,
    );

    try {
      await onDeleteCategory(category.id, options);
      setPendingDelete(null);
    } catch (error) {
      if (
        error instanceof ApiClientError &&
        error.code === "REASSIGNMENT_REQUIRED"
      ) {
        const serverCount = error.linkedEntriesCount ?? 1;
        const otherCategories = categories.filter((c) => c.id !== category.id);
        const existingOutros = otherCategories.find(
          (c) => c.name.trim().toLowerCase() === "outros",
        );
        setPendingDelete((prev) =>
          prev
            ? {
                ...prev,
                linkedCount: serverCount,
                selection: existingOutros
                  ? { kind: "category", categoryId: existingOutros.id }
                  : category.name.trim().toLowerCase() !== "outros"
                    ? { kind: "outros" }
                    : otherCategories[0]
                      ? { kind: "category", categoryId: otherCategories[0].id }
                      : null,
                isSubmitting: false,
                error: error.message,
              }
            : null,
        );
        return;
      }

      setPendingDelete((prev) =>
        prev
          ? {
              ...prev,
              isSubmitting: false,
              error:
                error instanceof Error
                  ? error.message
                  : "Não foi possível excluir a categoria.",
            }
          : null,
      );
    }
  };

  const renderDeleteDialog = () => {
    if (!pendingDelete) {
      return null;
    }

    const { category, linkedCount, selection, error, isSubmitting } =
      pendingDelete;
    const otherCategories = categories.filter((c) => c.id !== category.id);
    const hasExistingOutros = otherCategories.some(
      (c) => c.name.trim().toLowerCase() === "outros",
    );
    const canOfferAutoOutros =
      !hasExistingOutros &&
      category.name.trim().toLowerCase() !== "outros";
    const cupuacuPalette = CATEGORY_FLAVORS.cupuacu[theme];

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Excluir ${category.name}`}
        className="dindin-sheet-overlay absolute inset-0 z-30 flex flex-col justify-end bg-ink/40"
      >
        <div className="dindin-safe-bottom-sheet max-h-[85%] overflow-y-auto rounded-t-[30px] border-t border-border bg-surface px-6 pt-5">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-[19px] font-bold tracking-[-0.02em] text-ink">
              Excluir {category.name}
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

          {error && (
            <div
              role="alert"
              className="dindin-error-banner mt-3 flex items-center gap-2 rounded-[14px] px-3.5 py-2.5 text-[13px] font-medium"
            >
              <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={2} />
              <span>{error}</span>
            </div>
          )}

          {linkedCount > 0 ? (
            <>
              <p className="mt-3 text-[13px] leading-[1.45] text-ink-muted">
                Esta categoria possui{" "}
                <strong className="font-semibold text-ink">
                  {linkedCount}{" "}
                  {linkedCount === 1 ? "item vinculado" : "itens vinculados"}
                </strong>
                . Escolha para onde movê-los antes de excluir:
              </p>

              <div
                role="radiogroup"
                aria-label="Destino dos lançamentos"
                className="mt-3 flex flex-col gap-2"
              >
                {canOfferAutoOutros && (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={selection?.kind === "outros"}
                    onClick={() =>
                      setPendingDelete((prev) =>
                        prev ? { ...prev, selection: { kind: "outros" } } : null,
                      )
                    }
                    className="flex items-center justify-between rounded-[14px] px-3.5 py-2.5 text-left transition-colors"
                    style={{
                      backgroundColor:
                        selection?.kind === "outros"
                          ? cupuacuPalette.softBg
                          : "var(--dindin-surface-frost)",
                      border:
                        selection?.kind === "outros"
                          ? `1.5px solid ${cupuacuPalette.color}`
                          : "1.5px solid transparent",
                    }}
                  >
                    <span className="flex items-center gap-2.5">
                      <span
                        className="flex h-8 w-8 items-center justify-center rounded-[9px]"
                        style={{ backgroundColor: cupuacuPalette.softBg }}
                      >
                        <CategoryIcon
                          icon="tag"
                          color={cupuacuPalette.iconColor}
                          className="h-4 w-4"
                        />
                      </span>
                      <span>
                        <span className="block text-[13px] font-semibold text-ink">
                          Outros (Cupuaçu)
                        </span>
                        <span className="block text-[11px] text-ink-muted">
                          Criada automaticamente para receber os itens
                        </span>
                      </span>
                    </span>
                    {selection?.kind === "outros" && (
                      <Check
                        className="h-4 w-4 shrink-0"
                        color={cupuacuPalette.iconColor}
                        strokeWidth={2.5}
                      />
                    )}
                  </button>
                )}

                {otherCategories.map((candidate) => {
                  const palette = CATEGORY_FLAVORS[candidate.flavor][theme];
                  const isSelected =
                    selection?.kind === "category" &&
                    selection.categoryId === candidate.id;

                  return (
                    <button
                      key={candidate.id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() =>
                        setPendingDelete((prev) =>
                          prev
                            ? {
                                ...prev,
                                selection: {
                                  kind: "category",
                                  categoryId: candidate.id,
                                },
                              }
                            : null,
                        )
                      }
                      className="flex items-center justify-between rounded-[14px] px-3.5 py-2.5 text-left transition-colors"
                      style={{
                        backgroundColor: isSelected
                          ? palette.softBg
                          : "var(--dindin-surface-frost)",
                        border: isSelected
                          ? `1.5px solid ${palette.color}`
                          : "1.5px solid transparent",
                      }}
                    >
                      <span className="flex items-center gap-2.5">
                        <span
                          className="flex h-8 w-8 items-center justify-center rounded-[9px]"
                          style={{ backgroundColor: palette.softBg }}
                        >
                          <CategoryIcon
                            icon={candidate.icon}
                            color={palette.iconColor}
                            className="h-4 w-4"
                          />
                        </span>
                        <span className="text-[13px] font-semibold text-ink">
                          {candidate.name}
                          {candidate.name.trim().toLowerCase() === "outros"
                            ? " (Cupuaçu)"
                            : ""}
                        </span>
                      </span>
                      {isSelected && (
                        <Check
                          className="h-4 w-4 shrink-0"
                          color={palette.iconColor}
                          strokeWidth={2.5}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <p className="mt-3 text-[13px] leading-[1.45] text-ink-muted">
              Esta categoria não possui lançamentos vinculados e pode ser
              removida com segurança.
            </p>
          )}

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
              disabled={isSubmitting}
              onClick={() => void confirmDelete()}
              className="dindin-cta-primary h-12 flex-1 rounded-full text-[14px] font-semibold disabled:opacity-60"
            >
              {isSubmitting
                ? "Excluindo..."
                : linkedCount > 0
                  ? "Mover e excluir"
                  : "Confirmar exclusão"}
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Gerenciar categorias"
      className="dindin-manager absolute inset-0 z-20 flex flex-col bg-ground"
    >
      <header className="flex items-center justify-between px-[22px] pt-6 pb-3">
        <div>
          <h1 className="font-display text-[22px] font-extrabold tracking-[-0.03em] text-ink">
            Gerenciar categorias
          </h1>
          <p className="mt-0.5 text-[12px] font-medium text-ink-muted">
            {categories.length}{" "}
            {categories.length === 1 ? "categoria ativa" : "categorias ativas"}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar categorias"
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

        {isLastCategory && (
          <div className="dindin-card-frost rounded-[14px] px-3.5 py-2.5 text-[12px] font-medium text-ink-muted">
            Você precisa manter pelo menos uma categoria ativa.
          </div>
        )}

        {isLoading && categories.length === 0 ? (
          <div className="space-y-2" aria-busy="true">
            <div className="h-14 animate-pulse rounded-[15px] bg-surface-frost" />
            <div className="h-14 animate-pulse rounded-[15px] bg-surface-frost" />
          </div>
        ) : (
          <ul
            data-testid="categories-manager-list"
            className="flex flex-col gap-2"
          >
            {categories.map((category) => {
              const palette = CATEGORY_FLAVORS[category.flavor][theme];
              const count = entryCounts[category.id] ?? 0;

              return (
                <li
                  key={category.id}
                  data-testid="categories-manager-row"
                  data-category-name={category.name}
                  className="dindin-card-bordered flex items-center justify-between rounded-[15px] px-[14px] py-[11px]"
                >
                  <div className="flex min-w-0 items-center gap-3">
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
                      <p className="truncate text-[14px] font-semibold leading-tight text-ink">
                        {category.name}
                      </p>
                      <p className="mt-0.5 text-[11px] font-medium text-ink-muted">
                        {count} {count === 1 ? "lançamento" : "lançamentos"}
                      </p>
                      {category.monthlyLimitCents != null && (
                        <p className="mt-0.5 text-[11px] font-medium text-ink-muted tabular-nums">
                          Teto:{" "}
                          {formatDisplayCurrency(
                            category.monthlyLimitCents,
                            hideValues,
                          )}
                          /mês
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={`Editar ${category.name}`}
                      onClick={() =>
                        setFormState({ open: true, mode: "edit", category })
                      }
                      className="dindin-card-frost inline-flex h-8 w-8 items-center justify-center rounded-full text-ink-muted transition-colors hover:text-ink"
                    >
                      <Pencil className="h-3.5 w-3.5" strokeWidth={2} />
                    </button>

                    <button
                      type="button"
                      disabled={isLastCategory}
                      aria-label={`Excluir ${category.name}`}
                      onClick={() => openDeleteDialog(category)}
                      className="dindin-card-frost inline-flex h-8 w-8 items-center justify-center rounded-full text-ink-muted transition-colors hover:text-[var(--dindin-error-text)] disabled:cursor-not-allowed disabled:opacity-40"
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
          <span>Nova categoria</span>
          <span className="dindin-cta-badge inline-flex h-8 w-8 items-center justify-center rounded-full">
            <Plus className="h-4 w-4" strokeWidth={2.4} />
          </span>
        </button>
      </div>

      {formState.open && (
        <CategoryFormModal
          open
          theme={theme}
          mode={formState.mode}
          initialCategory={
            formState.mode === "edit" ? formState.category : null
          }
          existingNames={existingNames}
          onClose={() => setFormState({ open: false })}
          onSubmit={(values) =>
            formState.mode === "create"
              ? onCreateCategory(values)
              : onUpdateCategory(formState.category.id, values)
          }
        />
      )}

      {renderDeleteDialog()}
    </div>
  );
}
