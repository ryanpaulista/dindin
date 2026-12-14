import { z } from "zod";
import {
  CARD_COLOR_IDS,
  CATEGORY_FLAVOR_IDS,
  MASCOT_FLAVOR_IDS,
  type CardColorId,
  type CategoryFlavorId,
  type MascotFlavorId,
} from "./flavors.ts";
import { CURATED_CATEGORY_ICONS, type CategoryIconId } from "./icons.ts";

export const THEME_MODES = ["light", "dark"] as const;
export type ThemeMode = (typeof THEME_MODES)[number];
export const themeSchema = z.enum(THEME_MODES);

export const ENTRY_KINDS = ["expense", "income"] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];
export const entryKindSchema = z.enum(ENTRY_KINDS);

export const RECURRENCE_SCOPES = ["single_month", "this_and_future"] as const;
export type RecurrenceScope = (typeof RECURRENCE_SCOPES)[number];
export const recurrenceScopeSchema = z.enum(RECURRENCE_SCOPES);

export const RECURRENCE_EXCEPTION_ACTIONS = ["skip", "override"] as const;
export type RecurrenceExceptionAction =
  (typeof RECURRENCE_EXCEPTION_ACTIONS)[number];
export const recurrenceExceptionActionSchema = z.enum(
  RECURRENCE_EXCEPTION_ACTIONS,
);

export const categoryFlavorSchema = z.enum(CATEGORY_FLAVOR_IDS);
export const cardColorSchema = z.enum(CARD_COLOR_IDS);
export const mascotFlavorSchema = z.enum(MASCOT_FLAVOR_IDS);
export const categoryIconSchema = z.enum(CURATED_CATEGORY_ICONS);

export const COMPETENCIA_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;
export const competenciaSchema = z
  .string()
  .regex(COMPETENCIA_REGEX, "Competência deve seguir o formato YYYY-MM.");
export type Competencia = z.infer<typeof competenciaSchema>;

export const ISO_DATE_REGEX = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

function isValidCalendarIsoDate(value: string): boolean {
  const [yearStr, monthStr, dayStr] = value.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export const isoDateSchema = z
  .string()
  .regex(ISO_DATE_REGEX, "Data deve seguir o formato YYYY-MM-DD.")
  .refine(isValidCalendarIsoDate, "Data inválida no calendário.");

export const amountCentsSchema = z
  .number()
  .int("Valor deve ser um número inteiro de centavos.")
  .positive("Valor deve ser maior que zero.");

export interface Profile {
  userId: string;
  displayName: string;
  theme: ThemeMode;
  mascotFlavor: MascotFlavorId;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  userId: string;
  name: string;
  icon: CategoryIconId;
  flavor: CategoryFlavorId;
  isDefault: boolean;
  sortOrder: number;
  monthlyLimitCents?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface Card {
  id: string;
  userId: string;
  name: string;
  color: CardColorId;
  createdAt: string;
  updatedAt: string;
}

export interface Recurrence {
  id: string;
  userId: string;
  kind: EntryKind;
  amountCents: number;
  description: string;
  categoryId: string | null;
  cardId: string | null;
  dayOfMonth: number;
  startMonth: Competencia;
  endMonth: Competencia | null;
  createdAt: string;
  updatedAt: string;
}

export interface EntrySplit {
  id?: string;
  categoryId: string;
  amountCents: number;
}

export interface Entry {
  id: string;
  userId: string;
  kind: EntryKind;
  amountCents: number;
  occurredOn: string;
  competencia: Competencia;
  description: string;
  originalDescription?: string | null;
  categoryId: string | null;
  cardId: string | null;
  recurrenceId: string | null;
  recurrenceMonth: Competencia | null;
  externalSource?: string | null;
  externalId?: string | null;
  isIgnored?: boolean;
  ignoreReason?: string | null;
  manualOverride?: boolean;
  pluggyAccountId?: string | null;
  pluggyBillId?: string | null;
  /** Posição da parcela atual (1..totalInstallments) em compras parceladas no cartão. */
  installmentNumber?: number | null;
  /** Quantidade total de parcelas (>= 2) em compras parceladas no cartão. */
  totalInstallments?: number | null;
  /** Quando o usuário revisou um Lançamento a revisar (ver GLOSSARY.md). */
  reviewedAt?: string | null;
  /** Divisão opcional do gasto entre 2+ Categorias (ver GLOSSARY.md). */
  splits?: EntrySplit[];
  createdAt: string;
  updatedAt: string;
}

export interface RecurrenceException {
  id: string;
  userId: string;
  recurrenceId: string;
  competencia: Competencia;
  action: RecurrenceExceptionAction;
  overrideEntryId: string | null;
  createdAt: string;
}

export interface DefaultCategorySeed {
  name: string;
  flavor: CategoryFlavorId;
  icon: CategoryIconId;
  sortOrder: number;
}

/**
 * As 5 Categorias padrão criadas no onboarding (GLOSSARY.md / DESIGN.md).
 */
export const DEFAULT_CATEGORIES: readonly DefaultCategorySeed[] = [
  { name: "Moradia", flavor: "goiaba", icon: "home", sortOrder: 0 },
  { name: "Mercado", flavor: "maracuja", icon: "shopping-cart", sortOrder: 1 },
  { name: "Transporte", flavor: "ceu", icon: "car", sortOrder: 2 },
  { name: "Lazer", flavor: "acai", icon: "sparkles", sortOrder: 3 },
  { name: "Assinaturas", flavor: "cupuacu", icon: "repeat", sortOrder: 4 },
] as const;

export const healthResponseSchema = z.object({
  status: z.literal("ok"),
  service: z.literal("dindin-api"),
  timestamp: z.string(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

export interface CreateCategoryInput {
  name: string;
  icon: CategoryIconId;
  flavor: CategoryFlavorId;
  isDefault: boolean;
  sortOrder: number;
  monthlyLimitCents?: number | null;
}

export interface UpdateCategoryPatch {
  name?: string;
  icon?: CategoryIconId;
  flavor?: CategoryFlavorId;
  monthlyLimitCents?: number | null;
}

const categoryNameSchema = z
  .string()
  .trim()
  .min(1, "Informe o nome da categoria.")
  .max(40, "Nome deve ter no máximo 40 caracteres.");

export const createCategoryRequestSchema = z.object({
  name: categoryNameSchema,
  icon: categoryIconSchema,
  flavor: categoryFlavorSchema,
  monthlyLimitCents: amountCentsSchema.nullable().optional(),
});

export type CreateCategoryRequest = z.infer<typeof createCategoryRequestSchema>;

export const updateCategoryRequestSchema = z
  .object({
    name: categoryNameSchema.optional(),
    icon: categoryIconSchema.optional(),
    flavor: categoryFlavorSchema.optional(),
    monthlyLimitCents: amountCentsSchema.nullable().optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.icon !== undefined ||
      data.flavor !== undefined ||
      data.monthlyLimitCents !== undefined,
    { message: "Informe ao menos um campo para atualizar." },
  );

export type UpdateCategoryRequest = z.infer<typeof updateCategoryRequestSchema>;

export const deleteCategoryRequestSchema = z.object({
  reassignToCategoryId: z.string().trim().min(1).optional(),
  useOutros: z.boolean().optional(),
});

export type DeleteCategoryRequest = z.infer<typeof deleteCategoryRequestSchema>;

export interface CreateEntryInput {
  kind: EntryKind;
  amountCents: number;
  occurredOn: string;
  competencia: Competencia;
  description: string;
  originalDescription?: string | null;
  categoryId: string | null;
  cardId: string | null;
  recurrenceId?: string | null;
  recurrenceMonth?: Competencia | null;
  externalSource?: string | null;
  externalId?: string | null;
  isIgnored?: boolean;
  ignoreReason?: string | null;
  manualOverride?: boolean;
  pluggyAccountId?: string | null;
  pluggyBillId?: string | null;
  installmentNumber?: number | null;
  totalInstallments?: number | null;
}

export interface CreateRecurrenceInput {
  kind: EntryKind;
  amountCents: number;
  description: string;
  categoryId: string | null;
  cardId: string | null;
  dayOfMonth: number;
  startMonth: Competencia;
  endMonth?: Competencia | null;
}

export interface UpdateRecurrencePatch {
  amountCents?: number;
  description?: string;
  categoryId?: string | null;
  cardId?: string | null;
  dayOfMonth?: number;
  startMonth?: Competencia;
  endMonth?: Competencia | null;
}

export interface UpsertRecurrenceExceptionInput {
  recurrenceId: string;
  competencia: Competencia;
  action: RecurrenceExceptionAction;
  overrideEntryId: string | null;
}
export const authenticatedSessionUserSchema = z.object({
  id: z.string(),
  email: z.string(),
  displayName: z.string().optional(),
});

export type AuthenticatedSessionUser = z.infer<
  typeof authenticatedSessionUserSchema
>;

export const profileSchema = z.object({
  userId: z.string(),
  displayName: z.string(),
  theme: themeSchema,
  mascotFlavor: mascotFlavorSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const categorySchema = z.object({
  id: z.string(),
  userId: z.string(),
  name: z.string(),
  icon: categoryIconSchema,
  flavor: categoryFlavorSchema,
  isDefault: z.boolean(),
  sortOrder: z.number().int(),
  monthlyLimitCents: amountCentsSchema.nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const categoriesListResponseSchema = z.object({
  categories: z.array(categorySchema),
  entryCounts: z.record(z.string(), z.number().int().nonnegative()),
});

export type CategoriesListResponse = z.infer<
  typeof categoriesListResponseSchema
>;

export const categoryResponseSchema = z.object({
  category: categorySchema,
});

export type CategoryResponse = z.infer<typeof categoryResponseSchema>;

export const deleteCategoryResponseSchema = z.object({
  deletedCategoryId: z.string(),
  reassignedToCategoryId: z.string().nullable(),
  movedEntriesCount: z.number().int().nonnegative(),
  categories: z.array(categorySchema),
});

export type DeleteCategoryResponse = z.infer<
  typeof deleteCategoryResponseSchema
>;

export const onboardingRequestSchema = z.object({
  displayName: z
    .string()
    .trim()
    .max(80, "Nome deve ter no máximo 80 caracteres.")
    .optional(),
});

export type OnboardingRequest = z.infer<typeof onboardingRequestSchema>;

export const updateProfileRequestSchema = z
  .object({
    theme: themeSchema.optional(),
    mascotFlavor: mascotFlavorSchema.optional(),
    displayName: z
      .string()
      .trim()
      .min(1, "Nome não pode ficar vazio.")
      .max(80, "Nome deve ter no máximo 80 caracteres.")
      .optional(),
  })
  .refine(
    (data) =>
      data.theme !== undefined ||
      data.mascotFlavor !== undefined ||
      data.displayName !== undefined,
    { message: "Informe ao menos um campo para atualizar." },
  );

export type UpdateProfileRequest = z.infer<typeof updateProfileRequestSchema>;

export const profileResponseSchema = z.object({
  profile: profileSchema,
});

export type ProfileResponse = z.infer<typeof profileResponseSchema>;

export const meResponseSchema = z.object({
  user: authenticatedSessionUserSchema,
  profile: profileSchema,
  categories: z.array(categorySchema),
});

export type MeResponse = z.infer<typeof meResponseSchema>;

export const cardSchema = z.object({
  id: z.string(),
  userId: z.string(),
  name: z.string(),
  color: cardColorSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});

export interface CreateCardInput {
  name: string;
  color: CardColorId;
}

export interface UpdateCardPatch {
  name?: string;
  color?: CardColorId;
}

const cardNameSchema = z
  .string()
  .trim()
  .min(1, "Informe o nome do cartão.")
  .max(40, "Nome deve ter no máximo 40 caracteres.");

export const createCardRequestSchema = z.object({
  name: cardNameSchema,
  color: cardColorSchema,
});

export type CreateCardRequest = z.infer<typeof createCardRequestSchema>;

export const updateCardRequestSchema = z
  .object({
    name: cardNameSchema.optional(),
    color: cardColorSchema.optional(),
  })
  .refine((data) => data.name !== undefined || data.color !== undefined, {
    message: "Informe ao menos um campo para atualizar.",
  });

export type UpdateCardRequest = z.infer<typeof updateCardRequestSchema>;

export const cardsListResponseSchema = z.object({
  cards: z.array(cardSchema),
  entryCounts: z.record(z.string(), z.number().int().nonnegative()),
});

export type CardsListResponse = z.infer<typeof cardsListResponseSchema>;

export const cardResponseSchema = z.object({
  card: cardSchema,
});

export type CardResponse = z.infer<typeof cardResponseSchema>;

export const deleteCardResponseSchema = z.object({
  deletedCardId: z.string(),
  unlinkedEntriesCount: z.number().int().nonnegative(),
  cards: z.array(cardSchema),
});

export type DeleteCardResponse = z.infer<typeof deleteCardResponseSchema>;

export const entrySplitSchema = z.object({
  id: z.string().min(1).optional(),
  categoryId: z.string().min(1),
  amountCents: amountCentsSchema,
});

export const entrySchema = z.object({
  id: z.string(),
  userId: z.string(),
  kind: entryKindSchema,
  amountCents: amountCentsSchema,
  occurredOn: isoDateSchema,
  competencia: competenciaSchema,
  description: z.string(),
  originalDescription: z.string().nullable().optional(),
  categoryId: z.string().nullable(),
  cardId: z.string().nullable(),
  recurrenceId: z.string().nullable(),
  recurrenceMonth: competenciaSchema.nullable(),
  externalSource: z.string().nullable().optional(),
  externalId: z.string().nullable().optional(),
  isIgnored: z.boolean().optional(),
  ignoreReason: z.string().nullable().optional(),
  manualOverride: z.boolean().optional(),
  pluggyAccountId: z.string().nullable().optional(),
  pluggyBillId: z.string().nullable().optional(),
  installmentNumber: z.number().int().min(1).nullable().optional(),
  totalInstallments: z.number().int().min(2).nullable().optional(),
  /** Quando o usuário revisou um Lançamento a revisar (ver GLOSSARY.md). */
  reviewedAt: z.string().nullable().optional(),
  /** Divisão opcional do gasto entre 2+ Categorias (ver GLOSSARY.md). */
  splits: z.array(entrySplitSchema).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const createEntryRequestSchema = z
  .object({
    kind: entryKindSchema,
    amountCents: amountCentsSchema,
    occurredOn: isoDateSchema,
    categoryId: z.string().min(1).nullable().optional(),
    cardId: z.string().min(1).nullable().optional(),
    description: z
      .string()
      .trim()
      .max(120, "Descrição deve ter no máximo 120 caracteres.")
      .optional(),
    isFixed: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.kind === "expense" && !data.categoryId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["categoryId"],
        message: "Selecione uma categoria para o gasto.",
      });
    }
    if (data.kind === "income") {
      if (data.categoryId != null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["categoryId"],
          message: "Ganho não deve informar categoria.",
        });
      }
      if (data.cardId != null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["cardId"],
          message: "Ganho não deve informar cartão.",
        });
      }
    }
  });

export type CreateEntryRequest = z.infer<typeof createEntryRequestSchema>;

export const createEntryResponseSchema = z.object({
  entry: entrySchema,
});

export type CreateEntryResponse = z.infer<typeof createEntryResponseSchema>;

export const updateEntryRequestSchema = z
  .object({
    amountCents: amountCentsSchema.optional(),
    occurredOn: isoDateSchema.optional(),
    competencia: competenciaSchema.optional(),
    categoryId: z.string().min(1).nullable().optional(),
    cardId: z.string().min(1).nullable().optional(),
    description: z
      .string()
      .trim()
      .max(120, "Descrição deve ter no máximo 120 caracteres.")
      .optional(),
    scope: recurrenceScopeSchema.optional(),
    isIgnored: z.boolean().optional(),
    applyCategoryRule: z.boolean().optional(),
    applyDescriptionRule: z.boolean().optional(),
    restoreOriginalDescription: z.boolean().optional(),
    /** "Manter em Outros": marca como revisado sem alterar o lançamento. */
    markReviewed: z.literal(true).optional(),
    splits: z
      .array(entrySplitSchema)
      .min(2, "Divisão exige ao menos 2 categorias.")
      .nullable()
      .optional(),
    rulePattern: z
      .string()
      .trim()
      .min(2, "Padrão da regra deve ter ao menos 2 caracteres.")
      .max(80, "Padrão da regra deve ter no máximo 80 caracteres.")
      .optional(),
  })
  .superRefine((data, ctx) => {
    const hasField =
      data.amountCents !== undefined ||
      data.occurredOn !== undefined ||
      data.competencia !== undefined ||
      data.categoryId !== undefined ||
      data.cardId !== undefined ||
      data.description !== undefined ||
      data.isIgnored !== undefined ||
      data.restoreOriginalDescription === true ||
      data.markReviewed === true ||
      data.splits !== undefined;
    if (!hasField) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Informe ao menos um campo para atualizar.",
      });
    }
    if (Array.isArray(data.splits)) {
      const seen = new Set<string>();
      for (const part of data.splits) {
        if (seen.has(part.categoryId)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["splits"],
            message: "Não repita a mesma categoria na divisão.",
          });
          break;
        }
        seen.add(part.categoryId);
      }
    }
  });

export type UpdateEntryRequest = z.infer<typeof updateEntryRequestSchema>;

export const updateEntryResponseSchema = z.object({
  entry: entrySchema,
});

export type UpdateEntryResponse = z.infer<typeof updateEntryResponseSchema>;

export const deleteEntryRequestSchema = z.object({
  scope: recurrenceScopeSchema.optional(),
});

export type DeleteEntryRequest = z.infer<typeof deleteEntryRequestSchema>;

export const deleteEntryResponseSchema = z.object({
  deletedEntryId: z.string(),
});

export type DeleteEntryResponse = z.infer<typeof deleteEntryResponseSchema>;

export const copyPreviousIncomeResponseSchema = z.object({
  competencia: competenciaSchema,
  sourceCompetencia: competenciaSchema,
  entries: z.array(entrySchema),
});

export type CopyPreviousIncomeResponse = z.infer<
  typeof copyPreviousIncomeResponseSchema
>;

export interface UpdateEntryStoragePatch {
  amountCents?: number;
  occurredOn?: string;
  competencia?: Competencia;
  description?: string;
  originalDescription?: string | null;
  categoryId?: string | null;
  cardId?: string | null;
  recurrenceId?: string | null;
  recurrenceMonth?: Competencia | null;
  isIgnored?: boolean;
  ignoreReason?: string | null;
  manualOverride?: boolean;
  pluggyAccountId?: string | null;
  pluggyBillId?: string | null;
  installmentNumber?: number | null;
  totalInstallments?: number | null;
  reviewedAt?: string | null;
}

export const MONTH_SUMMARY_STATUSES = [
  "positive",
  "exceeded",
  "no_income",
] as const;

export type MonthSummaryStatus = (typeof MONTH_SUMMARY_STATUSES)[number];
export const monthSummaryStatusSchema = z.enum(MONTH_SUMMARY_STATUSES);

export const MONTH_OWNER_SCOPES = ["all", "me", "partner"] as const;
export type MonthOwnerScope = (typeof MONTH_OWNER_SCOPES)[number];
export const monthOwnerScopeSchema = z.enum(MONTH_OWNER_SCOPES);

export const HOUSEHOLD_ROLES = ["owner", "member"] as const;
export type HouseholdRole = (typeof HOUSEHOLD_ROLES)[number];
export const householdRoleSchema = z.enum(HOUSEHOLD_ROLES);

export const householdMemberSchema = z.object({
  userId: z.string(),
  displayName: z.string(),
  role: householdRoleSchema,
  mascotFlavor: mascotFlavorSchema,
  joinedAt: z.string(),
});

export type HouseholdMember = z.infer<typeof householdMemberSchema>;

export const householdSchema = z.object({
  id: z.string(),
  name: z.string(),
  inviteCode: z.string(),
  members: z.array(householdMemberSchema),
  createdAt: z.string(),
});

export type Household = z.infer<typeof householdSchema>;

export const householdResponseSchema = z.object({
  household: householdSchema.nullable(),
});

export type HouseholdResponse = z.infer<typeof householdResponseSchema>;

export const createHouseholdRequestSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Informe o nome do espaço.")
    .max(60, "Nome deve ter no máximo 60 caracteres.")
    .default("Nosso dindin"),
});

export type CreateHouseholdRequest = z.input<
  typeof createHouseholdRequestSchema
>;

export const joinHouseholdRequestSchema = z.object({
  inviteCode: z
    .string()
    .trim()
    .min(6, "Código de convite deve ter entre 6 e 12 caracteres.")
    .max(12, "Código de convite deve ter entre 6 e 12 caracteres.")
    .transform((value) => value.toUpperCase()),
});

export type JoinHouseholdRequest = z.input<typeof joinHouseholdRequestSchema>;

export const leaveHouseholdResponseSchema = z.object({
  left: z.boolean(),
});

export type LeaveHouseholdResponse = z.infer<
  typeof leaveHouseholdResponseSchema
>;

export const tubeSegmentSchema = z.object({
  id: z.string(),
  label: z.string(),
  flavor: z.union([categoryFlavorSchema, z.literal("limao")]),
  amountCents: z.number().int().nonnegative(),
  percent: z.number().int().nonnegative(),
});

export type SummaryTubeSegment = z.infer<typeof tubeSegmentSchema>;

export const categoryBreakdownItemSchema = z.object({
  category: categorySchema,
  amountCents: z.number().int().nonnegative(),
  percentOfExpenses: z.number().int().nonnegative(),
  monthlyLimitCents: amountCentsSchema.nullable().default(null),
  limitUsagePercent: z.number().int().nonnegative().nullable().default(null),
});

export type CategoryBreakdownItem = z.infer<typeof categoryBreakdownItemSchema>;

export const invoiceItemSchema = z.object({
  entry: entrySchema,
  category: categorySchema.nullable(),
  isFixed: z.boolean(),
});

export type InvoiceItem = z.infer<typeof invoiceItemSchema>;

export const invoiceSummarySchema = z.object({
  card: cardSchema,
  totalCents: z.number().int().nonnegative(),
  fixedCount: z.number().int().nonnegative(),
  categoryBreakdown: z.array(categoryBreakdownItemSchema).default([]),
  items: z.array(invoiceItemSchema),
});

export type InvoiceSummary = z.infer<typeof invoiceSummarySchema>;

/**
 * Pagamentos de fatura feitos pela conta bancária no mês: entram no total de
 * gastos (é o dinheiro que saiu), mas ficam fora do ranking de Categorias.
 */
export const invoicePaymentsSummarySchema = z.object({
  totalCents: z.number().int().nonnegative(),
  entries: z.array(entrySchema),
});

export type InvoicePaymentsSummary = z.infer<
  typeof invoicePaymentsSummarySchema
>;

export const upcomingInstallmentItemSchema = z.object({
  description: z.string(),
  cardId: z.string(),
  cardName: z.string(),
  cardColor: cardColorSchema,
  amountCents: amountCentsSchema,
  installmentNumber: z.number().int().min(1),
  totalInstallments: z.number().int().min(2),
  isProjected: z.boolean(),
});

export type UpcomingInstallmentItem = z.infer<
  typeof upcomingInstallmentItemSchema
>;

export const upcomingInstallmentMonthSchema = z.object({
  competencia: competenciaSchema,
  totalCents: z.number().int().nonnegative(),
  installmentCount: z.number().int().nonnegative(),
  items: z.array(upcomingInstallmentItemSchema),
});

export type UpcomingInstallmentMonth = z.infer<
  typeof upcomingInstallmentMonthSchema
>;

export const closingSummarySchema = z.object({
  dailyAverageCents: z.number().int().nonnegative(),
  committedPercent: z.number().int().nonnegative(),
  projectedSobraCents: z.number().int(),
});

export type ClosingSummary = z.infer<typeof closingSummarySchema>;

export const accountOriginSchema = z.object({
  name: z.string(),
  type: z.enum(["BANK", "CREDIT"]),
  numberMask: z.string(),
});

export type AccountOrigin = z.infer<typeof accountOriginSchema>;

export const monthSummaryResponseSchema = z.object({
  competencia: competenciaSchema,
  ownerScope: monthOwnerScopeSchema.default("all"),
  memberLabels: z.record(z.string(), z.string()).default({}),
  accountOrigins: z.record(z.string(), accountOriginSchema).optional(),
  incomeCents: z.number().int().nonnegative(),
  previousMonthIncomeCents: z.number().int().nonnegative(),
  expenseCents: z.number().int().nonnegative(),
  sobraCents: z.number().int(),
  incomeCount: z.number().int().nonnegative(),
  expenseCount: z.number().int().nonnegative(),
  status: monthSummaryStatusSchema,
  committedPercent: z.number().int().nonnegative(),
  freePercent: z.number().int().nonnegative(),
  exceededPercent: z.number().int().nonnegative(),
  tubeSegments: z.array(tubeSegmentSchema),
  categoryBreakdown: z.array(categoryBreakdownItemSchema),
  closing: closingSummarySchema,
  invoices: z.array(invoiceSummarySchema),
  upcomingInstallments: z.array(upcomingInstallmentMonthSchema).default([]),
  invoicePayments: invoicePaymentsSummarySchema.default({
    totalCents: 0,
    entries: [],
  }),
  entries: z.array(entrySchema),
  ignoredEntries: z.array(entrySchema).default([]),
  categories: z.array(categorySchema),
  categoryCatalog: z.array(categorySchema).optional(),
  cards: z.array(cardSchema),
});

export type MonthSummaryResponse = z.infer<typeof monthSummaryResponseSchema>;

// ---------------------------------------------------------------------------
// Open Finance · Meu Pluggy (UC-13 / Ticket #17)
// ---------------------------------------------------------------------------

export const PLUGGY_CONNECTION_STATUSES = [
  "active",
  "syncing",
  "error",
] as const;
export type PluggyConnectionStatus =
  (typeof PLUGGY_CONNECTION_STATUSES)[number];
export const pluggyConnectionStatusSchema = z.enum(PLUGGY_CONNECTION_STATUSES);

export const PLUGGY_ACCOUNT_TYPES = ["BANK", "CREDIT"] as const;
export type PluggyAccountType = (typeof PLUGGY_ACCOUNT_TYPES)[number];
export const pluggyAccountTypeSchema = z.enum(PLUGGY_ACCOUNT_TYPES);

/**
 * Registro interno de conexão no servidor/banco; nunca serializado em respostas HTTP.
 */
export interface PluggyConnectionRecord {
  id: string;
  userId: string;
  pluggyItemId: string;
  label: string;
  institutionName: string;
  pluggyClientId: string;
  encryptedClientSecret: string;
  secretIv: string;
  status: PluggyConnectionStatus;
  lastSyncedAt: string | null;
  lastError: string | null;
  /** Última atualização do item no Meu Pluggy (dados vindos do banco). */
  bankUpdatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const pluggyAccountSchema = z.object({
  id: z.string(),
  userId: z.string(),
  connectionId: z.string(),
  pluggyAccountId: z.string(),
  type: pluggyAccountTypeSchema,
  subtype: z.string(),
  name: z.string(),
  numberMask: z.string(),
  balanceCents: z.number().int(),
  currencyCode: z.string(),
  cardId: z.string().nullable(),
  syncEnabled: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type PluggyAccount = z.infer<typeof pluggyAccountSchema>;

export const publicPluggyConnectionSchema = z.object({
  id: z.string(),
  userId: z.string(),
  pluggyItemId: z.string(),
  label: z.string(),
  institutionName: z.string(),
  clientIdPreview: z.string(),
  hasClientSecret: z.literal(true),
  status: pluggyConnectionStatusSchema,
  lastSyncedAt: z.string().nullable(),
  lastError: z.string().nullable(),
  bankUpdatedAt: z.string().nullable(),
  accounts: z.array(pluggyAccountSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type PublicPluggyConnection = z.infer<
  typeof publicPluggyConnectionSchema
>;

export const pluggyCategoryRuleSchema = z.object({
  id: z.string(),
  userId: z.string(),
  matchPattern: z.string(),
  categoryId: z.string().nullable(),
  categoryName: z.string().optional(),
  customDescription: z.string().nullable().optional(),
  createdAt: z.string(),
});

export type PluggyCategoryRule = z.infer<typeof pluggyCategoryRuleSchema>;

const pluggyConnectionLabelSchema = z
  .string()
  .trim()
  .min(1, "Informe um nome para a conexão.")
  .max(60, "Nome da conexão deve ter no máximo 60 caracteres.");

const pluggyIdentifierSchema = z
  .string()
  .trim()
  .min(1, "Campo obrigatório.")
  .max(120, "Identificador deve ter no máximo 120 caracteres.");

const pluggyClientSecretSchema = z
  .string()
  .trim()
  .min(1, "Informe o clientSecret do Meu Pluggy.")
  .max(240, "clientSecret deve ter no máximo 240 caracteres.");

export const createPluggyConnectionRequestSchema = z.object({
  label: pluggyConnectionLabelSchema,
  pluggyClientId: z
    .string()
    .trim()
    .min(1, "Informe o clientId do Meu Pluggy.")
    .max(120, "clientId deve ter no máximo 120 caracteres."),
  pluggyClientSecret: pluggyClientSecretSchema,
  pluggyItemId: pluggyIdentifierSchema.refine(
    (val) => val.length >= 1,
    "Informe o itemId do Meu Pluggy.",
  ),
});

export type CreatePluggyConnectionRequest = z.infer<
  typeof createPluggyConnectionRequestSchema
>;

export const updatePluggyConnectionRequestSchema = z
  .object({
    label: pluggyConnectionLabelSchema.optional(),
    pluggyClientId: z
      .string()
      .trim()
      .min(1, "Informe o clientId do Meu Pluggy.")
      .max(120, "clientId deve ter no máximo 120 caracteres.")
      .optional(),
    pluggyClientSecret: pluggyClientSecretSchema.optional(),
  })
  .refine(
    (data) =>
      data.label !== undefined ||
      data.pluggyClientId !== undefined ||
      data.pluggyClientSecret !== undefined,
    { message: "Informe ao menos um campo para atualizar." },
  );

export type UpdatePluggyConnectionRequest = z.infer<
  typeof updatePluggyConnectionRequestSchema
>;

export const updatePluggyAccountRequestSchema = z
  .object({
    syncEnabled: z.boolean().optional(),
    cardId: z.string().trim().min(1).nullable().optional(),
  })
  .refine(
    (data) => data.syncEnabled !== undefined || data.cardId !== undefined,
    { message: "Informe ao menos um campo para atualizar." },
  );

export type UpdatePluggyAccountRequest = z.infer<
  typeof updatePluggyAccountRequestSchema
>;

export const pluggyConnectionsListResponseSchema = z.object({
  connections: z.array(publicPluggyConnectionSchema),
});

export type PluggyConnectionsListResponse = z.infer<
  typeof pluggyConnectionsListResponseSchema
>;

export const pluggyConnectionResponseSchema = z.object({
  connection: publicPluggyConnectionSchema,
});

export type PluggyConnectionResponse = z.infer<
  typeof pluggyConnectionResponseSchema
>;

export const deletePluggyConnectionResponseSchema = z.object({
  deletedConnectionId: z.string(),
});

export type DeletePluggyConnectionResponse = z.infer<
  typeof deletePluggyConnectionResponseSchema
>;

export const pluggyAccountResponseSchema = z.object({
  account: pluggyAccountSchema,
});

export type PluggyAccountResponse = z.infer<typeof pluggyAccountResponseSchema>;

export const pluggySyncRequestSchema = z.object({
  connectionId: z.string().trim().min(1).optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
});

export type PluggySyncRequest = z.infer<typeof pluggySyncRequestSchema>;

export const pluggySyncConnectionResultSchema = z.object({
  connectionId: z.string(),
  label: z.string(),
  status: z.enum(["ok", "error"]),
  createdCount: z.number().int().nonnegative(),
  updatedCount: z.number().int().nonnegative(),
  ignoredCount: z.number().int().nonnegative(),
  skippedCount: z.number().int().nonnegative(),
  errorMessage: z.string().optional(),
  /** Status do item no Meu Pluggy quando a atualização pedida pelo botão não concluiu (ex.: LOGIN_ERROR). */
  itemStatus: z.string().optional(),
});

export type PluggySyncConnectionResult = z.infer<
  typeof pluggySyncConnectionResultSchema
>;

export const pluggySyncResponseSchema = z.object({
  syncedConnections: z.number().int().nonnegative(),
  createdCount: z.number().int().nonnegative(),
  updatedCount: z.number().int().nonnegative(),
  ignoredCount: z.number().int().nonnegative(),
  results: z.array(pluggySyncConnectionResultSchema),
});

export type PluggySyncResponse = z.infer<typeof pluggySyncResponseSchema>;

export const pluggyRulesListResponseSchema = z.object({
  rules: z.array(pluggyCategoryRuleSchema),
});

export type PluggyRulesListResponse = z.infer<
  typeof pluggyRulesListResponseSchema
>;

export const deletePluggyRuleResponseSchema = z.object({
  deletedRuleId: z.string(),
});

export type DeletePluggyRuleResponse = z.infer<
  typeof deletePluggyRuleResponseSchema
>;

// ---------------------------------------------------------------------------
// Reservas & Cofrinhos (Pluggy /investments + Reservas Manuais)
// ---------------------------------------------------------------------------

export const RESERVE_INVESTMENT_TYPES = [
  "FIXED_INCOME",
  "MUTUAL_FUND",
  "SECURITY",
  "EQUITY",
  "ETF",
  "COE",
  "OTHER",
  "MANUAL",
] as const;

export type ReserveInvestmentType = (typeof RESERVE_INVESTMENT_TYPES)[number];

export const reserveInvestmentTypeSchema = z.enum(RESERVE_INVESTMENT_TYPES);

export const reserveSchema = z.object({
  id: z.string(),
  userId: z.string(),
  connectionId: z.string().nullable(),
  externalSource: z.literal("pluggy").nullable(),
  externalId: z.string().nullable(),
  name: z.string(),
  customName: z.string().nullable(),
  institutionName: z.string(),
  investmentType: reserveInvestmentTypeSchema,
  investmentSubtype: z.string(),
  rateLabel: z.string(),
  balanceCents: z.number().int().nonnegative(),
  goalCents: z.number().int().positive().nullable(),
  flavor: categoryFlavorSchema,
  isHidden: z.boolean(),
  syncedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type Reserve = z.infer<typeof reserveSchema>;

export const createReserveRequestSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Informe um nome para a reserva.")
    .max(80, "Nome deve ter no máximo 80 caracteres."),
  balanceCents: z
    .number()
    .int("Saldo deve ser um número inteiro de centavos.")
    .nonnegative("Saldo não pode ser negativo."),
  goalCents: z
    .number()
    .int("Meta deve ser um número inteiro de centavos.")
    .positive("Meta deve ser maior que zero.")
    .nullable()
    .optional(),
  flavor: categoryFlavorSchema.optional(),
  institutionName: z
    .string()
    .trim()
    .max(80, "Instituição deve ter no máximo 80 caracteres.")
    .optional(),
});

export type CreateReserveRequest = z.infer<typeof createReserveRequestSchema>;

export const updateReserveRequestSchema = z
  .object({
    customName: z
      .string()
      .trim()
      .max(80, "Apelido deve ter no máximo 80 caracteres.")
      .nullable()
      .optional(),
    balanceCents: z
      .number()
      .int("Saldo deve ser um número inteiro de centavos.")
      .nonnegative("Saldo não pode ser negativo.")
      .optional(),
    goalCents: z
      .number()
      .int("Meta deve ser um número inteiro de centavos.")
      .positive("Meta deve ser maior que zero.")
      .nullable()
      .optional(),
    flavor: categoryFlavorSchema.optional(),
    institutionName: z
      .string()
      .trim()
      .max(80, "Instituição deve ter no máximo 80 caracteres.")
      .optional(),
    isHidden: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.customName !== undefined ||
      data.balanceCents !== undefined ||
      data.goalCents !== undefined ||
      data.flavor !== undefined ||
      data.institutionName !== undefined ||
      data.isHidden !== undefined,
    { message: "Informe ao menos um campo para atualizar." },
  );

export type UpdateReserveRequest = z.infer<typeof updateReserveRequestSchema>;

export const reservesListResponseSchema = z.object({
  ownerScope: monthOwnerScopeSchema.default("all"),
  memberLabels: z.record(z.string(), z.string()).default({}),
  totalBalanceCents: z.number().int().nonnegative(),
  visibleCount: z.number().int().nonnegative(),
  reserves: z.array(reserveSchema),
});

export type ReservesListResponse = z.infer<typeof reservesListResponseSchema>;

export const reserveResponseSchema = z.object({
  reserve: reserveSchema,
});

export type ReserveResponse = z.infer<typeof reserveResponseSchema>;

export const deleteReserveResponseSchema = z.object({
  deletedReserveId: z.string(),
});

export type DeleteReserveResponse = z.infer<typeof deleteReserveResponseSchema>;
