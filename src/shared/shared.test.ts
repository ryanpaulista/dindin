import { describe, expect, it } from "vitest";
import {
  CATEGORY_FLAVORS,
  CURATED_CATEGORY_ICONS,
  DEFAULT_CATEGORIES,
  MASCOT_FLAVORS,
  amountCentsSchema,
  categoryFlavorSchema,
  clampDayToCompetencia,
  competenciaSchema,
  createCategoryRequestSchema,
  deletePluggyRuleResponseSchema,
  entrySchema,
  extractInstallmentInfo,
  formatCompactBRL,
  formatCurrencyBRL,
  mascotFlavorSchema,
  normalizeInstallmentBaseDescription,
  pluggyRulesListResponseSchema,
  pluggySyncRequestSchema,
  pluggySyncResponseSchema,
  splitCurrencyParts,
  summarizeCompetencia,
  updateCategoryRequestSchema,
  updateEntryRequestSchema,
  type Card,
  type Category,
  type Entry,
} from "./index.ts";

describe("Domínio compartilhado (src/shared)", () => {
  it("impõe a Flavor-Has-Meaning Rule proibindo Limão em categorias", () => {
    expect(Object.keys(CATEGORY_FLAVORS)).toEqual([
      "goiaba",
      "maracuja",
      "ceu",
      "acai",
      "cupuacu",
      "chocolate",
      "coco_queimado",
      "pistache",
    ]);
    expect(categoryFlavorSchema.safeParse("goiaba").success).toBe(true);
    expect(categoryFlavorSchema.safeParse("cupuacu").success).toBe(true);
    expect(categoryFlavorSchema.safeParse("chocolate").success).toBe(true);
    expect(categoryFlavorSchema.safeParse("coco_queimado").success).toBe(true);
    expect(categoryFlavorSchema.safeParse("pistache").success).toBe(true);
    expect(categoryFlavorSchema.safeParse("limao").success).toBe(false);
    expect(categoryFlavorSchema.safeParse("verde").success).toBe(false);
  });

  it("expõe os 10 Sabores oficiais do Dindin Bot e valida apenas sabores permitidos", () => {
    expect(Object.keys(MASCOT_FLAVORS)).toEqual([
      "ninho",
      "chocolate",
      "pedacinho_do_ceu",
      "biscoito",
      "coco_queimado",
      "morango",
      "limao",
      "maracuja",
      "acai",
      "pistache",
    ]);
    expect(mascotFlavorSchema.safeParse("limao").success).toBe(true);
    expect(mascotFlavorSchema.safeParse("pedacinho_do_ceu").success).toBe(true);
    expect(mascotFlavorSchema.safeParse("uva").success).toBe(false);
  });

  it("define as 5 Categorias padrão com ícones presentes no catálogo curado", () => {
    expect(DEFAULT_CATEGORIES.map((c) => [c.name, c.flavor, c.icon])).toEqual([
      ["Moradia", "goiaba", "home"],
      ["Mercado", "maracuja", "shopping-cart"],
      ["Transporte", "ceu", "car"],
      ["Lazer", "acai", "sparkles"],
      ["Assinaturas", "cupuacu", "repeat"],
    ]);

    for (const category of DEFAULT_CATEGORIES) {
      expect(CURATED_CATEGORY_ICONS).toContain(category.icon);
    }
  });

  it("formata valores inteiros em centavos para pt-BR separando centavos para Centavos Recede", () => {
    expect(splitCurrencyParts(184000)).toEqual({
      sign: "",
      symbol: "R$",
      integerPart: "1.840",
      decimalPart: ",00",
    });
    expect(splitCurrencyParts(-25050)).toEqual({
      sign: "-",
      symbol: "R$",
      integerPart: "250",
      decimalPart: ",50",
    });
    expect(splitCurrencyParts(99)).toEqual({
      sign: "",
      symbol: "R$",
      integerPart: "0",
      decimalPart: ",99",
    });

    expect(formatCurrencyBRL(184000)).toBe("R$ 1.840,00");
    expect(formatCurrencyBRL(0)).toBe("R$ 0,00");
    expect(formatCurrencyBRL(-25050)).toBe("-R$ 250,50");
    expect(formatCompactBRL(155000)).toBe("R$ 1.550");
    expect(formatCompactBRL(155050)).toBe("R$ 1.550,50");
  });

  it("valida Competência (YYYY-MM) e quantias em centavos inteiros positivos", () => {
    expect(competenciaSchema.safeParse("2026-12").success).toBe(true);
    expect(competenciaSchema.safeParse("2026-01").success).toBe(true);
    expect(competenciaSchema.safeParse("2026-00").success).toBe(false);
    expect(competenciaSchema.safeParse("2026-13").success).toBe(false);
    expect(competenciaSchema.safeParse("12-2026").success).toBe(false);

    expect(amountCentsSchema.safeParse(1).success).toBe(true);
    expect(amountCentsSchema.safeParse(520000).success).toBe(true);
    expect(amountCentsSchema.safeParse(0).success).toBe(false);
    expect(amountCentsSchema.safeParse(-100).success).toBe(false);
    expect(amountCentsSchema.safeParse(12.5).success).toBe(false);

    expect(
      entrySchema.safeParse({
        id: "ent-0",
        userId: "user-1",
        kind: "expense",
        amountCents: 0,
        occurredOn: "2026-12-01",
        competencia: "2026-12",
        description: "Zero",
        categoryId: "cat-1",
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      }).success,
    ).toBe(false);
  });

  it("ajusta o dia da recorrência ao último dia válido da competência via clampDayToCompetencia", () => {
    expect(clampDayToCompetencia(31, "2026-02")).toBe("2026-02-28");
    expect(clampDayToCompetencia(31, "2028-02")).toBe("2028-02-29");
    expect(clampDayToCompetencia(31, "2027-04")).toBe("2027-04-30");
    expect(clampDayToCompetencia(5, "2027-01")).toBe("2027-01-05");
  });

  it("exclui lançamentos com isIgnored=true dos totais, Tubo, Faturas e entries, devolvendo-os em ignoredEntries ordenados", () => {
    const mercado: Category = {
      id: "cat-mercado",
      userId: "user-1",
      name: "Mercado",
      icon: "shopping-cart",
      flavor: "maracuja",
      isDefault: true,
      sortOrder: 1,
      createdAt: "2026-11-01T00:00:00.000Z",
      updatedAt: "2026-11-01T00:00:00.000Z",
    };
    const card: Card = {
      id: "card-nu",
      userId: "user-1",
      name: "Nubank",
      color: "acai",
      createdAt: "2026-11-01T00:00:00.000Z",
      updatedAt: "2026-11-01T00:00:00.000Z",
    };
    const entries: Entry[] = [
      {
        id: "ent-prev-income",
        userId: "user-1",
        kind: "income",
        amountCents: 500000,
        occurredOn: "2026-11-05",
        competencia: "2026-11",
        description: "Salário Nov",
        categoryId: null,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        createdAt: "2026-11-05T10:00:00.000Z",
        updatedAt: "2026-11-05T10:00:00.000Z",
      },
      {
        id: "ent-prev-ignored",
        userId: "user-1",
        kind: "income",
        amountCents: 200000,
        occurredOn: "2026-11-10",
        competencia: "2026-11",
        description: "Pix interno Nov",
        categoryId: null,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        isIgnored: true,
        ignoreReason: "internal_transfer",
        createdAt: "2026-11-10T10:00:00.000Z",
        updatedAt: "2026-11-10T10:00:00.000Z",
      },
      {
        id: "ent-income",
        userId: "user-1",
        kind: "income",
        amountCents: 600000,
        occurredOn: "2026-12-05",
        competencia: "2026-12",
        description: "Salário Dez",
        categoryId: null,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        createdAt: "2026-12-05T10:00:00.000Z",
        updatedAt: "2026-12-05T10:00:00.000Z",
      },
      {
        id: "ent-expense-cash",
        userId: "user-1",
        kind: "expense",
        amountCents: 150000,
        occurredOn: "2026-12-08",
        competencia: "2026-12",
        description: "Supermercado",
        categoryId: mercado.id,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        createdAt: "2026-12-08T10:00:00.000Z",
        updatedAt: "2026-12-08T10:00:00.000Z",
      },
      {
        id: "ent-expense-card",
        userId: "user-1",
        kind: "expense",
        amountCents: 90000,
        occurredOn: "2026-12-09",
        competencia: "2026-12",
        description: "Compra no cartão (só na fatura)",
        categoryId: mercado.id,
        cardId: card.id,
        recurrenceId: null,
        recurrenceMonth: null,
        createdAt: "2026-12-09T10:00:00.000Z",
        updatedAt: "2026-12-09T10:00:00.000Z",
      },
      {
        id: "ent-ignored-old",
        userId: "user-1",
        kind: "expense",
        amountCents: 150000,
        occurredOn: "2026-12-10",
        competencia: "2026-12",
        description: "Pix interno",
        categoryId: mercado.id,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        isIgnored: true,
        ignoreReason: "internal_transfer",
        createdAt: "2026-12-10T10:00:00.000Z",
        updatedAt: "2026-12-10T10:00:00.000Z",
      },
      {
        id: "ent-ignored-new",
        userId: "user-1",
        kind: "income",
        amountCents: 150000,
        occurredOn: "2026-12-12",
        competencia: "2026-12",
        description: "Pagamento recebido fatura",
        categoryId: null,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        isIgnored: true,
        ignoreReason: "credit_card_payment",
        createdAt: "2026-12-12T10:00:00.000Z",
        updatedAt: "2026-12-12T10:00:00.000Z",
      },
    ];

    const summary = summarizeCompetencia({
      competencia: "2026-12",
      entries,
      categories: [mercado],
      cards: [card],
      now: new Date("2026-12-15T12:00:00.000Z"),
    });

    expect(summary.incomeCents).toBe(600000);
    expect(summary.previousMonthIncomeCents).toBe(500000);
    // Apenas o gasto direto (1500,00) entra no total; compra do cartão (900,00) fica só na Fatura
    expect(summary.expenseCents).toBe(150000);
    expect(summary.sobraCents).toBe(450000);
    expect(summary.incomeCount).toBe(1);
    expect(summary.expenseCount).toBe(1);
    expect(summary.entries.map((e) => e.id)).toEqual([
      "ent-expense-card",
      "ent-expense-cash",
      "ent-income",
    ]);
    expect(summary.ignoredEntries.map((e) => e.id)).toEqual([
      "ent-ignored-new",
      "ent-ignored-old",
    ]);
    expect(summary.invoices).toHaveLength(1);
    expect(summary.invoices[0]?.totalCents).toBe(90000);
    expect(summary.invoices[0]?.categoryBreakdown).toEqual([
      {
        category: { ...mercado, monthlyLimitCents: null },
        amountCents: 90000,
        percentOfExpenses: 100,
        monthlyLimitCents: null,
        limitUsagePercent: null,
      },
    ]);
    expect(summary.categoryBreakdown).toHaveLength(1);
    expect(summary.categoryBreakdown[0]?.amountCents).toBe(150000);
  });

  it("mantém pagamentos de fatura no total de gastos, mas fora de Outros, expondo o total pago em invoicePayments", () => {
    const outros: Category = {
      id: "cat-outros",
      userId: "user-1",
      name: "Outros",
      icon: "tag",
      flavor: "cupuacu",
      isDefault: false,
      sortOrder: 9,
      createdAt: "2026-11-01T00:00:00.000Z",
      updatedAt: "2026-11-01T00:00:00.000Z",
    } as Category;
    const moradia: Category = {
      ...outros,
      id: "cat-moradia",
      name: "Moradia",
      icon: "home",
      flavor: "goiaba",
      sortOrder: 0,
    } as Category;
    const base = {
      userId: "user-1",
      occurredOn: "2026-12-10",
      competencia: "2026-12" as const,
      cardId: null,
      recurrenceId: null,
      recurrenceMonth: null,
      createdAt: "2026-12-10T10:00:00.000Z",
      updatedAt: "2026-12-10T10:00:00.000Z",
    };
    const entries: Entry[] = [
      {
        ...base,
        id: "inc",
        kind: "income",
        amountCents: 1000000,
        description: "Salário",
        categoryId: null,
      },
      {
        ...base,
        id: "pay-nubank",
        kind: "expense",
        amountCents: 250000,
        description: "Nubank",
        originalDescription: "Pagamento de fatura Nubank",
        categoryId: outros.id,
      },
      {
        ...base,
        id: "pay-itau",
        kind: "expense",
        amountCents: 50000,
        description: "Pgto cartão Itaú",
        categoryId: null,
      },
      {
        ...base,
        id: "outros-real",
        kind: "expense",
        amountCents: 3000,
        description: "Chaveiro",
        categoryId: outros.id,
      },
      {
        ...base,
        id: "pay-recategorized",
        kind: "expense",
        amountCents: 10000,
        description: "Pagamento fatura condomínio",
        categoryId: moradia.id,
      },
    ];

    const summary = summarizeCompetencia({
      competencia: "2026-12",
      entries,
      categories: [moradia, outros],
      cards: [],
      now: new Date("2026-12-15T12:00:00.000Z"),
    });

    expect(summary.expenseCents).toBe(313000);
    expect(summary.invoicePayments.totalCents).toBe(300000);
    expect(summary.invoicePayments.entries.map((e) => e.id).sort()).toEqual([
      "pay-itau",
      "pay-nubank",
    ]);
    expect(
      summary.categoryBreakdown.map((item) => [
        item.category.name,
        item.amountCents,
      ]),
    ).toEqual([
      ["Moradia", 10000],
      ["Outros", 3000],
    ]);
  });

  it("valida updateEntryRequestSchema estendido e schemas Pluggy sync/regras", () => {
    expect(
      updateEntryRequestSchema.safeParse({
        isIgnored: false,
      }).success,
    ).toBe(true);
    expect(
      updateEntryRequestSchema.safeParse({
        categoryId: "cat-1",
        applyCategoryRule: true,
        rulePattern: "IFOOD",
      }).success,
    ).toBe(true);
    expect(
      updateEntryRequestSchema.safeParse({
        applyCategoryRule: true,
      }).success,
    ).toBe(false);

    expect(pluggySyncRequestSchema.safeParse({}).success).toBe(true);
    expect(
      pluggySyncRequestSchema.safeParse({
        connectionId: "conn-1",
        from: "2026-11-01",
        to: "2026-12-15",
      }).success,
    ).toBe(true);
    expect(
      pluggySyncResponseSchema.safeParse({
        syncedConnections: 1,
        createdCount: 2,
        updatedCount: 1,
        ignoredCount: 1,
        results: [
          {
            connectionId: "conn-1",
            label: "Nubank",
            status: "ok",
            createdCount: 2,
            updatedCount: 1,
            ignoredCount: 1,
            skippedCount: 0,
          },
        ],
      }).success,
    ).toBe(true);
    expect(
      pluggyRulesListResponseSchema.safeParse({
        rules: [
          {
            id: "rule-1",
            userId: "user-1",
            matchPattern: "IFOOD",
            categoryId: "cat-1",
            createdAt: "2026-12-15T00:00:00.000Z",
          },
        ],
      }).success,
    ).toBe(true);
    expect(
      deletePluggyRuleResponseSchema.safeParse({
        deletedRuleId: "rule-1",
      }).success,
    ).toBe(true);
  });

  it("valida monthlyLimitCents em criação/edição de categoria e calcula teto único no resumo (individual e casal)", () => {
    expect(
      createCategoryRequestSchema.safeParse({
        name: "Mercado",
        icon: "shopping-cart",
        flavor: "maracuja",
        monthlyLimitCents: 100000,
      }).success,
    ).toBe(true);
    expect(
      createCategoryRequestSchema.safeParse({
        name: "Mercado",
        icon: "shopping-cart",
        flavor: "maracuja",
        monthlyLimitCents: null,
      }).success,
    ).toBe(true);
    expect(
      createCategoryRequestSchema.safeParse({
        name: "Mercado",
        icon: "shopping-cart",
        flavor: "maracuja",
        monthlyLimitCents: 0,
      }).success,
    ).toBe(false);
    expect(
      createCategoryRequestSchema.safeParse({
        name: "Mercado",
        icon: "shopping-cart",
        flavor: "maracuja",
        monthlyLimitCents: -500,
      }).success,
    ).toBe(false);
    expect(
      createCategoryRequestSchema.safeParse({
        name: "Mercado",
        icon: "shopping-cart",
        flavor: "maracuja",
        monthlyLimitCents: 12.5,
      }).success,
    ).toBe(false);

    expect(
      updateCategoryRequestSchema.safeParse({ monthlyLimitCents: 80000 })
        .success,
    ).toBe(true);
    expect(
      updateCategoryRequestSchema.safeParse({ monthlyLimitCents: null })
        .success,
    ).toBe(true);
    expect(
      updateCategoryRequestSchema.safeParse({ monthlyLimitCents: 0 }).success,
    ).toBe(false);

    const ryanMercado: Category = {
      id: "cat-ryan-mercado",
      userId: "user-ryan",
      name: "Mercado",
      icon: "shopping-cart",
      flavor: "maracuja",
      isDefault: true,
      sortOrder: 1,
      monthlyLimitCents: 100000,
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-02T10:00:00.000Z",
    };
    const juliaMercado: Category = {
      id: "cat-julia-mercado",
      userId: "user-julia",
      name: "Mercado",
      icon: "shopping-cart",
      flavor: "maracuja",
      isDefault: true,
      sortOrder: 1,
      monthlyLimitCents: 120000,
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-05T10:00:00.000Z",
    };
    const ryanLazerZero: Category = {
      id: "cat-ryan-lazer",
      userId: "user-ryan",
      name: "Lazer",
      icon: "sparkles",
      flavor: "acai",
      isDefault: true,
      sortOrder: 3,
      monthlyLimitCents: 50000,
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-01T10:00:00.000Z",
    };
    const ryanTransporte: Category = {
      id: "cat-ryan-transp",
      userId: "user-ryan",
      name: "Transporte",
      icon: "car",
      flavor: "ceu",
      isDefault: true,
      sortOrder: 2,
      monthlyLimitCents: 30000,
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-05T10:00:00.000Z",
    };
    const juliaTransporte: Category = {
      id: "cat-julia-transp",
      userId: "user-julia",
      name: "Transporte",
      icon: "car",
      flavor: "ceu",
      isDefault: true,
      sortOrder: 2,
      monthlyLimitCents: 40000,
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-05T10:00:00.000Z",
    };

    const entries: Entry[] = [
      {
        id: "e-1",
        userId: "user-ryan",
        kind: "expense",
        amountCents: 90000,
        occurredOn: "2026-12-05",
        competencia: "2026-12",
        description: "Supermercado Ryan",
        categoryId: ryanMercado.id,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        createdAt: "2026-12-05T10:00:00.000Z",
        updatedAt: "2026-12-05T10:00:00.000Z",
      },
      {
        id: "e-2",
        userId: "user-julia",
        kind: "expense",
        amountCents: 60000,
        occurredOn: "2026-12-06",
        competencia: "2026-12",
        description: "Feira Julia",
        categoryId: juliaMercado.id,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        createdAt: "2026-12-06T10:00:00.000Z",
        updatedAt: "2026-12-06T10:00:00.000Z",
      },
      {
        id: "e-3",
        userId: "user-ryan",
        kind: "expense",
        amountCents: 15000,
        occurredOn: "2026-12-07",
        competencia: "2026-12",
        description: "Combustível",
        categoryId: ryanTransporte.id,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        createdAt: "2026-12-07T10:00:00.000Z",
        updatedAt: "2026-12-07T10:00:00.000Z",
      },
    ];

    const coupleSummary = summarizeCompetencia({
      competencia: "2026-12",
      entries,
      categories: [
        ryanMercado,
        juliaMercado,
        ryanLazerZero,
        ryanTransporte,
        juliaTransporte,
      ],
      cards: [],
      ownerScope: "all",
      preferredOwnerUserId: "user-ryan",
      now: new Date("2026-12-10T12:00:00.000Z"),
    });

    // Lazer com teto e R$ 0 gasto NÃO aparece no breakdown
    expect(
      coupleSummary.categoryBreakdown.find((i) => i.category.name === "Lazer"),
    ).toBeUndefined();

    // Mercado no casal: soma 900 + 600 = 1500, teto único mais recente (Julia = 1200, nunca 2200) -> 125%
    const mercadoItem = coupleSummary.categoryBreakdown.find(
      (i) => i.category.name === "Mercado",
    );
    expect(mercadoItem).toMatchObject({
      amountCents: 150000,
      monthlyLimitCents: 120000,
      limitUsagePercent: 125,
    });

    // Transporte no casal com empate em updatedAt: prefere preferredOwnerUserId (Ryan = 300) -> 50%
    const transpItem = coupleSummary.categoryBreakdown.find(
      (i) => i.category.name === "Transporte",
    );
    expect(transpItem).toMatchObject({
      amountCents: 15000,
      monthlyLimitCents: 30000,
      limitUsagePercent: 50,
    });
  });

  it("valida splits em updateEntryRequestSchema e distribui gastos divididos (conta e fatura) em summarizeCompetencia sem dupla contagem", () => {
    expect(
      updateEntryRequestSchema.safeParse({
        splits: [
          { categoryId: "cat-mercado", amountCents: 20000 },
          { categoryId: "cat-lazer", amountCents: 10000 },
        ],
      }).success,
    ).toBe(true);
    expect(updateEntryRequestSchema.safeParse({ splits: null }).success).toBe(
      true,
    );
    // Menos de 2 categorias deve falhar
    expect(
      updateEntryRequestSchema.safeParse({
        splits: [{ categoryId: "cat-mercado", amountCents: 30000 }],
      }).success,
    ).toBe(false);
    // Categorias duplicadas devem falhar
    expect(
      updateEntryRequestSchema.safeParse({
        splits: [
          { categoryId: "cat-mercado", amountCents: 15000 },
          { categoryId: "cat-mercado", amountCents: 15000 },
        ],
      }).success,
    ).toBe(false);
    // Valor inválido (<= 0) deve falhar
    expect(
      updateEntryRequestSchema.safeParse({
        splits: [
          { categoryId: "cat-mercado", amountCents: 0 },
          { categoryId: "cat-lazer", amountCents: 10000 },
        ],
      }).success,
    ).toBe(false);

    const ts = "2026-12-01T10:00:00.000Z";
    const categories: Category[] = [
      {
        id: "cat-mercado",
        userId: "user-1",
        name: "Mercado",
        icon: "shopping-cart",
        flavor: "maracuja",
        isDefault: true,
        sortOrder: 0,
        monthlyLimitCents: 50000,
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: "cat-moradia",
        userId: "user-1",
        name: "Moradia",
        icon: "home",
        flavor: "goiaba",
        isDefault: true,
        sortOrder: 1,
        monthlyLimitCents: 30000,
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: "cat-lazer",
        userId: "user-1",
        name: "Lazer",
        icon: "sparkles",
        flavor: "acai",
        isDefault: true,
        sortOrder: 2,
        monthlyLimitCents: null,
        createdAt: ts,
        updatedAt: ts,
      },
    ];

    const cards: Card[] = [
      {
        id: "card-nubank",
        userId: "user-1",
        name: "Nubank",
        color: "acai",
        createdAt: ts,
        updatedAt: ts,
      },
    ];

    const entries: Entry[] = [
      {
        id: "inc-1",
        userId: "user-1",
        kind: "income",
        amountCents: 100000,
        occurredOn: "2026-12-05",
        competencia: "2026-12",
        description: "Salário",
        categoryId: null,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        createdAt: ts,
        updatedAt: ts,
      },
      // Gasto da conta dividido em 3 categorias (total R$ 600,00 = 350 Mercado + 150 Moradia + 100 Lazer)
      {
        id: "exp-split-bank",
        userId: "user-1",
        kind: "expense",
        amountCents: 60000,
        occurredOn: "2026-12-08",
        competencia: "2026-12",
        description: "Pagamento fatura Nubank", // Mesmo com descrição parecida, split não cai em Pagamento de fatura
        categoryId: "cat-mercado",
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        splits: [
          { categoryId: "cat-mercado", amountCents: 35000 },
          { categoryId: "cat-moradia", amountCents: 15000 },
          { categoryId: "cat-lazer", amountCents: 10000 },
        ],
        createdAt: ts,
        updatedAt: ts,
      },
      // Gasto simples em Moradia R$ 200,00 -> Moradia total = 350 (passa teto de 300!)
      {
        id: "exp-simple-bank",
        userId: "user-1",
        kind: "expense",
        amountCents: 20000,
        occurredOn: "2026-12-09",
        competencia: "2026-12",
        description: "Conta de luz",
        categoryId: "cat-moradia",
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        createdAt: ts,
        updatedAt: ts,
      },
      // Gasto na fatura dividido em 2 categorias (total R$ 250,00 = 150 Mercado + 100 Lazer)
      {
        id: "exp-split-card",
        userId: "user-1",
        kind: "expense",
        amountCents: 25000,
        occurredOn: "2026-12-10",
        competencia: "2026-12",
        description: "Compra Amazon",
        categoryId: "cat-mercado",
        cardId: "card-nubank",
        recurrenceId: null,
        recurrenceMonth: null,
        splits: [
          { categoryId: "cat-mercado", amountCents: 15000 },
          { categoryId: "cat-lazer", amountCents: 10000 },
        ],
        createdAt: ts,
        updatedAt: ts,
      },
    ];

    const summary = summarizeCompetencia({
      competencia: "2026-12",
      entries,
      categories,
      cards,
      now: new Date("2026-12-12T12:00:00.000Z"),
    });

    // Totais da conta sem dupla contagem
    expect(summary.expenseCents).toBe(80000);
    expect(summary.expenseCount).toBe(2);
    expect(summary.sobraCents).toBe(20000);
    expect(summary.invoicePayments.totalCents).toBe(0);

    // Breakdown da conta + Teto de categoria
    const mercado = summary.categoryBreakdown.find(
      (i) => i.category.id === "cat-mercado",
    );
    const moradia = summary.categoryBreakdown.find(
      (i) => i.category.id === "cat-moradia",
    );
    const lazer = summary.categoryBreakdown.find(
      (i) => i.category.id === "cat-lazer",
    );
    expect(mercado).toMatchObject({
      amountCents: 35000,
      monthlyLimitCents: 50000,
      limitUsagePercent: 70,
    });
    expect(moradia).toMatchObject({
      amountCents: 35000,
      monthlyLimitCents: 30000,
      limitUsagePercent: 117,
    });
    expect(lazer).toMatchObject({
      amountCents: 10000,
      monthlyLimitCents: null,
      limitUsagePercent: null,
    });

    // Tubo de Sobra reflete cada categoria dividida + sobra em Limão
    expect(summary.tubeSegments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: "Mercado", amountCents: 35000 }),
        expect.objectContaining({ label: "Moradia", amountCents: 35000 }),
        expect.objectContaining({ label: "Lazer", amountCents: 10000 }),
        expect.objectContaining({
          id: "sobra-limao",
          flavor: "limao",
          amountCents: 20000,
        }),
      ]),
    );

    // Fatura distribui breakdown por split sem alterar totalCents
    expect(summary.invoices).toHaveLength(1);
    expect(summary.invoices[0]?.totalCents).toBe(25000);
    expect(summary.invoices[0]?.categoryBreakdown).toEqual([
      expect.objectContaining({
        category: expect.objectContaining({ id: "cat-mercado" }),
        amountCents: 15000,
        percentOfExpenses: 60,
      }),
      expect.objectContaining({
        category: expect.objectContaining({ id: "cat-lazer" }),
        amountCents: 10000,
        percentOfExpenses: 40,
      }),
    ]);
  });

  it("extrai informações de parcela via metadados Pluggy ou fallback na descrição e rejeita falsos positivos", () => {
    // Prioridade 1: metadados Pluggy válidos prevalecem sobre a descrição
    expect(
      extractInstallmentInfo({
        metadata: { installmentNumber: 2, totalInstallments: 6 },
        description: "LOJA XYZ 01/03",
      }),
    ).toEqual({ installmentNumber: 2, totalInstallments: 6 });

    // Metadados inválidos caem para fallback na descrição
    expect(
      extractInstallmentInfo({
        metadata: { installmentNumber: 1, totalInstallments: 1 },
        description: "AMAZON PARC 3/10",
      }),
    ).toEqual({ installmentNumber: 3, totalInstallments: 10 });

    // Padrões brasileiros na descrição
    expect(
      extractInstallmentInfo({ description: "LOJA XYZ 02/06" }),
    ).toEqual({ installmentNumber: 2, totalInstallments: 6 });
    expect(
      extractInstallmentInfo({ description: "AMAZON PARC 3/10" }),
    ).toEqual({ installmentNumber: 3, totalInstallments: 10 });
    expect(
      extractInstallmentInfo({ description: "KABUM (04/12)" }),
    ).toEqual({ installmentNumber: 4, totalInstallments: 12 });
    expect(
      extractInstallmentInfo({ description: "MAGALU - 2/6" }),
    ).toEqual({ installmentNumber: 2, totalInstallments: 6 });
    expect(
      extractInstallmentInfo({ description: "PARCELA 01 DE 05" }),
    ).toEqual({ installmentNumber: 1, totalInstallments: 5 });
    expect(
      extractInstallmentInfo({ description: "MERCADO LIVRE 3 DE 6" }),
    ).toEqual({ installmentNumber: 3, totalInstallments: 6 });

    // Rejeição de falsos positivos: datas e números inválidos
    expect(
      extractInstallmentInfo({ description: "COMPRA 12/05/2026" }),
    ).toBeNull();
    expect(
      extractInstallmentInfo({ description: "PAGAMENTO 02/05/26" }),
    ).toBeNull();
    expect(
      extractInstallmentInfo({ description: "COMPRA EM 02/06" }),
    ).toBeNull();
    expect(
      extractInstallmentInfo({ description: "LOJA XYZ 05/03" }),
    ).toBeNull();
    expect(
      extractInstallmentInfo({ description: "LOJA XYZ 01/01" }),
    ).toBeNull();
    expect(
      extractInstallmentInfo({ description: "LOJA XYZ 02/65" }),
    ).toBeNull();
    expect(
      extractInstallmentInfo({ description: "LOJA XYZ 00/06" }),
    ).toBeNull();
    expect(
      extractInstallmentInfo({ description: "RESTAURANTE 24/7" }),
    ).toBeNull();
    expect(
      extractInstallmentInfo({ description: "Supermercado Carrefour" }),
    ).toBeNull();

    // Normalização da descrição base para deduplicação entre meses
    expect(normalizeInstallmentBaseDescription("LOJA XYZ 02/06")).toBe(
      normalizeInstallmentBaseDescription("LOJA XYZ 03/06"),
    );
    expect(normalizeInstallmentBaseDescription("KABUM (04/12)")).toBe(
      normalizeInstallmentBaseDescription("KaBuM (05/12)"),
    );
    expect(normalizeInstallmentBaseDescription("MAGALU - 2/6")).toBe(
      normalizeInstallmentBaseDescription("MAGALU - 3/6"),
    );
    expect(normalizeInstallmentBaseDescription("AMAZON PARC 3/10")).toBe(
      normalizeInstallmentBaseDescription("Amazon"),
    );
    expect(
      normalizeInstallmentBaseDescription("Loja ABC PARCELA 01 DE 05"),
    ).toBe(normalizeInstallmentBaseDescription("Loja ABC PARCELA 02 DE 05"));
  });

  it("projeta upcomingInstallments para até 6 meses futuros, respeita término e deduplica parcelas reais sincronizadas", () => {
    const ts = "2026-12-10T10:00:00.000Z";
    const lazer: Category = {
      id: "cat-lazer",
      userId: "user-1",
      name: "Lazer",
      icon: "sparkles",
      flavor: "acai",
      isDefault: true,
      sortOrder: 0,
      monthlyLimitCents: null,
      createdAt: ts,
      updatedAt: ts,
    };
    const nubank: Card = {
      id: "card-nu",
      userId: "user-1",
      name: "Nubank",
      color: "acai",
      createdAt: ts,
      updatedAt: ts,
    };
    const itau: Card = {
      id: "card-itau",
      userId: "user-1",
      name: "Itaú",
      color: "maracuja",
      createdAt: ts,
      updatedAt: ts,
    };

    const currentEntries: Entry[] = [
      // 2/6 -> projeta 3/6 (2027-01, mas já existe real em futureEntries!), 4/6 (2027-02), 5/6 (2027-03), 6/6 (2027-04)
      {
        id: "ent-notebook-2",
        userId: "user-1",
        kind: "expense",
        amountCents: 50000,
        occurredOn: "2026-12-08",
        competencia: "2026-12",
        description: "Notebook Dell 02/06",
        originalDescription: "LOJA DELL 02/06",
        categoryId: lazer.id,
        cardId: nubank.id,
        recurrenceId: null,
        recurrenceMonth: null,
        installmentNumber: 2,
        totalInstallments: 6,
        createdAt: ts,
        updatedAt: ts,
      },
      // 5/6 -> só projeta 1 mês (6/6 em 2027-01)
      {
        id: "ent-fone-5",
        userId: "user-1",
        kind: "expense",
        amountCents: 15000,
        occurredOn: "2026-12-09",
        competencia: "2026-12",
        description: "Fone Bluetooth",
        categoryId: lazer.id,
        cardId: itau.id,
        recurrenceId: null,
        recurrenceMonth: null,
        installmentNumber: 5,
        totalInstallments: 6,
        createdAt: ts,
        updatedAt: ts,
      },
      // 6/6 -> última parcela, não projeta nada
      {
        id: "ent-mouse-6",
        userId: "user-1",
        kind: "expense",
        amountCents: 8000,
        occurredOn: "2026-12-09",
        competencia: "2026-12",
        description: "Mouse 6/6",
        categoryId: lazer.id,
        cardId: itau.id,
        recurrenceId: null,
        recurrenceMonth: null,
        installmentNumber: 6,
        totalInstallments: 6,
        createdAt: ts,
        updatedAt: ts,
      },
      // 2/12 -> projeta até +6 meses (2027-01 .. 2027-06, ou seja 3/12 .. 8/12)
      {
        id: "ent-geladeira-2",
        userId: "user-1",
        kind: "expense",
        amountCents: 30000,
        occurredOn: "2026-12-05",
        competencia: "2026-12",
        description: "Geladeira",
        categoryId: lazer.id,
        cardId: nubank.id,
        recurrenceId: null,
        recurrenceMonth: null,
        installmentNumber: 2,
        totalInstallments: 12,
        createdAt: ts,
        updatedAt: ts,
      },
      // Ignorado -> não deve projetar
      {
        id: "ent-ignorado",
        userId: "user-1",
        kind: "expense",
        amountCents: 99900,
        occurredOn: "2026-12-05",
        competencia: "2026-12",
        description: "Cancelado 1/4",
        categoryId: lazer.id,
        cardId: nubank.id,
        recurrenceId: null,
        recurrenceMonth: null,
        isIgnored: true,
        installmentNumber: 1,
        totalInstallments: 4,
        createdAt: ts,
        updatedAt: ts,
      },
    ];

    const futureEntries: Entry[] = [
      // Parcela real 3/6 do Notebook já sincronizada em 2027-01 -> não pode duplicar com a projeção de 2/6
      {
        id: "ent-notebook-3-real",
        userId: "user-1",
        kind: "expense",
        amountCents: 50000,
        occurredOn: "2027-01-08",
        competencia: "2027-01",
        description: "LOJA DELL 03/06",
        originalDescription: "LOJA DELL 03/06",
        categoryId: lazer.id,
        cardId: nubank.id,
        recurrenceId: null,
        recurrenceMonth: null,
        installmentNumber: 3,
        totalInstallments: 6,
        createdAt: ts,
        updatedAt: ts,
      },
    ];

    const summary = summarizeCompetencia({
      competencia: "2026-12",
      entries: currentEntries,
      futureEntries,
      categories: [lazer],
      cards: [nubank, itau],
      now: new Date("2026-12-15T12:00:00.000Z"),
    });

    // 6 meses futuros: 2027-01 até 2027-06
    expect(summary.upcomingInstallments.map((m) => m.competencia)).toEqual([
      "2027-01",
      "2027-02",
      "2027-03",
      "2027-04",
      "2027-05",
      "2027-06",
    ]);

    // 2027-01: Notebook 3/6 (REAL, sem duplicata), Geladeira 3/12 (projetada), Fone 6/6 (projetada) -> ordenado por valor desc
    const jan = summary.upcomingInstallments[0]!;
    expect(jan.installmentCount).toBe(3);
    expect(jan.totalCents).toBe(50000 + 30000 + 15000);
    expect(jan.items).toEqual([
      expect.objectContaining({
        cardId: nubank.id,
        cardName: "Nubank",
        cardColor: "acai",
        amountCents: 50000,
        installmentNumber: 3,
        totalInstallments: 6,
        isProjected: false,
      }),
      expect.objectContaining({
        description: "Geladeira",
        cardId: nubank.id,
        amountCents: 30000,
        installmentNumber: 3,
        totalInstallments: 12,
        isProjected: true,
      }),
      expect.objectContaining({
        description: "Fone Bluetooth",
        cardId: itau.id,
        cardName: "Itaú",
        cardColor: "maracuja",
        amountCents: 15000,
        installmentNumber: 6,
        totalInstallments: 6,
        isProjected: true,
      }),
    ]);

    // 2027-02: Notebook 4/6 (projetada uma única vez) + Geladeira 4/12 (Fone acabou em Jan)
    const feb = summary.upcomingInstallments[1]!;
    expect(feb.installmentCount).toBe(2);
    expect(feb.totalCents).toBe(50000 + 30000);
    expect(feb.items.map((i) => `${i.installmentNumber}/${i.totalInstallments}`)).toEqual([
      "4/6",
      "4/12",
    ]);

    // 2027-04: Notebook 6/6 + Geladeira 6/12
    const apr = summary.upcomingInstallments[3]!;
    expect(apr.installmentCount).toBe(2);
    expect(apr.totalCents).toBe(80000);

    // 2027-05 e 2027-06: apenas Geladeira (7/12 e 8/12)
    expect(summary.upcomingInstallments[4]).toMatchObject({
      competencia: "2027-05",
      installmentCount: 1,
      totalCents: 30000,
    });
    expect(summary.upcomingInstallments[5]).toMatchObject({
      competencia: "2027-06",
      installmentCount: 1,
      totalCents: 30000,
    });

    // Quando só há uma parcela 5/6, retorna apenas 1 mês futuro (omite meses zerados)
    const shortSummary = summarizeCompetencia({
      competencia: "2026-12",
      entries: [currentEntries[1]!],
      categories: [lazer],
      cards: [itau],
      now: new Date("2026-12-15T12:00:00.000Z"),
    });
    expect(shortSummary.upcomingInstallments).toHaveLength(1);
    expect(shortSummary.upcomingInstallments[0]?.competencia).toBe("2027-01");
    expect(shortSummary.upcomingInstallments[0]?.totalCents).toBe(15000);

    // Duas compras distintas na mesma loja e mesmo total de parcelas (2/6 e 1/6) não colidem na projeção
    const sameMerchantSummary = summarizeCompetencia({
      competencia: "2026-12",
      entries: [
        {
          id: "ent-amazon-a",
          userId: "user-1",
          kind: "expense",
          amountCents: 10000,
          occurredOn: "2026-12-02",
          competencia: "2026-12",
          description: "AMAZON 02/06",
          categoryId: lazer.id,
          cardId: nubank.id,
          recurrenceId: null,
          recurrenceMonth: null,
          installmentNumber: 2,
          totalInstallments: 6,
          createdAt: ts,
          updatedAt: ts,
        },
        {
          id: "ent-amazon-b",
          userId: "user-1",
          kind: "expense",
          amountCents: 25000,
          occurredOn: "2026-12-10",
          competencia: "2026-12",
          description: "AMAZON 01/06",
          categoryId: lazer.id,
          cardId: nubank.id,
          recurrenceId: null,
          recurrenceMonth: null,
          installmentNumber: 1,
          totalInstallments: 6,
          createdAt: ts,
          updatedAt: ts,
        },
      ],
      categories: [lazer],
      cards: [nubank],
      now: new Date("2026-12-15T12:00:00.000Z"),
    });
    expect(sameMerchantSummary.upcomingInstallments[0]).toMatchObject({
      competencia: "2027-01",
      installmentCount: 2,
      totalCents: 35000,
    });
    expect(
      sameMerchantSummary.upcomingInstallments[0]?.items.map(
        (i) => `${i.installmentNumber}/${i.totalInstallments}`,
      ),
    ).toEqual(["2/6", "3/6"]);
  });
});
