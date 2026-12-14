import { Hono } from "hono";
import {
  createCategoryRequestSchema,
  deleteCategoryRequestSchema,
  updateCategoryRequestSchema,
  type Category,
  type DeleteCategoryRequest,
} from "../../shared/index.ts";
import type { AppBindings } from "../app.ts";
import type { StorageAdapter } from "../adapters/types.ts";
import { requireAuth } from "../middleware/auth.ts";
import { ensureUserOnboarding } from "../services/onboarding.ts";
import { errorResponse, parseJsonBody } from "./http-helpers.ts";

function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

function hasDuplicateName(
  categories: readonly Category[],
  candidateName: string,
  ignoreCategoryId?: string,
): boolean {
  const normalized = normalizeName(candidateName);
  return categories.some(
    (category) =>
      category.id !== ignoreCategoryId &&
      normalizeName(category.name) === normalized,
  );
}

async function parseDeleteOptions(
  request: Request,
  queryReassignId: string | undefined,
  queryUseOutros: string | undefined,
): Promise<
  { ok: true; data: DeleteCategoryRequest } | { ok: false; message: string }
> {
  const rawText = await request.text();
  let bodyData: DeleteCategoryRequest = {};

  if (rawText.trim()) {
    let json: unknown;
    try {
      json = JSON.parse(rawText);
    } catch {
      return { ok: false, message: "Corpo JSON inválido." };
    }
    const parsedBody = deleteCategoryRequestSchema.safeParse(json);
    if (!parsedBody.success) {
      return {
        ok: false,
        message:
          parsedBody.error.issues[0]?.message ??
          "Parâmetros de exclusão inválidos.",
      };
    }
    bodyData = parsedBody.data;
  }

  const parsedQueryUseOutros =
    queryUseOutros === "true"
      ? true
      : queryUseOutros === "false"
        ? false
        : undefined;

  const merged = deleteCategoryRequestSchema.safeParse({
    reassignToCategoryId:
      bodyData.reassignToCategoryId ??
      (queryReassignId?.trim() ? queryReassignId.trim() : undefined),
    useOutros: bodyData.useOutros ?? parsedQueryUseOutros,
  });

  if (!merged.success) {
    return {
      ok: false,
      message:
        merged.error.issues[0]?.message ?? "Parâmetros de exclusão inválidos.",
    };
  }

  return { ok: true, data: merged.data };
}

async function resolveOutrosCategoryId(
  storage: StorageAdapter,
  userId: string,
  categories: readonly Category[],
  excludingCategoryId: string,
  now: Date,
): Promise<string> {
  const existingOutros = categories.find(
    (category) =>
      category.id !== excludingCategoryId &&
      normalizeName(category.name) === "outros",
  );
  if (existingOutros) {
    return existingOutros.id;
  }

  const maxSortOrder = categories.reduce(
    (max, category) => Math.max(max, category.sortOrder),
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
  return created!.id;
}

export function createCategoriesRoutes(): Hono<AppBindings> {
  const router = new Hono<AppBindings>();

  router.get("/categories", requireAuth, async (c) => {
    const user = c.get("user");
    const storage = c.get("getStorage")(c.get("accessToken"));
    const now = c.get("now")();

    const [{ categories }, rawEntryCounts, recurrenceCounts] = await Promise.all([
      ensureUserOnboarding(storage, user, { now }),
      storage.countEntriesByCategory(user.id),
      storage.countRecurrencesByCategory(user.id),
    ]);

    const entryCounts: Record<string, number> = { ...rawEntryCounts };
    for (const [categoryId, count] of Object.entries(recurrenceCounts)) {
      entryCounts[categoryId] = (entryCounts[categoryId] ?? 0) + count;
    }

    return c.json({ categories, entryCounts }, 200);
  });

  router.post("/categories", requireAuth, async (c) => {
    const parsed = await parseJsonBody(c.req.raw, createCategoryRequestSchema, {
      fallbackMessage: "Dados da categoria inválidos.",
    });
    if (!parsed.ok) {
      return c.json(errorResponse("VALIDATION_ERROR", parsed.message), 400);
    }

    const user = c.get("user");
    const storage = c.get("getStorage")(c.get("accessToken"));
    const now = c.get("now")();

    const { categories } = await ensureUserOnboarding(storage, user, { now });

    if (hasDuplicateName(categories, parsed.data.name)) {
      return c.json(
        {
          error: {
            code: "CATEGORY_DUPLICATE",
            message: "Já existe uma categoria com esse nome.",
          },
        },
        409,
      );
    }

    const maxSortOrder = categories.reduce(
      (max, category) => Math.max(max, category.sortOrder),
      -1,
    );

    const [created] = await storage.createCategories(
      user.id,
      [
        {
          name: parsed.data.name,
          icon: parsed.data.icon,
          flavor: parsed.data.flavor,
          isDefault: false,
          sortOrder: maxSortOrder + 1,
          monthlyLimitCents: parsed.data.monthlyLimitCents ?? null,
        },
      ],
      now,
    );

    return c.json({ category: created }, 201);
  });

  router.patch("/categories/:id", requireAuth, async (c) => {
    const categoryId = c.req.param("id");
    const parsed = await parseJsonBody(c.req.raw, updateCategoryRequestSchema, {
      fallbackMessage: "Dados da categoria inválidos.",
    });
    if (!parsed.ok) {
      return c.json(errorResponse("VALIDATION_ERROR", parsed.message), 400);
    }

    const user = c.get("user");
    const storage = c.get("getStorage")(c.get("accessToken"));
    const now = c.get("now")();

    const { categories } = await ensureUserOnboarding(storage, user, { now });
    const existing = categories.find((category) => category.id === categoryId);
    if (!existing) {
      return c.json(
        {
          error: {
            code: "CATEGORY_NOT_FOUND",
            message: "Categoria não encontrada.",
          },
        },
        404,
      );
    }

    if (
      parsed.data.name !== undefined &&
      hasDuplicateName(categories, parsed.data.name, categoryId)
    ) {
      return c.json(
        {
          error: {
            code: "CATEGORY_DUPLICATE",
            message: "Já existe uma categoria com esse nome.",
          },
        },
        409,
      );
    }

    const updated = await storage.updateCategory(
      user.id,
      categoryId,
      parsed.data,
      now,
    );
    if (!updated) {
      return c.json(
        {
          error: {
            code: "CATEGORY_NOT_FOUND",
            message: "Categoria não encontrada.",
          },
        },
        404,
      );
    }

    return c.json({ category: updated }, 200);
  });

  router.delete("/categories/:id", requireAuth, async (c) => {
    const categoryId = c.req.param("id");
    const user = c.get("user");
    const storage = c.get("getStorage")(c.get("accessToken"));
    const now = c.get("now")();

    const parsedOptions = await parseDeleteOptions(
      c.req.raw,
      c.req.query("reassignToCategoryId"),
      c.req.query("useOutros"),
    );
    if (!parsedOptions.ok) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsedOptions.message,
          },
        },
        400,
      );
    }

    const { categories } = await ensureUserOnboarding(storage, user, { now });
    const targetCategory = categories.find(
      (category) => category.id === categoryId,
    );
    if (!targetCategory) {
      return c.json(
        {
          error: {
            code: "CATEGORY_NOT_FOUND",
            message: "Categoria não encontrada.",
          },
        },
        404,
      );
    }

    if (categories.length <= 1) {
      return c.json(
        {
          error: {
            code: "LAST_CATEGORY_FORBIDDEN",
            message: "Você precisa manter pelo menos uma categoria ativa.",
          },
        },
        400,
      );
    }

    const [entryCounts, recurrenceCounts] = await Promise.all([
      storage.countEntriesByCategory(user.id),
      storage.countRecurrencesByCategory(user.id),
    ]);
    const linkedEntriesCount =
      (entryCounts[categoryId] ?? 0) + (recurrenceCounts[categoryId] ?? 0);

    const { reassignToCategoryId, useOutros } = parsedOptions.data;

    if (linkedEntriesCount > 0 && !reassignToCategoryId && !useOutros) {
      return c.json(
        {
          error: {
            code: "REASSIGNMENT_REQUIRED",
            message:
              "Escolha outra categoria ou Outros antes de excluir esta categoria.",
            linkedEntriesCount,
          },
        },
        400,
      );
    }

    let resolvedTargetId: string | null = null;
    if (reassignToCategoryId) {
      const validTarget = categories.find(
        (category) =>
          category.id === reassignToCategoryId && category.id !== categoryId,
      );
      if (!validTarget) {
        return c.json(
          {
            error: {
              code: "INVALID_REASSIGNMENT",
              message: "Categoria de destino inválida para reatribuição.",
            },
          },
          400,
        );
      }
      resolvedTargetId = validTarget.id;
    } else if (useOutros && linkedEntriesCount > 0) {
      if (normalizeName(targetCategory.name) === "outros") {
        return c.json(
          {
            error: {
              code: "INVALID_REASSIGNMENT",
              message:
                "Escolha outra categoria ativa antes de excluir Outros.",
            },
          },
          400,
        );
      }
      resolvedTargetId = await resolveOutrosCategoryId(
        storage,
        user.id,
        categories,
        categoryId,
        now,
      );
    }

    const result = await storage.reassignAndDeleteCategory(
      user.id,
      categoryId,
      resolvedTargetId,
      now,
    );
    if (!result.deleted) {
      return c.json(
        {
          error: {
            code: "CATEGORY_NOT_FOUND",
            message: "Categoria não encontrada.",
          },
        },
        404,
      );
    }

    const updatedCategories = await storage.listCategories(user.id);
    return c.json(
      {
        deletedCategoryId: categoryId,
        reassignedToCategoryId: resolvedTargetId,
        movedEntriesCount: result.movedEntriesCount,
        categories: updatedCategories,
      },
      200,
    );
  });

  return router;
}
