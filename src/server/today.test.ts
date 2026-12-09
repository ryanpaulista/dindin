import { describe, expect, it } from "vitest";
import type { TodayResponse } from "../shared/index.ts";
import {
  InMemoryAuthAdapter,
  InMemoryStorageAdapter,
} from "./adapters/in-memory.ts";
import { InMemoryPluggyAdapter } from "./adapters/pluggy.ts";
import { createApp } from "./app.ts";

const FIXED_NOW = new Date("2026-12-15T14:00:00.000Z");
const ENCRYPTION_KEY = btoa(String.fromCharCode(...new Uint8Array(32).fill(0x5a)));

function setupTodayHarness() {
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
    id: "item-ryan",
    connector: { id: 201, name: "Nubank" },
    status: "UPDATED",
  });
  pluggyAdapter.seedAccounts("item-ryan", [
    {
      id: "acc-ryan-bank",
      itemId: "item-ryan",
      type: "BANK",
      subtype: "CHECKING_ACCOUNT",
      name: "NuConta",
      number: "1234-5",
      balance: 3000,
      currencyCode: "BRL",
    },
  ]);

  const app = createApp({
    authAdapter,
    storageAdapter,
    adminStorageAdapter: storageAdapter,
    pluggyAdapter,
    pluggyEncryptionKey: ENCRYPTION_KEY,
    pluggyWebhookSecret: "whsec_test",
    now: () => FIXED_NOW,
  });

  async function request(
    token: string,
    path: string,
    init: { method?: string; body?: unknown } = {},
  ) {
    return app.request(`/api${path}`, {
      method: init.method ?? "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
  }

  async function connectAndSyncRyan() {
    const created = await request("token-ryan", "/pluggy/connections", {
      method: "POST",
      body: {
        label: "Nubank Ryan",
        pluggyClientId: "client-ryan",
        pluggyClientSecret: "secret-ryan",
        pluggyItemId: "item-ryan",
      },
    });
    expect(created.status).toBe(201);
    const synced = await request("token-ryan", "/pluggy/sync", { method: "POST" });
    expect(synced.status).toBe(200);
  }

  async function getToday(token: string): Promise<TodayResponse> {
    const res = await request(token, "/today");
    expect(res.status).toBe(200);
    return (await res.json()) as TodayResponse;
  }

  return { app, pluggyAdapter, storageAdapter, request, connectAndSyncRyan, getToday };
}

describe("Hoje · GET /api/today (#27)", () => {
  it("lista só os Lançamentos a revisar (gasto em Outros e ganho sem apelido) e calcula a sobra com valor por dia", async () => {
    const h = setupTodayHarness();

    const income = await h.request("token-ryan", "/entries", {
      method: "POST",
      body: {
        kind: "income",
        amountCents: 500000,
        occurredOn: "2026-12-05",
        description: "Salário",
      },
    });
    expect(income.status).toBe(201);

    h.pluggyAdapter.seedTransactions("acc-ryan-bank", [
      {
        id: "tx-pix-joao",
        accountId: "acc-ryan-bank",
        date: "2026-12-10T12:00:00.000Z",
        description: "PIX ENVIADO JOAO SILVA",
        amount: 100,
        type: "DEBIT",
      },
      {
        id: "tx-mercado",
        accountId: "acc-ryan-bank",
        date: "2026-12-12T12:00:00.000Z",
        description: "Supermercado Extra",
        amount: 250,
        type: "DEBIT",
        category: "Supermarket",
      },
      {
        id: "tx-pix-maria",
        accountId: "acc-ryan-bank",
        date: "2026-12-14T09:00:00.000Z",
        description: "PIX RECEBIDO MARIA S",
        amount: 200,
        type: "CREDIT",
      },
    ]);
    await h.connectAndSyncRyan();

    const today = await h.getToday("token-ryan");

    expect(today.toReview.map((e) => e.description)).toEqual([
      "PIX RECEBIDO MARIA S",
      "PIX ENVIADO JOAO SILVA",
    ]);
    expect(today.toReviewTotal).toBe(2);
    expect(today.sobra).toEqual({
      competencia: "2026-12",
      scope: "meu",
      sobraCents: 485000,
      daysLeft: 17,
      dailyAllowanceCents: 28529,
    });
  });

  it("mostra a sobra do Casal quando há parceiro, só os itens do próprio usuário, sem ignorados, limitando a 5 com total", async () => {
    const h = setupTodayHarness();

    const created = await h.request("token-ryan", "/household", {
      method: "POST",
      body: { name: "Casa Ryan & Julia" },
    });
    expect(created.status).toBe(201);
    const { household } = (await created.json()) as {
      household: { inviteCode: string };
    };
    const joined = await h.request("token-julia", "/household/join", {
      method: "POST",
      body: { inviteCode: household.inviteCode },
    });
    expect(joined.status).toBe(200);

    h.pluggyAdapter.seedTransactions(
      "acc-ryan-bank",
      Array.from({ length: 7 }, (_, i) => ({
        id: `tx-pix-${i}`,
        accountId: "acc-ryan-bank",
        date: `2026-12-0${i + 1}T12:00:00.000Z`,
        description: `PIX ENVIADO PESSOA ${i}`,
        amount: 10,
        type: "DEBIT" as const,
      })),
    );
    await h.connectAndSyncRyan();

    const [juliaOutros] = await h.storageAdapter.createCategories(
      "user-julia",
      [{ name: "Outros", icon: "tag", flavor: "cupuacu", isDefault: false, sortOrder: 99 }],
      new Date("2026-12-01T00:00:00.000Z"),
    );
    await h.storageAdapter.createEntry(
      "user-julia",
      {
        kind: "expense",
        amountCents: 999,
        occurredOn: "2026-12-14",
        competencia: "2026-12",
        description: "PIX ENVIADO DA JULIA",
        categoryId: juliaOutros!.id,
        cardId: null,
        externalSource: "pluggy",
        externalId: "tx-julia-1",
      },
      new Date("2026-12-14T00:00:00.000Z"),
    );

    const before = await h.getToday("token-ryan");
    const toIgnore = before.toReview.find((e) => e.description === "PIX ENVIADO PESSOA 6");
    expect(toIgnore).toBeDefined();
    const ignored = await h.request("token-ryan", `/entries/${toIgnore!.id}`, {
      method: "PATCH",
      body: { isIgnored: true },
    });
    expect(ignored.status).toBe(200);

    const today = await h.getToday("token-ryan");

    expect(today.sobra.scope).toBe("casal");
    expect(today.toReviewTotal).toBe(6);
    expect(today.toReview.map((e) => e.description)).toEqual([
      "PIX ENVIADO PESSOA 5",
      "PIX ENVIADO PESSOA 4",
      "PIX ENVIADO PESSOA 3",
      "PIX ENVIADO PESSOA 2",
      "PIX ENVIADO PESSOA 1",
    ]);
  });
});
