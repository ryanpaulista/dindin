import type {
  AccountOrigin,
  Card,
  Category,
  CategoryBreakdownItem,
  Competencia,
  Entry,
  InvoiceItem,
  InvoiceSummary,
  MonthOwnerScope,
  MonthSummaryResponse,
  MonthSummaryStatus,
  SummaryTubeSegment,
} from "./domain.ts";
import { isCreditCardPaymentDescription } from "./invoice-payment.ts";

const MONTH_NAMES_FULL = [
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
] as const;

const MONTH_NAMES_SHORT = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
] as const;

function parseCompetenciaParts(competencia: Competencia): {
  year: number;
  month: number;
} {
  const [yearStr, monthStr] = competencia.split("-");
  return {
    year: Number(yearStr),
    month: Number(monthStr),
  };
}

function getDaysInMonth(competencia: Competencia): number {
  const { year, month } = parseCompetenciaParts(competencia);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function clampDayToCompetencia(
  dayOfMonth: number,
  targetCompetencia: Competencia,
): string {
  const safeDay =
    Number.isFinite(dayOfMonth) && dayOfMonth >= 1
      ? Math.trunc(dayOfMonth)
      : 1;
  const maxDay = getDaysInMonth(targetCompetencia);
  const clampedDay = Math.min(safeDay, maxDay);
  return `${targetCompetencia}-${String(clampedDay).padStart(2, "0")}`;
}

export function clampDateToCompetencia(
  occurredOn: string,
  targetCompetencia: Competencia,
): string {
  const day = Number(occurredOn.slice(8, 10));
  return clampDayToCompetencia(day, targetCompetencia);
}

export function getCurrentCompetencia(now: Date = new Date()): Competencia {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

export function shiftCompetencia(
  competencia: Competencia,
  deltaMonths: number,
): Competencia {
  const { year, month } = parseCompetenciaParts(competencia);
  const totalMonths = year * 12 + (month - 1) + deltaMonths;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = ((totalMonths % 12) + 12) % 12 + 1;
  return `${String(nextYear).padStart(4, "0")}-${String(nextMonth).padStart(2, "0")}`;
}

export function formatCompetenciaShort(
  competencia: Competencia,
  now: Date = new Date(),
): string {
  const { year, month } = parseCompetenciaParts(competencia);
  const monthIndex = month - 1;
  if (year === now.getUTCFullYear()) {
    return MONTH_NAMES_FULL[monthIndex] ?? competencia;
  }
  const shortMonth = MONTH_NAMES_SHORT[monthIndex] ?? competencia;
  return `${shortMonth} ${year}`;
}

export interface SummarizeCompetenciaInput {
  competencia: Competencia;
  entries: readonly Entry[];
  previousMonthEntries?: readonly Entry[];
  categories: readonly Category[];
  cards: readonly Card[];
  ownerScope?: MonthOwnerScope;
  memberLabels?: Record<string, string>;
  accountOrigins?: Record<string, AccountOrigin>;
  preferredOwnerUserId?: string;
  now?: Date;
}

function computeDailyAverageCents(
  competencia: Competencia,
  expenseCents: number,
  now: Date,
): number {
  if (expenseCents <= 0) {
    return 0;
  }

  const currentCompetencia = getCurrentCompetencia(now);
  const divisor =
    competencia === currentCompetencia
      ? Math.max(1, now.getUTCDate())
      : getDaysInMonth(competencia);

  return Math.round(expenseCents / divisor);
}

function compareUpdatedAtDesc(a: string, b: string): number {
  const timeA = Date.parse(a);
  const timeB = Date.parse(b);
  if (Number.isFinite(timeA) && Number.isFinite(timeB)) {
    return timeB - timeA;
  }
  return b.localeCompare(a);
}

type NormalizedCategory = Category & { monthlyLimitCents: number | null };

function resolveMonthlyLimitForGroup(
  group: readonly NormalizedCategory[],
  preferredOwnerUserId?: string,
): number | null {
  const withLimit = group.filter((cat) => cat.monthlyLimitCents != null);
  if (withLimit.length === 0) {
    return null;
  }
  const sorted = [...withLimit].sort((a, b) => {
    const byUpdatedAt = compareUpdatedAtDesc(a.updatedAt, b.updatedAt);
    if (byUpdatedAt !== 0) {
      return byUpdatedAt;
    }
    const aPref =
      preferredOwnerUserId && a.userId === preferredOwnerUserId ? 0 : 1;
    const bPref =
      preferredOwnerUserId && b.userId === preferredOwnerUserId ? 0 : 1;
    return aPref - bPref;
  });
  return sorted[0]?.monthlyLimitCents ?? null;
}

/**
 * Consolida em centavos inteiros o Painel do Mês de uma Competência:
 * totais de entrada/gasto, Sobra, status, segmentos do Tubo de Sobra,
 * ranking de Categorias, Fechamento e Faturas sem dupla contagem.
 */
export function summarizeCompetencia({
  competencia,
  entries,
  previousMonthEntries,
  categories,
  cards,
  ownerScope = "all",
  memberLabels = {},
  accountOrigins,
  preferredOwnerUserId,
  now = new Date(),
}: SummarizeCompetenciaInput): MonthSummaryResponse {
  const sortedCategories: NormalizedCategory[] = categories
    .map((cat) => ({
      ...cat,
      monthlyLimitCents: cat.monthlyLimitCents ?? null,
    }))
    .sort((a, b) => {
      const aPref =
        preferredOwnerUserId && a.userId === preferredOwnerUserId ? 0 : 1;
      const bPref =
        preferredOwnerUserId && b.userId === preferredOwnerUserId ? 0 : 1;
      return a.sortOrder - b.sortOrder || aPref - bPref;
    });
  const categoryById = new Map(sortedCategories.map((cat) => [cat.id, cat]));

  const representativeByName = new Map<string, NormalizedCategory>();
  const categoriesByName = new Map<string, NormalizedCategory[]>();
  for (const cat of sortedCategories) {
    const key = cat.name.trim().toLowerCase();
    const group = categoriesByName.get(key) ?? [];
    group.push(cat);
    categoriesByName.set(key, group);

    const existing = representativeByName.get(key);
    if (!existing) {
      representativeByName.set(key, cat);
    } else if (
      preferredOwnerUserId &&
      existing.userId !== preferredOwnerUserId &&
      cat.userId === preferredOwnerUserId
    ) {
      representativeByName.set(key, cat);
    }
  }
  const deduplicatedCategories = Array.from(representativeByName.values()).sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );

  const allMonthEntries = entries
    .filter((entry) => entry.competencia === competencia)
    .sort(
      (a, b) =>
        b.occurredOn.localeCompare(a.occurredOn) ||
        b.createdAt.localeCompare(a.createdAt),
    );

  const monthEntries = allMonthEntries.filter(
    (entry) => entry.isIgnored !== true,
  );
  const ignoredEntries = allMonthEntries.filter(
    (entry) => entry.isIgnored === true,
  );

  const incomeEntries = monthEntries.filter((entry) => entry.kind === "income");
  const allExpenseEntries = monthEntries.filter(
    (entry) => entry.kind === "expense",
  );
  // Compras vinculadas a uma Fatura (cardId !== null) ficam apenas no detalhamento
  // de Faturas e não somam no total de gastos, Categorias nem Tubo de Sobra;
  // quem contabiliza no mês é o pagamento da fatura na conta bancária (cardId === null).
  const expenseEntries = allExpenseEntries.filter(
    (entry) => entry.cardId === null,
  );

  // Pagamentos de fatura na conta bancária seguem no total de gastos (é o dinheiro
  // que saiu no mês), mas não entram no ranking de Categorias (senão caem em "Outros").
  // Se o casal categorizou o lançamento manualmente (fora de "Outros"), a escolha vale.
  const isInvoicePaymentEntry = (entry: Entry): boolean => {
    if (entry.kind !== "expense" || entry.cardId !== null) return false;
    if (entry.splits && entry.splits.length >= 2) return false;
    const category = entry.categoryId
      ? categoryById.get(entry.categoryId)
      : undefined;
    if (category && category.name.trim().toLowerCase() !== "outros") {
      return false;
    }
    return (
      isCreditCardPaymentDescription(entry.originalDescription ?? "") ||
      isCreditCardPaymentDescription(entry.description)
    );
  };
  const invoicePaymentEntries = expenseEntries.filter(isInvoicePaymentEntry);
  const invoicePaymentIds = new Set(invoicePaymentEntries.map((e) => e.id));
  const invoicePaymentsCents = invoicePaymentEntries.reduce(
    (sum, entry) => sum + entry.amountCents,
    0,
  );

  const previousCompetencia = shiftCompetencia(competencia, -1);
  const previousMonthIncomeCents = (previousMonthEntries ?? entries)
    .filter(
      (entry) =>
        entry.competencia === previousCompetencia &&
        entry.kind === "income" &&
        entry.isIgnored !== true,
    )
    .reduce((sum, entry) => sum + entry.amountCents, 0);

  const incomeCents = incomeEntries.reduce(
    (sum, entry) => sum + entry.amountCents,
    0,
  );
  const expenseCents = expenseEntries.reduce(
    (sum, entry) => sum + entry.amountCents,
    0,
  );
  const sobraCents = incomeCents - expenseCents;

  const status: MonthSummaryStatus =
    incomeCents === 0
      ? "no_income"
      : expenseCents > incomeCents
        ? "exceeded"
        : "positive";

  const committedPercent =
    incomeCents > 0 ? Math.round((expenseCents / incomeCents) * 100) : 0;
  const freePercent =
    incomeCents > 0 ? Math.max(0, 100 - committedPercent) : 0;
  const exceededPercent =
    incomeCents > 0 && expenseCents > incomeCents
      ? Math.round(((expenseCents - incomeCents) / incomeCents) * 100)
      : 0;

  const groupTotalsMap = new Map<string, number>();
  for (const entry of expenseEntries) {
    if (invoicePaymentIds.has(entry.id)) continue;
    if (entry.splits && entry.splits.length >= 2) {
      for (const split of entry.splits) {
        const cat = categoryById.get(split.categoryId);
        if (!cat) continue;
        const key = cat.name.trim().toLowerCase();
        groupTotalsMap.set(
          key,
          (groupTotalsMap.get(key) ?? 0) + split.amountCents,
        );
      }
      continue;
    }
    if (!entry.categoryId) continue;
    const cat = categoryById.get(entry.categoryId);
    if (!cat) continue;
    const key = cat.name.trim().toLowerCase();
    groupTotalsMap.set(key, (groupTotalsMap.get(key) ?? 0) + entry.amountCents);
  }

  const categoryBreakdown: CategoryBreakdownItem[] = deduplicatedCategories
    .map((category) => {
      const key = category.name.trim().toLowerCase();
      const amountCents = groupTotalsMap.get(key) ?? 0;
      const percentOfExpenses =
        expenseCents > 0 ? Math.round((amountCents / expenseCents) * 100) : 0;
      const monthlyLimitCents = resolveMonthlyLimitForGroup(
        categoriesByName.get(key) ?? [category],
        preferredOwnerUserId,
      );
      const limitUsagePercent =
        monthlyLimitCents != null
          ? Math.round((amountCents / monthlyLimitCents) * 100)
          : null;
      return {
        category,
        amountCents,
        percentOfExpenses,
        monthlyLimitCents,
        limitUsagePercent,
      };
    })
    .filter((item) => item.amountCents > 0)
    .sort(
      (a, b) =>
        b.amountCents - a.amountCents ||
        a.category.sortOrder - b.category.sortOrder,
    );

  const tubeSegments: SummaryTubeSegment[] = [];
  if (incomeCents > 0 && sobraCents >= 0) {
    for (const item of categoryBreakdown) {
      tubeSegments.push({
        id: item.category.id,
        label: item.category.name,
        flavor: item.category.flavor,
        amountCents: item.amountCents,
        percent: Math.round((item.amountCents / incomeCents) * 100),
      });
    }
    if (sobraCents > 0) {
      tubeSegments.push({
        id: "sobra-limao",
        label: "Sobra livre",
        flavor: "limao",
        amountCents: sobraCents,
        percent: Math.round((sobraCents / incomeCents) * 100),
      });
    }
  } else if (expenseCents > 0) {
    for (const item of categoryBreakdown) {
      tubeSegments.push({
        id: item.category.id,
        label: item.category.name,
        flavor: item.category.flavor,
        amountCents: item.amountCents,
        percent: Math.round((item.amountCents / expenseCents) * 100),
      });
    }
  }

  const invoices: InvoiceSummary[] = cards
    .map((card) => {
      const items: InvoiceItem[] = allExpenseEntries
        .filter((entry) => entry.cardId === card.id)
        .map((entry) => ({
          entry,
          category: entry.categoryId
            ? (categoryById.get(entry.categoryId) ?? null)
            : null,
          isFixed: entry.recurrenceId !== null,
        }))
        .sort(
          (a, b) =>
            Number(b.isFixed) - Number(a.isFixed) ||
            b.entry.occurredOn.localeCompare(a.entry.occurredOn) ||
            b.entry.createdAt.localeCompare(a.entry.createdAt),
        );

      const totalCents = items.reduce(
        (sum, item) => sum + item.entry.amountCents,
        0,
      );
      const fixedCount = items.filter((item) => item.isFixed).length;

      const invoiceGroupTotals = new Map<string, number>();
      for (const item of items) {
        if (item.entry.splits && item.entry.splits.length >= 2) {
          for (const split of item.entry.splits) {
            const cat = categoryById.get(split.categoryId);
            if (!cat) continue;
            const key = cat.name.trim().toLowerCase();
            invoiceGroupTotals.set(
              key,
              (invoiceGroupTotals.get(key) ?? 0) + split.amountCents,
            );
          }
          continue;
        }
        if (!item.category) continue;
        const key = item.category.name.trim().toLowerCase();
        invoiceGroupTotals.set(
          key,
          (invoiceGroupTotals.get(key) ?? 0) + item.entry.amountCents,
        );
      }

      const invoiceCategoryBreakdown: CategoryBreakdownItem[] =
        deduplicatedCategories
          .map((category) => {
            const key = category.name.trim().toLowerCase();
            const amountCents = invoiceGroupTotals.get(key) ?? 0;
            const percentOfExpenses =
              totalCents > 0 ? Math.round((amountCents / totalCents) * 100) : 0;
            return {
              category,
              amountCents,
              percentOfExpenses,
              monthlyLimitCents: null,
              limitUsagePercent: null,
            };
          })
          .filter((item) => item.amountCents > 0)
          .sort(
            (a, b) =>
              b.amountCents - a.amountCents ||
              a.category.sortOrder - b.category.sortOrder,
          );

      return {
        card,
        totalCents,
        fixedCount,
        categoryBreakdown: invoiceCategoryBreakdown,
        items,
      };
    })
    .filter((invoice) => invoice.items.length > 0);

  return {
    competencia,
    ownerScope,
    memberLabels: { ...memberLabels },
    ...(accountOrigins && Object.keys(accountOrigins).length > 0
      ? { accountOrigins: { ...accountOrigins } }
      : {}),
    incomeCents,
    previousMonthIncomeCents,
    expenseCents,
    sobraCents,
    incomeCount: incomeEntries.length,
    expenseCount: expenseEntries.length,
    status,
    committedPercent,
    freePercent,
    exceededPercent,
    tubeSegments,
    categoryBreakdown,
    closing: {
      dailyAverageCents: computeDailyAverageCents(competencia, expenseCents, now),
      committedPercent,
      projectedSobraCents: sobraCents,
    },
    invoices,
    invoicePayments: {
      totalCents: invoicePaymentsCents,
      entries: invoicePaymentEntries,
    },
    entries: monthEntries,
    ignoredEntries,
    categories: deduplicatedCategories,
    ...(sortedCategories.length > deduplicatedCategories.length
      ? { categoryCatalog: sortedCategories }
      : {}),
    cards: [...cards],
  };
}
