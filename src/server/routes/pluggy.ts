import { Hono, type Context } from "hono";
import {
  createPluggyConnectionRequestSchema,
  pluggySyncRequestSchema,
  updatePluggyAccountRequestSchema,
  updatePluggyConnectionRequestSchema,
  type DeletePluggyConnectionResponse,
  type DeletePluggyRuleResponse,
  type PluggyAccount,
  type PluggyAccountResponse,
  type PluggyConnectionRecord,
  type PluggyConnectionResponse,
  type PluggyConnectionsListResponse,
  type PluggyRulesListResponse,
  type PluggySyncConnectionResult,
  type PluggySyncResponse,
  type PublicPluggyConnection,
} from "../../shared/index.ts";
import { PluggyAdapterError } from "../adapters/pluggy.ts";
import type { AppBindings } from "../app.ts";
import { requireAuth } from "../middleware/auth.ts";
import {
  decryptSecret,
  encryptSecret,
  maskIdentifierPreview,
  verifyPluggyWebhookSignature,
} from "../services/crypto.ts";
import { ensureUserOnboarding } from "../services/onboarding.ts";
import {
  syncDiscoveredAccounts,
  refreshPluggyItems,
  syncPluggyConnection,
} from "../services/pluggy-sync.ts";
import { errorResponse, parseJsonBody } from "./http-helpers.ts";

function toPublicPluggyConnection(
  record: PluggyConnectionRecord,
  accounts: readonly PluggyAccount[],
): PublicPluggyConnection {
  return {
    id: record.id,
    userId: record.userId,
    pluggyItemId: record.pluggyItemId,
    label: record.label,
    institutionName: record.institutionName,
    clientIdPreview: maskIdentifierPreview(record.pluggyClientId),
    hasClientSecret: true,
    status: record.status,
    lastSyncedAt: record.lastSyncedAt,
    lastError: record.lastError,
    bankUpdatedAt: record.bankUpdatedAt,
    accounts: [...accounts],
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function handlePluggyAdapterError(
  c: Context<AppBindings>,
  error: PluggyAdapterError,
) {
  if (error.code === "PLUGGY_AUTH_FAILED") {
    return c.json(errorResponse(error.code, error.message), 400);
  }
  if (error.code === "PLUGGY_ITEM_NOT_FOUND") {
    return c.json(errorResponse(error.code, error.message), 404);
  }
  return c.json(errorResponse(error.code, error.message), 502);
}

export function createPluggyRoutes(): Hono<AppBindings> {
  const router = new Hono<AppBindings>();

  router.get("/pluggy/connections", requireAuth, async (c) => {
    const user = c.get("user");
    const storage = c.get("getStorage")(c.get("accessToken"));
    const now = c.get("now")();

    await ensureUserOnboarding(storage, user, { now });

    const [connections, accounts] = await Promise.all([
      storage.listPluggyConnections(user.id),
      storage.listPluggyAccountsForUsers([user.id]),
    ]);

    const accountsByConnection = new Map<string, PluggyAccount[]>();
    for (const account of accounts) {
      const list = accountsByConnection.get(account.connectionId) ?? [];
      list.push(account);
      accountsByConnection.set(account.connectionId, list);
    }

    const body: PluggyConnectionsListResponse = {
      connections: connections.map((conn) =>
        toPublicPluggyConnection(conn, accountsByConnection.get(conn.id) ?? []),
      ),
    };
    return c.json(body, 200);
  });

  router.post("/pluggy/connections", requireAuth, async (c) => {
    const parsed = await parseJsonBody(
      c.req.raw,
      createPluggyConnectionRequestSchema,
      { fallbackMessage: "Dados da conexão Pluggy inválidos." },
    );
    if (!parsed.ok) {
      return c.json(errorResponse("VALIDATION_ERROR", parsed.message), 400);
    }

    const encryptionKey = c.get("pluggyEncryptionKey");
    if (!encryptionKey?.trim()) {
      return c.json(
        errorResponse(
          "PLUGGY_NOT_CONFIGURED",
          "Integração Open Finance não configurada no servidor.",
        ),
        503,
      );
    }

    const user = c.get("user");
    const storage = c.get("getStorage")(c.get("accessToken"));
    const pluggyAdapter = c.get("pluggyAdapter");
    const now = c.get("now")();

    await ensureUserOnboarding(storage, user, { now });

    const existingConnections = await storage.listPluggyConnections(user.id);
    if (
      existingConnections.some(
        (conn) => conn.pluggyItemId === parsed.data.pluggyItemId,
      )
    ) {
      return c.json(
        errorResponse(
          "CONNECTION_DUPLICATE",
          "Esta conexão do Meu Pluggy já está cadastrada.",
        ),
        409,
      );
    }

    const credentials = {
      clientId: parsed.data.pluggyClientId,
      clientSecret: parsed.data.pluggyClientSecret,
    };

    let remoteItem;
    let remoteAccounts;
    try {
      remoteItem = await pluggyAdapter.verifyAndFetchItem(
        credentials,
        parsed.data.pluggyItemId,
      );
      remoteAccounts = await pluggyAdapter.listAccounts(
        credentials,
        parsed.data.pluggyItemId,
      );
    } catch (error) {
      if (error instanceof PluggyAdapterError) {
        return handlePluggyAdapterError(c, error);
      }
      throw error;
    }

    let encrypted;
    try {
      encrypted = await encryptSecret(
        parsed.data.pluggyClientSecret,
        encryptionKey,
      );
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "INVALID_ENCRYPTION_KEY"
      ) {
        return c.json(
          errorResponse(
            "PLUGGY_NOT_CONFIGURED",
            "Chave de criptografia Open Finance inválida no servidor.",
          ),
          503,
        );
      }
      throw error;
    }

    let createdRecord: PluggyConnectionRecord;
    try {
      createdRecord = await storage.createPluggyConnection(
        user.id,
        {
          pluggyItemId: parsed.data.pluggyItemId,
          label: parsed.data.label,
          institutionName: (remoteItem.connector?.name ?? "")
            .trim()
            .slice(0, 80),
          pluggyClientId: parsed.data.pluggyClientId,
          encryptedClientSecret: encrypted.ciphertext,
          secretIv: encrypted.iv,
          status: "active",
          lastSyncedAt: null,
          lastError: null,
        },
        now,
      );
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "CONNECTION_DUPLICATE"
      ) {
        return c.json(
          errorResponse(
            "CONNECTION_DUPLICATE",
            "Esta conexão do Meu Pluggy já está cadastrada.",
          ),
          409,
        );
      }
      throw error;
    }

    const accounts = await syncDiscoveredAccounts(
      storage,
      user.id,
      createdRecord.id,
      remoteAccounts,
      now,
    );

    const body: PluggyConnectionResponse = {
      connection: toPublicPluggyConnection(createdRecord, accounts),
    };
    return c.json(body, 201);
  });

  router.patch("/pluggy/connections/:id", requireAuth, async (c) => {
    const connectionId = c.req.param("id");
    const parsed = await parseJsonBody(
      c.req.raw,
      updatePluggyConnectionRequestSchema,
      { fallbackMessage: "Dados da conexão Pluggy inválidos." },
    );
    if (!parsed.ok) {
      return c.json(errorResponse("VALIDATION_ERROR", parsed.message), 400);
    }

    const user = c.get("user");
    const storage = c.get("getStorage")(c.get("accessToken"));
    const now = c.get("now")();

    await ensureUserOnboarding(storage, user, { now });

    const existing = await storage.getPluggyConnectionById(
      user.id,
      connectionId,
    );
    if (!existing) {
      return c.json(
        errorResponse("CONNECTION_NOT_FOUND", "Conexão Pluggy não encontrada."),
        404,
      );
    }

    const isRotatingCredentials =
      parsed.data.pluggyClientId !== undefined ||
      parsed.data.pluggyClientSecret !== undefined;

    if (!isRotatingCredentials) {
      const updated = await storage.updatePluggyConnection(
        user.id,
        connectionId,
        { label: parsed.data.label },
        now,
      );
      if (!updated) {
        return c.json(
          errorResponse(
            "CONNECTION_NOT_FOUND",
            "Conexão Pluggy não encontrada.",
          ),
          404,
        );
      }
      const accounts = await storage.listPluggyAccountsByConnection(
        user.id,
        connectionId,
      );
      const body: PluggyConnectionResponse = {
        connection: toPublicPluggyConnection(updated, accounts),
      };
      return c.json(body, 200);
    }

    const encryptionKey = c.get("pluggyEncryptionKey");
    if (!encryptionKey?.trim()) {
      return c.json(
        errorResponse(
          "PLUGGY_NOT_CONFIGURED",
          "Integração Open Finance não configurada no servidor.",
        ),
        503,
      );
    }

    let nextSecret: string;
    try {
      nextSecret =
        parsed.data.pluggyClientSecret ??
        (await decryptSecret(
          existing.encryptedClientSecret,
          existing.secretIv,
          encryptionKey,
        ));
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "INVALID_ENCRYPTION_KEY"
      ) {
        return c.json(
          errorResponse(
            "PLUGGY_NOT_CONFIGURED",
            "Chave de criptografia Open Finance inválida no servidor.",
          ),
          503,
        );
      }
      throw error;
    }

    const nextClientId =
      parsed.data.pluggyClientId ?? existing.pluggyClientId;
    const pluggyAdapter = c.get("pluggyAdapter");

    let remoteItem;
    let remoteAccounts;
    try {
      remoteItem = await pluggyAdapter.verifyAndFetchItem(
        { clientId: nextClientId, clientSecret: nextSecret },
        existing.pluggyItemId,
      );
      remoteAccounts = await pluggyAdapter.listAccounts(
        { clientId: nextClientId, clientSecret: nextSecret },
        existing.pluggyItemId,
      );
    } catch (error) {
      if (error instanceof PluggyAdapterError) {
        return handlePluggyAdapterError(c, error);
      }
      throw error;
    }

    const reencrypted = await encryptSecret(nextSecret, encryptionKey);
    const updated = await storage.updatePluggyConnection(
      user.id,
      connectionId,
      {
        ...(parsed.data.label !== undefined
          ? { label: parsed.data.label }
          : {}),
        pluggyClientId: nextClientId,
        encryptedClientSecret: reencrypted.ciphertext,
        secretIv: reencrypted.iv,
        institutionName:
          (remoteItem.connector?.name ?? "").trim().slice(0, 80) ||
          existing.institutionName,
        status: "active",
        lastError: null,
      },
      now,
    );
    if (!updated) {
      return c.json(
        errorResponse("CONNECTION_NOT_FOUND", "Conexão Pluggy não encontrada."),
        404,
      );
    }

    const accounts = await syncDiscoveredAccounts(
      storage,
      user.id,
      connectionId,
      remoteAccounts,
      now,
    );

    const body: PluggyConnectionResponse = {
      connection: toPublicPluggyConnection(updated, accounts),
    };
    return c.json(body, 200);
  });

  router.delete("/pluggy/connections/:id", requireAuth, async (c) => {
    const connectionId = c.req.param("id");
    const user = c.get("user");
    const storage = c.get("getStorage")(c.get("accessToken"));
    const now = c.get("now")();

    await ensureUserOnboarding(storage, user, { now });

    const deleted = await storage.deletePluggyConnection(user.id, connectionId);
    if (!deleted) {
      return c.json(
        errorResponse("CONNECTION_NOT_FOUND", "Conexão Pluggy não encontrada."),
        404,
      );
    }

    const body: DeletePluggyConnectionResponse = {
      deletedConnectionId: connectionId,
    };
    return c.json(body, 200);
  });

  router.patch("/pluggy/accounts/:id", requireAuth, async (c) => {
    const accountId = c.req.param("id");
    const parsed = await parseJsonBody(
      c.req.raw,
      updatePluggyAccountRequestSchema,
      { fallbackMessage: "Dados da conta conectada inválidos." },
    );
    if (!parsed.ok) {
      return c.json(errorResponse("VALIDATION_ERROR", parsed.message), 400);
    }

    const user = c.get("user");
    const storage = c.get("getStorage")(c.get("accessToken"));
    const now = c.get("now")();

    await ensureUserOnboarding(storage, user, { now });

    const userAccounts = await storage.listPluggyAccountsForUsers([user.id]);
    const existingAccount = userAccounts.find((acc) => acc.id === accountId);
    if (!existingAccount) {
      return c.json(
        errorResponse("ACCOUNT_NOT_FOUND", "Conta conectada não encontrada."),
        404,
      );
    }

    if (parsed.data.cardId !== undefined && parsed.data.cardId !== null) {
      const cards = await storage.listCards(user.id);
      const cardExists = cards.some((card) => card.id === parsed.data.cardId);
      if (!cardExists) {
        return c.json(
          errorResponse("INVALID_CARD", "Cartão não encontrado."),
          400,
        );
      }
    }

    const updated = await storage.updatePluggyAccount(
      user.id,
      accountId,
      parsed.data,
      now,
    );
    if (!updated) {
      return c.json(
        errorResponse("ACCOUNT_NOT_FOUND", "Conta conectada não encontrada."),
        404,
      );
    }

    const body: PluggyAccountResponse = { account: updated };
    return c.json(body, 200);
  });

  router.post("/pluggy/sync", requireAuth, async (c) => {
    const parsed = await parseJsonBody(c.req.raw, pluggySyncRequestSchema, {
      allowEmpty: true,
      fallbackMessage: "Parâmetros de sincronização inválidos.",
    });
    if (!parsed.ok) {
      return c.json(errorResponse("VALIDATION_ERROR", parsed.message), 400);
    }

    const encryptionKey = c.get("pluggyEncryptionKey");
    if (!encryptionKey?.trim()) {
      return c.json(
        errorResponse(
          "PLUGGY_NOT_CONFIGURED",
          "Integração Open Finance não configurada no servidor.",
        ),
        503,
      );
    }

    const user = c.get("user");
    const storage = c.get("getStorage")(c.get("accessToken"));
    const pluggyAdapter = c.get("pluggyAdapter");
    const now = c.get("now")();

    const onboarding = await ensureUserOnboarding(storage, user, { now });

    const connections = await storage.listPluggyConnections(user.id);
    let targets = connections;

    if (parsed.data.connectionId) {
      const target = connections.find(
        (conn) => conn.id === parsed.data.connectionId,
      );
      if (!target) {
        return c.json(
          errorResponse("CONNECTION_NOT_FOUND", "Conexão Pluggy não encontrada."),
          404,
        );
      }
      targets = [target];
    }

    const itemStatusByConnection = await refreshPluggyItems({
      pluggyAdapter,
      encryptionKey,
      connections: targets,
    });

    const results: PluggySyncConnectionResult[] = [];
    for (const conn of targets) {
      const result = await syncPluggyConnection({
        storage,
        pluggyAdapter,
        encryptionKey,
        userId: user.id,
        connectionId: conn.id,
        preloadedConnection: conn,
        preloadedCategories: onboarding.categories,
        from: parsed.data.from,
        to: parsed.data.to,
        now,
      });
      const itemStatus = itemStatusByConnection.get(conn.id);
      results.push(itemStatus ? { ...result, itemStatus } : result);
    }

    const body: PluggySyncResponse = {
      syncedConnections: results.filter((r) => r.status === "ok").length,
      createdCount: results.reduce((sum, r) => sum + r.createdCount, 0),
      updatedCount: results.reduce((sum, r) => sum + r.updatedCount, 0),
      ignoredCount: results.reduce((sum, r) => sum + r.ignoredCount, 0),
      results,
    };

    return c.json(body, 200);
  });

  router.get("/pluggy/rules", requireAuth, async (c) => {
    const user = c.get("user");
    const storage = c.get("getStorage")(c.get("accessToken"));
    const now = c.get("now")();

    await ensureUserOnboarding(storage, user, { now });

    const household = await storage.getHouseholdForUser(user.id);
    const coupleUserIds = household
      ? household.members.map((member) => member.userId)
      : [user.id];

    const [rules, categories] = await Promise.all([
      storage.listPluggyCategoryRulesForUsers(coupleUserIds),
      storage.listCategoriesForUsers(coupleUserIds),
    ]);
    const categoryNameById = new Map(
      categories.map((cat) => [cat.id, cat.name]),
    );
    const body: PluggyRulesListResponse = {
      rules: rules.map((rule) => ({
        ...rule,
        categoryName: rule.categoryId
          ? categoryNameById.get(rule.categoryId)
          : undefined,
      })),
    };
    return c.json(body, 200);
  });

  router.delete("/pluggy/rules/:id", requireAuth, async (c) => {
    const ruleId = c.req.param("id");
    const user = c.get("user");
    const storage = c.get("getStorage")(c.get("accessToken"));
    const now = c.get("now")();

    await ensureUserOnboarding(storage, user, { now });

    const household = await storage.getHouseholdForUser(user.id);
    const coupleUserIds = household
      ? household.members.map((member) => member.userId)
      : [user.id];

    const rules = await storage.listPluggyCategoryRulesForUsers(coupleUserIds);
    const target = rules.find((rule) => rule.id === ruleId);
    if (!target) {
      return c.json(
        errorResponse("RULE_NOT_FOUND", "Regra de categorização não encontrada."),
        404,
      );
    }

    const deleted = await storage.deletePluggyCategoryRule(
      target.userId,
      ruleId,
    );
    if (!deleted) {
      return c.json(
        errorResponse("RULE_NOT_FOUND", "Regra de categorização não encontrada."),
        404,
      );
    }

    const body: DeletePluggyRuleResponse = { deletedRuleId: ruleId };
    return c.json(body, 200);
  });

  router.post("/webhooks/pluggy", async (c) => {
    const webhookSecret = c.get("pluggyWebhookSecret");
    if (!webhookSecret?.trim()) {
      return c.json(
        errorResponse(
          "WEBHOOK_NOT_CONFIGURED",
          "Segredo de webhook Pluggy não configurado no servidor.",
        ),
        503,
      );
    }

    const now = c.get("now")();
    const rawBody = await c.req.text();
    const signatureHeader = c.req.header("X-Pluggy-Signature");
    const valid = await verifyPluggyWebhookSignature(
      signatureHeader,
      rawBody,
      webhookSecret,
      now.getTime(),
    );
    if (!valid) {
      return c.json(
        errorResponse(
          "INVALID_WEBHOOK_SIGNATURE",
          "Assinatura do webhook Pluggy ausente, inválida ou expirada.",
        ),
        401,
      );
    }

    let payload: { event?: unknown; itemId?: unknown };
    try {
      payload = JSON.parse(rawBody) as { event?: unknown; itemId?: unknown };
    } catch {
      return c.json(errorResponse("VALIDATION_ERROR", "Corpo JSON inválido."), 400);
    }

    const event = typeof payload.event === "string" ? payload.event : "";
    const itemId = typeof payload.itemId === "string" ? payload.itemId : "";
    const syncEvents = new Set([
      "item/updated",
      "item/created",
      "transactions/created",
      "transactions/updated",
    ]);

    let synced = false;
    const encryptionKey = c.get("pluggyEncryptionKey");
    if (syncEvents.has(event) && itemId && encryptionKey?.trim()) {
      const adminStorage = c.get("getAdminStorage")();
      if (!adminStorage) {
        return c.json(
          errorResponse(
            "ADMIN_STORAGE_NOT_CONFIGURED",
            "SUPABASE_SERVICE_ROLE_KEY não configurada para execução de webhook.",
          ),
          503,
        );
      }
      const connections =
        await adminStorage.findPluggyConnectionsByItemId(itemId);
      for (const connection of connections) {
        const result = await syncPluggyConnection({
          storage: adminStorage,
          pluggyAdapter: c.get("pluggyAdapter"),
          encryptionKey,
          userId: connection.userId,
          connectionId: connection.id,
          now,
        });
        if (result.status === "ok") {
          synced = true;
        }
      }
    }

    return c.json({ received: true, synced }, 200);
  });

  return router;
}
