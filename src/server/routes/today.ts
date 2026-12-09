import { Hono } from "hono";
import {
  TODAY_REVIEW_PREVIEW_LIMIT,
  computeDailyAllowanceCents,
  daysLeftInCompetencia,
  findFallbackCategoryIds,
  getCurrentCompetencia,
  isEntryToReview,
  type TodayResponse,
} from "../../shared/index.ts";
import type { AppBindings } from "../app.ts";
import { requireAuth } from "../middleware/auth.ts";
import { buildMonthSummary } from "../services/month-summary.ts";

const OPEN_FINANCE_SOURCE = "pluggy";

export function createTodayRoutes(): Hono<AppBindings> {
  const router = new Hono<AppBindings>();

  router.get("/today", requireAuth, async (c) => {
    const user = c.get("user");
    const storage = c.get("getStorage")(c.get("accessToken"));
    const now = c.get("now")();
    const competencia = getCurrentCompetencia(now);

    const summary = await buildMonthSummary({
      storage,
      user,
      competencia,
      ownerScope: "all",
      now,
    });
    const household = await storage.getHouseholdForUser(user.id);
    const hasPartner = (household?.members.length ?? 0) > 1;

    const [ownCategories, syncedEntries] = await Promise.all([
      storage.listCategories(user.id),
      storage.listEntriesByExternalSource(user.id, OPEN_FINANCE_SOURCE),
    ]);
    const fallbackIds = findFallbackCategoryIds(ownCategories);
    const toReview = syncedEntries
      .filter((entry) => isEntryToReview(entry, fallbackIds))
      .sort(
        (a, b) =>
          b.occurredOn.localeCompare(a.occurredOn) ||
          b.createdAt.localeCompare(a.createdAt),
      );

    const daysLeft = daysLeftInCompetencia(competencia, now);
    const body: TodayResponse = {
      sobra: {
        competencia,
        scope: hasPartner ? "casal" : "meu",
        sobraCents: summary.sobraCents,
        daysLeft,
        dailyAllowanceCents: computeDailyAllowanceCents(
          summary.sobraCents,
          daysLeft,
        ),
      },
      toReview:
        c.req.query("review") === "all"
          ? toReview
          : toReview.slice(0, TODAY_REVIEW_PREVIEW_LIMIT),
      toReviewTotal: toReview.length,
    };
    return c.json(body, 200);
  });

  return router;
}
