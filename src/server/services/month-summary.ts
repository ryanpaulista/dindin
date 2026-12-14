import {
  shiftCompetencia,
  summarizeCompetencia,
  type AccountOrigin,
  type Competencia,
  type HouseholdMember,
  type MonthOwnerScope,
  type MonthSummaryResponse,
} from "../../shared/index.ts";
import type { AuthenticatedUser, StorageAdapter } from "../adapters/types.ts";
import { ensureUserOnboarding } from "./onboarding.ts";
import { materializeRecurrencesForCompetencia } from "./recurrences.ts";

function buildMemberLabels(
  members: readonly HouseholdMember[],
): Record<string, string> {
  if (members.length <= 1) {
    return {};
  }

  const firstNames = members.map((member) => {
    const trimmed = member.displayName.trim();
    if (!trimmed) {
      return member.role === "owner" ? "Dono" : "Parceiro(a)";
    }
    return trimmed.split(/\s+/)[0] ?? trimmed;
  });

  const labels: Record<string, string> = {};
  for (const [i, member] of members.entries()) {
    const first = firstNames[i] ?? "Parceiro(a)";
    const hasCollision = firstNames.some(
      (candidate, j) => j !== i && candidate.toLowerCase() === first.toLowerCase(),
    );
    labels[member.userId] =
      hasCollision && member.displayName.trim()
        ? member.displayName.trim()
        : first;
  }
  return labels;
}

/**
 * Monta o resumo de uma Competência no Escopo de Visualização pedido
 * (`all` = Casal quando há parceiro). Usado pelo Painel e por Hoje.
 */
export async function buildMonthSummary(params: {
  storage: StorageAdapter;
  user: AuthenticatedUser;
  competencia: Competencia;
  ownerScope: MonthOwnerScope;
  now: Date;
}): Promise<{ summary: MonthSummaryResponse; hasPartner: boolean }> {
  const { storage, user, competencia, ownerScope, now } = params;
  const onboarding = await ensureUserOnboarding(storage, user, { now });
  const household = await storage.getHouseholdForUser(user.id);
  const partner = household?.members.find((m) => m.userId !== user.id) ?? null;

  let targetUserIds: string[];
  if (partner) {
    if (ownerScope === "me") {
      targetUserIds = [user.id];
    } else if (ownerScope === "partner") {
      targetUserIds = [partner.userId];
    } else {
      targetUserIds = [user.id, partner.userId];
    }
  } else {
    targetUserIds = ownerScope === "partner" ? [] : [user.id];
  }

  const memberLabels = household ? buildMemberLabels(household.members) : {};
  const previousCompetencia = shiftCompetencia(competencia, -1);
  const futureCompetencias: Competencia[] = [1, 2, 3, 4, 5, 6].map((delta) =>
    shiftCompetencia(competencia, delta),
  );

  const [
    categories,
    cards,
    pluggyAccounts,
    entriesPerUser,
    prevEntriesPerUser,
    futureEntries,
  ] = await Promise.all([
    targetUserIds.length > 0
      ? storage.listCategoriesForUsers(targetUserIds)
      : Promise.resolve(onboarding.categories),
    storage.listCardsForUsers(targetUserIds),
    targetUserIds.length > 0
      ? storage.listPluggyAccountsForUsers(targetUserIds)
      : Promise.resolve([]),
    Promise.all(
      targetUserIds.map((uid) =>
        materializeRecurrencesForCompetencia(storage, uid, competencia, now),
      ),
    ),
    Promise.all(
      targetUserIds.map((uid) =>
        materializeRecurrencesForCompetencia(
          storage,
          uid,
          previousCompetencia,
          now,
        ),
      ),
    ),
    targetUserIds.length > 0
      ? storage.listEntriesByCompetenciasForUsers(
          targetUserIds,
          futureCompetencias,
        )
      : Promise.resolve([]),
  ]);

  const entries = entriesPerUser.flat();
  const previousMonthEntries = prevEntriesPerUser.flat();

  const accountOrigins: Record<string, AccountOrigin> = {};
  for (const acc of pluggyAccounts) {
    accountOrigins[acc.id] = {
      name: acc.name,
      type: acc.type,
      numberMask: acc.numberMask,
    };
  }

  const summary = summarizeCompetencia({
    competencia,
    entries,
    previousMonthEntries,
    futureEntries,
    categories,
    cards,
    ownerScope,
    memberLabels,
    accountOrigins,
    preferredOwnerUserId: user.id,
    now,
  });

  return { summary, hasPartner: partner !== null };
}
