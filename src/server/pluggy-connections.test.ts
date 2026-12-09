import { describe, expect, it } from "vitest";
import { CARD_COLOR_IDS } from "../shared/index.ts";
import {
  InMemoryAuthAdapter,
  InMemoryStorageAdapter,
} from "./adapters/in-memory.ts";
import {
  HttpPluggyAdapter,
  InMemoryPluggyAdapter,
  PluggyAdapterError,
} from "./adapters/pluggy.ts";
import { createApp } from "./app.ts";
import { decryptSecret } from "./services/crypto.ts";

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

function createTestHarness(options?: { encryptionKey?: string | undefined }) {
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

  pluggyAdapter.registerCredentials("client-id-123456", "super-secret-xyz");
  pluggyAdapter.seedItem({
    id: "item-nubank-01",
    connector: { id: 201, name: "Nubank" },
    status: "UPDATED",
  });
  pluggyAdapter.seedAccounts("item-nubank-01", [
    {
      id: "acc-bank-01",
      itemId: "item-nubank-01",
      type: "BANK",
      subtype: "CHECKING_ACCOUNT",
      name: "NuConta",
      number: "1234-5",
      balance: 2540.75,
      currencyCode: "BRL",
    },
    {
      id: "acc-credit-01",
      itemId: "item-nubank-01",
      type: "CREDIT",
      subtype: "CREDIT_CARD",
      name: "Nubank Ultravioleta",
      number: "**** 9876",
      balance: -840.2,
      currencyCode: "BRL",
    },
  ]);

  const app = createApp({
    authAdapter,
    storageAdapter,
    pluggyAdapter,
    pluggyEncryptionKey:
      options && "encryptionKey" in options
        ? options.encryptionKey
        : TEST_ENCRYPTION_KEY,
    now: () => FIXED_NOW,
  });

  return { app, storageAdapter, pluggyAdapter };
}

describe("Seam 1 · Conexões Open Finance Meu Pluggy (/api/pluggy/connections e /api/pluggy/accounts/:id)", () => {
  it("exige autenticação (401) e retorna 503 PLUGGY_NOT_CONFIGURED quando falta chave de criptografia", async () => {
    const { app: unauthApp } = createTestHarness();
    const unauthRes = await unauthApp.request("/api/pluggy/connections");
    expect(unauthRes.status).toBe(401);

    const { app: noKeyApp } = createTestHarness({ encryptionKey: undefined });
    const noKeyRes = await noKeyApp.request("/api/pluggy/connections", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        label: "Nubank Ryan",
        pluggyClientId: "client-id-123456",
        pluggyClientSecret: "super-secret-xyz",
        pluggyItemId: "item-nubank-01",
      }),
    });

    expect(noKeyRes.status).toBe(503);
    expect(await noKeyRes.json()).toMatchObject({
      error: { code: "PLUGGY_NOT_CONFIGURED" },
    });
  });

  it("valida na Pluggy, cifra clientSecret com AES-256-GCM, descobre contas BANK+CREDIT, auto-cria Cartão sem Limão e nunca expõe o segredo", async () => {
    const { app, storageAdapter } = createTestHarness();

    const createRes = await app.request("/api/pluggy/connections", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        label: "Nubank Principal",
        pluggyClientId: "client-id-123456",
        pluggyClientSecret: "super-secret-xyz",
        pluggyItemId: "item-nubank-01",
      }),
    });

    expect(createRes.status).toBe(201);
    const rawText = await createRes.text();
    expect(rawText).not.toContain("super-secret-xyz");
    expect(rawText).not.toContain("encryptedClientSecret");
    expect(rawText).not.toContain("secretIv");

    const createdBody = JSON.parse(rawText) as {
      connection: {
        id: string;
        userId: string;
        pluggyItemId: string;
        label: string;
        institutionName: string;
        clientIdPreview: string;
        hasClientSecret: boolean;
        status: string;
        accounts: Array<{
          id: string;
          pluggyAccountId: string;
          type: string;
          name: string;
          balanceCents: number;
          cardId: string | null;
          syncEnabled: boolean;
        }>;
      };
    };

    expect(createdBody.connection).toMatchObject({
      userId: "user-ryan",
      pluggyItemId: "item-nubank-01",
      label: "Nubank Principal",
      institutionName: "Nubank",
      clientIdPreview: "clie…3456",
      hasClientSecret: true,
      status: "active",
    });
    expect(createdBody.connection.accounts).toHaveLength(2);

    const bankAccount = createdBody.connection.accounts.find(
      (acc) => acc.type === "BANK",
    )!;
    const creditAccount = createdBody.connection.accounts.find(
      (acc) => acc.type === "CREDIT",
    )!;

    expect(bankAccount).toMatchObject({
      pluggyAccountId: "acc-bank-01",
      name: "NuConta",
      balanceCents: 254075,
      cardId: null,
      syncEnabled: true,
    });
    expect(creditAccount).toMatchObject({
      pluggyAccountId: "acc-credit-01",
      name: "Nubank Ultravioleta",
      balanceCents: -84020,
      syncEnabled: true,
    });
    expect(creditAccount.cardId).toBeTruthy();

    // Cartão auto-criado deve existir no storage com cor curada (nunca Limão)
    const cards = await storageAdapter.listCards("user-ryan");
    const autoCard = cards.find((c) => c.id === creditAccount.cardId);
    expect(autoCard).toBeDefined();
    expect(autoCard?.name).toBe("Nubank Ultravioleta");
    expect(CARD_COLOR_IDS).toContain(autoCard?.color);
    expect(autoCard?.color as string).not.toBe("limao");

    // Segredo no storage deve estar cifrado (diferente do plaintext) e decifrável de volta
    const storedConn = storageAdapter.pluggyConnections.get(
      createdBody.connection.id,
    );
    expect(storedConn).toBeDefined();
    expect(storedConn!.encryptedClientSecret).not.toBe("super-secret-xyz");
    const decrypted = await decryptSecret(
      storedConn!.encryptedClientSecret,
      storedConn!.secretIv,
      TEST_ENCRYPTION_KEY,
    );
    expect(decrypted).toBe("super-secret-xyz");
  });

  it("rejeita itemId duplicado (409), credenciais inválidas (400 PLUGGY_AUTH_FAILED) e item inexistente (404 PLUGGY_ITEM_NOT_FOUND)", async () => {
    const { app } = createTestHarness();

    // Credenciais inválidas na Pluggy -> 400 PLUGGY_AUTH_FAILED
    const badAuthRes = await app.request("/api/pluggy/connections", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        label: "Nubank",
        pluggyClientId: "client-id-123456",
        pluggyClientSecret: "wrong-secret",
        pluggyItemId: "item-nubank-01",
      }),
    });
    expect(badAuthRes.status).toBe(400);
    expect(await badAuthRes.json()).toMatchObject({
      error: { code: "PLUGGY_AUTH_FAILED" },
    });

    // Item inexistente -> 404 PLUGGY_ITEM_NOT_FOUND
    const notFoundRes = await app.request("/api/pluggy/connections", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        label: "Outro Banco",
        pluggyClientId: "client-id-123456",
        pluggyClientSecret: "super-secret-xyz",
        pluggyItemId: "item-inexistente",
      }),
    });
    expect(notFoundRes.status).toBe(404);
    expect(await notFoundRes.json()).toMatchObject({
      error: { code: "PLUGGY_ITEM_NOT_FOUND" },
    });

    // Cria conexão válida
    const firstRes = await app.request("/api/pluggy/connections", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        label: "Nubank Ryan",
        pluggyClientId: "client-id-123456",
        pluggyClientSecret: "super-secret-xyz",
        pluggyItemId: "item-nubank-01",
      }),
    });
    expect(firstRes.status).toBe(201);

    // Duplicada para o mesmo usuário -> 409 CONNECTION_DUPLICATE
    const dupRes = await app.request("/api/pluggy/connections", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        label: "Nubank Duplicado",
        pluggyClientId: "client-id-123456",
        pluggyClientSecret: "super-secret-xyz",
        pluggyItemId: "item-nubank-01",
      }),
    });
    expect(dupRes.status).toBe(409);
    expect(await dupRes.json()).toMatchObject({
      error: { code: "CONNECTION_DUPLICATE" },
    });
  });

  it("isola conexões entre membros do mesmo casal em GET /api/pluggy/connections", async () => {
    const { app } = createTestHarness();

    // Ryan e Julia entram no mesmo household
    const hhRes = await app.request("/api/household", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Nosso dindin" }),
    });
    const hhBody = (await hhRes.json()) as {
      household: { inviteCode: string };
    };
    await app.request("/api/household/join", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-julia",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ inviteCode: hhBody.household.inviteCode }),
    });

    // Ryan cria conexão
    await app.request("/api/pluggy/connections", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        label: "Nubank Ryan",
        pluggyClientId: "client-id-123456",
        pluggyClientSecret: "super-secret-xyz",
        pluggyItemId: "item-nubank-01",
      }),
    });

    const ryanListRes = await app.request("/api/pluggy/connections", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(ryanListRes.status).toBe(200);
    const ryanListText = await ryanListRes.text();
    expect(ryanListText).not.toContain("super-secret-xyz");
    expect(ryanListText).not.toContain("encryptedClientSecret");
    const ryanList = JSON.parse(ryanListText) as {
      connections: Array<{ id: string }>;
    };
    expect(ryanList.connections).toHaveLength(1);

    // Julia NÃO vê as conexões nem credenciais de Ryan
    const juliaListRes = await app.request("/api/pluggy/connections", {
      headers: { Authorization: "Bearer token-julia" },
    });
    expect(juliaListRes.status).toBe(200);
    const juliaList = (await juliaListRes.json()) as {
      connections: Array<{ id: string }>;
    };
    expect(juliaList.connections).toHaveLength(0);
  });

  it("rotaciona credencial com novo IV em PATCH /api/pluggy/connections/:id, atualiza conta em PATCH /api/pluggy/accounts/:id e exclui em DELETE preservando lançamentos", async () => {
    const { app, storageAdapter, pluggyAdapter } = createTestHarness();

    const createRes = await app.request("/api/pluggy/connections", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        label: "Nubank Ryan",
        pluggyClientId: "client-id-123456",
        pluggyClientSecret: "super-secret-xyz",
        pluggyItemId: "item-nubank-01",
      }),
    });
    const created = (await createRes.json()) as {
      connection: {
        id: string;
        accounts: Array<{ id: string; type: string; cardId: string | null }>;
      };
    };
    const connId = created.connection.id;
    const creditAcc = created.connection.accounts.find(
      (a) => a.type === "CREDIT",
    )!;
    const beforeStored = storageAdapter.pluggyConnections.get(connId)!;

    // Registra novo secret na Pluggy e rotaciona na conexão
    pluggyAdapter.registerCredentials("client-id-123456", "rotated-secret-999");

    const patchConnRes = await app.request(`/api/pluggy/connections/${connId}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        label: "Nubank Atualizado",
        pluggyClientSecret: "rotated-secret-999",
      }),
    });
    expect(patchConnRes.status).toBe(200);
    const patchConnText = await patchConnRes.text();
    expect(patchConnText).not.toContain("rotated-secret-999");
    expect(JSON.parse(patchConnText)).toMatchObject({
      connection: {
        id: connId,
        label: "Nubank Atualizado",
        hasClientSecret: true,
      },
    });

    const afterStored = storageAdapter.pluggyConnections.get(connId)!;
    expect(afterStored.secretIv).not.toBe(beforeStored.secretIv);
    expect(afterStored.encryptedClientSecret).not.toBe(
      beforeStored.encryptedClientSecret,
    );
    expect(
      await decryptSecret(
        afterStored.encryptedClientSecret,
        afterStored.secretIv,
        TEST_ENCRYPTION_KEY,
      ),
    ).toBe("rotated-secret-999");

    // Cria um segundo cartão manual para vincular à conta CREDIT
    const manualCardRes = await app.request("/api/cards", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Cartão Casa", color: "ceu" }),
    });
    const manualCard = (await manualCardRes.json()) as {
      card: { id: string };
    };

    const patchAccRes = await app.request(
      `/api/pluggy/accounts/${creditAcc.id}`,
      {
        method: "PATCH",
        headers: {
          Authorization: "Bearer token-ryan",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          syncEnabled: false,
          cardId: manualCard.card.id,
        }),
      },
    );
    expect(patchAccRes.status).toBe(200);
    expect(await patchAccRes.json()).toMatchObject({
      account: {
        id: creditAcc.id,
        syncEnabled: false,
        cardId: manualCard.card.id,
      },
    });

    // Cria lançamento vinculado à conta Pluggy para garantir preservação ao excluir conexão
    const meRes = await app.request("/api/me", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    const me = (await meRes.json()) as {
      categories: Array<{ id: string }>;
    };
    const importedEntry = await storageAdapter.createEntry("user-ryan", {
      kind: "expense",
      amountCents: 3500,
      occurredOn: "2026-12-10",
      competencia: "2026-12",
      description: "Padaria Pluggy",
      categoryId: me.categories[0]!.id,
      cardId: manualCard.card.id,
      externalSource: "pluggy",
      externalId: "tx-padaria-01",
      pluggyAccountId: creditAcc.id,
    });

    // DELETE remove conexão e contas, mas preserva lançamento importado
    const deleteRes = await app.request(`/api/pluggy/connections/${connId}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(deleteRes.status).toBe(200);
    expect(await deleteRes.json()).toEqual({ deletedConnectionId: connId });

    const remainingListRes = await app.request("/api/pluggy/connections", {
      headers: { Authorization: "Bearer token-ryan" },
    });
    expect(await remainingListRes.json()).toEqual({ connections: [] });

    const preservedEntry = await storageAdapter.getEntryById(
      "user-ryan",
      importedEntry.id,
    );
    expect(preservedEntry).not.toBeNull();
    expect(preservedEntry?.description).toBe("Padaria Pluggy");
    expect(preservedEntry?.pluggyAccountId).toBeNull();
  });

  it("reutiliza cartão homônimo ao descobrir conta CREDIT, permite PATCH apenas de label e valida posse do cartão em PATCH /api/pluggy/accounts/:id", async () => {
    const { app, storageAdapter } = createTestHarness();

    // Cria previamente cartão com nome homônimo (case-insensitive)
    const preCardRes = await app.request("/api/cards", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "nubank ultravioleta", color: "goiaba" }),
    });
    const preCard = (await preCardRes.json()) as {
      card: { id: string; color: string };
    };

    const createRes = await app.request("/api/pluggy/connections", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-ryan",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        label: "Nubank Ryan",
        pluggyClientId: "client-id-123456",
        pluggyClientSecret: "super-secret-xyz",
        pluggyItemId: "item-nubank-01",
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      connection: {
        id: string;
        accounts: Array<{ id: string; type: string; cardId: string | null }>;
      };
    };
    const creditAcc = created.connection.accounts.find(
      (a) => a.type === "CREDIT",
    )!;
    expect(creditAcc.cardId).toBe(preCard.card.id);
    expect(await storageAdapter.listCards("user-ryan")).toHaveLength(1);

    // PATCH apenas de label preserva secretIv
    const beforeConn = storageAdapter.pluggyConnections.get(
      created.connection.id,
    )!;
    const labelPatchRes = await app.request(
      `/api/pluggy/connections/${created.connection.id}`,
      {
        method: "PATCH",
        headers: {
          Authorization: "Bearer token-ryan",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ label: "Nubank Novo Rótulo" }),
      },
    );
    expect(labelPatchRes.status).toBe(200);
    expect(
      storageAdapter.pluggyConnections.get(created.connection.id)?.secretIv,
    ).toBe(beforeConn.secretIv);

    // Outro usuário não consegue editar conexão nem conta alheia
    const forbiddenConnRes = await app.request(
      `/api/pluggy/connections/${created.connection.id}`,
      {
        method: "PATCH",
        headers: {
          Authorization: "Bearer token-julia",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ label: "Invasão" }),
      },
    );
    expect(forbiddenConnRes.status).toBe(404);

    const forbiddenAccRes = await app.request(
      `/api/pluggy/accounts/${creditAcc.id}`,
      {
        method: "PATCH",
        headers: {
          Authorization: "Bearer token-julia",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ syncEnabled: false }),
      },
    );
    expect(forbiddenAccRes.status).toBe(404);

    // Cartão inexistente ou de outro usuário -> 400 INVALID_CARD
    const juliaCardRes = await app.request("/api/cards", {
      method: "POST",
      headers: {
        Authorization: "Bearer token-julia",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Cartão Julia", color: "acai" }),
    });
    const juliaCard = (await juliaCardRes.json()) as { card: { id: string } };

    const invalidCardRes = await app.request(
      `/api/pluggy/accounts/${creditAcc.id}`,
      {
        method: "PATCH",
        headers: {
          Authorization: "Bearer token-ryan",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ cardId: juliaCard.card.id }),
      },
    );
    expect(invalidCardRes.status).toBe(400);
    expect(await invalidCardRes.json()).toMatchObject({
      error: { code: "INVALID_CARD" },
    });

    // Desvincular cartão com cardId: null funciona
    const unlinkRes = await app.request(
      `/api/pluggy/accounts/${creditAcc.id}`,
      {
        method: "PATCH",
        headers: {
          Authorization: "Bearer token-ryan",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ cardId: null }),
      },
    );
    expect(unlinkRes.status).toBe(200);
    expect(await unlinkRes.json()).toMatchObject({
      account: { id: creditAcc.id, cardId: null },
    });
  });

  describe("HttpPluggyAdapter.refreshItem", () => {
    const creds = { clientId: "c", clientSecret: "s" };

    function makeAdapter(
      handleItem: (method: string, itemId: string) => Response,
    ) {
      const clock = { nowMs: 0 };
      const calls: string[] = [];
      const adapter = new HttpPluggyAdapter({
        baseUrl: "https://api.pluggy.test",
        now: () => clock.nowMs,
        sleep: async (ms) => {
          clock.nowMs += ms;
        },
        fetchImpl: async (input, init) => {
          const url = String(input);
          const method = init?.method ?? "GET";
          calls.push(`${method} ${url}`);
          if (url.endsWith("/auth")) {
            return new Response(JSON.stringify({ apiKey: "k" }), { status: 200 });
          }
          const itemId = url.split("/items/")[1] ?? "";
          return handleItem(method, itemId);
        },
      });
      return { adapter, clock, calls };
    }

    const itemJson = (status: string) =>
      new Response(JSON.stringify({ id: "item-1", status }), { status: 200 });

    it("envia PATCH /items/{id} e consulta até o status sair de UPDATING", async () => {
      let polls = 0;
      const { adapter, calls } = makeAdapter((method) => {
        if (method === "PATCH") return itemJson("UPDATING");
        polls += 1;
        return itemJson(polls >= 3 ? "UPDATED" : "UPDATING");
      });

      const item = await adapter.refreshItem(creds, "item-1", {
        timeoutMs: 20_000,
      });

      expect(item.status).toBe("UPDATED");
      expect(calls).toContain("PATCH https://api.pluggy.test/items/item-1");
      expect(polls).toBe(3);
    });

    it("para de consultar no prazo final e devolve o item ainda em UPDATING", async () => {
      const { adapter, clock } = makeAdapter(() => itemJson("UPDATING"));

      const item = await adapter.refreshItem(creds, "item-1", {
        timeoutMs: 20_000,
      });

      expect(item.status).toBe("UPDATING");
      expect(clock.nowMs).toBeLessThanOrEqual(20_000);
    });

    it("identifica quando o Meu Pluggy não permite atualização manual do item", async () => {
      const { adapter } = makeAdapter(
        () =>
          new Response(
            JSON.stringify({
              code: 400,
              codeDescription: "MEU_PLUGGY_ITEM_UPDATE_NOT_ALLOWED",
              message: "Item update is not allowed for Meu Pluggy items",
            }),
            { status: 400 },
          ),
      );

      await expect(
        adapter.refreshItem(creds, "item-1", { timeoutMs: 20_000 }),
      ).rejects.toMatchObject({ code: "PLUGGY_ITEM_UPDATE_NOT_ALLOWED", status: 400 });
    });

    it("propaga erro HTTP do PATCH (ex.: 429) como PLUGGY_UPSTREAM_ERROR", async () => {
      const { adapter } = makeAdapter(
        () => new Response(JSON.stringify({ message: "Too many" }), { status: 429 }),
      );

      await expect(
        adapter.refreshItem(creds, "item-1", { timeoutMs: 20_000 }),
      ).rejects.toMatchObject({ code: "PLUGGY_UPSTREAM_ERROR", status: 429 });
    });
  });

  it("HttpPluggyAdapter faz cache de apiKey, pagina /v2/transactions por cursor e mapeia erros 401/404/410", async () => {
    let nowMs = 1_000_000;
    let authCalls = 0;
    const requestedUrls: string[] = [];

    const adapter = new HttpPluggyAdapter({
      baseUrl: "https://api.pluggy.test",
      now: () => nowMs,
      fetchImpl: async (input) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url === "https://api.pluggy.test/auth") {
          authCalls += 1;
          return new Response(JSON.stringify({ apiKey: `key-${authCalls}` }), {
            status: 200,
          });
        }
        if (url === "https://api.pluggy.test/items/item-ok") {
          return new Response(
            JSON.stringify({ id: "item-ok", connector: { id: 1, name: "Itaú" } }),
            { status: 200 },
          );
        }
        if (url === "https://api.pluggy.test/items/item-missing") {
          return new Response("Not found", { status: 404 });
        }
        if (url.includes("/transactions?") && !url.includes("/v2/transactions")) {
          return new Response(
            JSON.stringify({
              code: 410,
              codeDescription: "ENDPOINT_DEPRECATED",
              message: "Use /v2/transactions",
            }),
            { status: 410 },
          );
        }
        if (
          url.includes("/v2/transactions?") &&
          url.includes("accountId=acc-1") &&
          url.includes("dateFrom=2026-12-01") &&
          url.includes("dateTo=2026-12-31") &&
          !url.includes("after=")
        ) {
          return new Response(
            JSON.stringify({
              next: "?accountId=acc-1&dateFrom=2026-12-01&dateTo=2026-12-31&after=cursor-page-2",
              results: [
                {
                  id: "tx-1",
                  date: "2026-12-01T10:00:00.000Z",
                  description: "Tx 1",
                  amount: 10,
                  type: "DEBIT",
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (
          url.includes("/v2/transactions?") &&
          url.includes("after=cursor-page-2")
        ) {
          return new Response(
            JSON.stringify({
              next: null,
              results: [
                {
                  id: "tx-2",
                  accountId: "acc-1",
                  date: "2026-12-02T12:00:00.000Z",
                  description: "Tx 2",
                  amount: 20,
                  type: "DEBIT",
                },
              ],
            }),
            { status: 200 },
          );
        }
        return new Response("Unauthorized", { status: 401 });
      },
    });

    const creds = { clientId: "cid-1", clientSecret: "sec-1" };
    const item = await adapter.verifyAndFetchItem(creds, "item-ok");
    expect(item.connector?.name).toBe("Itaú");
    expect(authCalls).toBe(1);

    // Reutiliza apiKey em cache dentro da janela de 100 minutos e percorre cursor /v2/transactions
    const txs = await adapter.listTransactions(creds, "acc-1", {
      from: "2026-12-01",
      to: "2026-12-31",
    });
    expect(txs).toHaveLength(2);
    expect(txs.map((t) => t.id)).toEqual(["tx-1", "tx-2"]);
    expect(txs.every((t) => t.accountId === "acc-1")).toBe(true);
    expect(
      requestedUrls.some(
        (u) => u.includes("/transactions?") && !u.includes("/v2/transactions"),
      ),
    ).toBe(false);
    expect(authCalls).toBe(1);

    // Após 101 minutos, renova a apiKey
    nowMs += 101 * 60 * 1000;
    await adapter.verifyAndFetchItem(creds, "item-ok");
    expect(authCalls).toBe(2);

    // 404 vira PLUGGY_ITEM_NOT_FOUND
    await expect(
      adapter.verifyAndFetchItem(creds, "item-missing"),
    ).rejects.toMatchObject({
      code: "PLUGGY_ITEM_NOT_FOUND",
    } satisfies Partial<PluggyAdapterError>);
  });

  it("HttpPluggyAdapter pagina /bills (pageSize=100, totalPages) e não armazena clientSecret em texto plano no cache", async () => {
    let authCalls = 0;
    const requestedUrls: string[] = [];

    const adapter = new HttpPluggyAdapter({
      baseUrl: "https://api.pluggy.test",
      now: () => 1_000_000,
      fetchImpl: async (input) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url === "https://api.pluggy.test/auth") {
          authCalls += 1;
          return new Response(JSON.stringify({ apiKey: `key-${authCalls}` }), {
            status: 200,
          });
        }
        if (url.includes("/bills?") && url.includes("page=1")) {
          return new Response(
            JSON.stringify({
              page: 1,
              totalPages: 2,
              results: [
                {
                  id: "bill-1",
                  dueDate: "2026-11-10T00:00:00.000Z",
                  totalAmount: 100,
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.includes("/bills?") && url.includes("page=2")) {
          return new Response(
            JSON.stringify({
              page: 2,
              totalPages: 2,
              results: [
                {
                  id: "bill-2",
                  dueDate: "2026-12-10T00:00:00.000Z",
                  totalAmount: 250,
                },
              ],
            }),
            { status: 200 },
          );
        }
        return new Response("Not found", { status: 404 });
      },
    });

    const credsA = { clientId: "cid-shared", clientSecret: "secret-alpha-plaintext" };
    const credsB = { clientId: "cid-shared", clientSecret: "secret-beta-plaintext" };

    const bills = await adapter.listBills(credsA, "acc-cc-1");
    expect(bills.map((b) => b.id)).toEqual(["bill-1", "bill-2"]);
    expect(
      requestedUrls.some(
        (u) => u.includes("/bills?") && u.includes("page=1") && u.includes("pageSize=100"),
      ),
    ).toBe(true);
    expect(
      requestedUrls.some(
        (u) => u.includes("/bills?") && u.includes("page=2") && u.includes("pageSize=100"),
      ),
    ).toBe(true);
    expect(authCalls).toBe(1);

    // Segredo diferente para o mesmo clientId reautentica; cache não contém plaintext
    await adapter.listBills(credsB, "acc-cc-1");
    expect(authCalls).toBe(2);

    const internalCache = (
      adapter as unknown as { apiKeyCache: Map<string, unknown> }
    ).apiKeyCache;
    const serializedCache = JSON.stringify(Array.from(internalCache.entries()));
    expect(serializedCache).not.toContain("secret-alpha-plaintext");
    expect(serializedCache).not.toContain("secret-beta-plaintext");
    for (const key of internalCache.keys()) {
      expect(key).toMatch(/^[a-f0-9]{64}$/);
    }
  });

  it("HttpPluggyAdapter invoca fetch com contexto globalThis (evita Illegal invocation no Cloudflare Workers)", async () => {
    const strictWorkersFetch: typeof fetch = async function (
      this: unknown,
      input,
    ) {
      if (this !== undefined && this !== globalThis) {
        throw new TypeError(
          "Illegal invocation: function called with incorrect `this` reference.",
        );
      }
      const url = String(input);
      if (url.endsWith("/auth")) {
        return new Response(JSON.stringify({ apiKey: "workers-api-key" }), {
          status: 200,
        });
      }
      if (url.endsWith("/items/item-workers")) {
        return new Response(
          JSON.stringify({
            id: "item-workers",
            status: "UPDATED",
            connector: { name: "Nubank" },
          }),
          { status: 200 },
        );
      }
      return new Response("Not found", { status: 404 });
    };

    // 1. Passando fetchImpl sensível a `this` (igual ao fetch nativo do workerd)
    const adapterWithCustom = new HttpPluggyAdapter({
      baseUrl: "https://api.pluggy.test",
      fetchImpl: strictWorkersFetch,
    });
    const itemCustom = await adapterWithCustom.verifyAndFetchItem(
      { clientId: "cid-w", clientSecret: "sec-w" },
      "item-workers",
    );
    expect(itemCustom.connector?.name).toBe("Nubank");

    // 2. Usando default globalThis.fetch sem passar fetchImpl explícito
    const originalFetch = globalThis.fetch;
    globalThis.fetch = strictWorkersFetch;
    try {
      const adapterDefault = new HttpPluggyAdapter({
        baseUrl: "https://api.pluggy.test",
      });
      const itemDefault = await adapterDefault.verifyAndFetchItem(
        { clientId: "cid-w", clientSecret: "sec-w" },
        "item-workers",
      );
      expect(itemDefault.connector?.name).toBe("Nubank");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
