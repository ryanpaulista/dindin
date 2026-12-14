import { describe, expect, it } from "vitest";
import type {
  DeletePluggyRuleResponse,
  Entry,
  MonthSummaryResponse,
  PluggyRulesListResponse,
  PluggySyncResponse,
} from "../shared/index.ts";
import {
  InMemoryAuthAdapter,
  InMemoryStorageAdapter,
} from "./adapters/in-memory.ts";
import {
  InMemoryPluggyAdapter,
  PluggyAdapterError,
} from "./adapters/pluggy.ts";
import { createApp } from "./app.ts";
import { signPluggyWebhookPayload } from "./services/crypto.ts";
import {
  syncAllActivePluggyConnections,
  syncPluggyConnection,
} from "./services/pluggy-sync.ts";

const FIXED_NOW = new Date("2026-12-15T14:00:00.000Z");

function makeBase64Key(fillByte = 0x5a): string {
  const bytes = new Uint8Array(32).fill(fillByte);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

const TEST_ENCRYPTION_KEY = makeBase64Key();
const TEST_WEBHOOK_SECRET = "whsec_pluggy_test_secret";

function setupSyncTestHarness(options?: {
  webhookSecret?: string | undefined;
  encryptionKey?: string | undefined;
}) {
  const authAdapter = new InMemoryAuthAdapter();
  const storageAdapter = new InMemoryStorageAdapter();
  const pluggyAdapter = new InMemoryPluggyAdapter();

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

  pluggyAdapter.registerCredentials("client-ryan", "secret-ryan");
  pluggyAdapter.seedItem({
    id: "item-ryan-nubank",
    connector: { id: 201, name: "Nubank" },
    status: "UPDATED",
  });
  pluggyAdapter.seedAccounts("item-ryan-nubank", [
    {
      id: "acc-ryan-bank",
      itemId: "item-ryan-nubank",
      type: "BANK",
      subtype: "CHECKING_ACCOUNT",
      name: "NuConta",
      number: "1234-5",
      balance: 3000.0,
      currencyCode: "BRL",
    },
    {
      id: "acc-ryan-credit",
      itemId: "item-ryan-nubank",
      type: "CREDIT",
      subtype: "CREDIT_CARD",
      name: "Nubank Ultravioleta",
      number: "**** 9876",
      balance: -450.0,
      currencyCode: "BRL",
    },
  ]);

  const app = createApp({
    authAdapter,
    storageAdapter,
    adminStorageAdapter: storageAdapter,
    pluggyAdapter,
    pluggyEncryptionKey:
      options && "encryptionKey" in options
        ? options.encryptionKey
        : TEST_ENCRYPTION_KEY,
    pluggyWebhookSecret:
      options && "webhookSecret" in options
        ? options.webhookSecret
        : TEST_WEBHOOK_SECRET,
    now: () => FIXED_NOW,
  });

  return { app, storageAdapter, pluggyAdapter };
}

async function createRyanConnection(app: ReturnType<typeof createApp>) {
  const res = await app.request("/api/pluggy/connections", {
    method: "POST",
    headers: {
      Authorization: "Bearer token-ryan",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      label: "Nubank Ryan",
      pluggyClientId: "client-ryan",
      pluggyClientSecret: "secret-ryan",
      pluggyItemId: "item-ryan-nubank",
    }),
  });
  expect(res.status).toBe(201);
  return (await res.json()) as {
    connection: { id: string; accounts: Array<{ id: string; pluggyAccountId: string; cardId: string | null }> };
  };
}

describe("Seam 1 · Motor de Sincronização Pluggy, Regras, Webhook e Cron (#18)", () => {
  it("sincroniza de forma idempotente, usa dueDate da fatura em CREDIT, ignora pagamento de fatura sem inflar totais e lista em ignoredEntries", async () => {
    const { app, pluggyAdapter } = setupSyncTestHarness();
    const { connection } = await createRyanConnection(app);

    pluggyAdapter.seedBills("acc-ryan-credit", [
      {
        id: "bill-jan-2027",
        dueDate: "2027-01-08T00:00:00.000Z",
        totalAmount: 450.0,
      },
    ]);

    pluggyAdapter.seedTransactions("acc-ryan-credit", [
      {
        id: "tx-cc-1",
        accountId: "acc-ryan-credit",
        date: "2026-12-10T12:00:00.000Z",
        description: "Supermercado Extra",
        amount: 250.0,
        type: "DEBIT",
        category: "Supermarket",
        creditCardMetadata: { billId: "bill-jan-2027" },
      },
      {
        id: "tx-cc-2",
        accountId: "acc-ryan-credit",
        date: "2026-12-12T12:00:00.000Z",
        description: "Uber *Viagem",
        amount: 45.0,
        type: "DEBIT",
        category: "Transportation",
        creditCardMetadata: { billId: "bill-jan-2027" },
      },
      {
        id: "tx-cc-pay-received",
        accountId: "acc-ryan-credit",
        date: "2026-12-05T10:00:00.000Z",
        description: "Pagamento fatura Nubank",
        amount: 1000.0,
        type: "CREDIT",
      },
      {
        id: "tx-cc-zero",
        accountId: "acc-ryan-credit",
        date: "2026-12-06T10:00:00.000Z",
        description: "Ajuste zero",
        amount: 0,
        type: "DEBIT",
      },
    ]);

    pluggyAdapter.seedTransactions("acc-ryan-bank", [
      {
        id: "tx-bank-salary",
        accountId: "acc-ryan-bank",
        date: "2026-12-05T09:00:00.000Z",
        description: "Salário Empresa",
        amount: 5000.0,
        type: "CREDIT",
      },
      {
        id: "tx-bank-cc-pay",
        accountId: "acc-ryan-bank",
        date: "2026-12-05T10:00:00.000Z",
        description: "Pagamento Fatura Cartão Nubank",
        amount: 1000.0,
        type: "DEBIT",
      },
    ]);

    // 1ª sincronização
    const syncRes1 = await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ connectionId: connection.id }),
    });
    expect(syncRes1.status).toBe(200);
    const syncBody1 = (await syncRes1.json()) as PluggySyncResponse;
    expect(syncBody1.syncedConnections).toBe(1);
    expect(syncBody1.createdCount).toBe(5);
    expect(syncBody1.updatedCount).toBe(0);
    // Apenas o crédito "Pagamento recebido" na conta CREDIT é ignorado; o débito
    // do pagamento da fatura na conta BANK conta normalmente nos gastos do mês.
    expect(syncBody1.ignoredCount).toBe(1);
    expect(syncBody1.results[0]?.skippedCount).toBe(1);

    // 2ª sincronização imediata -> idempotente (zero duplicidade, zero updates)
    const syncRes2 = await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(syncRes2.status).toBe(200);
    const syncBody2 = (await syncRes2.json()) as PluggySyncResponse;
    expect(syncBody2.createdCount).toBe(0);
    expect(syncBody2.updatedCount).toBe(0);

    // Competência 2026-12: Salário (5000,00) + Pagamento Fatura Cartão Nubank (1000,00) na conta BANK;
    // crédito "Pagamento recebido" na conta CREDIT permanece ignorado em ignoredEntries
    const decRes = await app.request("/api/months/2026-12", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(decRes.status).toBe(200);
    const decSummary = (await decRes.json()) as MonthSummaryResponse;
    expect(decSummary.incomeCents).toBe(500000);
    expect(decSummary.expenseCents).toBe(100000);
    expect(decSummary.incomeCount).toBe(1);
    expect(decSummary.expenseCount).toBe(1);
    expect(decSummary.entries).toHaveLength(2);
    expect(decSummary.ignoredEntries).toHaveLength(1);
    expect(
      decSummary.ignoredEntries.every(
        (e) => e.isIgnored === true && e.ignoreReason === "credit_card_payment",
      ),
    ).toBe(true);

    // Competência 2027-01 (vencimento da fatura): compras do cartão ficam só na Fatura (não somam em expenseCents)
    const janRes = await app.request("/api/months/2027-01", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(janRes.status).toBe(200);
    const janSummary = (await janRes.json()) as MonthSummaryResponse;
    expect(janSummary.expenseCents).toBe(0);
    expect(janSummary.expenseCount).toBe(0);
    expect(janSummary.invoices).toHaveLength(1);
    expect(janSummary.invoices[0]?.totalCents).toBe(29500);
    expect(janSummary.invoices[0]?.items).toHaveLength(2);
    expect(janSummary.categoryBreakdown).toEqual([]);
  });

  it("detecta transferência interna (Pix ±1 dia entre contas BANK do casal), usa fallback Outros (Cupuaçu) e trata conexão inexistente/erro", async () => {
    const { app, pluggyAdapter } = setupSyncTestHarness();

    // Forma casal Ryan + Julia
    const createHh = await app.request("/api/household", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Casa Ryan & Julia" }),
    });
    expect(createHh.status).toBe(201);
    const { household } = (await createHh.json()) as {
      household: { inviteCode: string };
    };
    const joinHh = await app.request("/api/household/join", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-julia",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ inviteCode: household.inviteCode }),
    });
    expect(joinHh.status).toBe(200);

    // Conexão da Julia
    pluggyAdapter.registerCredentials("client-julia", "secret-julia");
    pluggyAdapter.seedItem({
      id: "item-julia-itau",
      connector: { id: 341, name: "Itaú" },
      status: "UPDATED",
    });
    pluggyAdapter.seedAccounts("item-julia-itau", [
      {
        id: "acc-julia-bank",
        itemId: "item-julia-itau",
        type: "BANK",
        subtype: "CHECKING_ACCOUNT",
        name: "Itaú Corrente",
        number: "4321-0",
        balance: 2000.0,
        currencyCode: "BRL",
      },
    ]);

    await createRyanConnection(app);
    const juliaConnRes = await app.request("/api/pluggy/connections", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-julia",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        label: "Itaú Julia",
        pluggyClientId: "client-julia",
        pluggyClientSecret: "secret-julia",
        pluggyItemId: "item-julia-itau",
      }),
    });
    expect(juliaConnRes.status).toBe(201);

    pluggyAdapter.seedTransactions("acc-ryan-bank", [
      {
        id: "tx-ryan-pix-out",
        accountId: "acc-ryan-bank",
        date: "2026-12-10T15:00:00.000Z",
        description: "Pix enviado Julia",
        amount: 800.0,
        type: "DEBIT",
      },
      {
        id: "tx-ryan-unknown",
        accountId: "acc-ryan-bank",
        date: "2026-12-11T11:00:00.000Z",
        description: "Bazar XPTO",
        amount: 50.0,
        type: "DEBIT",
      },
    ]);
    pluggyAdapter.seedTransactions("acc-julia-bank", [
      {
        id: "tx-julia-pix-in",
        accountId: "acc-julia-bank",
        date: "2026-12-11T09:00:00.000Z",
        description: "Pix recebido Ryan",
        amount: 800.0,
        type: "CREDIT",
      },
    ]);

    // Sincroniza Ryan e depois Julia -> par Pix detectado como internal_transfer
    const ryanSync = await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(ryanSync.status).toBe(200);

    const juliaSync = await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: { Authorization: "Bearer token-julia" },
    });
    expect(juliaSync.status).toBe(200);

    const coupleMonthRes = await app.request("/api/months/2026-12?owner=all", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(coupleMonthRes.status).toBe(200);
    const coupleSummary = (await coupleMonthRes.json()) as MonthSummaryResponse;

    expect(coupleSummary.incomeCents).toBe(0);
    expect(coupleSummary.expenseCents).toBe(5000);
    expect(coupleSummary.entries).toHaveLength(1);
    expect(coupleSummary.entries[0]?.description).toBe("Bazar XPTO");
    expect(
      coupleSummary.categoryBreakdown.find((c) => c.category.name === "Outros")
        ?.category.flavor,
    ).toBe("cupuacu");
    expect(coupleSummary.ignoredEntries).toHaveLength(2);
    expect(
      coupleSummary.ignoredEntries.every(
        (e) => e.ignoreReason === "internal_transfer" && e.isIgnored === true,
      ),
    ).toBe(true);

    // Conexão inexistente -> 404
    const missingSync = await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ connectionId: "conn-nao-existe" }),
    });
    expect(missingSync.status).toBe(404);

    // Credencial revogada na Pluggy -> marca status error sem apagar lançamentos
    pluggyAdapter.registerCredentials("client-ryan", "outra-senha");
    const errSync = await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(errSync.status).toBe(200);
    const errBody = (await errSync.json()) as PluggySyncResponse;
    expect(errBody.syncedConnections).toBe(0);
    expect(errBody.results[0]?.status).toBe("error");
    expect(errBody.results[0]?.errorMessage).toBeTruthy();

    const connsRes = await app.request("/api/pluggy/connections", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    const connsBody = (await connsRes.json()) as {
      connections: Array<{ status: string; lastError: string | null }>;
    };
    expect(connsBody.connections[0]?.status).toBe("error");
    expect(connsBody.connections[0]?.lastError).toBeTruthy();
  });

  it("preserva manualOverride em PATCH /api/entries/:id, cria regra com applyCategoryRule, lista/remove em /api/pluggy/rules e aplica regra do casal na próxima sync", async () => {
    const { app, pluggyAdapter } = setupSyncTestHarness();

    // Cria household Ryan + Julia
    const hhRes = await app.request("/api/household", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Casal" }),
    });
    const { household } = (await hhRes.json()) as {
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

    await createRyanConnection(app);

    pluggyAdapter.seedTransactions("acc-ryan-bank", [
      {
        id: "tx-drogasil-1",
        accountId: "acc-ryan-bank",
        date: "2026-12-08T10:00:00.000Z",
        description: "Drogasil Matriz",
        amount: 85.0,
        type: "DEBIT",
      },
      {
        id: "tx-yield-false-pos",
        accountId: "acc-ryan-bank",
        date: "2026-12-09T10:00:00.000Z",
        description: "Rendimentos Conta",
        amount: 120.0,
        type: "CREDIT",
      },
    ]);

    await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: { Authorization: "Bearer token-ryan" },
    });

    const month1 = (await (
      await app.request("/api/months/2026-12", {
        headers: { Authorization: "Bearer token-ryan" },
      })
    ).json()) as MonthSummaryResponse;

    const drogasilEntry = month1.entries.find((e) =>
      e.description.includes("Drogasil"),
    )!;
    const yieldEntry = month1.ignoredEntries.find((e) =>
      e.description.includes("Rendimentos Conta"),
    )!;
    expect(drogasilEntry).toBeDefined();
    expect(yieldEntry).toBeDefined();

    const mercado = month1.categories.find((c) => c.name === "Mercado")!;
    const lazer = month1.categories.find((c) => c.name === "Lazer")!;

    // Edita categoria de Drogasil com applyCategoryRule + rulePattern explícito
    const patchCatRes = await app.request(`/api/entries/${drogasilEntry.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        categoryId: mercado.id,
        description: "Farmácia Drogasil",
        applyCategoryRule: true,
        rulePattern: "Drogasil",
      }),
    });
    expect(patchCatRes.status).toBe(200);
    const patchedCat = ((await patchCatRes.json()) as { entry: Entry }).entry;
    expect(patchedCat.categoryId).toBe(mercado.id);
    expect(patchedCat.description).toBe("Farmácia Drogasil");
    expect(patchedCat.manualOverride).toBe(true);

    // Desmarca isIgnored manualmente no outro lançamento
    const patchIgnoreRes = await app.request(`/api/entries/${yieldEntry.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ isIgnored: false }),
    });
    expect(patchIgnoreRes.status).toBe(200);
    const patchedUnignored = ((await patchIgnoreRes.json()) as { entry: Entry })
      .entry;
    expect(patchedUnignored.isIgnored).toBe(false);
    expect(patchedUnignored.ignoreReason).toBeNull();
    expect(patchedUnignored.manualOverride).toBe(true);

    // Verifica GET /api/pluggy/rules visível para o casal (inclusive Julia)
    const rulesRes = await app.request("/api/pluggy/rules", {
      headers: { Authorization: "Bearer token-julia" },
    });
    expect(rulesRes.status).toBe(200);
    const rulesBody = (await rulesRes.json()) as PluggyRulesListResponse;
    expect(rulesBody.rules).toHaveLength(1);
    expect(rulesBody.rules[0]?.matchPattern).toBe("Drogasil");
    expect(rulesBody.rules[0]?.categoryId).toBe(mercado.id);

    // Nova transação da mesma rede + nova sync
    pluggyAdapter.seedTransactions("acc-ryan-bank", [
      {
        id: "tx-drogasil-1",
        accountId: "acc-ryan-bank",
        date: "2026-12-08T10:00:00.000Z",
        description: "Drogasil Matriz",
        amount: 85.0,
        type: "DEBIT",
      },
      {
        id: "tx-yield-false-pos",
        accountId: "acc-ryan-bank",
        date: "2026-12-09T10:00:00.000Z",
        description: "Rendimentos Conta",
        amount: 120.0,
        type: "CREDIT",
      },
      {
        id: "tx-drogasil-2",
        accountId: "acc-ryan-bank",
        date: "2026-12-13T10:00:00.000Z",
        description: "DROGASIL FILIAL 42",
        amount: 40.0,
        type: "DEBIT",
      },
    ]);

    const resyncRes = await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(resyncRes.status).toBe(200);

    const month2 = (await (
      await app.request("/api/months/2026-12", {
        headers: { Authorization: "Bearer token-ryan" },
      })
    ).json()) as MonthSummaryResponse;

    const preservedDrogasil = month2.entries.find(
      (e) => e.id === drogasilEntry.id,
    )!;
    const preservedUnignored = month2.entries.find(
      (e) => e.id === yieldEntry.id,
    )!;
    const autoCategorizedDrogasil2 = month2.entries.find((e) =>
      e.description.includes("DROGASIL FILIAL 42"),
    )!;

    // manualOverride impediu sobrescrita
    expect(preservedDrogasil.categoryId).toBe(mercado.id);
    expect(preservedDrogasil.description).toBe("Farmácia Drogasil");
    expect(preservedUnignored.isIgnored).toBe(false);
    // Nova transação caiu automaticamente na regra (Mercado)
    expect(autoCategorizedDrogasil2.categoryId).toBe(mercado.id);
    expect(autoCategorizedDrogasil2.categoryId).not.toBe(lazer.id);

    // Remove regra e valida 404 na segunda tentativa
    const ruleId = rulesBody.rules[0]!.id;
    const delRuleRes = await app.request(`/api/pluggy/rules/${ruleId}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer token-julia" },
    });
    expect(delRuleRes.status).toBe(200);
    expect((await delRuleRes.json()) as DeletePluggyRuleResponse).toEqual({
      deletedRuleId: ruleId,
    });

    const delRuleAgain = await app.request(`/api/pluggy/rules/${ruleId}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(delRuleAgain.status).toBe(404);
  });

  it("valida assinatura HMAC-SHA256 em POST /api/webhooks/pluggy (503, 401 e 200 sincronizando itemId)", async () => {
    const { app: noSecretApp } = setupSyncTestHarness({
      webhookSecret: undefined,
    });
    const noSecretRes = await noSecretApp.request("/api/webhooks/pluggy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: "item/updated", itemId: "item-ryan-nubank" }),
    });
    expect(noSecretRes.status).toBe(503);

    const { app, pluggyAdapter } = setupSyncTestHarness();
    await createRyanConnection(app);

    pluggyAdapter.seedTransactions("acc-ryan-bank", [
      {
        id: "tx-wh-1",
        accountId: "acc-ryan-bank",
        date: "2026-12-14T10:00:00.000Z",
        description: "Padaria Pão Quente",
        amount: 32.5,
        type: "DEBIT",
      },
    ]);

    const rawBody = JSON.stringify({
      event: "transactions/created",
      itemId: "item-ryan-nubank",
    });

    // Sem assinatura -> 401
    const missingSigRes = await app.request("/api/webhooks/pluggy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: rawBody,
    });
    expect(missingSigRes.status).toBe(401);

    // Assinatura expirada (> 300s) -> 401
    const expiredTs = Math.floor(FIXED_NOW.getTime() / 1000) - 301;
    const expiredSig = await signPluggyWebhookPayload(
      expiredTs,
      rawBody,
      TEST_WEBHOOK_SECRET,
    );
    const expiredRes = await app.request("/api/webhooks/pluggy", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Pluggy-Signature": expiredSig,
      },
      body: rawBody,
    });
    expect(expiredRes.status).toBe(401);

    // Assinatura inválida -> 401
    const validTs = Math.floor(FIXED_NOW.getTime() / 1000);
    const invalidSig = await signPluggyWebhookPayload(
      validTs,
      rawBody,
      "wrong-secret",
    );
    const invalidRes = await app.request("/api/webhooks/pluggy", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Pluggy-Signature": invalidSig,
      },
      body: rawBody,
    });
    expect(invalidRes.status).toBe(401);

    // Assinatura válida -> 200 e sincroniza a conexão
    const validSig = await signPluggyWebhookPayload(
      validTs,
      rawBody,
      TEST_WEBHOOK_SECRET,
    );
    const okRes = await app.request("/api/webhooks/pluggy", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Pluggy-Signature": validSig,
      },
      body: rawBody,
    });
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ received: true, synced: true });

    const monthRes = await app.request("/api/months/2026-12", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    const monthSummary = (await monthRes.json()) as MonthSummaryResponse;
    expect(monthSummary.expenseCents).toBe(3250);
    expect(monthSummary.entries[0]?.description).toBe("Padaria Pão Quente");
  });

  it("syncAllActivePluggyConnections (Cron) sincroniza conexões ativas de ambos os usuários do casal", async () => {
    const { app, storageAdapter, pluggyAdapter } = setupSyncTestHarness();

    pluggyAdapter.registerCredentials("client-julia", "secret-julia");
    pluggyAdapter.seedItem({
      id: "item-julia-itau",
      connector: { id: 341, name: "Itaú" },
      status: "UPDATED",
    });
    pluggyAdapter.seedAccounts("item-julia-itau", [
      {
        id: "acc-julia-bank",
        itemId: "item-julia-itau",
        type: "BANK",
        subtype: "CHECKING_ACCOUNT",
        name: "Itaú Corrente",
        number: "4321-0",
        balance: 1500.0,
        currencyCode: "BRL",
      },
    ]);

    await createRyanConnection(app);
    await app.request("/api/pluggy/connections", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-julia",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        label: "Itaú Julia",
        pluggyClientId: "client-julia",
        pluggyClientSecret: "secret-julia",
        pluggyItemId: "item-julia-itau",
      }),
    });

    pluggyAdapter.seedTransactions("acc-ryan-bank", [
      {
        id: "tx-cron-ryan",
        accountId: "acc-ryan-bank",
        date: "2026-12-14T08:00:00.000Z",
        description: "Supermercado Zaffari",
        amount: 110.0,
        type: "DEBIT",
      },
    ]);
    pluggyAdapter.seedTransactions("acc-julia-bank", [
      {
        id: "tx-cron-julia",
        accountId: "acc-julia-bank",
        date: "2026-12-14T09:00:00.000Z",
        description: "Salário Julia",
        amount: 4200.0,
        type: "CREDIT",
      },
    ]);

    const results = await syncAllActivePluggyConnections({
      storage: storageAdapter,
      pluggyAdapter,
      encryptionKey: TEST_ENCRYPTION_KEY,
      now: FIXED_NOW,
    });

    expect(results).toHaveLength(2);
    expect(results.every((r) => r.status === "ok" && r.createdCount === 1)).toBe(
      true,
    );

    const ryanMonth = (await (
      await app.request("/api/months/2026-12", {
        headers: { Authorization: "Bearer token-ryan" },
      })
    ).json()) as MonthSummaryResponse;
    const juliaMonth = (await (
      await app.request("/api/months/2026-12", {
        headers: { Authorization: "Bearer token-julia" },
      })
    ).json()) as MonthSummaryResponse;

    expect(ryanMonth.expenseCents).toBe(11000);
    expect(juliaMonth.incomeCents).toBe(420000);
  });

  it("createEntry é idempotente por (userId, externalSource, externalId), Cron recupera conexão em erro, webhook exige adminStorage (503) e sincroniza todas as conexões de um itemId", async () => {
    const { app, storageAdapter, pluggyAdapter } = setupSyncTestHarness();

    // 1. Idempotência de createEntry por (userId, externalSource, externalId)
    const meRes = await app.request("/api/me", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    const ryanMe = (await meRes.json()) as {
      categories: Array<{ id: string; name: string }>;
    };
    const mercadoId = ryanMe.categories.find((c) => c.name === "Mercado")!.id;

    const firstExternal = await storageAdapter.createEntry(
      "user-ryan",
      {
        kind: "expense",
        amountCents: 4500,
        occurredOn: "2026-12-10",
        competencia: "2026-12",
        description: "Padaria Central",
        categoryId: mercadoId,
        cardId: null,
        externalSource: "pluggy",
        externalId: "tx-dup-ext-1",
      },
      FIXED_NOW,
    );
    const secondExternal = await storageAdapter.createEntry(
      "user-ryan",
      {
        kind: "expense",
        amountCents: 4500,
        occurredOn: "2026-12-10",
        competencia: "2026-12",
        description: "Padaria Central",
        categoryId: mercadoId,
        cardId: null,
        externalSource: "pluggy",
        externalId: "tx-dup-ext-1",
      },
      FIXED_NOW,
    );
    expect(secondExternal.id).toBe(firstExternal.id);

    // 2. Cron recupera conexão que teve status = "error" transitório
    const { connection: ryanConn } = await createRyanConnection(app);
    await storageAdapter.updatePluggyConnection(
      "user-ryan",
      ryanConn.id,
      { status: "error", lastError: "Erro transitório 502" },
      FIXED_NOW,
    );
    pluggyAdapter.seedTransactions("acc-ryan-bank", [
      {
        id: "tx-recover-1",
        accountId: "acc-ryan-bank",
        date: "2026-12-14T10:00:00.000Z",
        description: "Mercado Recuperado",
        amount: 75.0,
        type: "DEBIT",
      },
    ]);

    const cronResults = await syncAllActivePluggyConnections({
      storage: storageAdapter,
      pluggyAdapter,
      encryptionKey: TEST_ENCRYPTION_KEY,
      now: FIXED_NOW,
    });
    expect(cronResults).toHaveLength(1);
    expect(cronResults[0]?.status).toBe("ok");
    expect(cronResults[0]?.createdCount).toBe(1);

    // 3. Webhook sem adminStorageAdapter (quando createStorageForToken está ativo) retorna 503 ADMIN_STORAGE_NOT_CONFIGURED
    const noAdminApp = createApp({
      authAdapter: new InMemoryAuthAdapter(),
      storageAdapter,
      createStorageForToken: () => storageAdapter,
      pluggyAdapter,
      pluggyEncryptionKey: TEST_ENCRYPTION_KEY,
      pluggyWebhookSecret: TEST_WEBHOOK_SECRET,
      now: () => FIXED_NOW,
    });
    const whPayload = JSON.stringify({
      event: "transactions/created",
      itemId: "item-ryan-nubank",
    });
    const whSig = await signPluggyWebhookPayload(
      Math.floor(FIXED_NOW.getTime() / 1000),
      whPayload,
      TEST_WEBHOOK_SECRET,
    );
    const noAdminRes = await noAdminApp.request("/api/webhooks/pluggy", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Pluggy-Signature": whSig,
      },
      body: whPayload,
    });
    expect(noAdminRes.status).toBe(503);
    expect(await noAdminRes.json()).toMatchObject({
      error: { code: "ADMIN_STORAGE_NOT_CONFIGURED" },
    });

    // 4. Webhook sincroniza TODAS as conexões que compartilham o mesmo itemId (ex: Ryan e Julia)
    const juliaConnRes = await app.request("/api/pluggy/connections", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-julia",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        label: "Nubank Compartilhado Julia",
        pluggyClientId: "client-ryan",
        pluggyClientSecret: "secret-ryan",
        pluggyItemId: "item-ryan-nubank",
      }),
    });
    expect(juliaConnRes.status).toBe(201);

    pluggyAdapter.seedTransactions("acc-ryan-bank", [
      {
        id: "tx-recover-1",
        accountId: "acc-ryan-bank",
        date: "2026-12-14T10:00:00.000Z",
        description: "Mercado Recuperado",
        amount: 75.0,
        type: "DEBIT",
      },
      {
        id: "tx-shared-item-2",
        accountId: "acc-ryan-bank",
        date: "2026-12-15T10:00:00.000Z",
        description: "Compra Item Compartilhado",
        amount: 55.0,
        type: "DEBIT",
      },
    ]);

    const whOkRes = await app.request("/api/webhooks/pluggy", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Pluggy-Signature": whSig,
      },
      body: whPayload,
    });
    expect(whOkRes.status).toBe(200);
    expect(await whOkRes.json()).toEqual({ received: true, synced: true });

    const juliaMonth = (await (
      await app.request("/api/months/2026-12", {
        headers: { Authorization: "Bearer token-julia" },
      })
    ).json()) as MonthSummaryResponse;
    expect(
      juliaMonth.entries.some((e) => e.description === "Compra Item Compartilhado"),
    ).toBe(true);

    // 5. GET /api/pluggy/rules inclui categoryName mesmo quando a regra é do parceiro
    const hhRes = await app.request("/api/household", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Casal" }),
    });
    const { household } = (await hhRes.json()) as {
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

    await storageAdapter.upsertPluggyCategoryRule(
      "user-ryan",
      "Farmacia",
      mercadoId,
      FIXED_NOW,
    );
    const juliaRulesRes = await app.request("/api/pluggy/rules", {
      headers: { Authorization: "Bearer token-julia" },
    });
    expect(juliaRulesRes.status).toBe(200);
    const juliaRules = (await juliaRulesRes.json()) as PluggyRulesListResponse;
    expect(juliaRules.rules[0]?.categoryName).toBe("Mercado");
  });

  it("executa sincronização em lote mantendo subrequests O(1) abaixo do limite de 50 do Cloudflare Workers", async () => {
    const { app, storageAdapter, pluggyAdapter } = setupSyncTestHarness();

    await app.request("/api/me", {
      headers: { Authorization: "Bearer token-ryan" },
    });

    pluggyAdapter.registerCredentials("cid-bulk", "sec-bulk");
    pluggyAdapter.seedItem({
      id: "item-bulk",
      connector: { id: 10, name: "Mercado Pago" },
    });
    pluggyAdapter.seedAccounts("item-bulk", [
        {
          id: "acc-bulk-bank",
          itemId: "item-bulk",
          type: "BANK",
          subtype: "CHECKING_ACCOUNT",
          name: "Mercado Pago",
          number: "1234",
          balance: 31.65,
          currencyCode: "BRL",
        },
        {
          id: "acc-bulk-credit",
          itemId: "item-bulk",
          type: "CREDIT",
          subtype: "CREDIT_CARD",
          name: "Mercado Pago",
          number: "2465",
          balance: 1070.5,
          currencyCode: "BRL",
        },
      ],
    );

    const connRes = await app.request("/api/pluggy/connections", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        label: "Mercado Pago",
        pluggyClientId: "cid-bulk",
        pluggyClientSecret: "sec-bulk",
        pluggyItemId: "item-bulk",
      }),
    });
    expect(connRes.status).toBe(201);
    const { connection } = (await connRes.json()) as {
      connection: { id: string };
    };

    // 60 transações (35 conta + 25 cartão) — sem batching excederia 120 chamadas ao storage
    const bankTxs = Array.from({ length: 35 }, (_, i) => ({
      id: `tx-bulk-bank-${i + 1}`,
      accountId: "acc-bulk-bank",
      date: `2026-12-${String((i % 14) + 1).padStart(2, "0")}T12:00:00.000Z`,
      description: `Compra Mercado ${i + 1}`,
      amount: 10 + i,
      type: "DEBIT" as const,
    }));
    const creditTxs = Array.from({ length: 25 }, (_, i) => ({
      id: `tx-bulk-cc-${i + 1}`,
      accountId: "acc-bulk-credit",
      date: `2026-12-${String((i % 14) + 1).padStart(2, "0")}T14:00:00.000Z`,
      description: `Uber Viagem ${i + 1}`,
      amount: 15 + i,
      type: "DEBIT" as const,
    }));
    pluggyAdapter.seedTransactions("acc-bulk-bank", bankTxs);
    pluggyAdapter.seedTransactions("acc-bulk-credit", creditTxs);

    let storageCalls = 0;
    const countedStorage = new Proxy(storageAdapter, {
      get(target, prop, receiver) {
        const value = Reflect.get(target, prop, receiver);
        if (typeof value === "function") {
          return (...args: unknown[]) => {
            storageCalls += 1;
            return (value as (...a: unknown[]) => unknown).apply(target, args);
          };
        }
        return value;
      },
    });

    const firstSync = await syncPluggyConnection({
      storage: countedStorage,
      pluggyAdapter,
      encryptionKey: TEST_ENCRYPTION_KEY,
      userId: "user-ryan",
      connectionId: connection.id,
      now: FIXED_NOW,
    });
    expect(firstSync.status).toBe("ok");
    expect(firstSync.createdCount).toBe(60);
    // Com batching, 60 novas transações usam <= 18 chamadas totais ao storage (antes: ~135+)
    expect(storageCalls).toBeLessThanOrEqual(18);

    // Re-sync idempotente: 0 alterações e <= 16 chamadas ao storage
    storageCalls = 0;
    const secondSync = await syncPluggyConnection({
      storage: countedStorage,
      pluggyAdapter,
      encryptionKey: TEST_ENCRYPTION_KEY,
      userId: "user-ryan",
      connectionId: connection.id,
      now: FIXED_NOW,
    });
    expect(secondSync.status).toBe("ok");
    expect(secondSync.createdCount).toBe(0);
    expect(secondSync.skippedCount).toBe(60);
    expect(storageCalls).toBeLessThanOrEqual(16);
  });

  it("ignora automaticamente pares de Cofrinho/Reserva na mesma conta (Mercado Pago) e categoriza estabelecimentos brasileiros reais", async () => {
    const { app, pluggyAdapter } = setupSyncTestHarness();

    await app.request("/api/me", {
      headers: { Authorization: "Bearer token-ryan" },
    });

    pluggyAdapter.registerCredentials("cid-mp", "sec-mp");
    pluggyAdapter.seedItem({
      id: "item-mp",
      connector: { id: 10, name: "Mercado Pago" },
    });
    pluggyAdapter.seedAccounts("item-mp", [
        {
          id: "acc-mp-bank",
          itemId: "item-mp",
          type: "BANK",
          subtype: "CHECKING_ACCOUNT",
          name: "Mercado Pago",
          number: "0560-5",
          balance: 31.65,
          currencyCode: "BRL",
        },
      ],
    );
    pluggyAdapter.seedTransactions("acc-mp-bank", [
      // Par espelhado de Cofrinho/Reserva na mesma conta Mercado Pago
      {
        id: "tx-mp-res-debit",
        accountId: "acc-mp-bank",
        date: "2026-12-07T10:00:00.000Z",
        description: "Dinheiro retirado",
        amount: 686.0,
        type: "DEBIT",
      },
      {
        id: "tx-mp-res-credit",
        accountId: "acc-mp-bank",
        date: "2026-12-07T10:00:01.000Z",
        description: "Dinheiro retirado Férias",
        amount: 686.0,
        type: "CREDIT",
      },
      // Estabelecimentos brasileiros reais observados no extrato
      {
        id: "tx-mp-99",
        accountId: "acc-mp-bank",
        date: "2026-12-04T18:00:00.000Z",
        description: "Pagamento com Pix 99 TECNOLOGIA LTDA",
        amount: 5.44,
        type: "DEBIT",
      },
      {
        id: "tx-mp-mercado",
        accountId: "acc-mp-bank",
        date: "2026-12-04T19:00:00.000Z",
        description: "Pagamento Supermercado nordestao",
        amount: 34.71,
        type: "DEBIT",
      },
      {
        id: "tx-mp-lazer",
        accountId: "acc-mp-bank",
        date: "2026-12-04T21:00:00.000Z",
        description: "Pagamento Hamburgueria Central",
        amount: 42.0,
        type: "DEBIT",
      },
      {
        id: "tx-mp-salario",
        accountId: "acc-mp-bank",
        date: "2026-12-01T08:00:00.000Z",
        description: "Salário",
        amount: 1400.0,
        type: "CREDIT",
      },
    ]);

    const connRes = await app.request("/api/pluggy/connections", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        label: "Mercado Pago",
        pluggyClientId: "cid-mp",
        pluggyClientSecret: "sec-mp",
        pluggyItemId: "item-mp",
      }),
    });
    expect(connRes.status).toBe(201);

    const syncRes = await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    expect(syncRes.status).toBe(200);

    const monthRes = await app.request("/api/months/2026-12", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    const month = (await monthRes.json()) as MonthSummaryResponse;

    // Os dois lados do Cofrinho (R$ 686,00) são ignorados e não inflam renda nem gastos
    expect(month.incomeCents).toBe(140000);
    expect(month.expenseCents).toBe(544 + 3471 + 4200);
    expect(month.ignoredEntries).toHaveLength(2);
    expect(
      month.ignoredEntries?.every((e) => e.ignoreReason === "internal_transfer"),
    ).toBe(true);

    // Categorização automática correta (sem cair tudo em Outros)
    const byCategoryName = new Map(
      month.categoryBreakdown.map((item) => [item.category.name, item.amountCents]),
    );
    expect(byCategoryName.get("Transporte")).toBe(544);
    expect(byCategoryName.get("Mercado")).toBe(3471);
    expect(byCategoryName.get("Lazer")).toBe(4200);
  });

  it("não categoriza MercadoLivre como Mercado, aloca compras pós-fechamento (billId null) na próxima fatura e ignora Rendimentos diários", async () => {
    const { app, pluggyAdapter } = setupSyncTestHarness();

    await app.request("/api/me", {
      headers: { Authorization: "Bearer token-ryan" },
    });

    pluggyAdapter.registerCredentials("cid-mp2", "sec-mp2");
    pluggyAdapter.seedItem({
      id: "item-mp2",
      connector: { id: 10, name: "Mercado Pago" },
    });
    pluggyAdapter.seedAccounts("item-mp2", [
      {
        id: "acc-mp2-bank",
        itemId: "item-mp2",
        type: "BANK",
        subtype: "CHECKING_ACCOUNT",
        name: "Mercado Pago",
        number: "0560-5",
        balance: 31.65,
        currencyCode: "BRL",
      },
      {
        id: "acc-mp2-credit",
        itemId: "item-mp2",
        type: "CREDIT",
        subtype: "CREDIT_CARD",
        name: "Mercado Pago",
        number: "2465",
        balance: 754.64,
        currencyCode: "BRL",
      },
    ]);

    pluggyAdapter.seedBills("acc-mp2-credit", [
      {
        id: "bill-dec-closed",
        dueDate: "2026-12-07T00:00:00.000Z",
        totalAmount: 100.0,
      },
    ]);

    pluggyAdapter.seedTransactions("acc-mp2-bank", [
      {
        id: "tx-mp2-sal",
        accountId: "acc-mp2-bank",
        date: "2026-12-01T08:00:00.000Z",
        description: "Salário",
        amount: 1400.0,
        type: "CREDIT",
      },
      {
        id: "tx-mp2-rend-1",
        accountId: "acc-mp2-bank",
        date: "2026-12-04T06:00:00.000Z",
        description: "Rendimentos",
        amount: 0.15,
        type: "CREDIT",
      },
      {
        id: "tx-mp2-rend-2",
        accountId: "acc-mp2-bank",
        date: "2026-12-05T06:00:00.000Z",
        description: "Rendimentos",
        amount: 0.42,
        type: "CREDIT",
      },
    ]);

    pluggyAdapter.seedTransactions("acc-mp2-credit", [
      // Compra na fatura fechada de Dezembro (com billId)
      {
        id: "tx-mp2-cc-ml",
        accountId: "acc-mp2-credit",
        date: "2026-12-02T10:00:00.000Z",
        description: "MERCADOLIVRE*MERCADOLIVRE",
        amount: 100.0,
        type: "DEBIT",
        creditCardMetadata: { billId: "bill-dec-closed" },
      },
      // Compra pós-fechamento em Dezembro (billId null -> fatura aberta de Janeiro 2027)
      {
        id: "tx-mp2-cc-open",
        accountId: "acc-mp2-credit",
        date: "2026-12-06T20:00:00.000Z",
        description: "Burger King App",
        amount: 33.9,
        type: "DEBIT",
        creditCardMetadata: { billId: null },
      },
    ]);

    const connRes = await app.request("/api/pluggy/connections", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        label: "Mercado Pago",
        pluggyClientId: "cid-mp2",
        pluggyClientSecret: "sec-mp2",
        pluggyItemId: "item-mp2",
      }),
    });
    expect(connRes.status).toBe(201);

    const syncRes = await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    expect(syncRes.status).toBe(200);

    const decMonth = (await (
      await app.request("/api/months/2026-12", {
        headers: { Authorization: "Bearer token-ryan" },
      })
    ).json()) as MonthSummaryResponse;

    const janMonth = (await (
      await app.request("/api/months/2027-01", {
        headers: { Authorization: "Bearer token-ryan" },
      })
    ).json()) as MonthSummaryResponse;

    // 1. Rendimentos diários ignorados automaticamente (não poluem Renda)
    expect(decMonth.incomeCents).toBe(140000);
    expect(
      decMonth.ignoredEntries?.filter((e) => e.ignoreReason === "account_yield"),
    ).toHaveLength(2);

    // 2. MERCADOLIVRE no cartão não cai em Mercado (fica classificado como Outros na fatura)
    //    e NÃO infla o categoryBreakdown / total de gastos do mês
    const decByCat = new Map(
      decMonth.categoryBreakdown.map((item) => [
        item.category.name,
        item.amountCents,
      ]),
    );
    expect(decByCat.get("Mercado")).toBeUndefined();
    expect(decByCat.get("Outros")).toBeUndefined();
    expect(decMonth.expenseCents).toBe(0);
    expect(decMonth.invoices[0]?.items[0]?.category?.name).toBe("Outros");

    // 3. Fatura fechada de Dezembro = R$ 100,00; compra pós-fechamento (billId null) = Janeiro R$ 33,90
    expect(decMonth.invoices[0]?.totalCents).toBe(10000);
    expect(janMonth.invoices[0]?.totalCents).toBe(3390);
    expect(janMonth.expenseCents).toBe(0);
  });

  it("ignora Reembolso/Estorno de transferência na Renda e cancela automaticamente o débito correspondente (0 a 15 dias) sem inflar gastos", async () => {
    const { app, pluggyAdapter } = setupSyncTestHarness();

    await app.request("/api/me", {
      headers: { Authorization: "Bearer token-ryan" },
    });

    pluggyAdapter.registerCredentials("cid-ref", "sec-ref");
    pluggyAdapter.seedItem({
      id: "item-ref",
      connector: { id: 10, name: "Mercado Pago" },
    });
    pluggyAdapter.seedAccounts("item-ref", [
      {
        id: "acc-ref-bank",
        itemId: "item-ref",
        type: "BANK",
        subtype: "CHECKING_ACCOUNT",
        name: "Mercado Pago",
        number: "0560-5",
        balance: 31.65,
        currencyCode: "BRL",
      },
    ]);

    pluggyAdapter.seedTransactions("acc-ref-bank", [
      {
        id: "tx-ref-sal",
        accountId: "acc-ref-bank",
        date: "2026-12-01T08:00:00.000Z",
        description: "Salário",
        amount: 1400.0,
        type: "CREDIT",
      },
      // Corrida real mantida (R$ 8,19)
      {
        id: "tx-ref-99-real",
        accountId: "acc-ref-bank",
        date: "2026-12-03T10:00:00.000Z",
        description: "Pagamento com Pix 99 TECNOLOGIA LTDA",
        amount: 8.19,
        type: "DEBIT",
      },
      // Corrida cancelada + reembolso no mesmo dia (R$ 9,36) -> ambos ignorados
      {
        id: "tx-ref-99-cancel",
        accountId: "acc-ref-bank",
        date: "2026-12-03T10:05:00.000Z",
        description: "Pagamento com Pix 99 TECNOLOGIA LTDA",
        amount: 9.36,
        type: "DEBIT",
      },
      {
        id: "tx-ref-99-refund",
        accountId: "acc-ref-bank",
        date: "2026-12-03T10:06:00.000Z",
        description: "Reembolso de transferência enviada 99 TECNOLOGIA LTDA",
        amount: 9.36,
        type: "CREDIT",
      },
      // Pedido iFood cancelado com reembolso 2 dias depois (R$ 53,77) -> ambos ignorados
      {
        id: "tx-ref-ifood-cancel",
        accountId: "acc-ref-bank",
        date: "2026-12-09T20:00:00.000Z",
        description: "Pagamento com QR Pix IFOOD.COM AGENCIA DE RESTAURANTES ONLINE S.A.",
        amount: 53.77,
        type: "DEBIT",
      },
      {
        id: "tx-ref-ifood-refund",
        accountId: "acc-ref-bank",
        date: "2026-12-11T11:00:00.000Z",
        description: "Reembolso de transferência enviada IFOOD.COM AGENCIA DE RESTAURANTES ONLINE S.A.",
        amount: 53.77,
        type: "CREDIT",
      },
      // Reembolso avulso sem débito correspondente -> não entra como Renda
      {
        id: "tx-ref-orphan-refund",
        accountId: "acc-ref-bank",
        date: "2026-12-12T15:00:00.000Z",
        description: "Reembolso de transferência enviada LOJA EXEMPLO",
        amount: 25.0,
        type: "CREDIT",
      },
    ]);

    const connRes = await app.request("/api/pluggy/connections", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        label: "Mercado Pago",
        pluggyClientId: "cid-ref",
        pluggyClientSecret: "sec-ref",
        pluggyItemId: "item-ref",
      }),
    });
    expect(connRes.status).toBe(201);

    const firstSyncRes = await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    expect(firstSyncRes.status).toBe(200);

    const month = (await (
      await app.request("/api/months/2026-12", {
        headers: { Authorization: "Bearer token-ryan" },
      })
    ).json()) as MonthSummaryResponse;

    // Renda contém apenas o Salário (nenhum reembolso entra como renda)
    expect(month.incomeCents).toBe(140000);
    // Gastos contém apenas a corrida real de R$ 8,19 (os débitos cancelados de R$ 9,36 e R$ 53,77 foram cancelados)
    expect(month.expenseCents).toBe(819);
    // Todos os 5 itens de reembolso/cancelamento ficam rastreáveis em Ignorados com motivo "refund"
    const refundIgnored =
      month.ignoredEntries?.filter((e) => e.ignoreReason === "refund") ?? [];
    expect(refundIgnored).toHaveLength(5);

    // Segunda sincronização é 100% idempotente (0 updates espúrios)
    const secondSyncRes = await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    const secondSync = (await secondSyncRes.json()) as PluggySyncResponse;
    expect(secondSync.createdCount).toBe(0);
    expect(secondSync.updatedCount).toBe(0);
  });

  it("preserva originalDescription, aprende regras de apelido (gastos e Pix recebidos), aplica em lote e permite restaurar nome original", async () => {
    const { app, pluggyAdapter } = setupSyncTestHarness();

    const meRes = await app.request("/api/me", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    const me = (await meRes.json()) as {
      categories: Array<{ id: string; name: string }>;
    };
    const lazerId = me.categories.find((c) => c.name === "Lazer")!.id;

    pluggyAdapter.registerCredentials("cid-alias", "sec-alias");
    pluggyAdapter.seedItem({
      id: "item-alias",
      connector: { id: 10, name: "Mercado Pago" },
    });
    pluggyAdapter.seedAccounts("item-alias", [
      {
        id: "acc-alias-bank",
        itemId: "item-alias",
        type: "BANK",
        subtype: "CHECKING_ACCOUNT",
        name: "Mercado Pago",
        number: "0560-5",
        balance: 500,
        currencyCode: "BRL",
      },
    ]);

    const rawExpenseDesc = "Pagamento com Pix MATHEUS KLLEBER DA SILVA NOGUEIRA";
    const rawIncomeDesc = "Pix recebido CLEIDE FERREIRA";

    pluggyAdapter.seedTransactions("acc-alias-bank", [
      {
        id: "tx-alias-exp-1",
        accountId: "acc-alias-bank",
        date: "2026-12-02T14:00:00.000Z",
        description: rawExpenseDesc,
        amount: 45.0,
        type: "DEBIT",
      },
      {
        id: "tx-alias-exp-2",
        accountId: "acc-alias-bank",
        date: "2026-12-09T14:00:00.000Z",
        description: rawExpenseDesc,
        amount: 45.0,
        type: "DEBIT",
      },
      {
        id: "tx-alias-inc-1",
        accountId: "acc-alias-bank",
        date: "2026-12-03T10:00:00.000Z",
        description: rawIncomeDesc,
        amount: 150.0,
        type: "CREDIT",
      },
    ]);

    const connRes = await app.request("/api/pluggy/connections", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        label: "Mercado Pago",
        pluggyClientId: "cid-alias",
        pluggyClientSecret: "sec-alias",
        pluggyItemId: "item-alias",
      }),
    });
    expect(connRes.status).toBe(201);

    await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });

    const initialMonth = (await (
      await app.request("/api/months/2026-12", {
        headers: { Authorization: "Bearer token-ryan" },
      })
    ).json()) as MonthSummaryResponse;

    const exp1 = initialMonth.entries.find(
      (e) => e.externalId === "tx-alias-exp-1",
    )!;
    const inc1 = initialMonth.entries.find(
      (e) => e.externalId === "tx-alias-inc-1",
    )!;
    expect(exp1.originalDescription).toBe(rawExpenseDesc);
    expect(inc1.originalDescription).toBe(rawIncomeDesc);
    expect(exp1.pluggyAccountId).toBeTruthy();
    expect(initialMonth.accountOrigins?.[exp1.pluggyAccountId!]).toEqual({
      name: "Mercado Pago",
      type: "BANK",
      numberMask: "0560-5",
    });

    // 1. Renomeia + categoriza o gasto 1 com "Lembrar nome e categoria" -> aplica imediatamente ao gasto 2 também!
    const patchExpRes = await app.request(`/api/entries/${exp1.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        description: "Barbearia Matheus",
        categoryId: lazerId,
        applyCategoryRule: true,
        applyDescriptionRule: true,
      }),
    });
    expect(patchExpRes.status).toBe(200);
    const patchedExp = ((await patchExpRes.json()) as { entry: Entry }).entry;
    expect(patchedExp.description).toBe("Barbearia Matheus");
    expect(patchedExp.originalDescription).toBe(rawExpenseDesc);
    expect(patchedExp.categoryId).toBe(lazerId);

    // 2. Renomeia o Pix recebido (entrada sem categoria) com applyDescriptionRule
    const patchIncRes = await app.request(`/api/entries/${inc1.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        description: "Mãe",
        applyDescriptionRule: true,
      }),
    });
    expect(patchIncRes.status).toBe(200);
    const patchedInc = ((await patchIncRes.json()) as { entry: Entry }).entry;
    expect(patchedInc.description).toBe("Mãe");
    expect(patchedInc.originalDescription).toBe(rawIncomeDesc);

    // Verifica que o gasto 2 já recebeu o apelido e categoria imediatamente
    const afterPatchMonth = (await (
      await app.request("/api/months/2026-12", {
        headers: { Authorization: "Bearer token-ryan" },
      })
    ).json()) as MonthSummaryResponse;
    const exp2After = afterPatchMonth.entries.find(
      (e) => e.externalId === "tx-alias-exp-2",
    )!;
    expect(exp2After.description).toBe("Barbearia Matheus");
    expect(exp2After.originalDescription).toBe(rawExpenseDesc);
    expect(exp2After.categoryId).toBe(lazerId);

    // Verifica regras aprendidas em GET /api/pluggy/rules
    const rulesRes = await app.request("/api/pluggy/rules", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(rulesRes.status).toBe(200);
    const rulesData = (await rulesRes.json()) as PluggyRulesListResponse;
    const expRule = rulesData.rules.find((r) => r.matchPattern === rawExpenseDesc);
    const incRule = rulesData.rules.find((r) => r.matchPattern === rawIncomeDesc);
    expect(expRule?.categoryId).toBe(lazerId);
    expect(expRule?.categoryName).toBe("Lazer");
    expect(expRule?.customDescription).toBe("Barbearia Matheus");
    expect(incRule?.categoryId).toBeNull();
    expect(incRule?.customDescription).toBe("Mãe");

    // 3. Próxima sincronização com novos lançamentos aplica apelido e categoria automaticamente
    pluggyAdapter.seedTransactions("acc-alias-bank", [
      {
        id: "tx-alias-exp-1",
        accountId: "acc-alias-bank",
        date: "2026-12-02T14:00:00.000Z",
        description: rawExpenseDesc,
        amount: 45.0,
        type: "DEBIT",
      },
      {
        id: "tx-alias-exp-2",
        accountId: "acc-alias-bank",
        date: "2026-12-09T14:00:00.000Z",
        description: rawExpenseDesc,
        amount: 45.0,
        type: "DEBIT",
      },
      {
        id: "tx-alias-exp-3",
        accountId: "acc-alias-bank",
        date: "2026-12-12T14:00:00.000Z",
        description: rawExpenseDesc,
        amount: 50.0,
        type: "DEBIT",
      },
      {
        id: "tx-alias-inc-1",
        accountId: "acc-alias-bank",
        date: "2026-12-03T10:00:00.000Z",
        description: rawIncomeDesc,
        amount: 150.0,
        type: "CREDIT",
      },
      {
        id: "tx-alias-inc-2",
        accountId: "acc-alias-bank",
        date: "2026-12-13T10:00:00.000Z",
        description: rawIncomeDesc,
        amount: 200.0,
        type: "CREDIT",
      },
    ]);

    await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });

    const afterSyncMonth = (await (
      await app.request("/api/months/2026-12", {
        headers: { Authorization: "Bearer token-ryan" },
      })
    ).json()) as MonthSummaryResponse;
    const exp3 = afterSyncMonth.entries.find(
      (e) => e.externalId === "tx-alias-exp-3",
    )!;
    const inc2 = afterSyncMonth.entries.find(
      (e) => e.externalId === "tx-alias-inc-2",
    )!;
    expect(exp3.description).toBe("Barbearia Matheus");
    expect(exp3.originalDescription).toBe(rawExpenseDesc);
    expect(exp3.categoryId).toBe(lazerId);
    expect(inc2.description).toBe("Mãe");
    expect(inc2.originalDescription).toBe(rawIncomeDesc);

    // 4. Restaurar nome original devolve o texto cru do banco
    const restoreRes = await app.request(`/api/entries/${exp1.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ restoreOriginalDescription: true }),
    });
    expect(restoreRes.status).toBe(200);
    const restored = ((await restoreRes.json()) as { entry: Entry }).entry;
    expect(restored.description).toBe(rawExpenseDesc);
    expect(restored.originalDescription).toBe(rawExpenseDesc);
  });
  it("botão Sincronizar (POST /api/pluggy/sync) pede atualização do item ao banco e traz transações recém-recebidas", async () => {
    const { app, pluggyAdapter, storageAdapter } = setupSyncTestHarness();
    await createRyanConnection(app);

    pluggyAdapter.seedTransactionsAvailableAfterRefresh("acc-ryan-bank", [
      {
        id: "tx-pix-recebido-agora",
        accountId: "acc-ryan-bank",
        date: "2026-12-15T13:30:00.000Z",
        description: "Pix recebido Julia",
        amount: 120.0,
        type: "CREDIT",
      },
    ]);

    const res = await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as PluggySyncResponse;
    expect(body.createdCount).toBe(1);

    const entries = await storageAdapter.listEntriesByDateRange(
      ["user-ryan"],
      "2026-12-01",
      "2026-12-31",
    );
    expect(entries.map((e) => e.description)).toContain("Pix recebido Julia");
  });

  it("falha ao atualizar o item no Meu Pluggy não impede a sincronização dos dados já disponíveis", async () => {
    const { app, pluggyAdapter } = setupSyncTestHarness();
    await createRyanConnection(app);

    pluggyAdapter.seedTransactions("acc-ryan-bank", [
      {
        id: "tx-ja-disponivel",
        accountId: "acc-ryan-bank",
        date: "2026-12-14T10:00:00.000Z",
        description: "Padaria",
        amount: 15.0,
        type: "DEBIT",
      },
    ]);
    pluggyAdapter.failRefreshWith(
      new PluggyAdapterError("PLUGGY_UPSTREAM_ERROR", "rate limit", 429),
    );

    const res = await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as PluggySyncResponse;
    expect(body.syncedConnections).toBe(1);
    expect(body.createdCount).toBe(1);
  });
  it("botão Sincronizar informa quando o banco exige novo login (LOGIN_ERROR) e segue com os dados disponíveis", async () => {
    const { app, pluggyAdapter } = setupSyncTestHarness();
    await createRyanConnection(app);
    pluggyAdapter.setRefreshOutcomeStatus("LOGIN_ERROR");

    const res = await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as PluggySyncResponse;
    expect(body.results[0]).toMatchObject({
      status: "ok",
      itemStatus: "LOGIN_ERROR",
    });
  });

  it("sincronização grava quando o banco foi atualizado pela última vez no Meu Pluggy (bankUpdatedAt) e expõe na conexão", async () => {
    const { app, pluggyAdapter } = setupSyncTestHarness();
    await createRyanConnection(app);
    pluggyAdapter.seedItem({
      id: "item-ryan-nubank",
      connector: { id: 201, name: "Nubank" },
      status: "UPDATED",
      lastUpdatedAt: "2026-12-14T21:58:14.156Z",
    });

    const before = await app.request("/api/pluggy/connections", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    const beforeBody = (await before.json()) as {
      connections: Array<{ bankUpdatedAt: string | null }>;
    };
    expect(beforeBody.connections[0]?.bankUpdatedAt).toBeNull();

    const sync = await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(sync.status).toBe(200);

    const after = await app.request("/api/pluggy/connections", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    const afterBody = (await after.json()) as {
      connections: Array<{ bankUpdatedAt: string | null }>;
    };
    expect(afterBody.connections[0]?.bankUpdatedAt).toBe(
      "2026-12-14T21:58:14.156Z",
    );
  });

  it("transferência manual de competência em lançamento Pluggy ativa manualOverride e não é sobrescrita quando pluggyBillId chega em sync posterior", async () => {
    const { app, pluggyAdapter } = setupSyncTestHarness();
    await createRyanConnection(app);

    // 1. Primeira sync: compra no cartão ainda sem billId (cai em 2026-12 ou 2027-01)
    pluggyAdapter.seedBills("acc-ryan-credit", [
      {
        id: "bill-dec-2026",
        dueDate: "2026-12-10T00:00:00.000Z",
        totalAmount: 100,
      },
    ]);
    pluggyAdapter.seedTransactions("acc-ryan-credit", [
      {
        id: "tx-late-bill-1",
        accountId: "acc-ryan-credit",
        date: "2026-12-12T10:00:00.000Z",
        description: "Restaurante Especial",
        amount: 180.0,
        type: "DEBIT",
        creditCardMetadata: { billId: null },
      },
    ]);

    const firstSync = await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(firstSync.status).toBe(200);

    const decBefore = (await (
      await app.request("/api/months/2026-12", {
        headers: { Authorization: "Bearer token-ryan" },
      })
    ).json()) as MonthSummaryResponse;
    const syncedEntry = decBefore.invoices[0]?.items.find(
      (i) => i.entry.externalId === "tx-late-bill-1",
    )?.entry;
    expect(syncedEntry).toBeDefined();
    expect(syncedEntry?.competencia).toBe("2026-12");
    expect(syncedEntry?.pluggyBillId ?? null).toBeNull();

    // 2. Usuário transfere manualmente para 2027-02
    const patchRes = await app.request(`/api/entries/${syncedEntry!.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ competencia: "2027-02" }),
    });
    expect(patchRes.status).toBe(200);
    const patched = ((await patchRes.json()) as { entry: Entry }).entry;
    expect(patched.competencia).toBe("2027-02");
    expect(patched.occurredOn).toBe("2026-12-12");
    expect(patched.manualOverride).toBe(true);
    expect(patched.reviewedAt).toBeTruthy();

    // 3. Segunda sync: Pluggy fecha a fatura de 2027-01 e atribui billId = "bill-jan-2027"
    pluggyAdapter.seedBills("acc-ryan-credit", [
      {
        id: "bill-dec-2026",
        dueDate: "2026-12-10T00:00:00.000Z",
        totalAmount: 100,
      },
      {
        id: "bill-jan-2027",
        dueDate: "2027-01-10T00:00:00.000Z",
        totalAmount: 180,
      },
    ]);
    pluggyAdapter.seedTransactions("acc-ryan-credit", [
      {
        id: "tx-late-bill-1",
        accountId: "acc-ryan-credit",
        date: "2026-12-12T10:00:00.000Z",
        description: "Restaurante Especial",
        amount: 180.0,
        type: "DEBIT",
        creditCardMetadata: { billId: "bill-jan-2027" },
      },
    ]);

    const secondSync = await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(secondSync.status).toBe(200);

    // 4. Competência definida manualmente (2027-02) é preservada intacta
    const febAfter = (await (
      await app.request("/api/months/2027-02", {
        headers: { Authorization: "Bearer token-ryan" },
      })
    ).json()) as MonthSummaryResponse;
    const preserved = febAfter.invoices[0]?.items.find(
      (i) => i.entry.externalId === "tx-late-bill-1",
    )?.entry;
    expect(preserved).toBeDefined();
    expect(preserved?.competencia).toBe("2027-02");
    expect(preserved?.occurredOn).toBe("2026-12-12");
    expect(preserved?.pluggyBillId).toBe("bill-jan-2027");

    const janAfter = (await (
      await app.request("/api/months/2027-01", {
        headers: { Authorization: "Bearer token-ryan" },
      })
    ).json()) as MonthSummaryResponse;
    expect(
      janAfter.invoices[0]?.items.find(
        (i) => i.entry.externalId === "tx-late-bill-1",
      ),
    ).toBeUndefined();
  });

  it("preserva divisão de categorias (splits) em gasto do Meu Pluggy através de sincronizações futuras e não cria regra single-category", async () => {
    const { storageAdapter, pluggyAdapter, app } = setupSyncTestHarness();

    const meRes = await app.request("/api/me", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    const me = (await meRes.json()) as {
      categories: Array<{ id: string; name: string; flavor: string }>;
    };
    const mercadoId = me.categories.find((c) => c.flavor === "maracuja")!.id;
    const moradiaId = me.categories.find((c) => c.flavor === "goiaba")!.id;

    pluggyAdapter.seedTransactions("acc-ryan-bank", [
      {
        id: "tx-split-1",
        accountId: "acc-ryan-bank",
        date: "2026-12-10T10:00:00.000Z",
        description: "ATACADAO COMPRA MIX",
        amount: 250.0,
        type: "DEBIT",
      },
    ]);

    await createRyanConnection(app);

    await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: { Authorization: "Bearer token-ryan" },
    });

    const initialMonth = (await (
      await app.request("/api/months/2026-12", {
        headers: { Authorization: "Bearer token-ryan" },
      })
    ).json()) as MonthSummaryResponse;
    const txEntry = initialMonth.entries.find(
      (e) => e.externalId === "tx-split-1",
    )!;
    expect(txEntry).toBeDefined();

    // Usuário divide o gasto do Pluggy em Mercado (180) + Moradia (70)
    // Mesmo passando applyCategoryRule: true, não deve criar regra single-category!
    const patchRes = await app.request(`/api/entries/${txEntry.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        splits: [
          { categoryId: mercadoId, amountCents: 18000 },
          { categoryId: moradiaId, amountCents: 7000 },
        ],
        applyCategoryRule: true,
      }),
    });
    expect(patchRes.status).toBe(200);
    const patched = ((await patchRes.json()) as { entry: Entry }).entry;
    expect(patched.manualOverride).toBe(true);
    expect(patched.reviewedAt).toBeTruthy();
    expect(patched.splits).toHaveLength(2);

    // Confirma que nenhuma regra single-category foi gravada para o split
    const rulesRes = await app.request("/api/pluggy/rules", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    const rulesData = (await rulesRes.json()) as PluggyRulesListResponse;
    expect(
      rulesData.rules.find((r) => r.matchPattern === "ATACADAO COMPRA MIX"),
    ).toBeUndefined();

    // Nova sincronização do Pluggy não sobrescreve nem desfaz os splits
    pluggyAdapter.seedTransactions("acc-ryan-bank", [
      {
        id: "tx-split-1",
        accountId: "acc-ryan-bank",
        date: "2026-12-10T10:00:00.000Z",
        description: "ATACADAO COMPRA MIX ATUALIZADO",
        amount: 250.0,
        type: "DEBIT",
      },
    ]);
    const secondSync = await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(secondSync.status).toBe(200);

    const monthAfter = (await (
      await app.request("/api/months/2026-12", {
        headers: { Authorization: "Bearer token-ryan" },
      })
    ).json()) as MonthSummaryResponse;
    const preserved = monthAfter.entries.find(
      (e) => e.externalId === "tx-split-1",
    )!;
    expect(preserved.manualOverride).toBe(true);
    expect(preserved.splits).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ categoryId: mercadoId, amountCents: 18000 }),
        expect.objectContaining({ categoryId: moradiaId, amountCents: 7000 }),
      ]),
    );
    expect(
      monthAfter.categoryBreakdown.find((b) => b.category.id === mercadoId)
        ?.amountCents,
    ).toBe(18000);
    expect(
      monthAfter.categoryBreakdown.find((b) => b.category.id === moradiaId)
        ?.amountCents,
    ).toBe(7000);

    // Confirma persistência no storageAdapter
    const stored = await storageAdapter.getEntryById("user-ryan", txEntry.id);
    expect(stored?.splits).toHaveLength(2);
  });

  it("sincroniza parcelas via creditCardMetadata e fallback de descrição, enriquece manualOverride e projeta próximas faturas respeitando deduplicação e visão de casal", async () => {
    const { app, pluggyAdapter, storageAdapter } = setupSyncTestHarness();

    // Configura espaço de casal (Ryan + Julia)
    const createHhRes = await app.request("/api/household", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Nosso dindin" }),
    });
    expect(createHhRes.status).toBe(201);
    const { household } = (await createHhRes.json()) as {
      household: { inviteCode: string };
    };
    const joinRes = await app.request("/api/household/join", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-julia",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ inviteCode: household.inviteCode }),
    });
    expect(joinRes.status).toBe(200);

    // Conexão Pluggy do Ryan
    await createRyanConnection(app);

    // Conexão Pluggy da Julia com cartão próprio
    pluggyAdapter.registerCredentials("client-julia", "secret-julia");
    pluggyAdapter.seedItem({
      id: "item-julia-itau",
      connector: { id: 202, name: "Itaú" },
      status: "UPDATED",
    });
    pluggyAdapter.seedAccounts("item-julia-itau", [
      {
        id: "acc-julia-credit",
        itemId: "item-julia-itau",
        type: "CREDIT",
        subtype: "CREDIT_CARD",
        name: "Itaú Personnalité",
        number: "**** 1111",
        balance: -300.0,
        currencyCode: "BRL",
      },
    ]);
    const juliaConnRes = await app.request("/api/pluggy/connections", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-julia",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        label: "Itaú Julia",
        pluggyClientId: "client-julia",
        pluggyClientSecret: "secret-julia",
        pluggyItemId: "item-julia-itau",
      }),
    });
    expect(juliaConnRes.status).toBe(201);

    // Faturas do Ryan: Dez/2026 e Jan/2027 (com parcela 3/6 real já lançada na fatura de Jan!)
    pluggyAdapter.seedBills("acc-ryan-credit", [
      {
        id: "bill-dec-2026",
        dueDate: "2026-12-20T00:00:00.000Z",
        totalAmount: 700.0,
      },
      {
        id: "bill-jan-2027",
        dueDate: "2027-01-20T00:00:00.000Z",
        totalAmount: 500.0,
      },
    ]);

    pluggyAdapter.seedTransactions("acc-ryan-credit", [
      // Compra 1: via creditCardMetadata (2/6) em Dez/2026
      {
        id: "tx-ryan-notebook-2",
        accountId: "acc-ryan-credit",
        date: "2026-12-08T12:00:00.000Z",
        description: "LOJA DELL",
        amount: 500.0,
        type: "DEBIT",
        creditCardMetadata: {
          billId: "bill-dec-2026",
          installmentNumber: 2,
          totalInstallments: 6,
        },
      },
      // Parcela real 3/6 já sincronizada na fatura de Jan/2027 -> deve deduplicar na projeção
      {
        id: "tx-ryan-notebook-3",
        accountId: "acc-ryan-credit",
        date: "2026-12-10T12:00:00.000Z",
        description: "LOJA DELL 03/06",
        amount: 500.0,
        type: "DEBIT",
        creditCardMetadata: {
          billId: "bill-jan-2027",
          installmentNumber: 3,
          totalInstallments: 6,
        },
      },
      // Compra 2: via fallback de descrição (sem metadados de parcela) -> 2/3
      {
        id: "tx-ryan-magalu-2",
        accountId: "acc-ryan-credit",
        date: "2026-12-09T12:00:00.000Z",
        description: "MAGALU - 2/3",
        amount: 200.0,
        type: "DEBIT",
        creditCardMetadata: {
          billId: "bill-dec-2026",
        },
      },
      // Compra 3: inicialmente sem parcela para testar enriquecimento em manualOverride=true
      {
        id: "tx-ryan-override-later",
        accountId: "acc-ryan-credit",
        date: "2026-12-11T12:00:00.000Z",
        description: "KABUM INFORMATICA",
        amount: 100.0,
        type: "DEBIT",
        creditCardMetadata: {
          billId: "bill-dec-2026",
        },
      },
    ]);

    // Fatura da Julia: compra parcelada 1/4 via fallback de descrição
    pluggyAdapter.seedBills("acc-julia-credit", [
      {
        id: "bill-julia-dec",
        dueDate: "2026-12-22T00:00:00.000Z",
        totalAmount: 300.0,
      },
    ]);
    pluggyAdapter.seedTransactions("acc-julia-credit", [
      {
        id: "tx-julia-sofa-1",
        accountId: "acc-julia-credit",
        date: "2026-12-07T12:00:00.000Z",
        description: "TOKSTOK PARCELA 01 DE 04",
        amount: 300.0,
        type: "DEBIT",
        creditCardMetadata: {
          billId: "bill-julia-dec",
        },
      },
    ]);

    // Sincroniza Ryan e Julia
    const syncRyan1 = await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(syncRyan1.status).toBe(200);

    const syncJulia1 = await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: { Authorization: "Bearer token-julia" },
    });
    expect(syncJulia1.status).toBe(200);

    // Edita manualmente tx-ryan-override-later (manualOverride=true)
    const existingOverride = await storageAdapter.findEntryByExternalId(
      "user-ryan",
      "pluggy",
      "tx-ryan-override-later",
    );
    expect(existingOverride).toBeTruthy();
    expect(existingOverride?.installmentNumber ?? null).toBeNull();

    const patchRes = await app.request(`/api/entries/${existingOverride!.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ description: "Placa de vídeo" }),
    });
    expect(patchRes.status).toBe(200);

    // Re-sincroniza Ryan agora com metadados de parcela 1/2 na transação já editada manualmente
    pluggyAdapter.seedTransactions("acc-ryan-credit", [
      {
        id: "tx-ryan-notebook-2",
        accountId: "acc-ryan-credit",
        date: "2026-12-08T12:00:00.000Z",
        description: "LOJA DELL",
        amount: 500.0,
        type: "DEBIT",
        creditCardMetadata: {
          billId: "bill-dec-2026",
          installmentNumber: 2,
          totalInstallments: 6,
        },
      },
      {
        id: "tx-ryan-notebook-3",
        accountId: "acc-ryan-credit",
        date: "2026-12-10T12:00:00.000Z",
        description: "LOJA DELL 03/06",
        amount: 500.0,
        type: "DEBIT",
        creditCardMetadata: {
          billId: "bill-jan-2027",
          installmentNumber: 3,
          totalInstallments: 6,
        },
      },
      {
        id: "tx-ryan-magalu-2",
        accountId: "acc-ryan-credit",
        date: "2026-12-09T12:00:00.000Z",
        description: "MAGALU - 2/3",
        amount: 200.0,
        type: "DEBIT",
        creditCardMetadata: {
          billId: "bill-dec-2026",
        },
      },
      {
        id: "tx-ryan-override-later",
        accountId: "acc-ryan-credit",
        date: "2026-12-11T12:00:00.000Z",
        description: "KABUM INFORMATICA 01/02",
        amount: 100.0,
        type: "DEBIT",
        creditCardMetadata: {
          billId: "bill-dec-2026",
          installmentNumber: 1,
          totalInstallments: 2,
        },
      },
    ]);

    const syncRyan2 = await app.request("/api/pluggy/sync", {
      method: "POST",
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(syncRyan2.status).toBe(200);

    // Enriquecimento preservou descrição manual e preencheu parcela 1/2
    const enriched = await storageAdapter.findEntryByExternalId(
      "user-ryan",
      "pluggy",
      "tx-ryan-override-later",
    );
    expect(enriched?.description).toBe("Placa de vídeo");
    expect(enriched?.manualOverride).toBe(true);
    expect(enriched?.installmentNumber).toBe(1);
    expect(enriched?.totalInstallments).toBe(2);

    // GET /api/months/2026-12?owner=me (somente Ryan)
    const meMonth = (await (
      await app.request("/api/months/2026-12?owner=me", {
        headers: { Authorization: "Bearer token-ryan" },
      })
    ).json()) as MonthSummaryResponse;

    expect(meMonth.upcomingInstallments.map((m) => m.competencia)).toEqual([
      "2027-01",
      "2027-02",
      "2027-03",
      "2027-04",
    ]);
    // 2027-01 para Ryan: Notebook 3/6 (REAL, sem duplicata), Magalu 3/3 (proj), Placa de vídeo 2/2 (proj)
    expect(meMonth.upcomingInstallments[0]).toMatchObject({
      competencia: "2027-01",
      installmentCount: 3,
      totalCents: 50000 + 20000 + 10000,
    });
    expect(
      meMonth.upcomingInstallments[0]?.items.find(
        (i) => i.installmentNumber === 3 && i.totalInstallments === 6,
      )?.isProjected,
    ).toBe(false);

    // GET /api/months/2026-12?owner=partner (somente Julia: TokStok 1/4 -> 2/4, 3/4, 4/4)
    const partnerMonth = (await (
      await app.request("/api/months/2026-12?owner=partner", {
        headers: { Authorization: "Bearer token-ryan" },
      })
    ).json()) as MonthSummaryResponse;

    expect(partnerMonth.upcomingInstallments.map((m) => m.competencia)).toEqual([
      "2027-01",
      "2027-02",
      "2027-03",
    ]);
    expect(partnerMonth.upcomingInstallments[0]).toMatchObject({
      competencia: "2027-01",
      installmentCount: 1,
      totalCents: 30000,
    });

    // GET /api/months/2026-12?owner=all (Casal: Ryan + Julia)
    const allMonth = (await (
      await app.request("/api/months/2026-12?owner=all", {
        headers: { Authorization: "Bearer token-ryan" },
      })
    ).json()) as MonthSummaryResponse;

    expect(allMonth.upcomingInstallments[0]).toMatchObject({
      competencia: "2027-01",
      installmentCount: 4,
      totalCents: 50000 + 30000 + 20000 + 10000,
    });
    expect(allMonth.upcomingInstallments[1]).toMatchObject({
      competencia: "2027-02",
      installmentCount: 2,
      totalCents: 50000 + 30000,
    });
  });

});
