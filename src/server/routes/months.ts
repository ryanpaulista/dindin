import { Hono } from "hono";
import {
  clampDateToCompetencia,
  competenciaSchema,
  monthOwnerScopeSchema,
  shiftCompetencia,
  type CopyPreviousIncomeResponse,
  type Entry,
} from "../../shared/index.ts";
import type { AppBindings } from "../app.ts";
import { requireAuth } from "../middleware/auth.ts";
import { ensureUserOnboarding } from "../services/onboarding.ts";
import { materializeRecurrencesForCompetencia } from "../services/recurrences.ts";
import { buildMonthSummary } from "../services/month-summary.ts";

export function createMonthsRoutes(): Hono<AppBindings> {
  const router = new Hono<AppBindings>();

  router.get("/months/:month", requireAuth, async (c) => {
    const rawMonth = c.req.param("month");
    const parsedMonth = competenciaSchema.safeParse(rawMonth);

    if (!parsedMonth.success) {
      return c.json(
        {
          error: {
            code: "INVALID_COMPETENCIA",
            message: "Competência inválida. Use o formato YYYY-MM.",
          },
        },
        400,
      );
    }

    const rawOwner = c.req.query("owner") ?? "all";
    const parsedOwner = monthOwnerScopeSchema.safeParse(rawOwner);
    if (!parsedOwner.success) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Filtro owner inválido. Use all, me ou partner.",
          },
        },
        400,
      );
    }

    const competencia = parsedMonth.data;
    const ownerScope = parsedOwner.data;
    const user = c.get("user");
    const storage = c.get("getStorage")(c.get("accessToken"));
    const now = c.get("now")();

    const { summary } = await buildMonthSummary({
      storage,
      user,
      competencia,
      ownerScope,
      now,
    });

    return c.json(summary, 200);
  });

  router.post("/months/:month/copy-previous-income", requireAuth, async (c) => {
    const rawMonth = c.req.param("month");
    const parsedMonth = competenciaSchema.safeParse(rawMonth);

    if (!parsedMonth.success) {
      return c.json(
        {
          error: {
            code: "INVALID_COMPETENCIA",
            message: "Competência inválida. Use o formato YYYY-MM.",
          },
        },
        400,
      );
    }

    const competencia = parsedMonth.data;
    const sourceCompetencia = shiftCompetencia(competencia, -1);
    const user = c.get("user");
    const storage = c.get("getStorage")(c.get("accessToken"));
    const now = c.get("now")();

    await ensureUserOnboarding(storage, user, { now });

    const [targetEntries, sourceEntries] = await Promise.all([
      materializeRecurrencesForCompetencia(storage, user.id, competencia, now),
      materializeRecurrencesForCompetencia(
        storage,
        user.id,
        sourceCompetencia,
        now,
      ),
    ]);

    const targetHasIncome = targetEntries.some(
      (entry) => entry.kind === "income",
    );
    if (targetHasIncome) {
      return c.json(
        {
          error: {
            code: "MONTH_ALREADY_HAS_INCOME",
            message: "Esta competência já possui renda cadastrada.",
          },
        },
        409,
      );
    }

    const previousIncomes = sourceEntries.filter(
      (entry) => entry.kind === "income",
    );
    if (previousIncomes.length === 0) {
      return c.json(
        {
          error: {
            code: "PREVIOUS_INCOME_NOT_FOUND",
            message: "Nenhuma renda encontrada no mês anterior.",
          },
        },
        404,
      );
    }

    const created: Entry[] = [];
    for (const source of previousIncomes) {
      const entry = await storage.createEntry(
        user.id,
        {
          kind: "income",
          amountCents: source.amountCents,
          occurredOn: clampDateToCompetencia(source.occurredOn, competencia),
          competencia,
          description: source.description,
          categoryId: null,
          cardId: null,
        },
        now,
      );
      created.push(entry);
    }

    const responseBody: CopyPreviousIncomeResponse = {
      competencia,
      sourceCompetencia,
      entries: created,
    };
    return c.json(responseBody, 201);
  });

  return router;
}
