import { describe, expect, it } from "vitest";
import type { MonthSummaryResponse } from "../shared/index.ts";
import {
  InMemoryAuthAdapter,
  InMemoryStorageAdapter,
} from "./adapters/in-memory.ts";
import { createApp } from "./app.ts";

async function readJson<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

type ErrorBody = { error: { code: string; message: string } };

function setupAuthAndStorage() {
  const authAdapter = new InMemoryAuthAdapter();
  const storageAdapter = new InMemoryStorageAdapter();
  authAdapter.registerToken("token-ana", {
    id: "user-ana",
    email: "ana@dindin.app",
    displayName: "Ana Silva",
  });
  authAdapter.registerToken("token-bruno", {
    id: "user-bruno",
    email: "bruno@dindin.app",
    displayName: "Bruno Costa",
  });
  return { authAdapter, storageAdapter };
}

describe("Seam 1 · Renda Mensal, Fechamento e Gestão de Lançamentos (UC-03, UC-08)", () => {
  it("calcula previousMonthIncomeCents e regras de Fechamento nas competências atual, passada e futura", async () => {
    const { authAdapter, storageAdapter } = setupAuthAndStorage();
    // Dia 10 de dezembro de 2026 (mês atual = 2026-12, diasDecorridos = 10)
    const app = createApp({
      authAdapter,
      storageAdapter,
      now: () => new Date("2026-12-10T12:00:00.000Z"),
    });

    const meRes = await app.request("/api/me", {
      headers: { Authorization: "Bearer token-ana" },
    });
    const me = (await meRes.json()) as {
      categories: Array<{ id: string; flavor: string }>;
    };
    const moradiaId = me.categories.find((c) => c.flavor === "goiaba")!.id;
    const ts = "2026-11-05T10:00:00.000Z";

    storageAdapter.seedEntries([
      // Mês passado (2026-11 = 30 dias): R$ 5.000,00 renda, R$ 3.000,00 gasto -> média R$ 100,00/dia, 60% comprometido, sobra R$ 2.000,00
      {
        id: "nov-sal",
        userId: "user-ana",
        kind: "income",
        amountCents: 420000,
        occurredOn: "2026-11-05",
        competencia: "2026-11",
        description: "Salário",
        categoryId: null,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: "nov-extra",
        userId: "user-ana",
        kind: "income",
        amountCents: 80000,
        occurredOn: "2026-11-15",
        competencia: "2026-11",
        description: "Extra",
        categoryId: null,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: "nov-aluguel",
        userId: "user-ana",
        kind: "expense",
        amountCents: 300000,
        occurredOn: "2026-11-10",
        competencia: "2026-11",
        description: "Aluguel",
        categoryId: moradiaId,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        createdAt: ts,
        updatedAt: ts,
      },
      // Mês atual (2026-12, dia 10): sem renda ainda (para checar previousMonthIncomeCents), R$ 1.500,00 gasto -> média R$ 150,00/dia
      {
        id: "dec-aluguel",
        userId: "user-ana",
        kind: "expense",
        amountCents: 150000,
        occurredOn: "2026-12-05",
        competencia: "2026-12",
        description: "Aluguel",
        categoryId: moradiaId,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        createdAt: ts,
        updatedAt: ts,
      },
    ]);

    // 1. Competência passada (2026-11)
    const pastRes = await app.request("/api/months/2026-11", {
      headers: { Authorization: "Bearer token-ana" },
    });
    expect(pastRes.status).toBe(200);
    const pastSummary = (await pastRes.json()) as MonthSummaryResponse;
    expect(pastSummary.previousMonthIncomeCents).toBe(0);
    expect(pastSummary.closing).toEqual({
      dailyAverageCents: 10000, // 300000 / 30 dias de novembro
      committedPercent: 60,
      projectedSobraCents: 200000,
    });

    // 2. Competência atual (2026-12, dia 10)
    const currentRes = await app.request("/api/months/2026-12", {
      headers: { Authorization: "Bearer token-ana" },
    });
    expect(currentRes.status).toBe(200);
    const currentSummary = (await currentRes.json()) as MonthSummaryResponse;
    expect(currentSummary.previousMonthIncomeCents).toBe(500000);
    expect(currentSummary.closing).toEqual({
      dailyAverageCents: 15000, // 150000 / 10 dias decorridos
      committedPercent: 0, // sem renda informada
      projectedSobraCents: -150000,
    });

    // 3. Competência futura vazia (2027-01)
    const futureRes = await app.request("/api/months/2027-01", {
      headers: { Authorization: "Bearer token-ana" },
    });
    expect(futureRes.status).toBe(200);
    const futureSummary = (await futureRes.json()) as MonthSummaryResponse;
    expect(futureSummary.previousMonthIncomeCents).toBe(0);
    expect(futureSummary.closing).toEqual({
      dailyAverageCents: 0,
      committedPercent: 0,
      projectedSobraCents: 0,
    });

    // 4. Competência atual no dia 1 usa divisor mínimo 1
    const dayOneApp = createApp({
      authAdapter,
      storageAdapter,
      now: () => new Date("2026-12-01T00:10:00.000Z"),
    });
    const dayOneRes = await dayOneApp.request("/api/months/2026-12", {
      headers: { Authorization: "Bearer token-ana" },
    });
    const dayOneSummary = (await dayOneRes.json()) as MonthSummaryResponse;
    expect(dayOneSummary.closing.dailyAverageCents).toBe(150000);
  });

  it("edita lançamento via PATCH /api/entries/:id recalculando competência, validando regras e protegendo posse", async () => {
    const { authAdapter, storageAdapter } = setupAuthAndStorage();
    const app = createApp({
      authAdapter,
      storageAdapter,
      now: () => new Date("2026-12-10T12:00:00.000Z"),
    });

    const meAnaRes = await app.request("/api/me", {
      headers: { Authorization: "Bearer token-ana" },
    });
    const meAna = (await meAnaRes.json()) as {
      categories: Array<{ id: string; name: string; flavor: string }>;
    };
    const moradiaCat = meAna.categories.find((c) => c.flavor === "goiaba")!;
    const mercadoCat = meAna.categories.find((c) => c.flavor === "maracuja")!;

    await app.request("/api/me", {
      headers: { Authorization: "Bearer token-bruno" },
    });

    const createExpRes = await app.request("/api/entries", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        kind: "expense",
        amountCents: 12000,
        occurredOn: "2026-12-08",
        categoryId: moradiaCat.id,
        description: "Conta de luz",
      }),
    });
    const { entry: expenseEntry } = (await createExpRes.json()) as {
      entry: { id: string };
    };

    const createIncRes = await app.request("/api/entries", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        kind: "income",
        amountCents: 460000,
        occurredOn: "2026-12-05",
        description: "Salário",
      }),
    });
    const { entry: incomeEntry } = (await createIncRes.json()) as {
      entry: { id: string };
    };

    // 1. Sem autenticação -> 401
    const unauth = await app.request(`/api/entries/${expenseEntry.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amountCents: 15000 }),
    });
    expect(unauth.status).toBe(401);

    // 2. Validações 400: valor <= 0, corpo vazio, categoria inválida, income com categoria
    const zeroAmount = await app.request(`/api/entries/${expenseEntry.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ amountCents: 0 }),
    });
    expect(zeroAmount.status).toBe(400);
    expect((await readJson<ErrorBody>(zeroAmount)).error.code).toBe("VALIDATION_ERROR");

    const emptyBody = await app.request(`/api/entries/${expenseEntry.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    expect(emptyBody.status).toBe(400);
    expect((await readJson<ErrorBody>(emptyBody)).error.code).toBe("VALIDATION_ERROR");

    const badCat = await app.request(`/api/entries/${expenseEntry.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ categoryId: "inexistente" }),
    });
    expect(badCat.status).toBe(400);
    expect((await readJson<ErrorBody>(badCat)).error.code).toBe("INVALID_CATEGORY");

    const nullCatOnExpense = await app.request(
      `/api/entries/${expenseEntry.id}`,
      {
        method: "PATCH",
        headers: {
          Authorization: "Bearer token-ana",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ categoryId: null }),
      },
    );
    expect(nullCatOnExpense.status).toBe(400);
    expect((await readJson<ErrorBody>(nullCatOnExpense)).error.code).toBe(
      "INVALID_CATEGORY",
    );

    const catOnIncome = await app.request(`/api/entries/${incomeEntry.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ categoryId: moradiaCat.id }),
    });
    expect(catOnIncome.status).toBe(400);
    expect((await readJson<ErrorBody>(catOnIncome)).error.code).toBe("VALIDATION_ERROR");

    // 3. Outro usuário ou ID inexistente -> 404 ENTRY_NOT_FOUND
    const otherUserRes = await app.request(`/api/entries/${expenseEntry.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-bruno",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ amountCents: 15000 }),
    });
    expect(otherUserRes.status).toBe(404);
    expect((await readJson<ErrorBody>(otherUserRes)).error.code).toBe("ENTRY_NOT_FOUND");

    const notFoundRes = await app.request("/api/entries/nao-existe", {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ amountCents: 15000 }),
    });
    expect(notFoundRes.status).toBe(404);

    // 4. Edita gasto mudando valor, categoria, descrição vazia (fallback pro nome da categoria) e data para 2026-11
    const patchExpRes = await app.request(`/api/entries/${expenseEntry.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amountCents: 25500,
        categoryId: mercadoCat.id,
        description: "",
        occurredOn: "2026-11-22",
      }),
    });
    expect(patchExpRes.status).toBe(200);
    const patchedExp = (await patchExpRes.json()) as {
      entry: {
        amountCents: number;
        categoryId: string;
        description: string;
        occurredOn: string;
        competencia: string;
      };
    };
    expect(patchedExp.entry).toMatchObject({
      amountCents: 25500,
      categoryId: mercadoCat.id,
      description: mercadoCat.name,
      occurredOn: "2026-11-22",
      competencia: "2026-11",
    });

    // 5. Edita ganho com descrição vazia -> fallback "Renda"
    const patchIncRes = await app.request(`/api/entries/${incomeEntry.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amountCents: 510000,
        description: "   ",
      }),
    });
    expect(patchIncRes.status).toBe(200);
    expect(
      (
        await readJson<{
          entry: { amountCents: number; description: string; competencia: string };
        }>(patchIncRes)
      ).entry,
    ).toMatchObject({
      amountCents: 510000,
      description: "Renda",
      competencia: "2026-12",
    });

    // 6. Confirma que dezembro perdeu o gasto movido para novembro
    const decRes = await app.request("/api/months/2026-12", {
      headers: { Authorization: "Bearer token-ana" },
    });
    const decSummary = (await decRes.json()) as MonthSummaryResponse;
    expect(decSummary.incomeCents).toBe(510000);
    expect(decSummary.expenseCents).toBe(0);

    const novRes = await app.request("/api/months/2026-11", {
      headers: { Authorization: "Bearer token-ana" },
    });
    const novSummary = (await novRes.json()) as MonthSummaryResponse;
    expect(novSummary.expenseCents).toBe(25500);
  });

  it("exclui lançamento via DELETE /api/entries/:id, recalcula o mês e retorna 404 para ID inexistente ou de outro usuário", async () => {
    const { authAdapter, storageAdapter } = setupAuthAndStorage();
    const app = createApp({
      authAdapter,
      storageAdapter,
      now: () => new Date("2026-12-10T12:00:00.000Z"),
    });

    const meRes = await app.request("/api/me", {
      headers: { Authorization: "Bearer token-ana" },
    });
    const me = (await meRes.json()) as {
      categories: Array<{ id: string; flavor: string }>;
    };
    const moradiaCat = me.categories.find((c) => c.flavor === "goiaba")!;

    await app.request("/api/me", {
      headers: { Authorization: "Bearer token-bruno" },
    });

    const incRes = await app.request("/api/entries", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        kind: "income",
        amountCents: 300000,
        occurredOn: "2026-12-05",
        description: "Salário",
      }),
    });
    const { entry: incomeEntry } = (await incRes.json()) as {
      entry: { id: string };
    };

    const expRes = await app.request("/api/entries", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        kind: "expense",
        amountCents: 100000,
        occurredOn: "2026-12-08",
        categoryId: moradiaCat.id,
        description: "Aluguel",
      }),
    });
    const { entry: expenseEntry } = (await expRes.json()) as {
      entry: { id: string };
    };

    // Sem auth -> 401
    const unauth = await app.request(`/api/entries/${expenseEntry.id}`, {
      method: "DELETE",
    });
    expect(unauth.status).toBe(401);

    // Outro usuário -> 404 ENTRY_NOT_FOUND
    const otherUser = await app.request(`/api/entries/${expenseEntry.id}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer token-bruno" },
    });
    expect(otherUser.status).toBe(404);
    expect((await readJson<ErrorBody>(otherUser)).error.code).toBe("ENTRY_NOT_FOUND");

    // Inexistente -> 404 ENTRY_NOT_FOUND
    const missing = await app.request("/api/entries/nao-existe", {
      method: "DELETE",
      headers: { Authorization: "Bearer token-ana" },
    });
    expect(missing.status).toBe(404);
    expect((await readJson<ErrorBody>(missing)).error.code).toBe("ENTRY_NOT_FOUND");

    // Excluir gasto -> 200 e recalcula GET /api/months/2026-12
    const delRes = await app.request(`/api/entries/${expenseEntry.id}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer token-ana" },
    });
    expect(delRes.status).toBe(200);
    expect(await delRes.json()).toEqual({ deletedEntryId: expenseEntry.id });

    const monthRes = await app.request("/api/months/2026-12", {
      headers: { Authorization: "Bearer token-ana" },
    });
    const summary = (await monthRes.json()) as MonthSummaryResponse;
    expect(summary.incomeCents).toBe(300000);
    expect(summary.expenseCents).toBe(0);
    expect(summary.sobraCents).toBe(300000);
    expect(summary.entries.map((e) => e.id)).toEqual([incomeEntry.id]);
  });

  it("copia múltiplas fontes de renda do mês anterior via POST /api/months/:month/copy-previous-income com clamp de data, 409 e 404", async () => {
    const { authAdapter, storageAdapter } = setupAuthAndStorage();
    const app = createApp({
      authAdapter,
      storageAdapter,
      now: () => new Date("2026-02-10T12:00:00.000Z"),
    });

    await app.request("/api/me", {
      headers: { Authorization: "Bearer token-ana" },
    });

    // 1. Sem auth -> 401
    const unauth = await app.request("/api/months/2026-02/copy-previous-income", {
      method: "POST",
    });
    expect(unauth.status).toBe(401);

    // 2. Competência inválida -> 400 INVALID_COMPETENCIA
    const invalidMonth = await app.request(
      "/api/months/2026-13/copy-previous-income",
      {
        method: "POST",
        headers: { Authorization: "Bearer token-ana" },
      },
    );
    expect(invalidMonth.status).toBe(400);
    expect((await readJson<ErrorBody>(invalidMonth)).error.code).toBe(
      "INVALID_COMPETENCIA",
    );

    // 3. Mês anterior sem renda -> 404 PREVIOUS_INCOME_NOT_FOUND
    const noPrev = await app.request("/api/months/2026-02/copy-previous-income", {
      method: "POST",
      headers: { Authorization: "Bearer token-ana" },
    });
    expect(noPrev.status).toBe(404);
    expect((await readJson<ErrorBody>(noPrev)).error.code).toBe(
      "PREVIOUS_INCOME_NOT_FOUND",
    );

    // Seed janeiro com 2 fontes (dia 05 e dia 31) e fevereiro com 1 gasto (sem renda!)
    const ts = "2026-01-05T10:00:00.000Z";
    const cats = await storageAdapter.listCategories("user-ana");
    storageAdapter.seedEntries([
      {
        id: "jan-sal",
        userId: "user-ana",
        kind: "income",
        amountCents: 460000,
        occurredOn: "2026-01-05",
        competencia: "2026-01",
        description: "Salário",
        categoryId: null,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: "jan-extra",
        userId: "user-ana",
        kind: "income",
        amountCents: 60000,
        occurredOn: "2026-01-31",
        competencia: "2026-01",
        description: "Extra dia 31",
        categoryId: null,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: "feb-gasto",
        userId: "user-ana",
        kind: "expense",
        amountCents: 100000,
        occurredOn: "2026-02-02",
        competencia: "2026-02",
        description: "Mercado",
        categoryId: cats[1]!.id,
        cardId: null,
        recurrenceId: null,
        recurrenceMonth: null,
        createdAt: ts,
        updatedAt: ts,
      },
    ]);

    // 4. Copia de 2026-01 -> 2026-02 com clamp 2026-01-31 -> 2026-02-28
    const copyRes = await app.request(
      "/api/months/2026-02/copy-previous-income",
      {
        method: "POST",
        headers: { Authorization: "Bearer token-ana" },
      },
    );
    expect(copyRes.status).toBe(201);
    const copyBody = (await copyRes.json()) as {
      competencia: string;
      sourceCompetencia: string;
      entries: Array<{
        kind: string;
        amountCents: number;
        occurredOn: string;
        competencia: string;
        description: string;
      }>;
    };
    expect(copyBody.competencia).toBe("2026-02");
    expect(copyBody.sourceCompetencia).toBe("2026-01");
    expect(copyBody.entries).toHaveLength(2);
    expect(
      copyBody.entries.map((e) => ({
        description: e.description,
        amountCents: e.amountCents,
        occurredOn: e.occurredOn,
        competencia: e.competencia,
      })),
    ).toEqual(
      expect.arrayContaining([
        {
          description: "Salário",
          amountCents: 460000,
          occurredOn: "2026-02-05",
          competencia: "2026-02",
        },
        {
          description: "Extra dia 31",
          amountCents: 60000,
          occurredOn: "2026-02-28",
          competencia: "2026-02",
        },
      ]),
    );

    // 5. Repetir no mês que já tem renda -> 409 MONTH_ALREADY_HAS_INCOME
    const conflictRes = await app.request(
      "/api/months/2026-02/copy-previous-income",
      {
        method: "POST",
        headers: { Authorization: "Bearer token-ana" },
      },
    );
    expect(conflictRes.status).toBe(409);
    expect((await readJson<ErrorBody>(conflictRes)).error.code).toBe(
      "MONTH_ALREADY_HAS_INCOME",
    );
  });

  it("copy-previous-income materializa recorrências na competência alvo e na competência anterior", async () => {
    const { authAdapter, storageAdapter } = setupAuthAndStorage();
    const app = createApp({
      authAdapter,
      storageAdapter,
      now: () => new Date("2026-12-10T12:00:00.000Z"),
    });

    await app.request("/api/me", {
      headers: { Authorization: "Bearer token-ana" },
    });

    // Renda fixa ativa de 2026-12 até 2027-01 (não materializada em 2027-01 ainda)
    await storageAdapter.createRecurrence(
      "user-ana",
      {
        kind: "income",
        amountCents: 480000,
        description: "Salário fixo",
        categoryId: null,
        cardId: null,
        dayOfMonth: 5,
        startMonth: "2026-12",
        endMonth: "2027-01",
      },
      new Date("2026-12-01T10:00:00.000Z"),
    );

    // 1. Sem abrir 2027-01 antes: copy-previous-income em 2027-01 detecta que já tem renda recorrente -> 409
    const janConflictRes = await app.request(
      "/api/months/2027-01/copy-previous-income",
      {
        method: "POST",
        headers: { Authorization: "Bearer token-ana" },
      },
    );
    expect(janConflictRes.status).toBe(409);
    expect((await readJson<ErrorBody>(janConflictRes)).error.code).toBe(
      "MONTH_ALREADY_HAS_INCOME",
    );

    // 2. Em 2027-02 (após endMonth 2027-01), se 2027-03 não teve abertura prévia de 2027-02,
    //    testamos outra recorrência com endMonth=2027-04 sem nunca abrir 2027-04 antes de copiar para 2027-05
    await storageAdapter.createRecurrence(
      "user-ana",
      {
        kind: "income",
        amountCents: 510000,
        description: "Contrato fixo",
        categoryId: null,
        cardId: null,
        dayOfMonth: 7,
        startMonth: "2027-04",
        endMonth: "2027-04",
      },
      new Date("2026-12-01T10:00:00.000Z"),
    );

    const copyFromMaterializedRes = await app.request(
      "/api/months/2027-05/copy-previous-income",
      {
        method: "POST",
        headers: { Authorization: "Bearer token-ana" },
      },
    );
    expect(copyFromMaterializedRes.status).toBe(201);
    const copied = (await copyFromMaterializedRes.json()) as {
      entries: Array<{ amountCents: number; description: string }>;
    };
    expect(copied.entries).toHaveLength(1);
    expect(copied.entries[0]).toMatchObject({
      amountCents: 510000,
      description: "Contrato fixo",
    });
  });

  it("transfere gasto e ganho de Competência via PATCH /api/entries/:id preservando occurredOn, recalculando ambos os meses e rejeitando recorrências", async () => {
    const { authAdapter, storageAdapter } = setupAuthAndStorage();
    const app = createApp({
      authAdapter,
      storageAdapter,
      now: () => new Date("2026-12-29T12:00:00.000Z"),
    });

    const meRes = await app.request("/api/me", {
      headers: { Authorization: "Bearer token-ana" },
    });
    const me = (await meRes.json()) as {
      categories: Array<{ id: string; flavor: string }>;
    };
    const mercadoCat = me.categories.find((c) => c.flavor === "maracuja")!;

    // Cria gasto avulso em 28/12, ganho avulso em 30/12 e gasto fixo em 05/12
    const expRes = await app.request("/api/entries", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        kind: "expense",
        amountCents: 32000,
        occurredOn: "2026-12-28",
        categoryId: mercadoCat.id,
        description: "Compras de janeiro",
      }),
    });
    const { entry: expense } = (await expRes.json()) as { entry: { id: string } };

    const incRes = await app.request("/api/entries", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        kind: "income",
        amountCents: 450000,
        occurredOn: "2026-12-30",
        description: "Salário adiantado",
      }),
    });
    const { entry: income } = (await incRes.json()) as { entry: { id: string } };

    const fixedRes = await app.request("/api/entries", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        kind: "expense",
        amountCents: 150000,
        occurredOn: "2026-12-05",
        categoryId: mercadoCat.id,
        description: "Aluguel fixo",
        isFixed: true,
      }),
    });
    const { entry: fixedEntry } = (await fixedRes.json()) as { entry: { id: string } };

    // 1. Transferir gasto avulso para 2027-01 mantém occurredOn = 2026-12-28
    const moveExpRes = await app.request(`/api/entries/${expense.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ competencia: "2027-01" }),
    });
    expect(moveExpRes.status).toBe(200);
    const movedExp = (await moveExpRes.json()) as {
      entry: { competencia: string; occurredOn: string };
    };
    expect(movedExp.entry.competencia).toBe("2027-01");
    expect(movedExp.entry.occurredOn).toBe("2026-12-28");

    // 2. Transferir ganho avulso para 2027-01 mantém occurredOn = 2026-12-30 (mesmo se occurredOn vier junto)
    const moveIncRes = await app.request(`/api/entries/${income.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        occurredOn: "2026-12-30",
        competencia: "2027-01",
      }),
    });
    expect(moveIncRes.status).toBe(200);
    const movedInc = (await moveIncRes.json()) as {
      entry: { competencia: string; occurredOn: string };
    };
    expect(movedInc.entry.competencia).toBe("2027-01");
    expect(movedInc.entry.occurredOn).toBe("2026-12-30");

    // 3. Editar descrição posteriormente mantendo occurredOn inalterado preserva competência transferida
    const editMovedRes = await app.request(`/api/entries/${income.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        occurredOn: "2026-12-30",
        description: "Salário adiantado janeiro",
      }),
    });
    expect(editMovedRes.status).toBe(200);
    const editedMoved = (await editMovedRes.json()) as {
      entry: { competencia: string; occurredOn: string; description: string };
    };
    expect(editedMoved.entry).toMatchObject({
      competencia: "2027-01",
      occurredOn: "2026-12-30",
      description: "Salário adiantado janeiro",
    });

    // 4. Recalcula 2026-12 e 2027-01 corretamente
    const decRes = await app.request("/api/months/2026-12", {
      headers: { Authorization: "Bearer token-ana" },
    });
    const decSummary = (await decRes.json()) as MonthSummaryResponse;
    expect(decSummary.incomeCents).toBe(0);
    expect(decSummary.expenseCents).toBe(150000); // apenas o fixo

    const janRes = await app.request("/api/months/2027-01", {
      headers: { Authorization: "Bearer token-ana" },
    });
    const janSummary = (await janRes.json()) as MonthSummaryResponse;
    expect(janSummary.incomeCents).toBe(450000);
    // 32000 transferido + 150000 materializado da recorrência
    expect(janSummary.expenseCents).toBe(182000);

    // 5. Recorrência (fixo) não pode ser transferida de competência -> 400 VALIDATION_ERROR
    const moveFixedRes = await app.request(`/api/entries/${fixedEntry.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ competencia: "2027-02" }),
    });
    expect(moveFixedRes.status).toBe(400);
    const moveFixedErr = await readJson<ErrorBody>(moveFixedRes);
    expect(moveFixedErr.error.code).toBe("VALIDATION_ERROR");
    expect(moveFixedErr.error.message).toMatch(/fixos/i);
  });

  it("divide gasto entre 2 e 3 categorias, valida regras, desfaz divisão, suporta recorrência e reatribui/colapsa ao excluir categoria", async () => {
    const { authAdapter, storageAdapter } = setupAuthAndStorage();
    const app = createApp({
      authAdapter,
      storageAdapter,
      now: () => new Date("2026-12-15T12:00:00.000Z"),
    });

    const meRes = await app.request("/api/me", {
      headers: { Authorization: "Bearer token-ana" },
    });
    const me = (await meRes.json()) as {
      categories: Array<{ id: string; name: string; flavor: string }>;
    };
    const moradiaCat = me.categories.find((c) => c.flavor === "goiaba")!;
    const mercadoCat = me.categories.find((c) => c.flavor === "maracuja")!;
    const transporteCat = me.categories.find((c) => c.flavor === "ceu")!;
    const lazerCat = me.categories.find((c) => c.flavor === "acai")!;

    // Cria gasto da conta R$ 300,00, ganho R$ 5.000,00 e gasto recorrente R$ 200,00
    const expRes = await app.request("/api/entries", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        kind: "expense",
        amountCents: 30000,
        occurredOn: "2026-12-10",
        categoryId: mercadoCat.id,
        description: "Supermercado + Casa",
      }),
    });
    expect(expRes.status).toBe(201);
    const { entry: expense } = (await expRes.json()) as {
      entry: { id: string };
    };

    const incRes = await app.request("/api/entries", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        kind: "income",
        amountCents: 500000,
        occurredOn: "2026-12-05",
        description: "Salário",
      }),
    });
    const { entry: income } = (await incRes.json()) as {
      entry: { id: string };
    };

    const fixedRes = await app.request("/api/entries", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        kind: "expense",
        amountCents: 20000,
        occurredOn: "2026-12-06",
        categoryId: moradiaCat.id,
        description: "Condomínio",
        isFixed: true,
      }),
    });
    const { entry: fixedEntry } = (await fixedRes.json()) as {
      entry: { id: string };
    };

    // 1. Rejeita soma divergente (400)
    const badSumRes = await app.request(`/api/entries/${expense.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        splits: [
          { categoryId: mercadoCat.id, amountCents: 20000 },
          { categoryId: moradiaCat.id, amountCents: 5000 },
        ],
      }),
    });
    expect(badSumRes.status).toBe(400);
    expect((await readJson<ErrorBody>(badSumRes)).error.code).toBe(
      "VALIDATION_ERROR",
    );

    // 2. Rejeita categoria duplicada (400)
    const dupCatRes = await app.request(`/api/entries/${expense.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        splits: [
          { categoryId: mercadoCat.id, amountCents: 15000 },
          { categoryId: mercadoCat.id, amountCents: 15000 },
        ],
      }),
    });
    expect(dupCatRes.status).toBe(400);
    expect((await readJson<ErrorBody>(dupCatRes)).error.code).toBe(
      "VALIDATION_ERROR",
    );

    // 3. Rejeita split em ganho (400)
    const incomeSplitRes = await app.request(`/api/entries/${income.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        splits: [
          { categoryId: mercadoCat.id, amountCents: 250000 },
          { categoryId: moradiaCat.id, amountCents: 250000 },
        ],
      }),
    });
    expect(incomeSplitRes.status).toBe(400);
    expect((await readJson<ErrorBody>(incomeSplitRes)).error.code).toBe(
      "VALIDATION_ERROR",
    );

    // 4. Divide gasto em 2 categorias (R$ 120 Mercado + R$ 180 Moradia -> categoryId vira Moradia, maior parte)
    const split2Res = await app.request(`/api/entries/${expense.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        splits: [
          { categoryId: mercadoCat.id, amountCents: 12000 },
          { categoryId: moradiaCat.id, amountCents: 18000 },
        ],
      }),
    });
    expect(split2Res.status).toBe(200);
    const split2Body = (await split2Res.json()) as {
      entry: {
        categoryId: string;
        splits?: Array<{ categoryId: string; amountCents: number }>;
      };
    };
    expect(split2Body.entry.categoryId).toBe(moradiaCat.id);
    expect(split2Body.entry.splits).toHaveLength(2);

    // 5. Rejeita alterar valor total sem ajustar splits (400)
    const badAmountChangeRes = await app.request(`/api/entries/${expense.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ amountCents: 35000 }),
    });
    expect(badAmountChangeRes.status).toBe(400);
    const badAmountErr = await readJson<ErrorBody>(badAmountChangeRes);
    expect(badAmountErr.error.code).toBe("VALIDATION_ERROR");
    expect(badAmountErr.error.message).toMatch(/divisão/i);

    // 6. Divide o mesmo gasto em 3 categorias (R$ 150 Mercado + R$ 100 Lazer + R$ 50 Transporte)
    const split3Res = await app.request(`/api/entries/${expense.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        splits: [
          { categoryId: mercadoCat.id, amountCents: 15000 },
          { categoryId: lazerCat.id, amountCents: 10000 },
          { categoryId: transporteCat.id, amountCents: 5000 },
        ],
      }),
    });
    expect(split3Res.status).toBe(200);
    const split3Body = (await split3Res.json()) as {
      entry: {
        categoryId: string;
        splits?: Array<{ categoryId: string; amountCents: number }>;
      };
    };
    expect(split3Body.entry.categoryId).toBe(mercadoCat.id);
    expect(split3Body.entry.splits).toHaveLength(3);

    // 7. Divide gasto recorrente em single_month (cria override e preserva mês seguinte como simples)
    const splitFixedRes = await app.request(`/api/entries/${fixedEntry.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        scope: "single_month",
        splits: [
          { categoryId: moradiaCat.id, amountCents: 14000 },
          { categoryId: lazerCat.id, amountCents: 6000 },
        ],
      }),
    });
    expect(splitFixedRes.status).toBe(200);

    const decRes = await app.request("/api/months/2026-12", {
      headers: { Authorization: "Bearer token-ana" },
    });
    const decSummary = (await decRes.json()) as MonthSummaryResponse;
    expect(decSummary.expenseCents).toBe(50000);
    expect(decSummary.expenseCount).toBe(2);
    expect(
      decSummary.categoryBreakdown.find((b) => b.category.id === mercadoCat.id)
        ?.amountCents,
    ).toBe(15000);
    expect(
      decSummary.categoryBreakdown.find((b) => b.category.id === moradiaCat.id)
        ?.amountCents,
    ).toBe(14000);
    expect(
      decSummary.categoryBreakdown.find((b) => b.category.id === lazerCat.id)
        ?.amountCents,
    ).toBe(16000);
    expect(
      decSummary.categoryBreakdown.find(
        (b) => b.category.id === transporteCat.id,
      )?.amountCents,
    ).toBe(5000);

    const janRes = await app.request("/api/months/2027-01", {
      headers: { Authorization: "Bearer token-ana" },
    });
    const janSummary = (await janRes.json()) as MonthSummaryResponse;
    const janFixed = janSummary.entries.find(
      (e) => e.description === "Condomínio",
    );
    expect(janFixed?.splits).toBeUndefined();
    expect(janFixed?.categoryId).toBe(moradiaCat.id);

    // 8. Excluir categoria usada em split (Lazer) exige reatribuição e, ao reatribuir para Moradia:
    //    - no gasto fixo (Moradia 140 + Lazer 60), mescla em Moradia 200 e colapsa para lançamento simples!
    //    - no gasto de 3 partes (Mercado 150 + Lazer 100 + Transporte 50), vira (Mercado 150 + Moradia 100 + Transporte 50).
    const deleteWithoutReassign = await app.request(
      `/api/categories/${lazerCat.id}`,
      {
        method: "DELETE",
        headers: { Authorization: "Bearer token-ana" },
      },
    );
    expect(deleteWithoutReassign.status).toBe(400);
    expect((await readJson<ErrorBody>(deleteWithoutReassign)).error.code).toBe(
      "REASSIGNMENT_REQUIRED",
    );

    const deleteWithReassign = await app.request(
      `/api/categories/${lazerCat.id}`,
      {
        method: "DELETE",
        headers: {
          Authorization: "Bearer token-ana",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ reassignToCategoryId: moradiaCat.id }),
      },
    );
    expect(deleteWithReassign.status).toBe(200);

    const decAfterDelete = (await (
      await app.request("/api/months/2026-12", {
        headers: { Authorization: "Bearer token-ana" },
      })
    ).json()) as MonthSummaryResponse;
    const fixedAfterDelete = decAfterDelete.entries.find(
      (e) => e.id === fixedEntry.id,
    );
    expect(fixedAfterDelete?.categoryId).toBe(moradiaCat.id);
    expect(fixedAfterDelete?.splits).toBeUndefined();

    const expAfterDelete = decAfterDelete.entries.find(
      (e) => e.id === expense.id,
    );
    expect(expAfterDelete?.splits).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          categoryId: mercadoCat.id,
          amountCents: 15000,
        }),
        expect.objectContaining({
          categoryId: moradiaCat.id,
          amountCents: 10000,
        }),
        expect.objectContaining({
          categoryId: transporteCat.id,
          amountCents: 5000,
        }),
      ]),
    );

    // 9. Desfazer divisão (splits: null) volta a ser lançamento simples
    const undoRes = await app.request(`/api/entries/${expense.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        splits: null,
        categoryId: mercadoCat.id,
      }),
    });
    expect(undoRes.status).toBe(200);
    const undoBody = (await undoRes.json()) as {
      entry: { categoryId: string; splits?: unknown };
    };
    expect(undoBody.entry.categoryId).toBe(mercadoCat.id);
    expect(undoBody.entry.splits).toBeUndefined();
  });

  it("no Espaço do Casal resolve homônimos para o dono do gasto ao dividir e rejeita duplicata pós-resolução", async () => {
    const { authAdapter, storageAdapter } = setupAuthAndStorage();
    const app = createApp({
      authAdapter,
      storageAdapter,
      now: () => new Date("2026-12-15T12:00:00.000Z"),
    });

    // Onboarding de Ana e Bruno + criação/entrada no household
    const anaMe = (await (
      await app.request("/api/me", {
        headers: { Authorization: "Bearer token-ana" },
      })
    ).json()) as { categories: Array<{ id: string; flavor: string }> };
    const brunoMe = (await (
      await app.request("/api/me", {
        headers: { Authorization: "Bearer token-bruno" },
      })
    ).json()) as { categories: Array<{ id: string; flavor: string }> };

    const hhRes = await app.request("/api/household", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Ana & Bruno" }),
    });
    expect(hhRes.status).toBe(201);
    const { household } = (await hhRes.json()) as {
      household: { inviteCode: string };
    };
    const joinRes = await app.request("/api/household/join", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-bruno",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ inviteCode: household.inviteCode }),
    });
    expect(joinRes.status).toBe(200);

    const anaMercado = anaMe.categories.find((c) => c.flavor === "maracuja")!;
    const anaLazer = anaMe.categories.find((c) => c.flavor === "acai")!;
    const brunoMercado = brunoMe.categories.find(
      (c) => c.flavor === "maracuja",
    )!;
    const brunoLazer = brunoMe.categories.find((c) => c.flavor === "acai")!;

    const expRes = await app.request("/api/entries", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ana",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        kind: "expense",
        amountCents: 20000,
        occurredOn: "2026-12-11",
        categoryId: anaMercado.id,
        description: "Compra do casal",
      }),
    });
    const { entry: expense } = (await expRes.json()) as {
      entry: { id: string };
    };

    // Bruno envia split usando categoria de Ana (Mercado) + homônima de Bruno (Mercado) -> após resolver vira duplicata -> 400!
    const dupHomonymRes = await app.request(`/api/entries/${expense.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-bruno",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        splits: [
          { categoryId: anaMercado.id, amountCents: 10000 },
          { categoryId: brunoMercado.id, amountCents: 10000 },
        ],
      }),
    });
    expect(dupHomonymRes.status).toBe(400);
    expect((await readJson<ErrorBody>(dupHomonymRes)).error.code).toBe(
      "VALIDATION_ERROR",
    );

    // Bruno envia split usando suas categorias (Mercado + Lazer) no gasto da Ana -> resolve para categorias da Ana!
    const splitByPartnerRes = await app.request(`/api/entries/${expense.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-bruno",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        splits: [
          { categoryId: brunoMercado.id, amountCents: 12000 },
          { categoryId: brunoLazer.id, amountCents: 8000 },
        ],
      }),
    });
    expect(splitByPartnerRes.status).toBe(200);
    const splitByPartner = (await splitByPartnerRes.json()) as {
      entry: {
        categoryId: string;
        splits?: Array<{ categoryId: string; amountCents: number }>;
      };
    };
    expect(splitByPartner.entry.categoryId).toBe(anaMercado.id);
    expect(splitByPartner.entry.splits).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          categoryId: anaMercado.id,
          amountCents: 12000,
        }),
        expect.objectContaining({
          categoryId: anaLazer.id,
          amountCents: 8000,
        }),
      ]),
    );
  });
});
