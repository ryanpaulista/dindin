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
  UpcomingInstallmentItem,
  UpcomingInstallmentMonth,
} from "./domain.ts";
import {
  normalizeInstallmentBaseDescription,
  stripInstallmentSuffixForDisplay,
} from "./installments.ts";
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
  futureEntries?: readonly Entry[];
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

const UPCOMING_INSTALLMENTS_HORIZON = 6;

type CardInstallmentEntry = Entry & {
  cardId: string;
  installmentNumber: number;
  totalInstallments: number;
};

function isCardInstallmentEntry(entry: Entry): entry is CardInstallmentEntry {
  return (
    entry.kind === "expense" &&
    entry.cardId !== null &&
    entry.isIgnored !== true &&
    typeof entry.installmentNumber === "number" &&
    typeof entry.totalInstallments === "number" &&
    Number.isInteger(entry.installmentNumber) &&
    Number.isInteger(entry.totalInstallments) &&
    entry.installmentNumber >= 1 &&
    entry.totalInstallments >= 2 &&
    entry.installmentNumber <= entry.totalInstallments
  );
}

function extractPurchaseBases(entry: Entry): string[] {
  const bases = new Set<string>();
  const rawBase = normalizeInstallmentBaseDescription(
    entry.originalDescription ?? entry.description,
  );
  if (rawBase) {
    bases.add(rawBase);
  }
  const descBase = normalizeInstallmentBaseDescription(entry.description);
  if (descBase) {
    bases.add(descBase);
  }
  return Array.from(bases);
}

function buildPurchaseKey(
  competencia: Competencia,
  cardId: string,
  installmentNumber: number,
  totalInstallments: number,
  base: string,
): string {
  return `${competencia}|${cardId}|${installmentNumber}/${totalInstallments}|${base}`;
}

function registerPurchaseKeys(
  covered: Set<string>,
  competencia: Competencia,
  cardId: string,
  installmentNumber: number,
  totalInstallments: number,
  bases: readonly string[],
): void {
  for (const base of bases) {
    covered.add(
      buildPurchaseKey(
        competencia,
        cardId,
        installmentNumber,
        totalInstallments,
        base,
      ),
    );
  }
}

function isPurchaseCovered(
  covered: ReadonlySet<string>,
  competencia: Competencia,
  cardId: string,
  installmentNumber: number,
  totalInstallments: number,
  bases: readonly string[],
): boolean {
  return bases.some((base) =>
    covered.has(
      buildPurchaseKey(
        competencia,
        cardId,
        installmentNumber,
        totalInstallments,
        base,
      ),
    ),
  );
}

function computeUpcomingInstallments(params: {
  competencia: Competencia;
  currentCardExpenses: readonly Entry[];
  futurePool: readonly Entry[];
  cards: readonly Card[];
}): UpcomingInstallmentMonth[] {
  const { competencia, currentCardExpenses, futurePool, cards } = params;
  const cardById = new Map(cards.map((card) => [card.id, card]));
  if (cardById.size === 0) {
    return [];
  }

  const futureCompetencias: Competencia[] = [];
  for (let delta = 1; delta <= UPCOMING_INSTALLMENTS_HORIZON; delta += 1) {
    futureCompetencias.push(shiftCompetencia(competencia, delta));
  }
  const futureCompetenciaSet = new Set<Competencia>(futureCompetencias);
  const lastFutureCompetencia =
    futureCompetencias[futureCompetencias.length - 1]!;

  const itemsByCompetencia = new Map<Competencia, UpcomingInstallmentItem[]>();
  for (const comp of futureCompetencias) {
    itemsByCompetencia.set(comp, []);
  }

  const coveredPurchases = new Set<string>();
  const seenFutureIds = new Set<string>();
  const realFutureInstallments: CardInstallmentEntry[] = [];

  for (const entry of futurePool) {
    if (seenFutureIds.has(entry.id)) continue;
    if (!futureCompetenciaSet.has(entry.competencia)) continue;
    if (!isCardInstallmentEntry(entry)) continue;
    const card = cardById.get(entry.cardId);
    if (!card) continue;

    seenFutureIds.add(entry.id);
    realFutureInstallments.push(entry);

    const bucket = itemsByCompetencia.get(entry.competencia)!;
    bucket.push({
      description: entry.description,
      cardId: card.id,
      cardName: card.name,
      cardColor: card.color,
      amountCents: entry.amountCents,
      installmentNumber: entry.installmentNumber,
      totalInstallments: entry.totalInstallments,
      isProjected: false,
    });

    const bases = extractPurchaseBases(entry);
    registerPurchaseKeys(
      coveredPurchases,
      entry.competencia,
      card.id,
      entry.installmentNumber,
      entry.totalInstallments,
      bases,
    );
  }

  // Projeta a partir das parcelas mais avançadas já sincronizadas em meses futuros
  // e, em seguida, das parcelas da competência atual, evitando qualquer duplicação.
  const sortedRealFuture = [...realFutureInstallments].sort(
    (a, b) =>
      b.competencia.localeCompare(a.competencia) ||
      b.installmentNumber - a.installmentNumber,
  );
  const currentInstallments = currentCardExpenses.filter(
    (entry): entry is CardInstallmentEntry =>
      isCardInstallmentEntry(entry) && cardById.has(entry.cardId),
  );

  const projectionSources: CardInstallmentEntry[] = [
    ...sortedRealFuture,
    ...currentInstallments,
  ];

  for (const source of projectionSources) {
    const remaining = source.totalInstallments - source.installmentNumber;
    if (remaining <= 0) continue;
    const card = cardById.get(source.cardId);
    if (!card) continue;

    const bases = extractPurchaseBases(source);
    const displayDescription = stripInstallmentSuffixForDisplay(
      source.description,
    );

    for (let step = 1; step <= remaining; step += 1) {
      const targetCompetencia = shiftCompetencia(source.competencia, step);
      if (targetCompetencia > lastFutureCompetencia) {
        break;
      }
      if (!futureCompetenciaSet.has(targetCompetencia)) {
        continue;
      }
      const expectedInstallmentNumber = source.installmentNumber + step;
      if (
        isPurchaseCovered(
          coveredPurchases,
          targetCompetencia,
          card.id,
          expectedInstallmentNumber,
          source.totalInstallments,
          bases,
        )
      ) {
        continue;
      }

      const bucket = itemsByCompetencia.get(targetCompetencia)!;
      bucket.push({
        description: displayDescription,
        cardId: card.id,
        cardName: card.name,
        cardColor: card.color,
        amountCents: source.amountCents,
        installmentNumber: expectedInstallmentNumber,
        totalInstallments: source.totalInstallments,
        isProjected: true,
      });

      registerPurchaseKeys(
        coveredPurchases,
        targetCompetencia,
        card.id,
        expectedInstallmentNumber,
        source.totalInstallments,
        bases,
      );
    }
  }

  const result: UpcomingInstallmentMonth[] = [];
  for (const comp of futureCompetencias) {
    const items = itemsByCompetencia.get(comp) ?? [];
    if (items.length === 0) continue;

    items.sort(
      (a, b) =>
        b.amountCents - a.amountCents ||
        a.description.localeCompare(b.description, "pt-BR"),
    );

    const totalCents = items.reduce((sum, item) => sum + item.amountCents, 0);
    if (totalCents > 0) {
      result.push({
        competencia: comp,
        totalCents,
        installmentCount: items.length,
        items,
      });
    }
  }

  return result;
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
  futureEntries,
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

  const upcomingInstallments = computeUpcomingInstallments({
    competencia,
    currentCardExpenses: allExpenseEntries.filter(
      (entry) => entry.cardId !== null,
    ),
    futurePool: futureEntries ?? entries,
    cards,
  });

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
    upcomingInstallments,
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
