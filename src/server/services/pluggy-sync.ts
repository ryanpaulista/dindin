import {
  CARD_COLOR_IDS,
  COMPETENCIA_REGEX,
  RESERVE_INVESTMENT_TYPES,
  extractInstallmentInfo,
  isCreditCardPaymentDescription,
  shiftCompetencia,
  type Card,
  type CardColorId,
  type Category,
  type CategoryFlavorId,
  type Competencia,
  type CreateEntryInput,
  type Entry,
  type PluggyAccount,
  type PluggyCategoryRule,
  type PluggyConnectionRecord,
  type PluggySyncConnectionResult,
  type ReserveInvestmentType,
  type UpdateEntryStoragePatch,
} from "../../shared/index.ts";
import {
  PluggyAdapterError,
  type PluggyAdapter,
  type PluggyCredentials,
  type PluggyRemoteAccount,
  type PluggyRemoteInvestment,
  type PluggyRemoteItem,
  type PluggyRemoteTransaction,
} from "../adapters/pluggy.ts";
import type {
  StorageAdapter,
  UpsertPluggyReserveStorageInput,
} from "../adapters/types.ts";
import { decryptSecret } from "./crypto.ts";

const DEFAULT_SYNC_WINDOW_DAYS = 90;
const MS_PER_DAY = 86_400_000;

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function pickCuratedCardColor(
  cardName: string,
  existingCardsCount: number,
): CardColorId {
  const normalized = normalizeText(cardName);
  if (normalized.includes("nubank") || normalized.includes("roxinho")) {
    return "acai";
  }
  if (normalized.includes("itau")) {
    return "maracuja";
  }
  if (
    normalized.includes("inter") ||
    normalized.includes("santander") ||
    normalized.includes("bradesco")
  ) {
    return "goiaba";
  }
  if (normalized.includes("caixa") || normalized.includes("brasil")) {
    return "ceu";
  }
  if (normalized.includes("c6") || normalized.includes("xp")) {
    return "grafite";
  }
  return CARD_COLOR_IDS[existingCardsCount % CARD_COLOR_IDS.length]!;
}

/**
 * Sincroniza contas descobertas no Meu Pluggy e vincula ou cria Cartões
 * correspondentes para contas do tipo CREDIT.
 */
export async function syncDiscoveredAccounts(
  storage: StorageAdapter,
  userId: string,
  connectionId: string,
  remoteAccounts: readonly PluggyRemoteAccount[],
  now: Date,
): Promise<PluggyAccount[]> {
  const existingAccounts = await storage.listPluggyAccountsByConnection(
    userId,
    connectionId,
  );

  const existingByPluggyId = new Map(
    existingAccounts.map((account) => [account.pluggyAccountId, account]),
  );
  const needsCardLookup = remoteAccounts.some(
    (remote) =>
      remote.type === "CREDIT" && !existingByPluggyId.has(remote.id),
  );
  const cards: Card[] = needsCardLookup
    ? [...(await storage.listCards(userId))]
    : [];

  const resultByPluggyId = new Map<string, PluggyAccount>(existingByPluggyId);

  for (const remote of remoteAccounts) {
    const existing = existingByPluggyId.get(remote.id);
    const normalizedSubtype = (remote.subtype ?? "").trim();
    const normalizedName = remote.name.trim().slice(0, 80) || "Conta Pluggy";
    const normalizedMask = (remote.number ?? "").trim();
    const balanceCents = Math.round(remote.balance * 100);
    const currencyCode = (remote.currencyCode || "BRL").trim();

    if (
      existing &&
      existing.type === remote.type &&
      existing.subtype === normalizedSubtype &&
      existing.name === normalizedName &&
      existing.numberMask === normalizedMask &&
      existing.balanceCents === balanceCents &&
      existing.currencyCode === currencyCode
    ) {
      continue;
    }

    let cardIdToAssign: string | null | undefined;

    if (!existing && remote.type === "CREDIT") {
      const cardName = remote.name.trim().slice(0, 40) || "Cartão Pluggy";
      const normalizedCardName = normalizeText(cardName);
      let matchedCard = cards.find(
        (card) => normalizeText(card.name) === normalizedCardName,
      );
      if (!matchedCard) {
        matchedCard = await storage.createCard(
          userId,
          {
            name: cardName,
            color: pickCuratedCardColor(cardName, cards.length),
          },
          now,
        );
        cards.push(matchedCard);
      }
      cardIdToAssign = matchedCard.id;
    }

    const upserted = await storage.upsertPluggyAccount(
      userId,
      {
        connectionId,
        pluggyAccountId: remote.id,
        type: remote.type,
        subtype: normalizedSubtype,
        name: normalizedName,
        numberMask: normalizedMask,
        balanceCents,
        currencyCode,
        ...(cardIdToAssign !== undefined ? { cardId: cardIdToAssign } : {}),
      },
      now,
    );
    resultByPluggyId.set(upserted.pluggyAccountId, upserted);
  }

  return Array.from(resultByPluggyId.values());
}

export { isCreditCardPaymentDescription };

const MICRO_ACCOUNT_YIELD_EXACT = new Set([
  "rendimentos",
  "rendimento",
  "rendimento automatico",
  "rendimento da conta",
  "rendimento cdi",
  "rendimento diario",
  "juros sobre saldo",
  "cashback rendimento",
]);

export function isMicroAccountYieldDescription(description: string): boolean {
  const normalized = normalizeText(description);
  if (MICRO_ACCOUNT_YIELD_EXACT.has(normalized)) {
    return true;
  }
  return /^rendimentos?\b/.test(normalized);
}

const CATEGORY_HEURISTIC_RULES: ReadonlyArray<{
  categoryName: string;
  pluggyCategories: readonly string[];
  keywords: readonly string[];
  excludeKeywords?: readonly string[];
}> = [
  {
    categoryName: "moradia",
    pluggyCategories: ["housing", "rent", "utilities", "moradia", "casa"],
    keywords: [
      "aluguel",
      "condominio",
      "energia",
      "enel",
      "light",
      "cosern",
      "neoenergia",
      "cemig",
      "copel",
      "cpfl",
      "equatorial",
      "sabesp",
      "caern",
      "sanepar",
      "agua",
      "comgas",
      "iptu",
      "moradia",
      "imobiliaria",
      "leroy",
      "ferreira costa",
    ],
  },
  {
    categoryName: "mercado",
    pluggyCategories: [
      "groceries",
      "supermarket",
      "supermarkets",
      "food and beverage",
      "supermercado",
      "mercado",
    ],
    excludeKeywords: [
      "mercadolivre",
      "mercado livre",
      "mercadoli",
      "mercadopago",
      "mercado pago",
    ],
    keywords: [
      "supermercado",
      "hipermercado",
      "minimercado",
      "mercadinho",
      "mercado",
      "hortifruti",
      "sacolao",
      "acougue",
      "carrefour",
      "pao de acucar",
      "atacadao",
      "atacarejo",
      "assai",
      "zaffari",
      "nordestao",
      "mateus",
      "guanabara",
      "bistek",
      "angeloni",
      "sonda",
      "extra",
      "padaria",
      "panificadora",
      "mercearia",
    ],
  },
  {
    categoryName: "transporte",
    pluggyCategories: [
      "transportation",
      "transport",
      "public transportation",
      "rideshare",
      "taxi",
      "ride",
      "gas station",
      "fuel",
      "transporte",
    ],
    keywords: [
      "uber",
      "99app",
      "99pop",
      "99 tecnologia",
      "taxi",
      "transporte",
      "combustivel",
      "gasolina",
      "etanol",
      "posto",
      "shell",
      "ipiranga",
      "estacionamento",
      "pedagio",
      "sem parar",
      "metro",
      "bilhete unico",
      "azul linhas",
      "gol linhas",
      "latam",
      "rodoviaria",
    ],
  },
  {
    categoryName: "assinaturas",
    pluggyCategories: [
      "subscriptions",
      "digital services",
      "telecommunications",
      "software",
      "streaming",
      "assinaturas",
    ],
    keywords: [
      "netflix",
      "spotify",
      "amazon prime",
      "prime video",
      "disney",
      "hbo",
      "globoplay",
      "melimais",
      "meli mais",
      "meli+",
      "apple.com",
      "google one",
      "google storage",
      "icloud",
      "youtube",
      "chatgpt",
      "openai",
      "claude",
      "anthropic",
      "github",
      "assinatura",
      "mensalidade",
      "smartfit",
      "wellhub",
      "gympass",
      "academia",
      "claro",
      "vivo",
      "tim",
      "internet",
      "fibra",
    ],
  },
  {
    categoryName: "lazer",
    pluggyCategories: [
      "entertainment",
      "leisure",
      "restaurants",
      "eating out",
      "food delivery",
      "bars",
      "travel",
      "lazer",
      "restaurantes",
      "alimentacao",
    ],
    keywords: [
      "ifood",
      "rappi",
      "aiqfome",
      "ze delivery",
      "restaurante",
      "lanchonete",
      "hamburgueria",
      "pizzaria",
      "choperia",
      "sorveteria",
      "acaiteria",
      "doceria",
      "confeitaria",
      "cafeteria",
      "burger",
      "mcdonalds",
      "subway",
      "starbucks",
      "cookitos",
      "zumbibare",
      "cinema",
      "ingresso",
      "teatro",
      "lazer",
      "airbnb",
      "booking",
      "hotel",
      "viagem",
    ],
  },
  {
    categoryName: "saude",
    pluggyCategories: ["healthcare", "pharmacy", "health", "saude", "farmacia"],
    keywords: [
      "farmacia",
      "drogaria",
      "drugstore",
      "farma",
      "drogasil",
      "raia",
      "pague menos",
      "clinica",
      "hospital",
      "laboratorio",
      "dentista",
    ],
  },
  {
    categoryName: "compras",
    pluggyCategories: ["shopping", "clothing", "online shopping", "compras"],
    keywords: [
      "mercadolivre",
      "mercado livre",
      "shopee",
      "shein",
      "lojas renner",
      "renner",
      "cea ",
      "riachuelo",
      "americanas",
      "magalu",
      "amazon",
    ],
  },
];

function resolveCategoryForRule(
  rule: PluggyCategoryRule,
  userCategoryById: ReadonlyMap<string, Category>,
  userCategoryByName: ReadonlyMap<string, Category>,
  coupleCategoryById: ReadonlyMap<string, Category>,
): string | null {
  if (!rule.categoryId) {
    return null;
  }
  const direct = userCategoryById.get(rule.categoryId);
  if (direct) {
    return direct.id;
  }
  const partnerCat = coupleCategoryById.get(rule.categoryId);
  if (!partnerCat) {
    return null;
  }
  return userCategoryByName.get(normalizeText(partnerCat.name))?.id ?? null;
}

function resolveDescriptionFromRules(params: {
  rawBankDescription: string;
  tx: PluggyRemoteTransaction;
  sortedRules: readonly PluggyCategoryRule[];
}): string | null {
  const { rawBankDescription, tx, sortedRules } = params;
  const haystacks = [
    normalizeText(rawBankDescription),
    normalizeText(tx.description ?? ""),
    normalizeText(tx.merchant?.name ?? ""),
  ].filter(Boolean);

  for (const rule of sortedRules) {
    const alias = rule.customDescription?.trim();
    if (!alias) continue;
    const pattern = normalizeText(rule.matchPattern);
    if (!pattern) continue;
    if (haystacks.some((text) => text.includes(pattern))) {
      return alias.slice(0, 120);
    }
  }
  return null;
}

async function ensureOutrosCategory(
  storage: StorageAdapter,
  userId: string,
  userCategories: Category[],
  userCategoryById: Map<string, Category>,
  userCategoryByName: Map<string, Category>,
  now: Date,
): Promise<Category> {
  const existing = userCategoryByName.get("outros");
  if (existing) {
    return existing;
  }
  const maxSortOrder = userCategories.reduce(
    (max, cat) => Math.max(max, cat.sortOrder),
    -1,
  );
  const [created] = await storage.createCategories(
    userId,
    [
      {
        name: "Outros",
        icon: "tag",
        flavor: "cupuacu",
        isDefault: false,
        sortOrder: maxSortOrder + 1,
      },
    ],
    now,
  );
  const outros = created!;
  userCategories.push(outros);
  userCategoryById.set(outros.id, outros);
  userCategoryByName.set("outros", outros);
  return outros;
}

async function resolveExpenseCategoryId(params: {
  storage: StorageAdapter;
  userId: string;
  description: string;
  tx: PluggyRemoteTransaction;
  sortedRules: readonly PluggyCategoryRule[];
  userCategories: Category[];
  userCategoryById: Map<string, Category>;
  userCategoryByName: Map<string, Category>;
  coupleCategoryById: ReadonlyMap<string, Category>;
  now: Date;
}): Promise<string> {
  const {
    storage,
    userId,
    description,
    tx,
    sortedRules,
    userCategories,
    userCategoryById,
    userCategoryByName,
    coupleCategoryById,
    now,
  } = params;

  const haystacks = [
    normalizeText(description),
    normalizeText(tx.description ?? ""),
    normalizeText(tx.merchant?.name ?? ""),
  ].filter(Boolean);

  for (const rule of sortedRules) {
    const pattern = normalizeText(rule.matchPattern);
    if (!pattern) continue;
    if (haystacks.some((text) => text.includes(pattern))) {
      const resolved = resolveCategoryForRule(
        rule,
        userCategoryById,
        userCategoryByName,
        coupleCategoryById,
      );
      if (resolved) {
        return resolved;
      }
    }
  }

  const normalizedPluggyCategory = normalizeText(tx.category ?? "");
  if (normalizedPluggyCategory) {
    const directNameMatch = userCategoryByName.get(normalizedPluggyCategory);
    if (directNameMatch) {
      return directNameMatch.id;
    }
  }

  for (const heuristic of CATEGORY_HEURISTIC_RULES) {
    const targetCategory = userCategoryByName.get(heuristic.categoryName);
    if (!targetCategory) continue;

    const isExcluded =
      heuristic.excludeKeywords !== undefined &&
      haystacks.some((text) =>
        heuristic.excludeKeywords!.some((ex) => text.includes(ex)),
      );
    if (isExcluded) continue;

    const categoryMatch =
      normalizedPluggyCategory.length > 0 &&
      heuristic.pluggyCategories.some((pc) =>
        normalizedPluggyCategory.includes(pc),
      );
    if (categoryMatch) {
      return targetCategory.id;
    }

    const keywordMatch = haystacks.some((text) =>
      heuristic.keywords.some((kw) => text.includes(kw)),
    );
    if (keywordMatch) {
      return targetCategory.id;
    }
  }

  const outros = await ensureOutrosCategory(
    storage,
    userId,
    userCategories,
    userCategoryById,
    userCategoryByName,
    now,
  );
  return outros.id;
}

const TRANSFER_INDICATORS = [
  "pix",
  "ted",
  "doc",
  "transf",
  "transfer",
] as const;

const SAME_ACCOUNT_RESERVE_INDICATORS = [
  "dinheiro retirado",
  "dinheiro guardado",
  "dinheiro reservado",
  "cofrinho",
  "caixinha",
  "reserva",
  "resgate",
  "aplicacao",
  "rdb",
  "cdb",
  "poupanca",
] as const;

const REFUND_INDICATORS = [
  "reembolso",
  "estorno",
  "estornado",
  "devolucao de",
  "devolucao pix",
  "pix devolvido",
  "transferencia devolvida",
  "chargeback",
  "refund",
] as const;

const REFUND_PAIR_WINDOW_DAYS = 15;

export function isRefundDescription(description: string): boolean {
  const normalized = normalizeText(description);
  return REFUND_INDICATORS.some((token) => normalized.includes(token));
}

function hasTransferIndicator(description: string): boolean {
  const normalized = normalizeText(description);
  return TRANSFER_INDICATORS.some((token) => normalized.includes(token));
}

function hasReserveIndicator(description: string): boolean {
  const normalized = normalizeText(description);
  return SAME_ACCOUNT_RESERVE_INDICATORS.some((token) =>
    normalized.includes(token),
  );
}

function shareMerchantTokens(a: string, b: string): boolean {
  const stopWords = new Set([
    "pagamento",
    "com",
    "pix",
    "qr",
    "reembolso",
    "de",
    "da",
    "do",
    "transferencia",
    "enviada",
    "recebida",
    "estorno",
    "devolucao",
    "ltda",
    "sa",
    "s",
    "a",
  ]);
  const tokenize = (value: string) =>
    normalizeText(value)
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 2 && !stopWords.has(t));
  const tokensA = new Set(tokenize(a));
  if (tokensA.size === 0) return false;
  return tokenize(b).some((token) => tokensA.has(token));
}

function rawEntryDescription(entry: Entry): string {
  return entry.originalDescription ?? entry.description;
}

function parseIsoDayUtcMs(isoDate: string): number {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!);
}

async function detectAndMarkInternalTransfers(params: {
  storage: StorageAdapter;
  coupleUserIds: readonly string[];
  fromIso: string;
  toIso: string;
  now: Date;
}): Promise<number> {
  const { storage, coupleUserIds, fromIso, toIso, now } = params;
  const [accounts, entries] = await Promise.all([
    storage.listPluggyAccountsForUsers(coupleUserIds),
    storage.listEntriesByDateRange(coupleUserIds, fromIso, toIso),
  ]);

  const bankAccountIds = new Set(
    accounts
      .filter((acc) => acc.type === "BANK")
      .map((acc) => acc.id),
  );

  const candidates = entries.filter(
    (entry) =>
      entry.externalSource === "pluggy" &&
      entry.isIgnored !== true &&
      entry.manualOverride !== true &&
      entry.pluggyAccountId != null &&
      bankAccountIds.has(entry.pluggyAccountId),
  );

  const expenses = candidates.filter((entry) => entry.kind === "expense");
  const incomes = candidates.filter((entry) => entry.kind === "income");

  const matchedIds = new Set<string>();
  const idsToMarkByUser = new Map<string, string[]>();

  for (const exp of expenses) {
    if (matchedIds.has(exp.id)) continue;
    const expTime = parseIsoDayUtcMs(exp.occurredOn);

    const matchingIncome = incomes.find((inc) => {
      if (matchedIds.has(inc.id)) return false;
      if (inc.amountCents !== exp.amountCents) return false;
      const diffDays = Math.abs(parseIsoDayUtcMs(inc.occurredOn) - expTime) / MS_PER_DAY;
      if (diffDays > 1) return false;

      // 1. Transferência interna entre duas contas BANK diferentes (ex.: Pix entre bancos do casal)
      if (inc.pluggyAccountId !== exp.pluggyAccountId) {
        return (
          hasTransferIndicator(rawEntryDescription(exp)) ||
          hasTransferIndicator(rawEntryDescription(inc))
        );
      }

      // 2. Movimentação espelhada de Cofrinho/Reserva na mesma conta (ex.: Mercado Pago "Dinheiro retirado")
      if (inc.userId === exp.userId) {
        return (
          hasReserveIndicator(rawEntryDescription(exp)) &&
          hasReserveIndicator(rawEntryDescription(inc))
        );
      }

      return false;
    });

    if (!matchingIncome) continue;

    matchedIds.add(exp.id);
    matchedIds.add(matchingIncome.id);

    const expBucket = idsToMarkByUser.get(exp.userId) ?? [];
    expBucket.push(exp.id);
    idsToMarkByUser.set(exp.userId, expBucket);

    const incBucket = idsToMarkByUser.get(matchingIncome.userId) ?? [];
    incBucket.push(matchingIncome.id);
    idsToMarkByUser.set(matchingIncome.userId, incBucket);
  }

  let markedCount = 0;
  for (const [targetUserId, ids] of idsToMarkByUser.entries()) {
    markedCount += await storage.markEntriesIgnoredBulk(
      targetUserId,
      ids,
      "internal_transfer",
      now,
    );
  }

  // 3. Pareamento de Reembolso / Estorno com o débito cancelado original (0 a 15 dias na mesma conta)
  const bankPluggyEntries = entries.filter(
    (entry) =>
      entry.externalSource === "pluggy" &&
      entry.manualOverride !== true &&
      entry.pluggyAccountId != null &&
      bankAccountIds.has(entry.pluggyAccountId),
  );

  const refundIncomes = bankPluggyEntries.filter(
    (entry) =>
      entry.kind === "income" &&
      (entry.ignoreReason === "refund" ||
        isRefundDescription(rawEntryDescription(entry))),
  );
  const refundDebitPool = bankPluggyEntries.filter(
    (entry) =>
      entry.kind === "expense" &&
      !matchedIds.has(entry.id) &&
      (entry.isIgnored !== true || entry.ignoreReason === "refund"),
  );

  const usedRefundDebitIds = new Set<string>();
  const refundIdsToMarkByUser = new Map<string, string[]>();

  // Ordena reembolsos mais antigos primeiro para pareamento 1-para-1 determinístico
  const sortedRefundIncomes = [...refundIncomes].sort((a, b) =>
    a.occurredOn.localeCompare(b.occurredOn),
  );

  for (const refund of sortedRefundIncomes) {
    const refundTime = parseIsoDayUtcMs(refund.occurredOn);

    if (refund.isIgnored !== true) {
      const bucket = refundIdsToMarkByUser.get(refund.userId) ?? [];
      bucket.push(refund.id);
      refundIdsToMarkByUser.set(refund.userId, bucket);
    }

    const eligibleDebits = refundDebitPool
      .filter((exp) => {
        if (usedRefundDebitIds.has(exp.id)) return false;
        if (exp.userId !== refund.userId) return false;
        if (exp.pluggyAccountId !== refund.pluggyAccountId) return false;
        if (exp.amountCents !== refund.amountCents) return false;
        const diffDays = (refundTime - parseIsoDayUtcMs(exp.occurredOn)) / MS_PER_DAY;
        return diffDays >= 0 && diffDays <= REFUND_PAIR_WINDOW_DAYS;
      })
      .sort((a, b) => {
        // Prioriza débitos já pareados como refund em syncs anteriores (idempotência 1-para-1)
        const aAlready = a.ignoreReason === "refund" ? 0 : 1;
        const bAlready = b.ignoreReason === "refund" ? 0 : 1;
        if (aAlready !== bAlready) return aAlready - bAlready;

        // Depois prioriza mesmo estabelecimento e data mais próxima do reembolso
        const aMerchant = shareMerchantTokens(
          rawEntryDescription(a),
          rawEntryDescription(refund),
        )
          ? 0
          : 1;
        const bMerchant = shareMerchantTokens(
          rawEntryDescription(b),
          rawEntryDescription(refund),
        )
          ? 0
          : 1;
        if (aMerchant !== bMerchant) return aMerchant - bMerchant;

        const aDiff = refundTime - parseIsoDayUtcMs(a.occurredOn);
        const bDiff = refundTime - parseIsoDayUtcMs(b.occurredOn);
        return aDiff - bDiff;
      });

    const matchedDebit = eligibleDebits[0];
    if (!matchedDebit) continue;

    usedRefundDebitIds.add(matchedDebit.id);
    if (matchedDebit.isIgnored !== true) {
      const bucket = refundIdsToMarkByUser.get(matchedDebit.userId) ?? [];
      bucket.push(matchedDebit.id);
      refundIdsToMarkByUser.set(matchedDebit.userId, bucket);
    }
  }

  for (const [targetUserId, ids] of refundIdsToMarkByUser.entries()) {
    markedCount += await storage.markEntriesIgnoredBulk(
      targetUserId,
      ids,
      "refund",
      now,
    );
  }

  return markedCount;
}

function normalizeReserveInvestmentType(
  raw?: string,
): ReserveInvestmentType {
  const upper = (raw ?? "").trim().toUpperCase();
  if (
    (RESERVE_INVESTMENT_TYPES as readonly string[]).includes(upper) &&
    upper !== "MANUAL"
  ) {
    return upper as ReserveInvestmentType;
  }
  return "OTHER";
}

function pickReserveFlavor(
  institutionName: string,
  index: number,
): CategoryFlavorId {
  const normalized = normalizeText(institutionName);
  if (normalized.includes("nubank") || normalized.includes("nuinvest")) {
    return "acai";
  }
  if (normalized.includes("itau")) {
    return "maracuja";
  }
  if (
    normalized.includes("inter") ||
    normalized.includes("santander") ||
    normalized.includes("bradesco")
  ) {
    return "goiaba";
  }
  if (
    normalized.includes("mercado pago") ||
    normalized.includes("mercadopago") ||
    normalized.includes("caixa") ||
    normalized.includes("brasil")
  ) {
    return "ceu";
  }
  const fallback: readonly CategoryFlavorId[] = [
    "pistache",
    "ceu",
    "acai",
    "maracuja",
    "coco_queimado",
  ];
  return fallback[index % fallback.length]!;
}

function formatInvestmentRateLabel(inv: PluggyRemoteInvestment): string {
  const rate =
    typeof inv.rate === "number" && Number.isFinite(inv.rate)
      ? inv.rate
      : null;
  const rateType = (inv.rateType ?? "").trim().toUpperCase();

  if (rate !== null && rate > 0) {
    const formattedRate = Number.isInteger(rate)
      ? String(rate)
      : rate.toFixed(1).replace(".", ",");
    if (rateType === "CDI" || rateType === "SELIC" || rateType === "IPCA") {
      return `${formattedRate}% ${rateType}`;
    }
    return `${formattedRate}% a.a.`;
  }

  if (
    typeof inv.annualRate === "number" &&
    Number.isFinite(inv.annualRate) &&
    inv.annualRate > 0
  ) {
    const pct = inv.annualRate <= 1 ? inv.annualRate * 100 : inv.annualRate;
    return `${pct.toFixed(1).replace(".", ",")}% a.a.`;
  }

  return "";
}

async function syncConnectionInvestments(params: {
  storage: StorageAdapter;
  pluggyAdapter: PluggyAdapter;
  credentials: PluggyCredentials;
  userId: string;
  connection: PluggyConnectionRecord;
  now: Date;
}): Promise<number> {
  const { storage, pluggyAdapter, credentials, userId, connection, now } =
    params;

  if (!pluggyAdapter.listInvestments) {
    return 0;
  }

  let remoteInvestments: PluggyRemoteInvestment[];
  try {
    remoteInvestments = await pluggyAdapter.listInvestments(
      credentials,
      connection.pluggyItemId,
    );
  } catch (invError) {
    if (
      invError instanceof PluggyAdapterError &&
      invError.code === "PLUGGY_AUTH_FAILED"
    ) {
      throw invError;
    }
    // Nem todo conector/consentimento Open Finance expõe /investments; segue sem falhar a sync.
    return 0;
  }

  const syncedAt = now.toISOString();
  const upsertInputs: UpsertPluggyReserveStorageInput[] = [];

  for (const [index, inv] of remoteInvestments.entries()) {
    const rawBalance = inv.balance ?? inv.amount ?? 0;
    const balanceCents = Math.round(Math.max(0, rawBalance) * 100);
    const status = (inv.status ?? "").trim().toUpperCase();
    if (status === "TOTAL_WITHDRAWAL" && balanceCents === 0) {
      continue;
    }

    const name = (inv.name || "Reserva Open Finance").trim().slice(0, 80);
    const institutionName = (
      inv.institution?.name ||
      connection.institutionName ||
      connection.label ||
      ""
    )
      .trim()
      .slice(0, 80);

    upsertInputs.push({
      connectionId: connection.id,
      externalId: inv.id,
      name,
      institutionName,
      investmentType: normalizeReserveInvestmentType(inv.type),
      investmentSubtype: (inv.subtype ?? "").trim().slice(0, 60),
      rateLabel: formatInvestmentRateLabel(inv).slice(0, 60),
      balanceCents,
      flavor: pickReserveFlavor(institutionName || name, index),
      syncedAt,
    });
  }

  if (upsertInputs.length === 0) {
    return 0;
  }

  const synced = await storage.upsertPluggyReservesBulk(
    userId,
    upsertInputs,
    now,
  );
  return synced.length;
}

export interface SyncPluggyConnectionParams {
  storage: StorageAdapter;
  pluggyAdapter: PluggyAdapter;
  encryptionKey: string;
  userId: string;
  connectionId: string;
  preloadedConnection?: PluggyConnectionRecord;
  preloadedCategories?: readonly Category[];
  from?: string;
  to?: string;
  now?: Date;
}

/** Status do item que indicam que o banco não entregou dados novos. */
const ITEM_STATUSES_NEEDING_ATTENTION = new Set([
  "LOGIN_ERROR",
  "WAITING_USER_INPUT",
  "OUTDATED",
]);
export const REFRESH_TIMEOUT_MS = 20_000;

/**
 * Pede ao Meu Pluggy que busque dados novos no banco para cada conexão, todas
 * em paralelo e com o mesmo prazo. Usado pelo botão Sincronizar; webhook e cron
 * já recebem dados recém-atualizados. Falhas não interrompem a sincronização.
 *
 * Retorna, por connectionId, o status do item quando ele exige atenção.
 */
export async function refreshPluggyItems(params: {
  pluggyAdapter: PluggyAdapter;
  encryptionKey: string;
  connections: readonly PluggyConnectionRecord[];
  timeoutMs?: number;
}): Promise<Map<string, string>> {
  const {
    pluggyAdapter,
    encryptionKey,
    connections,
    timeoutMs = REFRESH_TIMEOUT_MS,
  } = params;

  const statusByConnection = new Map<string, string>();
  await Promise.allSettled(
    connections.map(async (conn) => {
      const clientSecret = await decryptSecret(
        conn.encryptedClientSecret,
        conn.secretIv,
        encryptionKey,
      );
      let item: PluggyRemoteItem;
      try {
        item = await pluggyAdapter.refreshItem(
          { clientId: conn.pluggyClientId, clientSecret },
          conn.pluggyItemId,
          { timeoutMs },
        );
      } catch (error) {
        if (
          error instanceof PluggyAdapterError &&
          error.code === "PLUGGY_ITEM_UPDATE_NOT_ALLOWED"
        ) {
          // Esperado no Meu Pluggy (só atualiza pela agenda automática): não
          // gera aviso. O erro sobe para o allSettled, que ignora falhas.
          throw error;
        }
        console.warn("[pluggy-refresh] falhou", {
          connectionId: conn.id,
          error: error instanceof Error ? error.message : String(error),
        });
        throw error;
      }
      console.log("[pluggy-refresh] concluído", {
        connectionId: conn.id,
        status: item.status,
        executionStatus: item.executionStatus,
        lastUpdatedAt: item.lastUpdatedAt,
      });
      if (item.status && ITEM_STATUSES_NEEDING_ATTENTION.has(item.status)) {
        statusByConnection.set(conn.id, item.status);
      }
    }),
  );
  return statusByConnection;
}

/**
 * Executa sincronização idempotente em lote de uma Conexão Open Finance (Meu Pluggy),
 * mapeando faturas, aplicando regras de categorização, respeitando manualOverride
 * e detectando transferências internas / reservas / pagamentos de fatura com
 * número constante O(1) de subrequests ao storage.
 */
export async function syncPluggyConnection(
  params: SyncPluggyConnectionParams,
): Promise<PluggySyncConnectionResult> {
  const {
    storage,
    pluggyAdapter,
    encryptionKey,
    userId,
    connectionId,
    preloadedConnection,
    preloadedCategories,
    from,
    to,
    now = new Date(),
  } = params;

  const connection =
    preloadedConnection ??
    (await storage.getPluggyConnectionById(userId, connectionId));
  if (!connection) {
    return {
      connectionId,
      label: "",
      status: "error",
      createdCount: 0,
      updatedCount: 0,
      ignoredCount: 0,
      skippedCount: 0,
      errorMessage: "Conexão Pluggy não encontrada.",
    };
  }

  let createdCount = 0;
  let updatedCount = 0;
  let ignoredCount = 0;
  let skippedCount = 0;

  try {
    const clientSecret = await decryptSecret(
      connection.encryptedClientSecret,
      connection.secretIv,
      encryptionKey,
    );
    const credentials = {
      clientId: connection.pluggyClientId,
      clientSecret,
    };

    // Data em que o Meu Pluggy trouxe dados do banco pela última vez (informativo).
    let bankUpdatedAt: string | null | undefined;
    try {
      const item = await pluggyAdapter.verifyAndFetchItem(
        credentials,
        connection.pluggyItemId,
      );
      bankUpdatedAt = item.lastUpdatedAt ?? null;
    } catch (error) {
      console.warn("[pluggy-sync] não foi possível ler o item", {
        connectionId,
        error: error instanceof Error ? error.message : String(error),
      });
      bankUpdatedAt = undefined;
    }

    const remoteAccounts = await pluggyAdapter.listAccounts(
      credentials,
      connection.pluggyItemId,
    );
    const accounts = await syncDiscoveredAccounts(
      storage,
      userId,
      connectionId,
      remoteAccounts,
      now,
    );

    const [userCategoriesRaw, household] = await Promise.all([
      preloadedCategories
        ? Promise.resolve(preloadedCategories)
        : storage.listCategories(userId),
      storage.getHouseholdForUser(userId),
    ]);
    const userCategories = [...userCategoriesRaw];
    const coupleUserIds = household
      ? household.members.map((member) => member.userId)
      : [userId];

    const [rules, coupleCategories] = await Promise.all([
      storage.listPluggyCategoryRulesForUsers(coupleUserIds),
      coupleUserIds.length > 1
        ? storage.listCategoriesForUsers(coupleUserIds)
        : Promise.resolve(userCategories),
    ]);

    const sortedRules = [...rules].sort(
      (a, b) =>
        b.matchPattern.trim().length - a.matchPattern.trim().length ||
        (a.userId === userId ? 0 : 1) - (b.userId === userId ? 0 : 1) ||
        b.createdAt.localeCompare(a.createdAt),
    );
    const userCategoryById = new Map(userCategories.map((c) => [c.id, c]));
    const userCategoryByName = new Map(
      userCategories.map((c) => [normalizeText(c.name), c]),
    );
    const coupleCategoryById = new Map(
      coupleCategories.map((c) => [c.id, c]),
    );

    const defaultFrom = new Date(
      now.getTime() - DEFAULT_SYNC_WINDOW_DAYS * MS_PER_DAY,
    )
      .toISOString()
      .slice(0, 10);
    const defaultTo = now.toISOString().slice(0, 10);
    const effectiveFrom = from ?? defaultFrom;
    const effectiveTo = to ?? defaultTo;

    const accountPayloads: Array<{
      account: PluggyAccount;
      billCompetenciaById: Map<string, Competencia>;
      transactions: PluggyRemoteTransaction[];
    }> = [];

    for (const account of accounts) {
      if (!account.syncEnabled) {
        continue;
      }

      const billCompetenciaById = new Map<string, Competencia>();
      if (account.type === "CREDIT") {
        try {
          const bills = await pluggyAdapter.listBills(
            credentials,
            account.pluggyAccountId,
          );
          for (const bill of bills) {
            const month =
              typeof bill.dueDate === "string" ? bill.dueDate.slice(0, 7) : "";
            if (COMPETENCIA_REGEX.test(month)) {
              billCompetenciaById.set(bill.id, month);
            }
          }
        } catch (billError) {
          if (
            billError instanceof PluggyAdapterError &&
            billError.code === "PLUGGY_AUTH_FAILED"
          ) {
            throw billError;
          }
          // Alguns conectores Open Finance não expõem /bills; segue usando occurredOn.
        }
      }

      const transactions = await pluggyAdapter.listTransactions(
        credentials,
        account.pluggyAccountId,
        { from: effectiveFrom, to: effectiveTo },
      );
      console.log("[pluggy-sync] transações recebidas", {
        connectionId,
        pluggyAccountId: account.pluggyAccountId,
        from: effectiveFrom,
        to: effectiveTo,
        count: transactions.length,
        latestDate: transactions.reduce<string | null>(
          (max, tx) => (max === null || tx.date > max ? tx.date : max),
          null,
        ),
      });

      accountPayloads.push({
        account,
        billCompetenciaById,
        transactions,
      });
    }

    const allExternalIds = accountPayloads.flatMap((item) =>
      item.transactions.map((tx) => tx.id),
    );
    const existingEntries =
      allExternalIds.length > 0
        ? await storage.listEntriesByExternalIds(
            userId,
            "pluggy",
            allExternalIds,
          )
        : [];
    const existingByExternalId = new Map<string, Entry>();
    for (const entry of existingEntries) {
      if (entry.externalId) {
        existingByExternalId.set(entry.externalId, entry);
      }
    }

    const entriesToCreate: CreateEntryInput[] = [];
    const queuedCreateIds = new Set<string>();
    const entriesToUpdate: Array<{
      existing: Entry;
      patch: UpdateEntryStoragePatch;
    }> = [];

    for (const { account, billCompetenciaById, transactions } of accountPayloads) {
      const closedMonthsWithLinkedBills = new Set<Competencia>();
      if (account.type === "CREDIT" && billCompetenciaById.size > 0) {
        for (const tx of transactions) {
          const linkedBillId = tx.creditCardMetadata?.billId ?? null;
          if (linkedBillId) {
            const billMonth = billCompetenciaById.get(linkedBillId);
            if (billMonth) {
              closedMonthsWithLinkedBills.add(billMonth);
            }
          }
        }
      }

      for (const tx of transactions) {
        const amountCents = Math.round(Math.abs(tx.amount) * 100);
        if (amountCents <= 0) {
          skippedCount += 1;
          continue;
        }

        const occurredOn = tx.date.slice(0, 10);
        const rawDescription = (tx.description || tx.merchant?.name || "").trim();
        const rawBankDescription = (
          rawDescription || "Lançamento Open Finance"
        ).slice(0, 120);
        const resolvedDescription =
          resolveDescriptionFromRules({
            rawBankDescription,
            tx,
            sortedRules,
          }) ?? rawBankDescription;

        let kind: Entry["kind"];
        let cardId: string | null = null;
        let pluggyBillId: string | null = null;
        const occurredMonth = occurredOn.slice(0, 7) as Competencia;
        let competencia: Competencia = occurredMonth;
        let isIgnored = false;
        let ignoreReason: string | null = null;

        if (account.type === "CREDIT" && tx.type === "DEBIT") {
          kind = "expense";
          cardId = account.cardId;
          pluggyBillId = tx.creditCardMetadata?.billId ?? null;
          if (pluggyBillId) {
            competencia =
              billCompetenciaById.get(pluggyBillId) ?? competencia;
          } else if (closedMonthsWithLinkedBills.has(occurredMonth)) {
            // Compra pós-fechamento sem billId enquanto já existe fatura fechada neste mês -> próxima fatura aberta
            competencia = shiftCompetencia(occurredMonth, 1);
          }
        } else if (account.type === "CREDIT" && tx.type === "CREDIT") {
          kind = "income";
          pluggyBillId = tx.creditCardMetadata?.billId ?? null;
          isIgnored = true;
          ignoreReason = isCreditCardPaymentDescription(rawBankDescription)
            ? "credit_card_payment"
            : "credit_card_credit";
        } else if (account.type === "BANK" && tx.type === "DEBIT") {
          // Débitos na conta bancária (inclusive pagamento da fatura do cartão)
          // contabilizam nos gastos do mês; os itens individuais da fatura (cardId !== null)
          // ficam apenas no detalhamento de Faturas, sem dupla contagem.
          kind = "expense";
        } else {
          kind = "income";
          if (
            account.type === "BANK" &&
            isRefundDescription(rawBankDescription)
          ) {
            isIgnored = true;
            ignoreReason = "refund";
          } else if (
            account.type === "BANK" &&
            isMicroAccountYieldDescription(rawBankDescription)
          ) {
            isIgnored = true;
            ignoreReason = "account_yield";
          }
        }

        const installmentInfo =
          account.type === "CREDIT" && kind === "expense"
            ? extractInstallmentInfo({
                metadata: tx.creditCardMetadata,
                description: rawBankDescription,
              })
            : null;
        const installmentNumber = installmentInfo?.installmentNumber ?? null;
        const totalInstallments = installmentInfo?.totalInstallments ?? null;

        const categoryId =
          kind === "expense"
            ? await resolveExpenseCategoryId({
                storage,
                userId,
                description: rawBankDescription,
                tx,
                sortedRules,
                userCategories,
                userCategoryById,
                userCategoryByName,
                coupleCategoryById,
                now,
              })
            : null;

        const existing = existingByExternalId.get(tx.id);

        if (!existing) {
          if (queuedCreateIds.has(tx.id)) {
            skippedCount += 1;
            continue;
          }
          queuedCreateIds.add(tx.id);
          entriesToCreate.push({
            kind,
            amountCents,
            occurredOn,
            competencia,
            description: resolvedDescription,
            originalDescription: rawBankDescription,
            categoryId,
            cardId,
            externalSource: "pluggy",
            externalId: tx.id,
            isIgnored,
            ignoreReason,
            manualOverride: false,
            pluggyAccountId: account.id,
            pluggyBillId,
            installmentNumber,
            totalInstallments,
          });
          if (isIgnored) {
            ignoredCount += 1;
          }
          continue;
        }

        if (existing.manualOverride === true) {
          const overridePatch: UpdateEntryStoragePatch = {};
          if (existing.pluggyBillId == null && pluggyBillId !== null) {
            overridePatch.pluggyBillId = pluggyBillId;
          }
          if (existing.originalDescription == null) {
            overridePatch.originalDescription = rawBankDescription;
          }
          if (
            existing.installmentNumber == null &&
            installmentInfo !== null
          ) {
            overridePatch.installmentNumber = installmentInfo.installmentNumber;
            overridePatch.totalInstallments = installmentInfo.totalInstallments;
          }
          if (Object.keys(overridePatch).length > 0) {
            entriesToUpdate.push({
              existing,
              patch: overridePatch,
            });
          } else {
            skippedCount += 1;
          }
          continue;
        }

        const preservedPairReason =
          existing.ignoreReason === "internal_transfer" ||
          existing.ignoreReason === "refund"
            ? existing.ignoreReason
            : null;
        const effectiveIsIgnored = preservedPairReason !== null ? true : isIgnored;
        const effectiveIgnoreReason = preservedPairReason ?? ignoreReason;
        const nextOriginalDescription =
          existing.originalDescription ?? rawBankDescription;

        const hasChanges =
          amountCents !== existing.amountCents ||
          competencia !== existing.competencia ||
          resolvedDescription !== existing.description ||
          nextOriginalDescription !== (existing.originalDescription ?? null) ||
          (pluggyBillId ?? null) !== (existing.pluggyBillId ?? null) ||
          (installmentNumber ?? null) !== (existing.installmentNumber ?? null) ||
          (totalInstallments ?? null) !== (existing.totalInstallments ?? null) ||
          (categoryId ?? null) !== (existing.categoryId ?? null) ||
          Boolean(effectiveIsIgnored) !== Boolean(existing.isIgnored) ||
          (effectiveIgnoreReason ?? null) !== (existing.ignoreReason ?? null);

        if (hasChanges) {
          entriesToUpdate.push({
            existing,
            patch: {
              amountCents,
              competencia,
              description: resolvedDescription,
              originalDescription: nextOriginalDescription,
              pluggyBillId,
              installmentNumber,
              totalInstallments,
              categoryId,
              isIgnored: effectiveIsIgnored,
              ignoreReason: effectiveIgnoreReason,
            },
          });
        } else {
          skippedCount += 1;
        }
      }
    }

    if (entriesToCreate.length > 0) {
      const createdEntries = await storage.createEntriesBulk(
        userId,
        entriesToCreate,
        now,
      );
      createdCount += createdEntries.length;
    }

    if (entriesToUpdate.length > 0) {
      const updatedEntries = await storage.updateEntriesBulk(
        userId,
        entriesToUpdate,
        now,
      );
      updatedCount += updatedEntries.length;
    }

    const transferIgnoredCount = await detectAndMarkInternalTransfers({
      storage,
      coupleUserIds,
      fromIso: effectiveFrom,
      toIso: effectiveTo,
      now,
    });
    ignoredCount += transferIgnoredCount;

    await syncConnectionInvestments({
      storage,
      pluggyAdapter,
      credentials,
      userId,
      connection,
      now,
    });

    await storage.updatePluggyConnection(
      userId,
      connectionId,
      {
        status: "active",
        lastSyncedAt: now.toISOString(),
        lastError: null,
        ...(bankUpdatedAt !== undefined ? { bankUpdatedAt } : {}),
      },
      now,
    );

    return {
      connectionId,
      label: connection.label,
      status: "ok",
      createdCount,
      updatedCount,
      ignoredCount,
      skippedCount,
    };
  } catch (error) {
    const message =
      error instanceof PluggyAdapterError || error instanceof Error
        ? error.message
        : "Erro desconhecido ao sincronizar conexão Pluggy.";

    await storage.updatePluggyConnection(
      userId,
      connectionId,
      {
        status: "error",
        lastError: message.slice(0, 240),
      },
      now,
    );

    return {
      connectionId,
      label: connection.label,
      status: "error",
      createdCount,
      updatedCount,
      ignoredCount,
      skippedCount,
      errorMessage: message,
    };
  }
}

export interface SyncAllActivePluggyConnectionsParams {
  storage: StorageAdapter;
  pluggyAdapter: PluggyAdapter;
  encryptionKey: string;
  now?: Date;
}

/**
 * Sincroniza todas as conexões ativas (não marcadas com erro) do banco,
 * utilizado pelo Cron Trigger agendado.
 */
export async function syncAllActivePluggyConnections(
  params: SyncAllActivePluggyConnectionsParams,
): Promise<PluggySyncConnectionResult[]> {
  const { storage, pluggyAdapter, encryptionKey, now = new Date() } = params;
  const connections: PluggyConnectionRecord[] =
    await storage.listAllActivePluggyConnections();

  const results: PluggySyncConnectionResult[] = [];
  for (const conn of connections) {
    const result = await syncPluggyConnection({
      storage,
      pluggyAdapter,
      encryptionKey,
      userId: conn.userId,
      connectionId: conn.id,
      now,
    });
    results.push(result);
  }
  return results;
}
