import { describe, expect, it } from "vitest";
import {
  InMemoryAuthAdapter,
  InMemoryStorageAdapter,
} from "./adapters/in-memory.ts";
import { createApp } from "./app.ts";

const FIXED_NOW = new Date("2026-12-10T12:00:00.000Z");

function createTestHarness() {
  const authAdapter = new InMemoryAuthAdapter();
  const storageAdapter = new InMemoryStorageAdapter();
  const app = createApp({
    authAdapter,
    storageAdapter,
    now: () => FIXED_NOW,
  });

  authAdapter.registerToken("token-ryan", {
    id: "user-ryan",
    email: "ryan@dindin.app",
    displayName: "Ryan Paulista",
  });
  authAdapter.registerToken("token-julia", {
    id: "user-julia",
    email: "julia@dindin.app",
    displayName: "Julia Mendes",
  });
  authAdapter.registerToken("token-intruso", {
    id: "user-intruso",
    email: "intruso@dindin.app",
    displayName: "Carlos Intruso",
  });

  return { app, storageAdapter };
}

describe("Seam 1 · Visão de Casal: Households e Filtro (?owner=all|me|partner)", () => {
  it("cria household com código de 6 caracteres, permite entrada case-insensitive, bloqueia 3ª pessoa (409 HOUSEHOLD_FULL), rejeita código inválido (404) e permite sair", async () => {
    const { app } = createTestHarness();

    const unauth = await app.request("/api/household");
    expect(unauth.status).toBe(401);

    const initialRes = await app.request("/api/household", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(initialRes.status).toBe(200);
    expect(await initialRes.json()).toEqual({ household: null });

    const createRes = await app.request("/api/household", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Casa Ryan & Julia" }),
    });
    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as {
      household: {
        id: string;
        name: string;
        inviteCode: string;
        members: Array<{
          userId: string;
          displayName: string;
          role: string;
        }>;
      };
    };
    expect(createdBody.household.name).toBe("Casa Ryan & Julia");
    expect(createdBody.household.inviteCode).toMatch(/^[A-Z0-9]{6}$/);
    expect(createdBody.household.members).toHaveLength(1);
    expect(createdBody.household.members[0]).toMatchObject({
      userId: "user-ryan",
      displayName: "Ryan Paulista",
      role: "owner",
    });

    // Impede criar segundo household quando já pertence a um
    const dupCreateRes = await app.request("/api/household", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    expect(dupCreateRes.status).toBe(409);
    expect(await dupCreateRes.json()).toMatchObject({
      error: { code: "ALREADY_IN_HOUSEHOLD" },
    });

    // Código inválido -> 404 HOUSEHOLD_NOT_FOUND
    const badJoinRes = await app.request("/api/household/join", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-julia",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ inviteCode: "ZZZZ99" }),
    });
    expect(badJoinRes.status).toBe(404);
    expect(await badJoinRes.json()).toMatchObject({
      error: { code: "HOUSEHOLD_NOT_FOUND" },
    });

    // Parceira entra com código em minúsculas e espaços -> 200
    const joinRes = await app.request("/api/household/join", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-julia",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        inviteCode: `  ${createdBody.household.inviteCode.toLowerCase()}  `,
      }),
    });
    expect(joinRes.status).toBe(200);
    const joinedBody = (await joinRes.json()) as typeof createdBody;
    expect(joinedBody.household.id).toBe(createdBody.household.id);
    expect(joinedBody.household.members).toHaveLength(2);
    expect(joinedBody.household.members.map((m) => m.userId)).toEqual([
      "user-ryan",
      "user-julia",
    ]);

    // 3ª pessoa tenta entrar -> 409 HOUSEHOLD_FULL
    const thirdJoinRes = await app.request("/api/household/join", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-intruso",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ inviteCode: createdBody.household.inviteCode }),
    });
    expect(thirdJoinRes.status).toBe(409);
    expect(await thirdJoinRes.json()).toMatchObject({
      error: { code: "HOUSEHOLD_FULL" },
    });

    // Julia sai do espaço -> Ryan fica sozinho e depois sai (exclui household)
    const leaveJulia = await app.request("/api/household/leave", {
      method: "DELETE",
      headers: { Authorization: "Bearer token-julia" },
    });
    expect(leaveJulia.status).toBe(200);
    expect(await leaveJulia.json()).toEqual({ left: true });

    const ryanAfterJuliaLeft = await app.request("/api/household", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(
      ((await ryanAfterJuliaLeft.json()) as { household: { members: unknown[] } })
        .household.members,
    ).toHaveLength(1);

    const leaveRyan = await app.request("/api/household/leave", {
      method: "DELETE",
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(leaveRyan.status).toBe(200);

    const ryanFinal = await app.request("/api/household", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(await ryanFinal.json()).toEqual({ household: null });

    // Código antigo não existe mais depois que todos saíram
    const joinOldCode = await app.request("/api/household/join", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-intruso",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ inviteCode: createdBody.household.inviteCode }),
    });
    expect(joinOldCode.status).toBe(404);
  });

  it("consolida mês do casal (?owner=all|me|partner) sem duplicar categorias, materializa recorrências dos dois, isola terceiros e permite edição conjunta preservando autoria", async () => {
    const { app } = createTestHarness();

    // Antes de ter parceiro: ?owner=partner retorna mês vazio
    const soloPartnerRes = await app.request("/api/months/2026-12?owner=partner", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(soloPartnerRes.status).toBe(200);
    expect(await soloPartnerRes.json()).toMatchObject({
      ownerScope: "partner",
      incomeCents: 0,
      expenseCents: 0,
      entries: [],
    });

    // Query ?owner=invalido -> 400 VALIDATION_ERROR
    const invalidOwnerRes = await app.request("/api/months/2026-12?owner=outro", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(invalidOwnerRes.status).toBe(400);
    expect(await invalidOwnerRes.json()).toMatchObject({
      error: { code: "VALIDATION_ERROR" },
    });

    // Onboarding Ryan e Julia + criação de espaço do casal
    const [ryanMeRes, juliaMeRes] = await Promise.all([
      app.request("/api/me", { headers: { Authorization: "Bearer token-ryan" } }),
      app.request("/api/me", { headers: { Authorization: "Bearer token-julia" } }),
    ]);
    const ryanMe = (await ryanMeRes.json()) as {
      categories: Array<{ id: string; name: string }>;
    };
    const juliaMe = (await juliaMeRes.json()) as {
      categories: Array<{ id: string; name: string }>;
    };
    const ryanCats = new Map(ryanMe.categories.map((c) => [c.name, c.id]));
    const juliaCats = new Map(juliaMe.categories.map((c) => [c.name, c.id]));

    const createRes = await app.request("/api/household", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Nosso dindin" }),
    });
    const { household } = (await createRes.json()) as {
      household: { inviteCode: string };
    };

    await app.request("/api/household/join", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-julia",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ inviteCode: household.inviteCode }),
    });

    // Ryan lança: renda R$ 4.000, Moradia R$ 1.200, Mercado R$ 500
    await app.request("/api/entries", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        kind: "income",
        amountCents: 400000,
        occurredOn: "2026-12-05",
        description: "Salário Ryan",
      }),
    });
    await app.request("/api/entries", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        kind: "expense",
        amountCents: 120000,
        occurredOn: "2026-12-06",
        categoryId: ryanCats.get("Moradia"),
        description: "Aluguel",
      }),
    });
    await app.request("/api/entries", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        kind: "expense",
        amountCents: 50000,
        occurredOn: "2026-12-07",
        categoryId: ryanCats.get("Mercado"),
        description: "Supermercado",
      }),
    });

    // Julia cria cartão + lança: renda R$ 3.000, Moradia R$ 800, Assinatura fixa R$ 50 em 2026-11
    const juliaCardRes = await app.request("/api/cards", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-julia",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Inter Julia", color: "maracuja" }),
    });
    const { card: juliaCard } = (await juliaCardRes.json()) as {
      card: { id: string };
    };

    await app.request("/api/entries", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-julia",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        kind: "income",
        amountCents: 300000,
        occurredOn: "2026-12-05",
        description: "Salário Julia",
      }),
    });
    const juliaMoradiaRes = await app.request("/api/entries", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-julia",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        kind: "expense",
        amountCents: 80000,
        occurredOn: "2026-12-08",
        categoryId: juliaCats.get("Moradia"),
        description: "Condomínio",
      }),
    });
    const { entry: juliaMoradia } = (await juliaMoradiaRes.json()) as {
      entry: { id: string; userId: string };
    };

    await app.request("/api/entries", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-julia",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        kind: "expense",
        amountCents: 5000,
        occurredOn: "2026-11-10",
        categoryId: juliaCats.get("Assinaturas"),
        cardId: juliaCard.id,
        description: "Streaming",
        isFixed: true,
      }),
    });

    // Visão Casal (?owner=all) em 2026-12: materializa Streaming de Julia e agrega Moradia (1200 + 800 = 2000)
    const coupleRes = await app.request("/api/months/2026-12?owner=all", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(coupleRes.status).toBe(200);
    const coupleBody = (await coupleRes.json()) as {
      ownerScope: string;
      memberLabels: Record<string, string>;
      incomeCents: number;
      expenseCents: number;
      sobraCents: number;
      categories: Array<{ id: string; name: string }>;
      categoryBreakdown: Array<{
        category: { id: string; userId: string; name: string };
        amountCents: number;
      }>;
      tubeSegments: Array<{ label: string; amountCents: number }>;
      invoices: Array<{ card: { name: string }; totalCents: number }>;
    };
    expect(coupleBody.ownerScope).toBe("all");
    expect(coupleBody.memberLabels).toEqual({
      "user-ryan": "Ryan",
      "user-julia": "Julia",
    });
    expect(coupleBody.incomeCents).toBe(700000);
    // Streaming (R$ 50) está no cartão Inter Julia -> fica só na fatura, não soma no total de gastos
    expect(coupleBody.expenseCents).toBe(250000);
    expect(coupleBody.sobraCents).toBe(450000);
    expect(coupleBody.categories).toHaveLength(5);

    // Moradia aparece UMA única vez somando Ryan (1200) + Julia (800) = 2000
    const moradiaItems = coupleBody.categoryBreakdown.filter(
      (item) => item.category.name === "Moradia",
    );
    expect(moradiaItems).toHaveLength(1);
    expect(moradiaItems[0]!.amountCents).toBe(200000);
    expect(moradiaItems[0]!.category.userId).toBe("user-ryan");
    expect(
      coupleBody.tubeSegments.filter((seg) => seg.label === "Moradia"),
    ).toHaveLength(1);
    expect(coupleBody.invoices).toHaveLength(1);
    expect(coupleBody.invoices[0]).toMatchObject({
      card: { name: "Inter Julia" },
      totalCents: 5000,
    });

    // Filtro ?owner=me
    const meRes = await app.request("/api/months/2026-12?owner=me", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(meRes.status).toBe(200);
    expect(await meRes.json()).toMatchObject({
      ownerScope: "me",
      incomeCents: 400000,
      expenseCents: 170000,
      sobraCents: 230000,
    });

    // Filtro ?owner=partner
    const partnerRes = await app.request("/api/months/2026-12?owner=partner", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(partnerRes.status).toBe(200);
    expect(await partnerRes.json()).toMatchObject({
      ownerScope: "partner",
      incomeCents: 300000,
      expenseCents: 80000,
      sobraCents: 220000,
    });

    // Isolamento total contra 3º usuário fora do casal
    const intrusoMonth = await app.request("/api/months/2026-12", {
      headers: { Authorization: "Bearer token-intruso" },
    });
    expect(intrusoMonth.status).toBe(200);
    expect(await intrusoMonth.json()).toMatchObject({
      incomeCents: 0,
      expenseCents: 0,
      entries: [],
    });

    const intrusoEdit = await app.request(`/api/entries/${juliaMoradia.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-intruso",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ amountCents: 99999 }),
    });
    expect(intrusoEdit.status).toBe(404);

    // Ryan pode editar lançamento de Julia preservando userId original
    const partnerEdit = await app.request(`/api/entries/${juliaMoradia.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amountCents: 90000,
        description: "Condomínio atualizado",
      }),
    });
    expect(partnerEdit.status).toBe(200);
    const editedBody = (await partnerEdit.json()) as {
      entry: { userId: string; amountCents: number; description: string };
    };
    expect(editedBody.entry).toMatchObject({
      userId: "user-julia",
      amountCents: 90000,
      description: "Condomínio atualizado",
    });

    // Ryan pode editar lançamento de Julia com categoria homônima dele -> mapeia para a categoria equivalente de Julia
    const crossCategoryEdit = await app.request(`/api/entries/${juliaMoradia.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        categoryId: ryanCats.get("Mercado"),
      }),
    });
    expect(crossCategoryEdit.status).toBe(200);
    const crossCategoryBody = (await crossCategoryEdit.json()) as {
      entry: { userId: string; categoryId: string };
    };
    expect(crossCategoryBody.entry.userId).toBe("user-julia");
    expect(crossCategoryBody.entry.categoryId).toBe(juliaCats.get("Mercado"));

    // Se Ryan passar uma categoria exclusiva dele (ex.: "Pets") que Julia não tem, mapeia para "Outros" de Julia
    const ryanCustomCatRes = await app.request("/api/categories", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Pets", icon: "paw-print", flavor: "goiaba" }),
    });
    expect(ryanCustomCatRes.status).toBe(201);
    const { category: ryanPets } = (await ryanCustomCatRes.json()) as {
      category: { id: string };
    };

    const fallbackCatEdit = await app.request(`/api/entries/${juliaMoradia.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        categoryId: ryanPets.id,
      }),
    });
    expect(fallbackCatEdit.status).toBe(200);
    const fallbackCatBody = (await fallbackCatEdit.json()) as {
      entry: { userId: string; categoryId: string };
    };
    const juliaCatsAfterRes = await app.request("/api/categories", {
      headers: { Authorization: "Bearer token-julia" },
    });
    const juliaCatsAfter = (
      (await juliaCatsAfterRes.json()) as {
        categories: Array<{ id: string; userId: string; name: string }>;
      }
    ).categories;
    const juliaOutros = juliaCatsAfter.find((c) => c.name === "Outros");
    expect(juliaOutros).toBeDefined();
    expect(fallbackCatBody.entry.categoryId).toBe(juliaOutros!.id);

    // Restaura Moradia usando a própria categoria de Julia diretamente
    const restoreMoradia = await app.request(`/api/entries/${juliaMoradia.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        categoryId: juliaCats.get("Moradia"),
      }),
    });
    expect(restoreMoradia.status).toBe(200);

    // Ryan pode excluir lançamento de Julia
    const partnerDelete = await app.request(`/api/entries/${juliaMoradia.id}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(partnerDelete.status).toBe(200);
  });

  it("aplica um único teto compartilhado na visão Casal (nunca soma em dobro) e preserva tetos individuais em me/partner", async () => {
    let currentTime = new Date("2026-12-01T10:00:00.000Z");
    const authAdapter = new InMemoryAuthAdapter();
    const storageAdapter = new InMemoryStorageAdapter();
    authAdapter.registerToken("token-ryan", {
      id: "user-ryan",
      email: "ryan@dindin.app",
      displayName: "Ryan",
    });
    authAdapter.registerToken("token-julia", {
      id: "user-julia",
      email: "julia@dindin.app",
      displayName: "Julia",
    });
    const app = createApp({
      authAdapter,
      storageAdapter,
      now: () => currentTime,
    });

    // Forma casal
    const createHh = await app.request("/api/household", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Casa" }),
    });
    const { household } = (await createHh.json()) as {
      household: { inviteCode: string };
    };
    await app.request("/api/household/join", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-julia",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ inviteCode: household.inviteCode }),
    });

    const ryanMe = (await (
      await app.request("/api/me", {
        headers: { Authorization: "Bearer token-ryan" },
      })
    ).json()) as { categories: Array<{ id: string; name: string }> };
    const juliaMe = (await (
      await app.request("/api/me", {
        headers: { Authorization: "Bearer token-julia" },
      })
    ).json()) as { categories: Array<{ id: string; name: string }> };

    const ryanMercadoId = ryanMe.categories.find((c) => c.name === "Mercado")!.id;
    const juliaMercadoId = juliaMe.categories.find(
      (c) => c.name === "Mercado",
    )!.id;

    // Ryan define teto de R$ 1.000 em 02/12
    currentTime = new Date("2026-12-02T10:00:00.000Z");
    await app.request(`/api/categories/${ryanMercadoId}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ monthlyLimitCents: 100000 }),
    });

    // Julia define teto mais recente de R$ 1.200 em 04/12
    currentTime = new Date("2026-12-04T10:00:00.000Z");
    await app.request(`/api/categories/${juliaMercadoId}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-julia",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ monthlyLimitCents: 120000 }),
    });

    // Ryan gasta R$ 800, Julia gasta R$ 700 (soma casal = R$ 1.500)
    currentTime = new Date("2026-12-06T12:00:00.000Z");
    await app.request("/api/entries", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        kind: "expense",
        amountCents: 80000,
        occurredOn: "2026-12-06",
        categoryId: ryanMercadoId,
        description: "Supermercado Ryan",
      }),
    });
    await app.request("/api/entries", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-julia",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        kind: "expense",
        amountCents: 70000,
        occurredOn: "2026-12-06",
        categoryId: juliaMercadoId,
        description: "Supermercado Julia",
      }),
    });

    // Casal (?owner=all): teto único mais recente (120000, NUNCA 220000) contra soma 150000 -> 125%
    const coupleRes = await app.request("/api/months/2026-12?owner=all", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    const coupleBody = (await coupleRes.json()) as {
      categoryBreakdown: Array<{
        category: { name: string };
        amountCents: number;
        monthlyLimitCents: number | null;
        limitUsagePercent: number | null;
      }>;
    };
    expect(coupleBody.categoryBreakdown[0]).toMatchObject({
      category: { name: "Mercado" },
      amountCents: 150000,
      monthlyLimitCents: 120000,
      limitUsagePercent: 125,
    });

    // Individual (?owner=me): usa o teto de Ryan (100000) contra gasto de Ryan (80000) -> 80%
    const meRes = await app.request("/api/months/2026-12?owner=me", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    const meBody = (await meRes.json()) as {
      categoryBreakdown: Array<{
        amountCents: number;
        monthlyLimitCents: number | null;
        limitUsagePercent: number | null;
      }>;
    };
    expect(meBody.categoryBreakdown[0]).toMatchObject({
      amountCents: 80000,
      monthlyLimitCents: 100000,
      limitUsagePercent: 80,
    });

    // Individual (?owner=partner): usa o teto de Julia (120000) contra gasto de Julia (70000) -> 58%
    const partnerRes = await app.request("/api/months/2026-12?owner=partner", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    const partnerBody = (await partnerRes.json()) as {
      categoryBreakdown: Array<{
        amountCents: number;
        monthlyLimitCents: number | null;
        limitUsagePercent: number | null;
      }>;
    };
    expect(partnerBody.categoryBreakdown[0]).toMatchObject({
      amountCents: 70000,
      monthlyLimitCents: 120000,
      limitUsagePercent: 58,
    });
  });
});
