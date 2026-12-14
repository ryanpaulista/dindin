import { Hono } from "hono";
import {
  createEntryRequestSchema,
  deleteEntryRequestSchema,
  recurrenceScopeSchema,
  shiftCompetencia,
  updateEntryRequestSchema,
  type Category,
  type Competencia,
  type CreateEntryResponse,
  type DeleteEntryResponse,
  type Entry,
  type EntrySplit,
  type RecurrenceScope,
  type UpdateEntryResponse,
  type UpdateEntryStoragePatch,
} from "../../shared/index.ts";
import type { StorageAdapter } from "../adapters/types.ts";
import type { AppBindings } from "../app.ts";
import { requireAuth } from "../middleware/auth.ts";
import { ensureUserOnboarding } from "../services/onboarding.ts";
import { errorResponse, parseJsonBody } from "./http-helpers.ts";

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

async function resolveOwnerCategory(params: {
  storage: StorageAdapter;
  ownerUserId: string;
  selectedCategory: Category;
  allowedCategories: readonly Category[];
  now: Date;
}): Promise<Category> {
  const { storage, ownerUserId, selectedCategory, allowedCategories, now } =
    params;

  if (selectedCategory.userId === ownerUserId) {
    return selectedCategory;
  }

  const ownerCategories = allowedCategories.filter(
    (cat) => cat.userId === ownerUserId,
  );
  const targetName = normalizeText(selectedCategory.name);
  const homonym = ownerCategories.find(
    (cat) => normalizeText(cat.name) === targetName,
  );
  if (homonym) {
    return homonym;
  }

  const existingOutros = ownerCategories.find(
    (cat) => normalizeText(cat.name) === "outros",
  );
  if (existingOutros) {
    return existingOutros;
  }

  const maxSortOrder = ownerCategories.reduce(
    (max, cat) => Math.max(max, cat.sortOrder),
    -1,
  );
  const [created] = await storage.createCategories(
    ownerUserId,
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
  return created!;
}

export function createEntriesRoutes(): Hono<AppBindings> {
  const router = new Hono<AppBindings>();

  router.post("/entries", requireAuth, async (c) => {
    const parsed = await parseJsonBody(c.req.raw, createEntryRequestSchema, {
      fallbackMessage: "Dados do lançamento inválidos.",
    });
    if (!parsed.ok) {
      return c.json(errorResponse("VALIDATION_ERROR", parsed.message), 400);
    }

    const input = parsed.data;
    const user = c.get("user");
    const storage = c.get("getStorage")(c.get("accessToken"));
    const now = c.get("now")();

    const onboarding = await ensureUserOnboarding(storage, user, { now });

    let resolvedCategoryId: string | null = null;
    let resolvedCardId: string | null = null;
    let defaultDescription = "Renda";

    if (input.kind === "expense") {
      const category = onboarding.categories.find(
        (cat) => cat.id === input.categoryId,
      );
      if (!category) {
        return c.json(
          errorResponse("INVALID_CATEGORY", "Categoria não encontrada."),
          400,
        );
      }
      resolvedCategoryId = category.id;
      defaultDescription = category.name;

      if (input.cardId) {
        const cards = await storage.listCards(user.id);
        const card = cards.find((item) => item.id === input.cardId);
        if (!card) {
          return c.json(
            errorResponse("INVALID_CARD", "Cartão não encontrado."),
            400,
          );
        }
        resolvedCardId = card.id;
      }
    }

    const trimmedDescription = input.description?.trim() ?? "";
    const description = trimmedDescription || defaultDescription;
    const competencia = input.occurredOn.slice(0, 7) as Competencia;

    let recurrenceId: string | null = null;
    let recurrenceMonth: Competencia | null = null;

    if (input.isFixed === true) {
      const dayOfMonth = Number(input.occurredOn.slice(8, 10));
      const recurrence = await storage.createRecurrence(
        user.id,
        {
          kind: input.kind,
          amountCents: input.amountCents,
          description,
          categoryId: resolvedCategoryId,
          cardId: resolvedCardId,
          dayOfMonth,
          startMonth: competencia,
          endMonth: null,
        },
        now,
      );
      recurrenceId = recurrence.id;
      recurrenceMonth = competencia;
    }

    const entry = await storage.createEntry(
      user.id,
      {
        kind: input.kind,
        amountCents: input.amountCents,
        occurredOn: input.occurredOn,
        competencia,
        description,
        categoryId: resolvedCategoryId,
        cardId: resolvedCardId,
        recurrenceId,
        recurrenceMonth,
      },
      now,
    );

    const responseBody: CreateEntryResponse = { entry };
    return c.json(responseBody, 201);
  });

  router.patch("/entries/:id", requireAuth, async (c) => {
    const parsed = await parseJsonBody(c.req.raw, updateEntryRequestSchema, {
      fallbackMessage: "Dados do lançamento inválidos.",
    });
    if (!parsed.ok) {
      return c.json(errorResponse("VALIDATION_ERROR", parsed.message), 400);
    }

    const input = parsed.data;
    const entryId = c.req.param("id");
    const user = c.get("user");
    const storage = c.get("getStorage")(c.get("accessToken"));
    const now = c.get("now")();

    await ensureUserOnboarding(storage, user, { now });
    const household = await storage.getHouseholdForUser(user.id);
    const allowedUserIds = household
      ? household.members.map((member) => member.userId)
      : [user.id];
    const existing = await storage.getEntryByIdForUsers(allowedUserIds, entryId);
    if (!existing) {
      return c.json(
        errorResponse("ENTRY_NOT_FOUND", "Lançamento não encontrado."),
        404,
      );
    }

    const ownerUserId = existing.userId;
    const patch: UpdateEntryStoragePatch = {};

    if (input.amountCents !== undefined) {
      patch.amountCents = input.amountCents;
    }

    if (
      input.competencia !== undefined &&
      input.competencia !== existing.competencia &&
      existing.recurrenceId !== null
    ) {
      return c.json(
        errorResponse(
          "VALIDATION_ERROR",
          "Lançamentos fixos não podem ser transferidos de mês.",
        ),
        400,
      );
    }

    if (input.occurredOn !== undefined) {
      patch.occurredOn = input.occurredOn;
      if (
        input.competencia === undefined &&
        input.occurredOn !== existing.occurredOn
      ) {
        patch.competencia = input.occurredOn.slice(0, 7) as Competencia;
      }
    }

    if (
      input.competencia !== undefined &&
      input.competencia !== existing.competencia
    ) {
      patch.competencia = input.competencia;
    }

    let resolvedCategoryName: string | undefined;
    let resolvedSplits: EntrySplit[] | undefined;
    const nextAmountCents = input.amountCents ?? existing.amountCents;

    if (existing.kind === "expense") {
      if (
        input.amountCents !== undefined &&
        input.amountCents !== existing.amountCents &&
        input.splits === undefined &&
        (existing.splits?.length ?? 0) >= 2
      ) {
        return c.json(
          errorResponse(
            "VALIDATION_ERROR",
            "Ajuste a divisão das categorias ao alterar o valor total.",
          ),
          400,
        );
      }

      const allowedCategories =
        await storage.listCategoriesForUsers(allowedUserIds);

      if (Array.isArray(input.splits)) {
        const workingCategories: Category[] = [...allowedCategories];
        const seenOwnerCategoryIds = new Set<string>();
        const builtSplits: EntrySplit[] = [];
        let splitsSum = 0;
        let primarySplit: { category: Category; amountCents: number } | null =
          null;

        for (const part of input.splits) {
          const selected = workingCategories.find(
            (cat) => cat.id === part.categoryId,
          );
          if (!selected) {
            return c.json(
              errorResponse("INVALID_CATEGORY", "Categoria não encontrada."),
              400,
            );
          }
          const ownerCategory = await resolveOwnerCategory({
            storage,
            ownerUserId: existing.userId,
            selectedCategory: selected,
            allowedCategories: workingCategories,
            now,
          });
          if (!workingCategories.some((cat) => cat.id === ownerCategory.id)) {
            workingCategories.push(ownerCategory);
          }
          if (seenOwnerCategoryIds.has(ownerCategory.id)) {
            return c.json(
              errorResponse(
                "VALIDATION_ERROR",
                "Não repita a mesma categoria na divisão.",
              ),
              400,
            );
          }
          seenOwnerCategoryIds.add(ownerCategory.id);
          builtSplits.push({
            categoryId: ownerCategory.id,
            amountCents: part.amountCents,
          });
          splitsSum += part.amountCents;
          if (
            primarySplit === null ||
            part.amountCents > primarySplit.amountCents
          ) {
            primarySplit = {
              category: ownerCategory,
              amountCents: part.amountCents,
            };
          }
        }

        if (splitsSum !== nextAmountCents) {
          return c.json(
            errorResponse(
              "VALIDATION_ERROR",
              "A soma das categorias deve ser igual ao valor total do lançamento.",
            ),
            400,
          );
        }

        resolvedSplits = builtSplits;
        if (primarySplit) {
          patch.categoryId = primarySplit.category.id;
          resolvedCategoryName = primarySplit.category.name;
        }
      } else if (input.categoryId !== undefined) {
        if (input.categoryId === null) {
          return c.json(
            errorResponse(
              "INVALID_CATEGORY",
              "Gasto exige uma categoria válida.",
            ),
            400,
          );
        }
        const category = allowedCategories.find(
          (cat) => cat.id === input.categoryId,
        );
        if (!category) {
          return c.json(
            errorResponse("INVALID_CATEGORY", "Categoria não encontrada."),
            400,
          );
        }
        const ownerCategory = await resolveOwnerCategory({
          storage,
          ownerUserId: existing.userId,
          selectedCategory: category,
          allowedCategories,
          now,
        });
        patch.categoryId = ownerCategory.id;
        resolvedCategoryName = ownerCategory.name;
      } else if (existing.categoryId) {
        resolvedCategoryName = allowedCategories.find(
          (cat) => cat.id === existing.categoryId,
        )?.name;
      }

      if (input.cardId !== undefined) {
        if (input.cardId === null) {
          patch.cardId = null;
        } else {
          const cards = await storage.listCardsForUsers(allowedUserIds);
          const card = cards.find((item) => item.id === input.cardId);
          if (!card) {
            return c.json(
              errorResponse("INVALID_CARD", "Cartão não encontrado."),
              400,
            );
          }
          patch.cardId = card.id;
        }
      }
    } else {
      if (input.splits !== undefined && input.splits !== null) {
        return c.json(
          errorResponse(
            "VALIDATION_ERROR",
            "Ganho não pode ser dividido entre categorias.",
          ),
          400,
        );
      }
      if (input.categoryId !== undefined && input.categoryId !== null) {
        return c.json(
          errorResponse("VALIDATION_ERROR", "Ganho não deve informar categoria."),
          400,
        );
      }
      if (input.cardId !== undefined && input.cardId !== null) {
        return c.json(
          errorResponse("VALIDATION_ERROR", "Ganho não deve informar cartão."),
          400,
        );
      }
    }

    if (input.restoreOriginalDescription === true) {
      if (existing.originalDescription) {
        patch.description = existing.originalDescription;
      }
    } else if (input.description !== undefined) {
      const trimmed = input.description.trim();
      const defaultDescription =
        existing.kind === "expense"
          ? (resolvedCategoryName ?? "Gasto")
          : "Renda";
      const nextDescription = trimmed || defaultDescription;
      patch.description = nextDescription;
      if (
        existing.externalSource != null &&
        existing.originalDescription == null &&
        nextDescription !== existing.description
      ) {
        patch.originalDescription = existing.description;
      }
    }

    if (input.isIgnored !== undefined) {
      patch.isIgnored = input.isIgnored;
      patch.ignoreReason = input.isIgnored
        ? (existing.ignoreReason ?? "manual")
        : null;
    }

    if (existing.externalSource != null) {
      // Qualquer edição conta como revisão (#28). "Manter em Outros" sozinho
      // só revisa: não é edição manual, então a sincronização segue valendo.
      const hasAnyEdit =
        Object.keys(patch).length > 0 || input.splits !== undefined;
      const onlyMarksReviewed = input.markReviewed === true && !hasAnyEdit;
      if (!onlyMarksReviewed) {
        patch.manualOverride = true;
      }
      patch.reviewedAt = now.toISOString();
    }

    let updated: Entry | null;

    if (
      existing.recurrenceId !== null &&
      existing.recurrenceMonth !== null
    ) {
      const scope = input.scope ?? "single_month";
      const targetMonth = existing.recurrenceMonth;

      if (scope === "single_month") {
        updated = await storage.updateEntry(ownerUserId, entryId, patch, now);
        if (updated) {
          await storage.upsertRecurrenceException(
            ownerUserId,
            {
              recurrenceId: existing.recurrenceId,
              competencia: targetMonth,
              action: "override",
              overrideEntryId: updated.id,
            },
            now,
          );
        }
      } else {
        const oldRecurrence = await storage.getRecurrenceById(
          ownerUserId,
          existing.recurrenceId,
        );
        if (!oldRecurrence) {
          updated = await storage.updateEntry(ownerUserId, entryId, patch, now);
        } else {
          const nextAmountCents = patch.amountCents ?? existing.amountCents;
          const nextDescription = patch.description ?? existing.description;
          const nextCategoryId =
            patch.categoryId !== undefined
              ? patch.categoryId
              : existing.categoryId;
          const nextCardId =
            patch.cardId !== undefined ? patch.cardId : existing.cardId;
          const nextDayOfMonth =
            patch.occurredOn !== undefined &&
            patch.occurredOn !== existing.occurredOn
              ? Number(patch.occurredOn.slice(8, 10))
              : oldRecurrence.dayOfMonth;

          const effectiveStartMonth =
            patch.competencia && patch.competencia !== targetMonth
              ? patch.competencia
              : targetMonth;

          if (targetMonth <= oldRecurrence.startMonth) {
            const nextEndMonth =
              oldRecurrence.endMonth !== null &&
              effectiveStartMonth > oldRecurrence.endMonth
                ? null
                : oldRecurrence.endMonth;
            await storage.updateRecurrence(
              ownerUserId,
              oldRecurrence.id,
              {
                amountCents: nextAmountCents,
                description: nextDescription,
                categoryId: nextCategoryId,
                cardId: nextCardId,
                dayOfMonth: nextDayOfMonth,
                ...(effectiveStartMonth !== oldRecurrence.startMonth
                  ? { startMonth: effectiveStartMonth }
                  : {}),
                ...(nextEndMonth !== oldRecurrence.endMonth
                  ? { endMonth: nextEndMonth }
                  : {}),
              },
              now,
            );
            const clearEntriesFrom =
              effectiveStartMonth < targetMonth
                ? effectiveStartMonth
                : shiftCompetencia(targetMonth, 1);
            await storage.deleteRecurrenceEntriesFromMonth(
              ownerUserId,
              oldRecurrence.id,
              clearEntriesFrom,
              existing.id,
            );
            await storage.deleteRecurrenceExceptionsFromMonth(
              ownerUserId,
              oldRecurrence.id,
              effectiveStartMonth < targetMonth
                ? effectiveStartMonth
                : targetMonth,
            );
            updated = await storage.updateEntry(
              ownerUserId,
              entryId,
              effectiveStartMonth !== targetMonth
                ? { ...patch, recurrenceMonth: effectiveStartMonth }
                : patch,
              now,
            );
          } else {
            await storage.updateRecurrence(
              ownerUserId,
              oldRecurrence.id,
              {
                endMonth: shiftCompetencia(targetMonth, -1),
              },
              now,
            );
            const clearFrom =
              effectiveStartMonth < targetMonth
                ? effectiveStartMonth
                : targetMonth;
            await storage.deleteRecurrenceEntriesFromMonth(
              ownerUserId,
              oldRecurrence.id,
              clearFrom,
              existing.id,
            );
            await storage.deleteRecurrenceExceptionsFromMonth(
              ownerUserId,
              oldRecurrence.id,
              clearFrom,
            );
            const newEndMonth =
              oldRecurrence.endMonth !== null &&
              effectiveStartMonth > oldRecurrence.endMonth
                ? null
                : oldRecurrence.endMonth;
            const newRecurrence = await storage.createRecurrence(
              ownerUserId,
              {
                kind: existing.kind,
                amountCents: nextAmountCents,
                description: nextDescription,
                categoryId: nextCategoryId,
                cardId: nextCardId,
                dayOfMonth: nextDayOfMonth,
                startMonth: effectiveStartMonth,
                endMonth: newEndMonth,
              },
              now,
            );
            updated = await storage.updateEntry(
              ownerUserId,
              entryId,
              {
                ...patch,
                recurrenceId: newRecurrence.id,
                recurrenceMonth: effectiveStartMonth,
              },
              now,
            );
          }
        }
      }
    } else {
      updated = await storage.updateEntry(ownerUserId, entryId, patch, now);
    }

    if (!updated) {
      return c.json(
        errorResponse("ENTRY_NOT_FOUND", "Lançamento não encontrado."),
        404,
      );
    }

    if (resolvedSplits !== undefined) {
      const savedSplits = await storage.replaceEntrySplits(
        ownerUserId,
        updated.id,
        resolvedSplits,
        now,
      );
      updated = { ...updated, splits: savedSplits };
    } else if (input.splits === null) {
      await storage.replaceEntrySplits(ownerUserId, updated.id, [], now);
      const { splits: _removed, ...rest } = updated;
      updated = rest;
    }

    const isMultiCategorySplit = Array.isArray(input.splits);
    const resolvedCategoryIdForRule =
      patch.categoryId !== undefined ? patch.categoryId : updated.categoryId;
    const shouldApplyCategoryRule =
      input.applyCategoryRule === true &&
      !isMultiCategorySplit &&
      updated.kind === "expense" &&
      Boolean(resolvedCategoryIdForRule);
    const shouldApplyDescriptionRule =
      input.applyDescriptionRule === true &&
      input.restoreOriginalDescription !== true &&
      updated.description.trim().length > 0;

    if (shouldApplyCategoryRule || shouldApplyDescriptionRule) {
      const basePatternSource =
        existing.originalDescription &&
        existing.originalDescription.trim().length >= 2
          ? existing.originalDescription
          : existing.description.trim().length >= 2
            ? existing.description
            : updated.description;
      const candidatePattern = input.rulePattern ?? basePatternSource;
      const pattern = candidatePattern.trim().slice(0, 80);

      if (pattern.length >= 2) {
        const ruleCategoryId = shouldApplyCategoryRule
          ? resolvedCategoryIdForRule
          : undefined;
        const ruleCustomDescription = shouldApplyDescriptionRule
          ? updated.description.trim().slice(0, 120)
          : undefined;

        await storage.upsertPluggyCategoryRule(
          existing.userId,
          pattern,
          ruleCategoryId,
          now,
          ruleCustomDescription,
        );

        const normalizedPattern = normalizeText(pattern);
        if (normalizedPattern.length >= 2) {
          const pluggyEntries = await storage.listEntriesByExternalSource(
            existing.userId,
            "pluggy",
          );
          const bulkUpdates: Array<{
            existing: Entry;
            patch: UpdateEntryStoragePatch;
          }> = [];

          for (const candidate of pluggyEntries) {
            if (candidate.id === updated.id) continue;
            if (candidate.manualOverride === true) continue;
            const sourceText = normalizeText(
              candidate.originalDescription ?? candidate.description,
            );
            if (!sourceText.includes(normalizedPattern)) continue;

            const candidatePatch: UpdateEntryStoragePatch = {};
            if (
              ruleCustomDescription !== undefined &&
              candidate.kind === updated.kind &&
              candidate.description !== ruleCustomDescription
            ) {
              candidatePatch.description = ruleCustomDescription;
              if (candidate.originalDescription == null) {
                candidatePatch.originalDescription = candidate.description;
              }
            }
            if (
              ruleCategoryId !== undefined &&
              ruleCategoryId !== null &&
              candidate.kind === "expense" &&
              candidate.categoryId !== ruleCategoryId
            ) {
              candidatePatch.categoryId = ruleCategoryId;
            }

            // Do mesmo padrão e ainda pendente: a regra também o revisa,
            // mesmo que já estivesse com a categoria/apelido escolhidos.
            if (Object.keys(candidatePatch).length > 0 || candidate.reviewedAt == null) {
              candidatePatch.reviewedAt = now.toISOString();
              bulkUpdates.push({ existing: candidate, patch: candidatePatch });
            }
          }

          if (bulkUpdates.length > 0) {
            await storage.updateEntriesBulk(existing.userId, bulkUpdates, now);
          }
        }
      }
    }

    const responseBody: UpdateEntryResponse = { entry: updated };
    return c.json(responseBody, 200);
  });

  router.delete("/entries/:id", requireAuth, async (c) => {
    const queryScope = c.req.query("scope");
    let parsedQueryScope: RecurrenceScope | undefined;
    if (queryScope !== undefined) {
      const result = recurrenceScopeSchema.safeParse(queryScope);
      if (!result.success) {
        return c.json(
          errorResponse("VALIDATION_ERROR", "Escopo de recorrência inválido."),
          400,
        );
      }
      parsedQueryScope = result.data;
    }

    let parsedBodyScope: RecurrenceScope | undefined;
    const rawBody = await c.req.text();
    if (rawBody.trim().length > 0) {
      let rawJson: unknown;
      try {
        rawJson = JSON.parse(rawBody);
      } catch {
        return c.json(
          errorResponse("VALIDATION_ERROR", "Corpo JSON inválido."),
          400,
        );
      }
      const parsedBody = deleteEntryRequestSchema.safeParse(rawJson);
      if (!parsedBody.success) {
        const message =
          parsedBody.error.issues[0]?.message ??
          "Escopo de recorrência inválido.";
        return c.json(errorResponse("VALIDATION_ERROR", message), 400);
      }
      parsedBodyScope = parsedBody.data.scope;
    }

    const scope: RecurrenceScope =
      parsedQueryScope ?? parsedBodyScope ?? "single_month";

    const entryId = c.req.param("id");
    const user = c.get("user");
    const storage = c.get("getStorage")(c.get("accessToken"));
    const now = c.get("now")();

    await ensureUserOnboarding(storage, user, { now });
    const household = await storage.getHouseholdForUser(user.id);
    const allowedUserIds = household
      ? household.members.map((member) => member.userId)
      : [user.id];
    const existing = await storage.getEntryByIdForUsers(allowedUserIds, entryId);
    if (!existing) {
      return c.json(
        errorResponse("ENTRY_NOT_FOUND", "Lançamento não encontrado."),
        404,
      );
    }

    const ownerUserId = existing.userId;

    if (
      existing.recurrenceId !== null &&
      existing.recurrenceMonth !== null
    ) {
      const targetMonth = existing.recurrenceMonth;
      if (scope === "single_month") {
        await storage.upsertRecurrenceException(
          ownerUserId,
          {
            recurrenceId: existing.recurrenceId,
            competencia: targetMonth,
            action: "skip",
            overrideEntryId: null,
          },
          now,
        );
        await storage.deleteEntry(ownerUserId, entryId);
      } else {
        const oldRecurrence = await storage.getRecurrenceById(
          ownerUserId,
          existing.recurrenceId,
        );
        if (!oldRecurrence || targetMonth <= oldRecurrence.startMonth) {
          await storage.deleteRecurrenceEntriesFromMonth(
            ownerUserId,
            existing.recurrenceId,
            targetMonth,
          );
          await storage.deleteEntry(ownerUserId, entryId);
          if (oldRecurrence) {
            await storage.deleteRecurrence(ownerUserId, oldRecurrence.id);
          }
        } else {
          await storage.updateRecurrence(
            ownerUserId,
            oldRecurrence.id,
            {
              endMonth: shiftCompetencia(targetMonth, -1),
            },
            now,
          );
          await storage.deleteRecurrenceEntriesFromMonth(
            ownerUserId,
            oldRecurrence.id,
            targetMonth,
          );
          await storage.deleteRecurrenceExceptionsFromMonth(
            ownerUserId,
            oldRecurrence.id,
            targetMonth,
          );
          await storage.deleteEntry(ownerUserId, entryId);
        }
      }
    } else {
      const deleted = await storage.deleteEntry(ownerUserId, entryId);
      if (!deleted) {
        return c.json(
          errorResponse("ENTRY_NOT_FOUND", "Lançamento não encontrado."),
          404,
        );
      }
    }

    const responseBody: DeleteEntryResponse = { deletedEntryId: entryId };
    return c.json(responseBody, 200);
  });

  return router;
}
