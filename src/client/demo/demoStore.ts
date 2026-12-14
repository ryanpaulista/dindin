import {
  CATEGORY_FLAVORS,
  DEFAULT_CATEGORIES,
  clampDateToCompetencia,
  clampDayToCompetencia,
  createCardRequestSchema,
  createCategoryRequestSchema,
  createEntryRequestSchema,
  createReserveRequestSchema,
  deleteCategoryRequestSchema,
  formatCurrencyBRL,
  shiftCompetencia,
  summarizeCompetencia,
  updateCardRequestSchema,
  updateCategoryRequestSchema,
  updateEntryRequestSchema,
  updateReserveRequestSchema,
  type Card,
  type Category,
  type CategoryBreakdownItem,
  type CategoryFlavorId,
  type Competencia,
  type CreateCardRequest,
  type CreateCategoryRequest,
  type CreateEntryRequest,
  type CreateReserveRequest,
  type DeleteCardResponse,
  type DeleteCategoryRequest,
  type DeleteCategoryResponse,
  type DeleteReserveResponse,
  type Entry,
  type EntrySplit,
  type InvoiceItem,
  type InvoiceSummary,
  type MascotFlavorId,
  type MonthSummaryResponse,
  type Profile,
  type Recurrence,
  type RecurrenceException,
  type RecurrenceScope,
  type Reserve,
  type ReservesListResponse,
  type ThemeMode,
  type UpdateCardRequest,
  type UpdateCategoryRequest,
  type UpdateEntryRequest,
  type UpdateReserveRequest,
} from "../../shared/index.ts";
import { ApiClientError } from "../adapters/http.ts";

export const DEMO_STORAGE_KEY = "dindin:demo-state";
export const DEMO_DEFAULT_COMPETENCIA: Competencia = "2026-12";

export interface DemoState {
  version: 1;
  activeCompetencia: Competencia;
  profile: Profile;
  categories: Category[];
  cards: Card[];
  recurrences: Recurrence[];
  entries: Entry[];
  recurrenceExceptions: RecurrenceException[];
  reserves?: Reserve[];
}

export type DemoCategorySummary = CategoryBreakdownItem;
export type DemoInvoiceItem = InvoiceItem;
export type DemoInvoiceSummary = InvoiceSummary;
export type DemoCompetenciaSummary = MonthSummaryResponse;

const SEED_TIMESTAMP = "2026-12-01T10:00:00.000Z";
const DEMO_USER_ID = "demo-user";
const NUBANK_CARD_ID = "demo-card-nubank";

function buildDefaultCategories(): Category[] {
  return DEFAULT_CATEGORIES.map((seed) => ({
    id: `demo-cat-${seed.flavor}`,
    userId: DEMO_USER_ID,
    name: seed.name,
    icon: seed.icon,
    flavor: seed.flavor,
    isDefault: true,
    sortOrder: seed.sortOrder,
    monthlyLimitCents: null,
    createdAt: SEED_TIMESTAMP,
    updatedAt: SEED_TIMESTAMP,
  }));
}

/**
 * Cria o estado inicial demonstrativo de Dezembro (UC-02 / DESIGN.md):
 * R$ 5.200 de entradas, R$ 3.360 de gastos nas 5 categorias padrão, R$ 1.840 de Sobra (35% livre)
 * e Fatura Nubank exemplo com assinaturas fixas (Netflix, Google AI Pro) e compras avulsas.
 */
export function createInitialDemoState(): DemoState {
  const categories = buildDefaultCategories();
  const categoryByFlavor = new Map<CategoryFlavorId, string>(
    categories.map((cat) => [cat.flavor, cat.id]),
  );

  const moradiaId = categoryByFlavor.get("goiaba")!;
  const mercadoId = categoryByFlavor.get("maracuja")!;
  const transporteId = categoryByFlavor.get("ceu")!;
  const lazerId = categoryByFlavor.get("acai")!;
  const assinaturasId = categoryByFlavor.get("cupuacu")!;

  const recurrences: Recurrence[] = [
    {
      id: "demo-rec-salario",
      userId: DEMO_USER_ID,
      kind: "income",
      amountCents: 460000,
      description: "Salário",
      categoryId: null,
      cardId: null,
      dayOfMonth: 5,
      startMonth: DEMO_DEFAULT_COMPETENCIA,
      endMonth: null,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
    {
      id: "demo-rec-aluguel",
      userId: DEMO_USER_ID,
      kind: "expense",
      amountCents: 155000,
      description: "Aluguel",
      categoryId: moradiaId,
      cardId: null,
      dayOfMonth: 5,
      startMonth: DEMO_DEFAULT_COMPETENCIA,
      endMonth: null,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
    {
      id: "demo-rec-netflix",
      userId: DEMO_USER_ID,
      kind: "expense",
      amountCents: 6000,
      description: "Netflix",
      categoryId: assinaturasId,
      cardId: NUBANK_CARD_ID,
      dayOfMonth: 10,
      startMonth: DEMO_DEFAULT_COMPETENCIA,
      endMonth: null,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
    {
      id: "demo-rec-google-ai",
      userId: DEMO_USER_ID,
      kind: "expense",
      amountCents: 10000,
      description: "Google AI Pro",
      categoryId: assinaturasId,
      cardId: NUBANK_CARD_ID,
      dayOfMonth: 12,
      startMonth: DEMO_DEFAULT_COMPETENCIA,
      endMonth: null,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
    {
      id: "demo-rec-spotify",
      userId: DEMO_USER_ID,
      kind: "expense",
      amountCents: 9000,
      description: "Spotify e nuvem",
      categoryId: assinaturasId,
      cardId: NUBANK_CARD_ID,
      dayOfMonth: 15,
      startMonth: DEMO_DEFAULT_COMPETENCIA,
      endMonth: null,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
  ];

  const entries: Entry[] = [
    {
      id: "demo-ent-salario",
      userId: DEMO_USER_ID,
      kind: "income",
      amountCents: 460000,
      occurredOn: "2026-12-05",
      competencia: DEMO_DEFAULT_COMPETENCIA,
      description: "Salário",
      categoryId: null,
      cardId: null,
      recurrenceId: "demo-rec-salario",
      recurrenceMonth: DEMO_DEFAULT_COMPETENCIA,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
    {
      id: "demo-ent-extra",
      userId: DEMO_USER_ID,
      kind: "income",
      amountCents: 60000,
      occurredOn: "2026-12-12",
      competencia: DEMO_DEFAULT_COMPETENCIA,
      description: "Extra",
      categoryId: null,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
    {
      id: "demo-ent-aluguel",
      userId: DEMO_USER_ID,
      kind: "expense",
      amountCents: 155000,
      occurredOn: "2026-12-05",
      competencia: DEMO_DEFAULT_COMPETENCIA,
      description: "Aluguel",
      categoryId: moradiaId,
      cardId: null,
      recurrenceId: "demo-rec-aluguel",
      recurrenceMonth: DEMO_DEFAULT_COMPETENCIA,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
    {
      id: "demo-ent-mercado-1",
      userId: DEMO_USER_ID,
      kind: "expense",
      amountCents: 52000,
      occurredOn: "2026-12-08",
      competencia: DEMO_DEFAULT_COMPETENCIA,
      description: "Supermercado do mês",
      categoryId: mercadoId,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
    {
      id: "demo-ent-mercado-2",
      userId: DEMO_USER_ID,
      kind: "expense",
      amountCents: 26000,
      occurredOn: "2026-12-15",
      competencia: DEMO_DEFAULT_COMPETENCIA,
      description: "Feira e padaria",
      categoryId: mercadoId,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
    {
      id: "demo-ent-transporte-1",
      userId: DEMO_USER_ID,
      kind: "expense",
      amountCents: 28000,
      occurredOn: "2026-12-09",
      competencia: DEMO_DEFAULT_COMPETENCIA,
      description: "Combustível",
      categoryId: transporteId,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
    {
      id: "demo-ent-transporte-2",
      userId: DEMO_USER_ID,
      kind: "expense",
      amountCents: 14000,
      occurredOn: "2026-12-14",
      competencia: DEMO_DEFAULT_COMPETENCIA,
      description: "Uber",
      categoryId: transporteId,
      cardId: NUBANK_CARD_ID,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
    {
      id: "demo-ent-lazer-1",
      userId: DEMO_USER_ID,
      kind: "expense",
      amountCents: 24000,
      occurredOn: "2026-12-13",
      competencia: DEMO_DEFAULT_COMPETENCIA,
      description: "Cinema e jantar",
      categoryId: lazerId,
      cardId: NUBANK_CARD_ID,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
    {
      id: "demo-ent-lazer-2",
      userId: DEMO_USER_ID,
      kind: "expense",
      amountCents: 12000,
      occurredOn: "2026-12-18",
      competencia: DEMO_DEFAULT_COMPETENCIA,
      description: "Passeio domingo",
      categoryId: lazerId,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
    {
      id: "demo-ent-netflix",
      userId: DEMO_USER_ID,
      kind: "expense",
      amountCents: 6000,
      occurredOn: "2026-12-10",
      competencia: DEMO_DEFAULT_COMPETENCIA,
      description: "Netflix",
      categoryId: assinaturasId,
      cardId: NUBANK_CARD_ID,
      recurrenceId: "demo-rec-netflix",
      recurrenceMonth: DEMO_DEFAULT_COMPETENCIA,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
    {
      id: "demo-ent-google-ai",
      userId: DEMO_USER_ID,
      kind: "expense",
      amountCents: 10000,
      occurredOn: "2026-12-12",
      competencia: DEMO_DEFAULT_COMPETENCIA,
      description: "Google AI Pro",
      categoryId: assinaturasId,
      cardId: NUBANK_CARD_ID,
      recurrenceId: "demo-rec-google-ai",
      recurrenceMonth: DEMO_DEFAULT_COMPETENCIA,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
    {
      id: "demo-ent-pagamento-fatura-nubank",
      userId: DEMO_USER_ID,
      kind: "expense",
      amountCents: 63000,
      occurredOn: "2026-12-16",
      competencia: DEMO_DEFAULT_COMPETENCIA,
      description: "Pagamento fatura Nubank",
      categoryId: assinaturasId,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
    {
      id: "demo-ent-spotify",
      userId: DEMO_USER_ID,
      kind: "expense",
      amountCents: 9000,
      occurredOn: "2026-12-15",
      competencia: DEMO_DEFAULT_COMPETENCIA,
      description: "Spotify e nuvem",
      categoryId: assinaturasId,
      cardId: NUBANK_CARD_ID,
      recurrenceId: "demo-rec-spotify",
      recurrenceMonth: DEMO_DEFAULT_COMPETENCIA,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
  ];

  return {
    version: 1,
    activeCompetencia: DEMO_DEFAULT_COMPETENCIA,
    profile: {
      userId: DEMO_USER_ID,
      displayName: "Visitante",
      theme: "light",
      mascotFlavor: "limao",
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
    categories,
    cards: [
      {
        id: NUBANK_CARD_ID,
        userId: DEMO_USER_ID,
        name: "Nubank",
        color: "acai",
        createdAt: SEED_TIMESTAMP,
        updatedAt: SEED_TIMESTAMP,
      },
    ],
    recurrences,
    entries,
    recurrenceExceptions: [],
    reserves: [
      {
        id: "demo-reserve-emergencia",
        userId: DEMO_USER_ID,
        connectionId: null,
        externalSource: "pluggy",
        externalId: "demo-inv-rdb-1",
        name: "RDB Resgate Imediato",
        customName: "Reserva de emergência",
        institutionName: "Nubank",
        investmentType: "FIXED_INCOME",
        investmentSubtype: "RDB",
        rateLabel: "100% CDI",
        balanceCents: 1245000,
        goalCents: 2000000,
        flavor: "acai",
        isHidden: false,
        syncedAt: SEED_TIMESTAMP,
        createdAt: SEED_TIMESTAMP,
        updatedAt: SEED_TIMESTAMP,
      },
      {
        id: "demo-reserve-viagem",
        userId: DEMO_USER_ID,
        connectionId: null,
        externalSource: null,
        externalId: null,
        name: "Viagem do casal",
        customName: null,
        institutionName: "Cofrinho",
        investmentType: "MANUAL",
        investmentSubtype: "",
        rateLabel: "",
        balanceCents: 320000,
        goalCents: 500000,
        flavor: "ceu",
        isHidden: false,
        syncedAt: null,
        createdAt: SEED_TIMESTAMP,
        updatedAt: SEED_TIMESTAMP,
      },
    ],
  };
}

function isValidDemoState(value: unknown): value is DemoState {
  if (!value || typeof value !== "object") {
    return false;
  }
  const candidate = value as Partial<DemoState>;
  return (
    candidate.version === 1 &&
    typeof candidate.activeCompetencia === "string" &&
    Boolean(candidate.profile) &&
    Array.isArray(candidate.categories) &&
    Array.isArray(candidate.cards) &&
    Array.isArray(candidate.recurrences) &&
    Array.isArray(candidate.entries) &&
    Array.isArray(candidate.recurrenceExceptions)
  );
}

export function saveDemoState(
  storage: Storage | null,
  state: DemoState,
): DemoState {
  try {
    storage?.setItem(DEMO_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage indisponível ou bloqueado; mantém estado em memória.
  }
  return state;
}

function upsertDemoExceptionInList(
  exceptions: readonly RecurrenceException[],
  userId: string,
  recurrenceId: string,
  competencia: Competencia,
  action: RecurrenceException["action"],
  overrideEntryId: string | null,
  now: Date,
): RecurrenceException[] {
  const existingIndex = exceptions.findIndex(
    (item) =>
      item.recurrenceId === recurrenceId && item.competencia === competencia,
  );
  if (existingIndex >= 0) {
    return exceptions.map((item, idx) =>
      idx === existingIndex ? { ...item, action, overrideEntryId } : item,
    );
  }
  return [
    ...exceptions,
    {
      id: `demo-exc-${crypto.randomUUID()}`,
      userId,
      recurrenceId,
      competencia,
      action,
      overrideEntryId,
      createdAt: now.toISOString(),
    },
  ];
}

function buildMaterializedEntriesForCompetencia(
  state: DemoState,
  competencia: Competencia,
  now: Date = new Date("2026-12-18T12:00:00.000Z"),
): Entry[] {
  const exceptionIds = new Set(
    state.recurrenceExceptions
      .filter((ex) => ex.competencia === competencia)
      .map((ex) => ex.recurrenceId),
  );
  const existingRecurrenceIds = new Set(
    state.entries
      .filter(
        (entry) =>
          entry.recurrenceId !== null && entry.recurrenceMonth === competencia,
      )
      .map((entry) => entry.recurrenceId as string),
  );

  const timestamp = now.toISOString();
  const created: Entry[] = [];

  for (const rec of state.recurrences) {
    const isActive =
      rec.startMonth <= competencia &&
      (rec.endMonth === null || competencia <= rec.endMonth);

    if (
      !isActive ||
      exceptionIds.has(rec.id) ||
      existingRecurrenceIds.has(rec.id)
    ) {
      continue;
    }

    created.push({
      id: `demo-ent-${rec.id}-${competencia}`,
      userId: state.profile.userId,
      kind: rec.kind,
      amountCents: rec.amountCents,
      occurredOn: clampDayToCompetencia(rec.dayOfMonth, competencia),
      competencia,
      description: rec.description,
      categoryId: rec.categoryId,
      cardId: rec.cardId,
      recurrenceId: rec.id,
      recurrenceMonth: competencia,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
  }

  return created;
}

function materializeDemoStateForCompetencia(
  state: DemoState,
  competencia: Competencia,
  now: Date = new Date("2026-12-18T12:00:00.000Z"),
): DemoState {
  const created = buildMaterializedEntriesForCompetencia(state, competencia, now);
  if (created.length === 0) {
    return state;
  }
  return {
    ...state,
    entries: [...created, ...state.entries],
  };
}

export function loadDemoState(storage: Storage | null): DemoState {
  try {
    const raw = storage?.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isValidDemoState(parsed)) {
        const materialized = materializeDemoStateForCompetencia(
          parsed,
          parsed.activeCompetencia,
        );
        return materialized === parsed
          ? parsed
          : saveDemoState(storage, materialized);
      }
    }
  } catch {
    // Conteúdo inválido em storage; reinicia semente demonstrativa.
  }

  return saveDemoState(storage, createInitialDemoState());
}

export function resetDemoState(storage: Storage | null): DemoState {
  return saveDemoState(storage, createInitialDemoState());
}

export function setDemoCompetencia(
  storage: Storage | null,
  state: DemoState,
  competencia: Competencia,
): DemoState {
  const withTarget = materializeDemoStateForCompetencia(
    {
      ...state,
      activeCompetencia: competencia,
    },
    competencia,
  );
  const withPrev = materializeDemoStateForCompetencia(
    withTarget,
    shiftCompetencia(competencia, -1),
  );
  return saveDemoState(storage, withPrev);
}

export interface UpdateDemoProfilePatch {
  theme?: ThemeMode;
  mascotFlavor?: MascotFlavorId;
  displayName?: string;
}

export function updateDemoProfile(
  storage: Storage | null,
  state: DemoState,
  patch: UpdateDemoProfilePatch,
  now: Date = new Date(),
): DemoState {
  return saveDemoState(storage, {
    ...state,
    profile: {
      ...state.profile,
      ...(patch.theme !== undefined ? { theme: patch.theme } : {}),
      ...(patch.mascotFlavor !== undefined
        ? { mascotFlavor: patch.mascotFlavor }
        : {}),
      ...(patch.displayName !== undefined
        ? { displayName: patch.displayName }
        : {}),
      updatedAt: now.toISOString(),
    },
  });
}

export function addDemoEntry(
  storage: Storage | null,
  state: DemoState,
  input: CreateEntryRequest,
  now: Date = new Date("2026-12-18T12:00:00.000Z"),
): DemoState {
  const parsed = createEntryRequestSchema.parse(input);
  let resolvedCategoryId: string | null = null;
  let resolvedCardId: string | null = null;
  let defaultDescription = "Renda";

  if (parsed.kind === "expense") {
    const category = state.categories.find((c) => c.id === parsed.categoryId);
    if (!category) {
      throw new Error("Categoria não encontrada.");
    }
    resolvedCategoryId = category.id;
    defaultDescription = category.name;

    if (parsed.cardId) {
      const card = state.cards.find((c) => c.id === parsed.cardId);
      if (!card) {
        throw new Error("Cartão não encontrado.");
      }
      resolvedCardId = card.id;
    }
  }

  const trimmedDescription = parsed.description?.trim() ?? "";
  const description = trimmedDescription || defaultDescription;
  const competencia = parsed.occurredOn.slice(0, 7) as Competencia;
  const timestamp = now.toISOString();

  let recurrenceId: string | null = null;
  let recurrenceMonth: Competencia | null = null;
  let nextRecurrences = state.recurrences;

  if (parsed.isFixed === true) {
    const dayOfMonth = Number(parsed.occurredOn.slice(8, 10));
    const recurrence: Recurrence = {
      id: `demo-rec-${crypto.randomUUID()}`,
      userId: state.profile.userId,
      kind: parsed.kind,
      amountCents: parsed.amountCents,
      description,
      categoryId: resolvedCategoryId,
      cardId: resolvedCardId,
      dayOfMonth,
      startMonth: competencia,
      endMonth: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    recurrenceId = recurrence.id;
    recurrenceMonth = competencia;
    nextRecurrences = [recurrence, ...state.recurrences];
  }

  const entry: Entry = {
    id: `demo-ent-${crypto.randomUUID()}`,
    userId: state.profile.userId,
    kind: parsed.kind,
    amountCents: parsed.amountCents,
    occurredOn: parsed.occurredOn,
    competencia,
    description,
    categoryId: resolvedCategoryId,
    cardId: resolvedCardId,
    recurrenceId,
    recurrenceMonth,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  const updatedState = materializeDemoStateForCompetencia(
    {
      ...state,
      activeCompetencia: competencia,
      recurrences: nextRecurrences,
      entries: [entry, ...state.entries],
    },
    competencia,
    now,
  );

  return saveDemoState(storage, updatedState);
}

export function updateDemoEntry(
  storage: Storage | null,
  state: DemoState,
  entryId: string,
  patch: UpdateEntryRequest,
  now: Date = new Date("2026-12-18T12:00:00.000Z"),
): DemoState {
  const parsed = updateEntryRequestSchema.parse(patch);
  const existing = state.entries.find((item) => item.id === entryId);
  if (!existing) {
    throw new Error("Lançamento não encontrado.");
  }

  let nextCategoryId = existing.categoryId;
  let nextCardId = existing.cardId;
  let resolvedCategoryName: string | undefined;
  let nextSplits: EntrySplit[] | undefined = existing.splits;
  const nextAmountCents = parsed.amountCents ?? existing.amountCents;

  if (existing.kind === "expense") {
    if (
      parsed.amountCents !== undefined &&
      parsed.amountCents !== existing.amountCents &&
      parsed.splits === undefined &&
      (existing.splits?.length ?? 0) >= 2
    ) {
      throw new Error(
        "Ajuste a divisão das categorias ao alterar o valor total.",
      );
    }

    if (Array.isArray(parsed.splits)) {
      const seen = new Set<string>();
      const builtSplits: EntrySplit[] = [];
      let sum = 0;
      let primarySplit: { category: Category; amountCents: number } | null =
        null;

      for (const part of parsed.splits) {
        const category = state.categories.find((c) => c.id === part.categoryId);
        if (!category) {
          throw new Error("Categoria não encontrada.");
        }
        if (seen.has(category.id)) {
          throw new Error("Não repita a mesma categoria na divisão.");
        }
        seen.add(category.id);
        builtSplits.push({
          id: part.id ?? `demo-split-${crypto.randomUUID()}`,
          categoryId: category.id,
          amountCents: part.amountCents,
        });
        sum += part.amountCents;
        if (
          primarySplit === null ||
          part.amountCents > primarySplit.amountCents
        ) {
          primarySplit = { category, amountCents: part.amountCents };
        }
      }

      if (sum !== nextAmountCents) {
        throw new Error(
          "A soma das categorias deve ser igual ao valor total do lançamento.",
        );
      }

      nextSplits = builtSplits;
      if (primarySplit) {
        nextCategoryId = primarySplit.category.id;
        resolvedCategoryName = primarySplit.category.name;
      }
    } else {
      if (parsed.splits === null) {
        nextSplits = undefined;
      }
      if (parsed.categoryId !== undefined) {
        if (parsed.categoryId === null) {
          throw new Error("Gasto exige uma categoria válida.");
        }
        const category = state.categories.find(
          (c) => c.id === parsed.categoryId,
        );
        if (!category) {
          throw new Error("Categoria não encontrada.");
        }
        nextCategoryId = category.id;
        resolvedCategoryName = category.name;
      } else if (existing.categoryId) {
        resolvedCategoryName = state.categories.find(
          (c) => c.id === existing.categoryId,
        )?.name;
      }
    }

    if (parsed.cardId !== undefined) {
      if (parsed.cardId === null) {
        nextCardId = null;
      } else {
        const card = state.cards.find((c) => c.id === parsed.cardId);
        if (!card) {
          throw new Error("Cartão não encontrado.");
        }
        nextCardId = card.id;
      }
    }
  } else {
    if (parsed.splits !== undefined && parsed.splits !== null) {
      throw new Error("Ganho não pode ser dividido entre categorias.");
    }
    if (parsed.categoryId != null || parsed.cardId != null) {
      throw new Error("Ganho não deve informar categoria ou cartão.");
    }
  }

  if (
    parsed.competencia !== undefined &&
    parsed.competencia !== existing.competencia &&
    existing.recurrenceId !== null
  ) {
    throw new Error("Lançamentos fixos não podem ser transferidos de mês.");
  }

  const nextOccurredOn = parsed.occurredOn ?? existing.occurredOn;
  const nextCompetencia = (
    parsed.competencia !== undefined
      ? parsed.competencia
      : parsed.occurredOn !== undefined &&
          parsed.occurredOn !== existing.occurredOn
        ? parsed.occurredOn.slice(0, 7)
        : existing.competencia
  ) as Competencia;

  let nextDescription = existing.description;
  let nextOriginalDescription = existing.originalDescription ?? null;
  if (parsed.restoreOriginalDescription === true) {
    if (existing.originalDescription) {
      nextDescription = existing.originalDescription;
    }
  } else if (parsed.description !== undefined) {
    const trimmed = parsed.description.trim();
    const defaultDescription =
      existing.kind === "expense"
        ? (resolvedCategoryName ?? "Gasto")
        : "Renda";
    nextDescription = trimmed || defaultDescription;
    if (
      existing.externalSource != null &&
      existing.originalDescription == null &&
      nextDescription !== existing.description
    ) {
      nextOriginalDescription = existing.description;
    }
  }

  const timestamp = now.toISOString();

  let nextEntries = state.entries;
  let nextRecurrences = state.recurrences;
  let nextExceptions = state.recurrenceExceptions;
  let nextRecurrenceId = existing.recurrenceId;
  let nextRecurrenceMonth = existing.recurrenceMonth;

  if (existing.recurrenceId !== null && existing.recurrenceMonth !== null) {
    const scope: RecurrenceScope = parsed.scope ?? "single_month";
    const targetMonth = existing.recurrenceMonth;

    if (scope === "single_month") {
      nextExceptions = upsertDemoExceptionInList(
        nextExceptions,
        state.profile.userId,
        existing.recurrenceId,
        targetMonth,
        "override",
        existing.id,
        now,
      );
    } else {
      const oldRecurrence = state.recurrences.find(
        (rec) => rec.id === existing.recurrenceId,
      );
      if (oldRecurrence) {
        const nextDayOfMonth =
          parsed.occurredOn !== undefined &&
          parsed.occurredOn !== existing.occurredOn
            ? Number(parsed.occurredOn.slice(8, 10))
            : oldRecurrence.dayOfMonth;

        const effectiveStartMonth =
          nextCompetencia !== targetMonth ? nextCompetencia : targetMonth;

        if (targetMonth <= oldRecurrence.startMonth) {
          const nextEndMonth =
            oldRecurrence.endMonth !== null &&
            effectiveStartMonth > oldRecurrence.endMonth
              ? null
              : oldRecurrence.endMonth;
          nextRecurrences = nextRecurrences.map((rec) =>
            rec.id === oldRecurrence.id
              ? {
                  ...rec,
                  amountCents: nextAmountCents,
                  description: nextDescription,
                  categoryId: nextCategoryId,
                  cardId: nextCardId,
                  dayOfMonth: nextDayOfMonth,
                  startMonth:
                    effectiveStartMonth !== oldRecurrence.startMonth
                      ? effectiveStartMonth
                      : rec.startMonth,
                  endMonth: nextEndMonth,
                  updatedAt: timestamp,
                }
              : rec,
          );
          const clearEntriesFrom =
            effectiveStartMonth < targetMonth
              ? effectiveStartMonth
              : shiftCompetencia(targetMonth, 1);
          const clearExceptionsFrom =
            effectiveStartMonth < targetMonth
              ? effectiveStartMonth
              : targetMonth;
          nextEntries = nextEntries.filter(
            (item) =>
              !(
                item.id !== existing.id &&
                item.recurrenceId === oldRecurrence.id &&
                item.recurrenceMonth !== null &&
                item.recurrenceMonth >= clearEntriesFrom
              ),
          );
          nextExceptions = nextExceptions.filter(
            (ex) =>
              !(
                ex.recurrenceId === oldRecurrence.id &&
                ex.competencia >= clearExceptionsFrom
              ),
          );
          nextRecurrenceMonth = effectiveStartMonth;
        } else {
          const prevMonth = shiftCompetencia(targetMonth, -1);
          const clearFrom =
            effectiveStartMonth < targetMonth
              ? effectiveStartMonth
              : targetMonth;
          nextRecurrences = nextRecurrences.map((rec) =>
            rec.id === oldRecurrence.id
              ? { ...rec, endMonth: prevMonth, updatedAt: timestamp }
              : rec,
          );
          nextEntries = nextEntries.filter(
            (item) =>
              !(
                item.recurrenceId === oldRecurrence.id &&
                item.recurrenceMonth !== null &&
                item.recurrenceMonth >= clearFrom &&
                item.id !== existing.id
              ),
          );
          nextExceptions = nextExceptions.filter(
            (ex) =>
              !(
                ex.recurrenceId === oldRecurrence.id &&
                ex.competencia >= clearFrom
              ),
          );
          const newEndMonth =
            oldRecurrence.endMonth !== null &&
            effectiveStartMonth > oldRecurrence.endMonth
              ? null
              : oldRecurrence.endMonth;
          const newRecurrence: Recurrence = {
            id: `demo-rec-${crypto.randomUUID()}`,
            userId: state.profile.userId,
            kind: existing.kind,
            amountCents: nextAmountCents,
            description: nextDescription,
            categoryId: nextCategoryId,
            cardId: nextCardId,
            dayOfMonth: nextDayOfMonth,
            startMonth: effectiveStartMonth,
            endMonth: newEndMonth,
            createdAt: timestamp,
            updatedAt: timestamp,
          };
          nextRecurrences = [newRecurrence, ...nextRecurrences];
          nextRecurrenceId = newRecurrence.id;
          nextRecurrenceMonth = effectiveStartMonth;
        }
      }
    }
  }

  const { splits: _existingSplits, ...existingWithoutSplits } = existing;
  const updated: Entry = {
    ...existingWithoutSplits,
    amountCents: nextAmountCents,
    occurredOn: nextOccurredOn,
    competencia: nextCompetencia,
    description: nextDescription,
    originalDescription: nextOriginalDescription,
    categoryId: nextCategoryId,
    cardId: nextCardId,
    recurrenceId: nextRecurrenceId,
    recurrenceMonth: nextRecurrenceMonth,
    ...(parsed.isIgnored !== undefined ? { isIgnored: parsed.isIgnored } : {}),
    ...(nextSplits && nextSplits.length >= 2 ? { splits: nextSplits } : {}),
    updatedAt: timestamp,
  };

  return saveDemoState(storage, {
    ...state,
    recurrences: nextRecurrences,
    recurrenceExceptions: nextExceptions,
    entries: nextEntries.map((item) => (item.id === entryId ? updated : item)),
  });
}

export function deleteDemoEntry(
  storage: Storage | null,
  state: DemoState,
  entryId: string,
  scope: RecurrenceScope = "single_month",
  now: Date = new Date("2026-12-18T12:00:00.000Z"),
): DemoState {
  const existing = state.entries.find((item) => item.id === entryId);
  if (!existing) {
    throw new Error("Lançamento não encontrado.");
  }

  let nextEntries = state.entries;
  let nextRecurrences = state.recurrences;
  let nextExceptions = state.recurrenceExceptions;

  if (existing.recurrenceId !== null && existing.recurrenceMonth !== null) {
    const targetMonth = existing.recurrenceMonth;
    if (scope === "single_month") {
      nextExceptions = upsertDemoExceptionInList(
        nextExceptions,
        state.profile.userId,
        existing.recurrenceId,
        targetMonth,
        "skip",
        null,
        now,
      );
      nextEntries = nextEntries.filter((item) => item.id !== entryId);
    } else {
      const oldRecurrence = state.recurrences.find(
        (rec) => rec.id === existing.recurrenceId,
      );
      if (!oldRecurrence || targetMonth <= oldRecurrence.startMonth) {
        nextEntries = nextEntries.filter(
          (item) =>
            item.id !== entryId &&
            !(
              item.recurrenceId === existing.recurrenceId &&
              item.recurrenceMonth !== null &&
              item.recurrenceMonth >= targetMonth
            ),
        );
        if (oldRecurrence) {
          nextRecurrences = nextRecurrences.filter(
            (rec) => rec.id !== oldRecurrence.id,
          );
          nextExceptions = nextExceptions.filter(
            (ex) => ex.recurrenceId !== oldRecurrence.id,
          );
        }
      } else {
        const prevMonth = shiftCompetencia(targetMonth, -1);
        nextRecurrences = nextRecurrences.map((rec) =>
          rec.id === oldRecurrence.id
            ? { ...rec, endMonth: prevMonth, updatedAt: now.toISOString() }
            : rec,
        );
        nextEntries = nextEntries.filter(
          (item) =>
            item.id !== entryId &&
            !(
              item.recurrenceId === oldRecurrence.id &&
              item.recurrenceMonth !== null &&
              item.recurrenceMonth >= targetMonth
            ),
        );
        nextExceptions = nextExceptions.filter(
          (ex) =>
            !(
              ex.recurrenceId === oldRecurrence.id &&
              ex.competencia >= targetMonth
            ),
        );
      }
    }
  } else {
    nextEntries = nextEntries.filter((item) => item.id !== entryId);
  }

  return saveDemoState(storage, {
    ...state,
    recurrences: nextRecurrences,
    recurrenceExceptions: nextExceptions,
    entries: nextEntries,
  });
}

export function copyPreviousDemoIncome(
  storage: Storage | null,
  state: DemoState,
  competencia: Competencia,
  now: Date = new Date("2026-12-18T12:00:00.000Z"),
): DemoState {
  const sourceCompetencia = shiftCompetencia(competencia, -1);
  const withTarget = materializeDemoStateForCompetencia(state, competencia, now);
  const materializedState = materializeDemoStateForCompetencia(
    withTarget,
    sourceCompetencia,
    now,
  );

  const hasTargetIncome = materializedState.entries.some(
    (entry) => entry.competencia === competencia && entry.kind === "income",
  );
  if (hasTargetIncome) {
    throw new Error("Esta competência já possui renda cadastrada.");
  }

  const previousIncomes = materializedState.entries.filter(
    (entry) =>
      entry.competencia === sourceCompetencia && entry.kind === "income",
  );
  if (previousIncomes.length === 0) {
    throw new Error("Nenhuma renda encontrada no mês anterior.");
  }

  const timestamp = now.toISOString();
  const copied: Entry[] = previousIncomes.map((source) => ({
    id: `demo-ent-${crypto.randomUUID()}`,
    userId: materializedState.profile.userId,
    kind: "income",
    amountCents: source.amountCents,
    occurredOn: clampDateToCompetencia(source.occurredOn, competencia),
    competencia,
    description: source.description,
    categoryId: null,
    cardId: null,
    recurrenceId: null,
    recurrenceMonth: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  }));

  return saveDemoState(storage, {
    ...materializedState,
    entries: [...copied, ...materializedState.entries],
  });
}

export function summarizeDemoCompetencia(
  state: DemoState,
  competencia: Competencia = state.activeCompetencia,
  now: Date = new Date("2026-12-18T12:00:00.000Z"),
): MonthSummaryResponse {
  const previousCompetencia = shiftCompetencia(competencia, -1);
  const withCurrent = materializeDemoStateForCompetencia(
    state,
    competencia,
    now,
  );
  const withPrev = materializeDemoStateForCompetencia(
    withCurrent,
    previousCompetencia,
    now,
  );

  const futureCompetencias = new Set<Competencia>(
    [1, 2, 3, 4, 5, 6].map((delta) => shiftCompetencia(competencia, delta)),
  );
  const futureEntries = withPrev.entries.filter((entry) =>
    futureCompetencias.has(entry.competencia),
  );

  return summarizeCompetencia({
    competencia,
    entries: withPrev.entries,
    futureEntries,
    categories: state.categories,
    cards: state.cards,
    now,
  });
}

export function formatCompetenciaLabel(competencia: Competencia): string {
  const [yearStr, monthStr] = competencia.split("-");
  const monthNames = [
    "Janeiro",
    "Fevereiro",
    "Março",
    "Abril",
    "Maio",
    "Junho",
    "Julho",
    "Agosto",
    "Setembro",
    "Outubro",
    "Novembro",
    "Dezembro",
  ];
  const monthIndex = Number(monthStr) - 1;
  const monthName = monthNames[monthIndex] ?? competencia;
  return `${monthName} ${yearStr}`;
}

export function describeFlavorColor(
  flavor: CategoryFlavorId,
  theme: "light" | "dark",
) {
  return CATEGORY_FLAVORS[flavor][theme];
}

function normalizeCategoryName(name: string): string {
  return name.trim().toLowerCase();
}

export function countDemoEntriesByCategory(
  state: DemoState,
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const entry of state.entries) {
    const categoryIds = new Set<string>();
    if (entry.splits && entry.splits.length > 0) {
      for (const split of entry.splits) {
        categoryIds.add(split.categoryId);
      }
    }
    if (entry.categoryId) {
      categoryIds.add(entry.categoryId);
    }
    for (const catId of categoryIds) {
      counts[catId] = (counts[catId] ?? 0) + 1;
    }
  }
  return counts;
}

export function countDemoLinkedItemsByCategory(
  state: DemoState,
): Record<string, number> {
  const counts = countDemoEntriesByCategory(state);
  for (const recurrence of state.recurrences) {
    if (!recurrence.categoryId) continue;
    counts[recurrence.categoryId] = (counts[recurrence.categoryId] ?? 0) + 1;
  }
  return counts;
}

export function createDemoCategory(
  storage: Storage | null,
  state: DemoState,
  input: CreateCategoryRequest,
  now: Date = new Date(),
): { state: DemoState; category: Category } {
  const parsed = createCategoryRequestSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(
      parsed.error.issues[0]?.message ?? "Dados da categoria inválidos.",
    );
  }

  const normalized = normalizeCategoryName(parsed.data.name);
  if (
    state.categories.some(
      (cat) => normalizeCategoryName(cat.name) === normalized,
    )
  ) {
    throw new Error("Já existe uma categoria com esse nome.");
  }

  const maxSortOrder = state.categories.reduce(
    (max, cat) => Math.max(max, cat.sortOrder),
    -1,
  );
  const timestamp = now.toISOString();
  const category: Category = {
    id: `demo-cat-${crypto.randomUUID()}`,
    userId: DEMO_USER_ID,
    name: parsed.data.name,
    icon: parsed.data.icon,
    flavor: parsed.data.flavor,
    isDefault: false,
    sortOrder: maxSortOrder + 1,
    monthlyLimitCents: parsed.data.monthlyLimitCents ?? null,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  const nextState = saveDemoState(storage, {
    ...state,
    categories: [...state.categories, category],
  });

  return { state: nextState, category };
}

export function updateDemoCategory(
  storage: Storage | null,
  state: DemoState,
  categoryId: string,
  patch: UpdateCategoryRequest,
  now: Date = new Date(),
): { state: DemoState; category: Category } {
  const parsed = updateCategoryRequestSchema.safeParse(patch);
  if (!parsed.success) {
    throw new Error(
      parsed.error.issues[0]?.message ?? "Dados da categoria inválidos.",
    );
  }

  const existing = state.categories.find((cat) => cat.id === categoryId);
  if (!existing) {
    throw new Error("Categoria não encontrada.");
  }

  if (parsed.data.name !== undefined) {
    const normalized = normalizeCategoryName(parsed.data.name);
    if (
      state.categories.some(
        (cat) =>
          cat.id !== categoryId &&
          normalizeCategoryName(cat.name) === normalized,
      )
    ) {
      throw new Error("Já existe uma categoria com esse nome.");
    }
  }

  const updated: Category = {
    ...existing,
    name: parsed.data.name ?? existing.name,
    icon: parsed.data.icon ?? existing.icon,
    flavor: parsed.data.flavor ?? existing.flavor,
    monthlyLimitCents:
      parsed.data.monthlyLimitCents !== undefined
        ? parsed.data.monthlyLimitCents
        : (existing.monthlyLimitCents ?? null),
    updatedAt: now.toISOString(),
  };

  const nextState = saveDemoState(storage, {
    ...state,
    categories: state.categories.map((cat) =>
      cat.id === categoryId ? updated : cat,
    ),
  });

  return { state: nextState, category: updated };
}

export function deleteDemoCategory(
  storage: Storage | null,
  state: DemoState,
  categoryId: string,
  options?: DeleteCategoryRequest,
  now: Date = new Date(),
): { state: DemoState; result: DeleteCategoryResponse } {
  const target = state.categories.find((cat) => cat.id === categoryId);
  if (!target) {
    throw new Error("Categoria não encontrada.");
  }

  if (state.categories.length <= 1) {
    throw new Error("Você precisa manter pelo menos uma categoria ativa.");
  }

  const parsedOptions = deleteCategoryRequestSchema.safeParse(options ?? {});
  if (!parsedOptions.success) {
    throw new Error(
      parsedOptions.error.issues[0]?.message ??
        "Parâmetros de exclusão inválidos.",
    );
  }

  const linkedCounts = countDemoLinkedItemsByCategory(state);
  const linkedCount = linkedCounts[categoryId] ?? 0;
  const { reassignToCategoryId, useOutros } = parsedOptions.data;

  if (linkedCount > 0 && !reassignToCategoryId && !useOutros) {
    throw new ApiClientError(
      "Escolha outra categoria ou Outros antes de excluir esta categoria.",
      400,
      "REASSIGNMENT_REQUIRED",
      linkedCount,
    );
  }

  const timestamp = now.toISOString();
  let categories = [...state.categories];
  let resolvedTargetId: string | null = null;

  if (reassignToCategoryId) {
    const validTarget = categories.find(
      (cat) => cat.id === reassignToCategoryId && cat.id !== categoryId,
    );
    if (!validTarget) {
      throw new Error("Categoria de destino inválida para reatribuição.");
    }
    resolvedTargetId = validTarget.id;
  } else if (useOutros && linkedCount > 0) {
    if (normalizeCategoryName(target.name) === "outros") {
      throw new Error("Escolha outra categoria ativa antes de excluir Outros.");
    }
    const existingOutros = categories.find(
      (cat) =>
        cat.id !== categoryId && normalizeCategoryName(cat.name) === "outros",
    );
    if (existingOutros) {
      resolvedTargetId = existingOutros.id;
    } else {
      const maxSortOrder = categories.reduce(
        (max, cat) => Math.max(max, cat.sortOrder),
        -1,
      );
      const outrosCategory: Category = {
        id: `demo-cat-outros-${crypto.randomUUID()}`,
        userId: DEMO_USER_ID,
        name: "Outros",
        icon: "tag",
        flavor: "cupuacu",
        isDefault: false,
        sortOrder: maxSortOrder + 1,
        monthlyLimitCents: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      categories.push(outrosCategory);
      resolvedTargetId = outrosCategory.id;
    }
  }

  let movedEntriesCount = 0;
  const entries = state.entries.map((entry) => {
    const hasMatchingSplit = Boolean(
      entry.splits?.some((split) => split.categoryId === categoryId),
    );
    if (entry.categoryId !== categoryId && !hasMatchingSplit) {
      return entry;
    }
    movedEntriesCount += 1;

    let nextCategoryId =
      entry.categoryId === categoryId ? resolvedTargetId : entry.categoryId;
    let nextSplits: EntrySplit[] | undefined = entry.splits;

    if (entry.splits && entry.splits.length > 0 && hasMatchingSplit && resolvedTargetId) {
      const merged = new Map<string, EntrySplit>();
      for (const split of entry.splits) {
        const mappedCategoryId =
          split.categoryId === categoryId ? resolvedTargetId : split.categoryId;
        const prev = merged.get(mappedCategoryId);
        if (prev) {
          merged.set(mappedCategoryId, {
            ...prev,
            amountCents: prev.amountCents + split.amountCents,
          });
        } else {
          merged.set(mappedCategoryId, {
            ...split,
            categoryId: mappedCategoryId,
          });
        }
      }
      const remaining = Array.from(merged.values());
      if (remaining.length <= 1) {
        nextCategoryId = remaining[0]?.categoryId ?? resolvedTargetId;
        nextSplits = undefined;
      } else {
        nextSplits = remaining;
        const primary = remaining.reduce((best, current) =>
          current.amountCents > best.amountCents ? current : best,
        );
        nextCategoryId = primary.categoryId;
      }
    }

    const { splits: _prevSplits, ...rest } = entry;
    return {
      ...rest,
      categoryId: nextCategoryId,
      ...(nextSplits && nextSplits.length >= 2 ? { splits: nextSplits } : {}),
      updatedAt: timestamp,
    };
  });

  const recurrences = state.recurrences.map((recurrence) => {
    if (recurrence.categoryId !== categoryId) {
      return recurrence;
    }
    movedEntriesCount += 1;
    return {
      ...recurrence,
      categoryId: resolvedTargetId,
      updatedAt: timestamp,
    };
  });

  categories = categories.filter((cat) => cat.id !== categoryId);

  const normalizedCategories = categories.map((cat) => ({
    ...cat,
    monthlyLimitCents: cat.monthlyLimitCents ?? null,
  }));

  const nextState = saveDemoState(storage, {
    ...state,
    categories: normalizedCategories,
    entries,
    recurrences,
  });

  return {
    state: nextState,
    result: {
      deletedCategoryId: categoryId,
      reassignedToCategoryId: resolvedTargetId,
      movedEntriesCount,
      categories: normalizedCategories,
    },
  };
}

export function countDemoEntriesByCard(
  state: DemoState,
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const entry of state.entries) {
    if (!entry.cardId) continue;
    counts[entry.cardId] = (counts[entry.cardId] ?? 0) + 1;
  }
  return counts;
}

export function createDemoCard(
  storage: Storage | null,
  state: DemoState,
  input: CreateCardRequest,
  now: Date = new Date(),
): { state: DemoState; card: Card } {
  const parsed = createCardRequestSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(
      parsed.error.issues[0]?.message ?? "Dados do cartão inválidos.",
    );
  }

  const normalized = parsed.data.name.trim().toLowerCase();
  if (
    state.cards.some(
      (card) => card.name.trim().toLowerCase() === normalized,
    )
  ) {
    throw new Error("Já existe um cartão com esse nome.");
  }

  const timestamp = now.toISOString();
  const card: Card = {
    id: `demo-card-${crypto.randomUUID()}`,
    userId: DEMO_USER_ID,
    name: parsed.data.name,
    color: parsed.data.color,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  const nextState = saveDemoState(storage, {
    ...state,
    cards: [...state.cards, card].sort((a, b) =>
      a.name.localeCompare(b.name, "pt-BR"),
    ),
  });

  return { state: nextState, card };
}

export function updateDemoCard(
  storage: Storage | null,
  state: DemoState,
  cardId: string,
  patch: UpdateCardRequest,
  now: Date = new Date(),
): { state: DemoState; card: Card } {
  const parsed = updateCardRequestSchema.safeParse(patch);
  if (!parsed.success) {
    throw new Error(
      parsed.error.issues[0]?.message ?? "Dados do cartão inválidos.",
    );
  }

  const existing = state.cards.find((card) => card.id === cardId);
  if (!existing) {
    throw new Error("Cartão não encontrado.");
  }

  if (parsed.data.name !== undefined) {
    const normalized = parsed.data.name.trim().toLowerCase();
    if (
      state.cards.some(
        (card) =>
          card.id !== cardId && card.name.trim().toLowerCase() === normalized,
      )
    ) {
      throw new Error("Já existe um cartão com esse nome.");
    }
  }

  const updated: Card = {
    ...existing,
    name: parsed.data.name ?? existing.name,
    color: parsed.data.color ?? existing.color,
    updatedAt: now.toISOString(),
  };

  const nextState = saveDemoState(storage, {
    ...state,
    cards: state.cards
      .map((card) => (card.id === cardId ? updated : card))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
  });

  return { state: nextState, card: updated };
}

export function deleteDemoCard(
  storage: Storage | null,
  state: DemoState,
  cardId: string,
  now: Date = new Date(),
): { state: DemoState; result: DeleteCardResponse } {
  const existing = state.cards.find((card) => card.id === cardId);
  if (!existing) {
    throw new Error("Cartão não encontrado.");
  }

  const timestamp = now.toISOString();
  let unlinkedEntriesCount = 0;

  const entries = state.entries.map((entry) => {
    if (entry.cardId !== cardId) {
      return entry;
    }
    unlinkedEntriesCount += 1;
    return {
      ...entry,
      cardId: null,
      updatedAt: timestamp,
    };
  });

  const recurrences = state.recurrences.map((recurrence) => {
    if (recurrence.cardId !== cardId) {
      return recurrence;
    }
    unlinkedEntriesCount += 1;
    return {
      ...recurrence,
      cardId: null,
      updatedAt: timestamp,
    };
  });

  const cards = state.cards.filter((card) => card.id !== cardId);
  const nextState = saveDemoState(storage, {
    ...state,
    cards,
    entries,
    recurrences,
  });

  return {
    state: nextState,
    result: {
      deletedCardId: cardId,
      unlinkedEntriesCount,
      cards,
    },
  };
}

export function listDemoReserves(state: DemoState): ReservesListResponse {
  const reserves = [...(state.reserves ?? [])].sort(
    (a, b) =>
      b.balanceCents - a.balanceCents || a.name.localeCompare(b.name, "pt-BR"),
  );
  const visible = reserves.filter((r) => !r.isHidden);
  return {
    ownerScope: "all",
    memberLabels: {},
    totalBalanceCents: visible.reduce((sum, r) => sum + r.balanceCents, 0),
    visibleCount: visible.length,
    reserves,
  };
}

export function createDemoReserve(
  storage: Storage | null,
  state: DemoState,
  input: CreateReserveRequest,
  now: Date = new Date(),
): { state: DemoState; reserve: Reserve } {
  const parsed = createReserveRequestSchema.parse(input);
  const timestamp = now.toISOString();
  const reserve: Reserve = {
    id: `demo-reserve-${crypto.randomUUID()}`,
    userId: DEMO_USER_ID,
    connectionId: null,
    externalSource: null,
    externalId: null,
    name: parsed.name.trim(),
    customName: null,
    institutionName: (parsed.institutionName ?? "").trim(),
    investmentType: "MANUAL",
    investmentSubtype: "",
    rateLabel: "",
    balanceCents: parsed.balanceCents,
    goalCents: parsed.goalCents ?? null,
    flavor: parsed.flavor ?? "ceu",
    isHidden: false,
    syncedAt: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  const nextState = saveDemoState(storage, {
    ...state,
    reserves: [...(state.reserves ?? []), reserve],
  });
  return { state: nextState, reserve };
}

export function updateDemoReserve(
  storage: Storage | null,
  state: DemoState,
  reserveId: string,
  patch: UpdateReserveRequest,
  now: Date = new Date(),
): { state: DemoState; reserve: Reserve } {
  const parsed = updateReserveRequestSchema.parse(patch);
  const currentReserves = state.reserves ?? [];
  const existing = currentReserves.find((r) => r.id === reserveId);
  if (!existing) {
    throw new Error("Reserva não encontrada.");
  }

  const updated: Reserve = {
    ...existing,
    ...(parsed.customName !== undefined
      ? { customName: parsed.customName?.trim() || null }
      : {}),
    ...(parsed.goalCents !== undefined ? { goalCents: parsed.goalCents } : {}),
    ...(parsed.flavor !== undefined ? { flavor: parsed.flavor } : {}),
    ...(parsed.isHidden !== undefined ? { isHidden: parsed.isHidden } : {}),
    ...(existing.externalSource === null && parsed.balanceCents !== undefined
      ? { balanceCents: parsed.balanceCents }
      : {}),
    ...(existing.externalSource === null && parsed.institutionName !== undefined
      ? { institutionName: parsed.institutionName.trim() }
      : {}),
    updatedAt: now.toISOString(),
  };

  const nextState = saveDemoState(storage, {
    ...state,
    reserves: currentReserves.map((r) => (r.id === reserveId ? updated : r)),
  });
  return { state: nextState, reserve: updated };
}

export function deleteDemoReserve(
  storage: Storage | null,
  state: DemoState,
  reserveId: string,
): { state: DemoState; result: DeleteReserveResponse } {
  const currentReserves = state.reserves ?? [];
  const existing = currentReserves.find((r) => r.id === reserveId);
  if (!existing) {
    throw new Error("Reserva não encontrada.");
  }
  const nextState = saveDemoState(storage, {
    ...state,
    reserves: currentReserves.filter((r) => r.id !== reserveId),
  });
  return {
    state: nextState,
    result: { deletedReserveId: reserveId },
  };
}

export { formatCurrencyBRL };
