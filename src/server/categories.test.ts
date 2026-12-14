import { describe, expect, it } from "vitest";
import {
  InMemoryAuthAdapter,
  InMemoryStorageAdapter,
} from "./adapters/in-memory.ts";
import { createApp } from "./app.ts";

const FIXED_NOW = new Date("2026-12-06T12:00:00.000Z");

function createTestHarness() {
  const authAdapter = new InMemoryAuthAdapter();
  const storageAdapter = new InMemoryStorageAdapter();
  authAdapter.registerToken("token-ana", {
    id: "user-ana",
    email: "ana@dindin.app",
    displayName: "Ana",
  });
  authAdapter.registerToken("token-bruno", {
    id: "user-bruno",
    email: "bruno@dindin.app",
    displayName: "Bruno",
  });

  const app = createApp({
    authAdapter,
    storageAdapter,
    now: () => FIXED_NOW,
  });

  return { app, storageAdapter };
}

describe("Seam 1 · Gestão de Categorias (GET/POST/PATCH/DELETE /api/categories)", () => {
  it("lista categorias com contagem de lançamentos, cria nova categoria e bloqueia Limão (400), nome vazio (400) e duplicado (409)", async () => {
    const { app, storageAdapter } = createTestHarness();

    const unauth = await app.request("/api/categories");
    expect(unauth.status).toBe(401);

    const listRes = await app.request("/api/categories", {
      headers: { Authorization: "Bearer token-ana" },
    });
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      categories: Array<{ id: string; name: string; sortOrder: number }>;
      entryCounts: Record<string, number>;
    };
    expect(listBody.categories).toHaveLength(5);
    expect(listBody.entryCounts).toEqual({});

    const moradiaId = listBody.categories[0]!.id;
    storageAdapter.seedEntries([
      {
        id: "ent-1",
        userId: "user-ana",
        kind: "expense",
        amountCents: 100000,
        occurredOn: "2026-12-05",
        competencia: "2026-12",
        description: "Aluguel",
        categoryId: moradiaId,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        createdAt: FIXED_NOW.toISOString(),
        updatedAt: FIXED_NOW.toISOString(),
      },
    ]);

    const listWithCountsRes = await app.request("/api/categories", {
      headers: { Authorization: "Bearer token-ana" },
    });
    expect(listWithCountsRes.status).toBe(200);
    const listWithCounts = (await listWithCountsRes.json()) as {
      entryCounts: Record<string, number>;
    };
    expect(listWithCounts.entryCounts[moradiaId]).toBe(1);

    // Recorrência futura (sem entries materializadas ainda) também entra na contagem de vínculos
    const transporteId = listBody.categories[2]!.id;
    await storageAdapter.createRecurrence(
      "user-ana",
      {
        kind: "expense",
        amountCents: 15000,
        description: "Bilhete Único",
        categoryId: transporteId,
        cardId: null,
        dayOfMonth: 5,
        startMonth: "2027-02",
        endMonth: null,
      },
      FIXED_NOW,
    );

    const listWithRecurrenceRes = await app.request("/api/categories", {
      headers: { Authorization: "Bearer token-ana" },
    });
    expect(listWithRecurrenceRes.status).toBe(200);
    const listWithRecurrence = (await listWithRecurrenceRes.json()) as {
      entryCounts: Record<string, number>;
    };
    expect(listWithRecurrence.entryCounts[transporteId]).toBe(1);

    // Rejeita sabor Limão (Flavor-Has-Meaning Rule)
    const limaoRes = await app.request("/api/categories", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "Investimentos",
        icon: "briefcase",
        flavor: "limao",
      }),
    });
    expect(limaoRes.status).toBe(400);
    expect(await limaoRes.json()).toMatchObject({
      error: { code: "VALIDATION_ERROR" },
    });

    // Rejeita nome vazio
    const emptyRes = await app.request("/api/categories", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "   ",
        icon: "paw-print",
        flavor: "chocolate",
      }),
    });
    expect(emptyRes.status).toBe(400);
    expect(await emptyRes.json()).toMatchObject({
      error: { code: "VALIDATION_ERROR" },
    });

    // Cria categoria personalizada com sucesso
    const createRes = await app.request("/api/categories", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "Pet",
        icon: "paw-print",
        flavor: "chocolate",
      }),
    });
    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as {
      category: {
        id: string;
        name: string;
        icon: string;
        flavor: string;
        isDefault: boolean;
        sortOrder: number;
      };
    };
    expect(createdBody.category).toMatchObject({
      name: "Pet",
      icon: "paw-print",
      flavor: "chocolate",
      isDefault: false,
      sortOrder: 5,
    });

    // Bloqueia duplicado case-insensitive (409)
    const dupRes = await app.request("/api/categories", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "  pet ",
        icon: "paw-print",
        flavor: "pistache",
      }),
    });
    expect(dupRes.status).toBe(409);
    expect(await dupRes.json()).toEqual({
      error: {
        code: "CATEGORY_DUPLICATE",
        message: "Já existe uma categoria com esse nome.",
      },
    });
  });

  it("atualiza categoria via PATCH e valida existência (404), Limão (400), vazio (400) e duplicado (409)", async () => {
    const { app } = createTestHarness();

    const listRes = await app.request("/api/categories", {
      headers: { Authorization: "Bearer token-ana" },
    });
    const { categories } = (await listRes.json()) as {
      categories: Array<{ id: string; name: string }>;
    };
    const moradiaId = categories[0]!.id;

    // 404 em ID inexistente ou de outro usuário
    const notFoundRes = await app.request("/api/categories/cat-inexistente", {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Outro" }),
    });
    expect(notFoundRes.status).toBe(404);
    expect(await notFoundRes.json()).toMatchObject({
      error: { code: "CATEGORY_NOT_FOUND" },
    });

    const otherUserRes = await app.request(`/api/categories/${moradiaId}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-bruno",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Hack" }),
    });
    expect(otherUserRes.status).toBe(404);

    // 400 ao tentar usar sabor Limão
    const limaoRes = await app.request(`/api/categories/${moradiaId}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ flavor: "limao" }),
    });
    expect(limaoRes.status).toBe(400);
    expect(await limaoRes.json()).toMatchObject({
      error: { code: "VALIDATION_ERROR" },
    });

    // 400 ao enviar corpo vazio ou nome vazio
    const emptyBodyRes = await app.request(`/api/categories/${moradiaId}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    expect(emptyBodyRes.status).toBe(400);

    const emptyNameRes = await app.request(`/api/categories/${moradiaId}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "   " }),
    });
    expect(emptyNameRes.status).toBe(400);

    // 409 ao tentar renomear para nome de outra categoria ativa
    const dupRes = await app.request(`/api/categories/${moradiaId}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "MERCADO" }),
    });
    expect(dupRes.status).toBe(409);
    expect(await dupRes.json()).toEqual({
      error: {
        code: "CATEGORY_DUPLICATE",
        message: "Já existe uma categoria com esse nome.",
      },
    });

    // 200 mantendo o próprio nome com novo sabor e ícone
    const okRes = await app.request(`/api/categories/${moradiaId}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "Casa & Moradia",
        icon: "wrench",
        flavor: "coco_queimado",
      }),
    });
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toMatchObject({
      category: {
        id: moradiaId,
        name: "Casa & Moradia",
        icon: "wrench",
        flavor: "coco_queimado",
      },
    });
  });

  it("exige reatribuição ao excluir categoria com lançamentos/recorrências, cria ou reutiliza Outros (Cupuaçu) preservando 100% dos valores e bloqueia exclusão da última categoria", async () => {
    const { app, storageAdapter } = createTestHarness();

    const listRes = await app.request("/api/categories", {
      headers: { Authorization: "Bearer token-ana" },
    });
    const { categories } = (await listRes.json()) as {
      categories: Array<{ id: string; name: string; flavor: string }>;
    };

    const moradiaId = categories.find((c) => c.name === "Moradia")!.id;
    const mercadoId = categories.find((c) => c.name === "Mercado")!.id;
    const transporteId = categories.find((c) => c.name === "Transporte")!.id;
    const lazerId = categories.find((c) => c.name === "Lazer")!.id;
    const assinaturasId = categories.find((c) => c.name === "Assinaturas")!.id;

    const ts = FIXED_NOW.toISOString();
    storageAdapter.seedEntries([
      {
        id: "ent-sal",
        userId: "user-ana",
        kind: "income",
        amountCents: 500000,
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
      {
        id: "ent-moradia",
        userId: "user-ana",
        kind: "expense",
        amountCents: 150000,
        occurredOn: "2026-12-05",
        competencia: "2026-12",
        description: "Aluguel",
        categoryId: moradiaId,
        cardId: null,
        recurrenceId: "rec-aluguel",
        recurrenceMonth: "2026-12",
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: "ent-mercado",
        userId: "user-ana",
        kind: "expense",
        amountCents: 80000,
        occurredOn: "2026-12-08",
        competencia: "2026-12",
        description: "Supermercado",
        categoryId: mercadoId,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: "ent-lazer",
        userId: "user-ana",
        kind: "expense",
        amountCents: 30000,
        occurredOn: "2026-12-10",
        competencia: "2026-12",
        description: "Cinema",
        categoryId: lazerId,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        createdAt: ts,
        updatedAt: ts,
      },
    ]);

    storageAdapter.seedRecurrences([
      {
        id: "rec-aluguel",
        userId: "user-ana",
        kind: "expense",
        amountCents: 150000,
        description: "Aluguel",
        categoryId: moradiaId,
        cardId: null,
        dayOfMonth: 5,
        startMonth: "2026-12",
        endMonth: null,
        createdAt: ts,
        updatedAt: ts,
      },
    ]);

    // 404 para categoria inexistente
    const notFoundDel = await app.request("/api/categories/cat-inexistente", {
      method: "DELETE",
      headers: { Authorization: "Bearer token-ana" },
    });
    expect(notFoundDel.status).toBe(404);

    // 400 REASSIGNMENT_REQUIRED com linkedEntriesCount (1 entry + 1 recurrence = 2)
    const missingTargetRes = await app.request(`/api/categories/${moradiaId}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer token-ana" },
    });
    expect(missingTargetRes.status).toBe(400);
    expect(await missingTargetRes.json()).toMatchObject({
      error: {
        code: "REASSIGNMENT_REQUIRED",
        linkedEntriesCount: 2,
      },
    });

    // 400 INVALID_REASSIGNMENT ao tentar reatribuir para si mesma ou inexistente
    const selfReassignRes = await app.request(`/api/categories/${moradiaId}`, {
      method: "DELETE",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ reassignToCategoryId: moradiaId }),
    });
    expect(selfReassignRes.status).toBe(400);
    expect(await selfReassignRes.json()).toMatchObject({
      error: { code: "INVALID_REASSIGNMENT" },
    });

    // Reatribui Moradia -> Transporte via corpo JSON
    const reassignRes = await app.request(`/api/categories/${moradiaId}`, {
      method: "DELETE",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ reassignToCategoryId: transporteId }),
    });
    expect(reassignRes.status).toBe(200);
    const reassignBody = (await reassignRes.json()) as {
      deletedCategoryId: string;
      reassignedToCategoryId: string | null;
      movedEntriesCount: number;
      categories: Array<{ id: string; name: string }>;
    };
    expect(reassignBody.deletedCategoryId).toBe(moradiaId);
    expect(reassignBody.reassignedToCategoryId).toBe(transporteId);
    expect(reassignBody.movedEntriesCount).toBe(2);
    expect(reassignBody.categories).toHaveLength(4);
    expect(storageAdapter.recurrences.get("rec-aluguel")?.categoryId).toBe(
      transporteId,
    );

    // Exclui Mercado usando ?useOutros=true -> cria "Outros" em Cupuaçu
    const useOutrosRes = await app.request(
      `/api/categories/${mercadoId}?useOutros=true`,
      {
        method: "DELETE",
        headers: { Authorization: "Bearer token-ana" },
      },
    );
    expect(useOutrosRes.status).toBe(200);
    const useOutrosBody = (await useOutrosRes.json()) as {
      deletedCategoryId: string;
      reassignedToCategoryId: string | null;
      movedEntriesCount: number;
      categories: Array<{
        id: string;
        name: string;
        icon: string;
        flavor: string;
        isDefault: boolean;
      }>;
    };
    const outrosCat = useOutrosBody.categories.find(
      (c) => c.name === "Outros",
    );
    expect(outrosCat).toMatchObject({
      name: "Outros",
      icon: "tag",
      flavor: "cupuacu",
      isDefault: false,
    });
    expect(useOutrosBody.reassignedToCategoryId).toBe(outrosCat!.id);
    expect(useOutrosBody.movedEntriesCount).toBe(1);

    // Exclui Lazer usando useOutros=true novamente -> reutiliza Outros existente
    const reuseOutrosRes = await app.request(`/api/categories/${lazerId}`, {
      method: "DELETE",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ useOutros: true }),
    });
    expect(reuseOutrosRes.status).toBe(200);
    const reuseBody = (await reuseOutrosRes.json()) as {
      reassignedToCategoryId: string;
      categories: Array<{ id: string; name: string }>;
    };
    expect(reuseBody.reassignedToCategoryId).toBe(outrosCat!.id);
    expect(
      reuseBody.categories.filter((c) => c.name === "Outros"),
    ).toHaveLength(1);

    // Verifica que 100% dos gastos foram preservados no resumo mensal (150k + 80k + 30k = 260k)
    const monthRes = await app.request("/api/months/2026-12", {
      headers: { Authorization: "Bearer token-ana" },
    });
    expect(monthRes.status).toBe(200);
    const monthBody = (await monthRes.json()) as {
      incomeCents: number;
      expenseCents: number;
      sobraCents: number;
    };
    expect(monthBody.incomeCents).toBe(500000);
    expect(monthBody.expenseCents).toBe(260000);
    expect(monthBody.sobraCents).toBe(240000);

    // Exclui categoria vazia Assinaturas sem destino
    const emptyDelRes = await app.request(`/api/categories/${assinaturasId}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer token-ana" },
    });
    expect(emptyDelRes.status).toBe(200);
    expect(await emptyDelRes.json()).toMatchObject({
      deletedCategoryId: assinaturasId,
      reassignedToCategoryId: null,
      movedEntriesCount: 0,
    });

    // Exclui Transporte (com itens) movendo para Outros, restando apenas 1 categoria ativa
    const delTranspRes = await app.request(`/api/categories/${transporteId}`, {
      method: "DELETE",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ reassignToCategoryId: outrosCat!.id }),
    });
    expect(delTranspRes.status).toBe(200);

    // Tentar excluir a última categoria ativa (Outros) deve retornar 400 LAST_CATEGORY_FORBIDDEN
    const lastCatRes = await app.request(`/api/categories/${outrosCat!.id}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer token-ana" },
    });
    expect(lastCatRes.status).toBe(400);
    expect(await lastCatRes.json()).toMatchObject({
      error: { code: "LAST_CATEGORY_FORBIDDEN" },
    });
  });

  it("cria, edita e remove teto mensal opcional (monthlyLimitCents), rejeita <= 0 (400) e reflete no resumo mensal sem exibir categorias com R$ 0", async () => {
    const { app, storageAdapter } = createTestHarness();

    // Rejeita teto <= 0 ou não inteiro em POST
    for (const invalidLimit of [0, -100, 12.5]) {
      const badPost = await app.request("/api/categories", {
        method: "POST",
        headers: {
          Authorization: "Bearer token-ana",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: "Pet",
          icon: "paw-print",
          flavor: "chocolate",
          monthlyLimitCents: invalidLimit,
        }),
      });
      expect(badPost.status).toBe(400);
      expect(await badPost.json()).toMatchObject({
        error: { code: "VALIDATION_ERROR" },
      });
    }

    // Cria categoria com teto de R$ 500,00
    const createRes = await app.request("/api/categories", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "Pet",
        icon: "paw-print",
        flavor: "chocolate",
        monthlyLimitCents: 50000,
      }),
    });
    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as {
      category: { id: string; monthlyLimitCents: number | null };
    };
    expect(createdBody.category.monthlyLimitCents).toBe(50000);
    const petId = createdBody.category.id;

    // Lista categorias retorna monthlyLimitCents (50000 para Pet, null para padrão)
    const listRes = await app.request("/api/categories", {
      headers: { Authorization: "Bearer token-ana" },
    });
    const listBody = (await listRes.json()) as {
      categories: Array<{
        id: string;
        name: string;
        monthlyLimitCents: number | null;
      }>;
    };
    const mercado = listBody.categories.find((c) => c.name === "Mercado")!;
    const pet = listBody.categories.find((c) => c.id === petId)!;
    expect(mercado.monthlyLimitCents).toBeNull();
    expect(pet.monthlyLimitCents).toBe(50000);

    // Rejeita PATCH com monthlyLimitCents <= 0
    const badPatch = await app.request(`/api/categories/${mercado.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ monthlyLimitCents: 0 }),
    });
    expect(badPatch.status).toBe(400);

    // Atualiza APENAS o teto em Mercado para R$ 1.000,00
    const patchMercadoRes = await app.request(`/api/categories/${mercado.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ monthlyLimitCents: 100000 }),
    });
    expect(patchMercadoRes.status).toBe(200);
    expect(await patchMercadoRes.json()).toMatchObject({
      category: { id: mercado.id, monthlyLimitCents: 100000 },
    });

    // Adiciona gasto de R$ 750,00 em Mercado (Pet fica com R$ 0 mesmo tendo teto)
    storageAdapter.seedEntries([
      {
        id: "ent-mercado-limit",
        userId: "user-ana",
        kind: "expense",
        amountCents: 75000,
        occurredOn: "2026-12-06",
        competencia: "2026-12",
        description: "Supermercado",
        categoryId: mercado.id,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        createdAt: FIXED_NOW.toISOString(),
        updatedAt: FIXED_NOW.toISOString(),
      },
    ]);

    const monthRes = await app.request("/api/months/2026-12", {
      headers: { Authorization: "Bearer token-ana" },
    });
    expect(monthRes.status).toBe(200);
    const monthBody = (await monthRes.json()) as {
      categoryBreakdown: Array<{
        category: { id: string; name: string };
        amountCents: number;
        monthlyLimitCents: number | null;
        limitUsagePercent: number | null;
      }>;
    };
    // Pet tem teto, mas R$ 0 gasto -> não entra no breakdown
    expect(
      monthBody.categoryBreakdown.find((i) => i.category.name === "Pet"),
    ).toBeUndefined();
    expect(monthBody.categoryBreakdown).toEqual([
      expect.objectContaining({
        amountCents: 75000,
        monthlyLimitCents: 100000,
        limitUsagePercent: 75,
      }),
    ]);

    // Remove o teto de Mercado enviando null
    const clearPatch = await app.request(`/api/categories/${mercado.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ monthlyLimitCents: null }),
    });
    expect(clearPatch.status).toBe(200);
    expect(await clearPatch.json()).toMatchObject({
      category: { id: mercado.id, monthlyLimitCents: null },
    });

    const monthAfterClearRes = await app.request("/api/months/2026-12", {
      headers: { Authorization: "Bearer token-ana" },
    });
    const monthAfterClear = (await monthAfterClearRes.json()) as {
      categoryBreakdown: Array<{
        monthlyLimitCents: number | null;
        limitUsagePercent: number | null;
      }>;
    };
    expect(monthAfterClear.categoryBreakdown[0]).toMatchObject({
      monthlyLimitCents: null,
      limitUsagePercent: null,
    });
  });
});
