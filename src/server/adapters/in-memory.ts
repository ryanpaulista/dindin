import type {
  Card,
  Category,
  Competencia,
  CreateCardInput,
  CreateCategoryInput,
  CreateEntryInput,
  CreateRecurrenceInput,
  Entry,
  EntrySplit,
  Household,
  HouseholdMember,
  HouseholdRole,
  PluggyAccount,
  PluggyCategoryRule,
  PluggyConnectionRecord,
  Profile,
  Recurrence,
  RecurrenceException,
  Reserve,
  UpdateCardPatch,
  UpdateCategoryPatch,
  UpdateEntryStoragePatch,
  UpdateRecurrencePatch,
  UpsertRecurrenceExceptionInput,
} from "../../shared/index.ts";
import type {
  AuthAdapter,
  AuthenticatedUser,
  CreatePluggyConnectionStorageInput,
  CreateReserveStorageInput,
  JoinHouseholdResult,
  StorageAdapter,
  UpdatePluggyAccountStoragePatch,
  UpdatePluggyConnectionStoragePatch,
  UpdateReserveStoragePatch,
  UpsertPluggyAccountStorageInput,
  UpsertPluggyReserveStorageInput,
} from "./types.ts";

function tallyByCategory(
  items: Iterable<{ userId: string; categoryId: string | null }>,
  userId: string,
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of items) {
    if (item.userId !== userId || !item.categoryId) {
      continue;
    }
    counts[item.categoryId] = (counts[item.categoryId] ?? 0) + 1;
  }
  return counts;
}

export class InMemoryAuthAdapter implements AuthAdapter {
  private readonly tokens = new Map<string, AuthenticatedUser>();

  registerToken(token: string, user: AuthenticatedUser): void {
    this.tokens.set(token, { ...user });
  }

  revokeToken(token: string): void {
    this.tokens.delete(token);
  }

  async verifyToken(token: string): Promise<AuthenticatedUser | null> {
    const user = this.tokens.get(token);
    return user ? { ...user } : null;
  }
}

interface StoredHousehold {
  id: string;
  name: string;
  inviteCode: string;
  createdBy: string;
  createdAt: string;
}

interface StoredHouseholdMember {
  householdId: string;
  userId: string;
  role: HouseholdRole;
  joinedAt: string;
}

interface StoredEntrySplit {
  id: string;
  entryId: string;
  userId: string;
  categoryId: string;
  amountCents: number;
  createdAt: string;
  updatedAt: string;
}

export class InMemoryStorageAdapter implements StorageAdapter {
  readonly profiles = new Map<string, Profile>();
  readonly households = new Map<string, StoredHousehold>();
  readonly householdMembers = new Map<string, StoredHouseholdMember>();
  readonly categories = new Map<string, Category>();
  readonly cards = new Map<string, Card>();
  readonly entries = new Map<string, Entry>();
  readonly entrySplits = new Map<string, StoredEntrySplit[]>();
  readonly recurrences = new Map<string, Recurrence>();
  readonly recurrenceExceptions = new Map<string, RecurrenceException>();
  readonly pluggyConnections = new Map<string, PluggyConnectionRecord>();
  readonly pluggyAccounts = new Map<string, PluggyAccount>();
  readonly pluggyCategoryRules = new Map<string, PluggyCategoryRule>();
  readonly reserves = new Map<string, Reserve>();

  private hydrateEntry(entry: Entry): Entry {
    const storedSplits = this.entrySplits.get(entry.id);
    if (storedSplits && storedSplits.length >= 2) {
      return {
        ...entry,
        splits: storedSplits.map((split) => ({
          id: split.id,
          categoryId: split.categoryId,
          amountCents: split.amountCents,
        })),
      };
    }
    const { splits: _ignored, ...rest } = entry;
    return { ...rest };
  }

  private buildHousehold(householdId: string): Household | null {
    const stored = this.households.get(householdId);
    if (!stored) {
      return null;
    }

    const members: HouseholdMember[] = Array.from(
      this.householdMembers.values(),
    )
      .filter((member) => member.householdId === householdId)
      .sort(
        (a, b) =>
          (a.role === "owner" ? 0 : 1) - (b.role === "owner" ? 0 : 1) ||
          a.joinedAt.localeCompare(b.joinedAt),
      )
      .map((member) => {
        const profile = this.profiles.get(member.userId);
        return {
          userId: member.userId,
          displayName: profile?.displayName ?? "",
          role: member.role,
          mascotFlavor: profile?.mascotFlavor ?? "limao",
          joinedAt: member.joinedAt,
        };
      });

    return {
      id: stored.id,
      name: stored.name,
      inviteCode: stored.inviteCode,
      members,
      createdAt: stored.createdAt,
    };
  }

  async getHouseholdForUser(userId: string): Promise<Household | null> {
    const membership = this.householdMembers.get(userId);
    if (!membership) {
      return null;
    }
    return this.buildHousehold(membership.householdId);
  }

  async createHousehold(
    userId: string,
    name: string,
    inviteCode: string,
    now: Date = new Date(),
  ): Promise<Household> {
    if (this.householdMembers.has(userId)) {
      throw new Error("ALREADY_IN_HOUSEHOLD");
    }

    const normalizedCode = inviteCode.trim().toUpperCase();
    for (const candidate of this.households.values()) {
      if (candidate.inviteCode.toUpperCase() === normalizedCode) {
        throw new Error("INVITE_CODE_CONFLICT");
      }
    }

    const timestamp = now.toISOString();
    const household: StoredHousehold = {
      id: crypto.randomUUID(),
      name: name.trim() || "Nosso dindin",
      inviteCode: normalizedCode,
      createdBy: userId,
      createdAt: timestamp,
    };
    this.households.set(household.id, household);
    this.householdMembers.set(userId, {
      householdId: household.id,
      userId,
      role: "owner",
      joinedAt: timestamp,
    });

    return this.buildHousehold(household.id)!;
  }

  async joinHouseholdByCode(
    userId: string,
    inviteCode: string,
    now: Date = new Date(),
  ): Promise<JoinHouseholdResult> {
    if (this.householdMembers.has(userId)) {
      return { status: "already_member" };
    }

    const normalizedCode = inviteCode.trim().toUpperCase();
    const target = Array.from(this.households.values()).find(
      (item) => item.inviteCode.toUpperCase() === normalizedCode,
    );
    if (!target) {
      return { status: "not_found" };
    }

    const currentMemberCount = Array.from(
      this.householdMembers.values(),
    ).filter((member) => member.householdId === target.id).length;

    if (currentMemberCount >= 2) {
      return { status: "full" };
    }

    this.householdMembers.set(userId, {
      householdId: target.id,
      userId,
      role: "member",
      joinedAt: now.toISOString(),
    });

    return {
      status: "joined",
      household: this.buildHousehold(target.id)!,
    };
  }

  async leaveHousehold(userId: string): Promise<boolean> {
    const membership = this.householdMembers.get(userId);
    if (!membership) {
      return false;
    }

    this.householdMembers.delete(userId);
    const hasRemaining = Array.from(this.householdMembers.values()).some(
      (member) => member.householdId === membership.householdId,
    );
    if (!hasRemaining) {
      this.households.delete(membership.householdId);
    }
    return true;
  }

  async getProfile(userId: string): Promise<Profile | null> {
    const profile = this.profiles.get(userId);
    return profile ? { ...profile } : null;
  }

  async upsertProfile(profile: Profile): Promise<Profile> {
    const copy = { ...profile };
    this.profiles.set(profile.userId, copy);
    return { ...copy };
  }

  async listCategories(userId: string): Promise<Category[]> {
    return this.listCategoriesForUsers([userId]);
  }

  async listCategoriesForUsers(userIds: readonly string[]): Promise<Category[]> {
    if (userIds.length === 0) {
      return [];
    }
    const allowed = new Set(userIds);
    return Array.from(this.categories.values())
      .filter((category) => allowed.has(category.userId))
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((category) => ({
        ...category,
        monthlyLimitCents: category.monthlyLimitCents ?? null,
      }));
  }

  async createCategories(
    userId: string,
    inputs: readonly CreateCategoryInput[],
    now: Date = new Date(),
  ): Promise<Category[]> {
    const existingNames = new Set(
      Array.from(this.categories.values())
        .filter((category) => category.userId === userId)
        .map((category) => category.name.trim().toLowerCase()),
    );

    const timestamp = now.toISOString();
    const created: Category[] = [];

    for (const input of inputs) {
      const normalized = input.name.trim().toLowerCase();
      if (existingNames.has(normalized)) {
        throw new Error(
          `Categoria "${input.name}" já existe para este usuário.`,
        );
      }
      existingNames.add(normalized);

      const category: Category = {
        id: crypto.randomUUID(),
        userId,
        name: input.name.trim(),
        icon: input.icon,
        flavor: input.flavor,
        isDefault: input.isDefault,
        sortOrder: input.sortOrder,
        monthlyLimitCents: input.monthlyLimitCents ?? null,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      this.categories.set(category.id, category);
      created.push({ ...category });
    }

    return created;
  }

  async countEntriesByCategory(userId: string): Promise<Record<string, number>> {
    const counts: Record<string, number> = {};
    for (const entry of this.entries.values()) {
      if (entry.userId !== userId) {
        continue;
      }
      const categoryIds = new Set<string>();
      const splits = this.entrySplits.get(entry.id);
      if (splits && splits.length > 0) {
        for (const split of splits) {
          categoryIds.add(split.categoryId);
        }
      }
      if (entry.categoryId) {
        categoryIds.add(entry.categoryId);
      }
      for (const catId of categoryIds) {
        counts[catId] = (counts[catId] ?? 0) + 1;
      }
    }
    return counts;
  }

  async countRecurrencesByCategory(
    userId: string,
  ): Promise<Record<string, number>> {
    return tallyByCategory(this.recurrences.values(), userId);
  }

  async updateCategory(
    userId: string,
    categoryId: string,
    patch: UpdateCategoryPatch,
    now: Date = new Date(),
  ): Promise<Category | null> {
    const existing = this.categories.get(categoryId);
    if (!existing || existing.userId !== userId) {
      return null;
    }

    const nextName =
      patch.name !== undefined ? patch.name.trim() : existing.name;
    const normalized = nextName.toLowerCase();
    for (const candidate of this.categories.values()) {
      if (
        candidate.userId === userId &&
        candidate.id !== categoryId &&
        candidate.name.trim().toLowerCase() === normalized
      ) {
        throw new Error(
          `Categoria "${nextName}" já existe para este usuário.`,
        );
      }
    }

    const updated: Category = {
      ...existing,
      name: nextName,
      icon: patch.icon ?? existing.icon,
      flavor: patch.flavor ?? existing.flavor,
      monthlyLimitCents:
        patch.monthlyLimitCents !== undefined
          ? patch.monthlyLimitCents
          : (existing.monthlyLimitCents ?? null),
      updatedAt: now.toISOString(),
    };
    this.categories.set(categoryId, updated);
    return { ...updated };
  }

  async reassignAndDeleteCategory(
    userId: string,
    categoryId: string,
    targetCategoryId: string | null,
    now: Date = new Date(),
  ): Promise<{ deleted: boolean; movedEntriesCount: number }> {
    const existing = this.categories.get(categoryId);
    if (!existing || existing.userId !== userId) {
      return { deleted: false, movedEntriesCount: 0 };
    }

    const timestamp = now.toISOString();
    let movedEntriesCount = 0;

    for (const [id, entry] of this.entries.entries()) {
      if (entry.userId !== userId) {
        continue;
      }
      const existingSplits = this.entrySplits.get(id);
      const hasMatchingSplit = Boolean(
        existingSplits?.some((split) => split.categoryId === categoryId),
      );
      if (entry.categoryId !== categoryId && !hasMatchingSplit) {
        continue;
      }
      if (targetCategoryId === null) {
        throw new Error(
          "Não é possível excluir categoria com lançamentos vinculados sem reatribuição.",
        );
      }

      let nextCategoryId =
        entry.categoryId === categoryId ? targetCategoryId : entry.categoryId;

      if (existingSplits && existingSplits.length > 0 && hasMatchingSplit) {
        const mergedByCategory = new Map<string, StoredEntrySplit>();
        for (const split of existingSplits) {
          const mappedCategoryId =
            split.categoryId === categoryId
              ? targetCategoryId
              : split.categoryId;
          const prev = mergedByCategory.get(mappedCategoryId);
          if (prev) {
            mergedByCategory.set(mappedCategoryId, {
              ...prev,
              amountCents: prev.amountCents + split.amountCents,
              updatedAt: timestamp,
            });
          } else {
            mergedByCategory.set(mappedCategoryId, {
              ...split,
              categoryId: mappedCategoryId,
              updatedAt: timestamp,
            });
          }
        }
        const remaining = Array.from(mergedByCategory.values());
        if (remaining.length <= 1) {
          nextCategoryId = remaining[0]?.categoryId ?? targetCategoryId;
          this.entrySplits.delete(id);
        } else {
          this.entrySplits.set(id, remaining);
          const primary = remaining.reduce((best, current) =>
            current.amountCents > best.amountCents ? current : best,
          );
          nextCategoryId = primary.categoryId;
        }
      }

      this.entries.set(id, {
        ...entry,
        categoryId: nextCategoryId,
        updatedAt: timestamp,
      });
      movedEntriesCount += 1;
    }

    for (const [id, recurrence] of this.recurrences.entries()) {
      if (recurrence.userId === userId && recurrence.categoryId === categoryId) {
        if (targetCategoryId === null) {
          throw new Error(
            "Não é possível excluir categoria com recorrências vinculadas sem reatribuição.",
          );
        }
        this.recurrences.set(id, {
          ...recurrence,
          categoryId: targetCategoryId,
          updatedAt: timestamp,
        });
        movedEntriesCount += 1;
      }
    }

    this.categories.delete(categoryId);
    return { deleted: true, movedEntriesCount };
  }

  async listCards(userId: string): Promise<Card[]> {
    return this.listCardsForUsers([userId]);
  }

  async listCardsForUsers(userIds: readonly string[]): Promise<Card[]> {
    if (userIds.length === 0) {
      return [];
    }
    const allowed = new Set(userIds);
    return Array.from(this.cards.values())
      .filter((card) => allowed.has(card.userId))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
      .map((card) => ({ ...card }));
  }

  async countEntriesByCard(userId: string): Promise<Record<string, number>> {
    const counts: Record<string, number> = {};
    for (const entry of this.entries.values()) {
      if (entry.userId !== userId || !entry.cardId) {
        continue;
      }
      counts[entry.cardId] = (counts[entry.cardId] ?? 0) + 1;
    }
    return counts;
  }

  async createCard(
    userId: string,
    input: CreateCardInput,
    now: Date = new Date(),
  ): Promise<Card> {
    const normalized = input.name.trim().toLowerCase();
    for (const candidate of this.cards.values()) {
      if (
        candidate.userId === userId &&
        candidate.name.trim().toLowerCase() === normalized
      ) {
        throw new Error(`Cartão "${input.name}" já existe para este usuário.`);
      }
    }

    const timestamp = now.toISOString();
    const card: Card = {
      id: crypto.randomUUID(),
      userId,
      name: input.name.trim(),
      color: input.color,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    this.cards.set(card.id, card);
    return { ...card };
  }

  async updateCard(
    userId: string,
    cardId: string,
    patch: UpdateCardPatch,
    now: Date = new Date(),
  ): Promise<Card | null> {
    const existing = this.cards.get(cardId);
    if (!existing || existing.userId !== userId) {
      return null;
    }

    const nextName =
      patch.name !== undefined ? patch.name.trim() : existing.name;
    const normalized = nextName.toLowerCase();
    for (const candidate of this.cards.values()) {
      if (
        candidate.userId === userId &&
        candidate.id !== cardId &&
        candidate.name.trim().toLowerCase() === normalized
      ) {
        throw new Error(`Cartão "${nextName}" já existe para este usuário.`);
      }
    }

    const updated: Card = {
      ...existing,
      name: nextName,
      color: patch.color ?? existing.color,
      updatedAt: now.toISOString(),
    };
    this.cards.set(cardId, updated);
    return { ...updated };
  }

  async unlinkAndDeleteCard(
    userId: string,
    cardId: string,
    now: Date = new Date(),
  ): Promise<{ deleted: boolean; unlinkedEntriesCount: number }> {
    const existing = this.cards.get(cardId);
    if (!existing || existing.userId !== userId) {
      return { deleted: false, unlinkedEntriesCount: 0 };
    }

    const timestamp = now.toISOString();
    let unlinkedEntriesCount = 0;

    for (const [id, entry] of this.entries.entries()) {
      if (entry.userId === userId && entry.cardId === cardId) {
        this.entries.set(id, {
          ...entry,
          cardId: null,
          updatedAt: timestamp,
        });
        unlinkedEntriesCount += 1;
      }
    }

    for (const [id, recurrence] of this.recurrences.entries()) {
      if (recurrence.userId === userId && recurrence.cardId === cardId) {
        this.recurrences.set(id, {
          ...recurrence,
          cardId: null,
          updatedAt: timestamp,
        });
        unlinkedEntriesCount += 1;
      }
    }

    this.cards.delete(cardId);
    return { deleted: true, unlinkedEntriesCount };
  }

  async listEntriesByCompetencia(
    userId: string,
    competencia: Competencia,
  ): Promise<Entry[]> {
    return Array.from(this.entries.values())
      .filter(
        (entry) =>
          entry.userId === userId && entry.competencia === competencia,
      )
      .map((entry) => this.hydrateEntry(entry));
  }

  async listEntriesByCompetenciasForUsers(
    userIds: readonly string[],
    competencias: readonly Competencia[],
  ): Promise<Entry[]> {
    if (userIds.length === 0 || competencias.length === 0) {
      return [];
    }
    const allowedUsers = new Set(userIds);
    const allowedCompetencias = new Set(competencias);
    return Array.from(this.entries.values())
      .filter(
        (entry) =>
          allowedUsers.has(entry.userId) &&
          allowedCompetencias.has(entry.competencia),
      )
      .map((entry) => ({ ...entry }));
  }

  async listEntriesByDateRange(
    userIds: readonly string[],
    fromIso: string,
    toIso: string,
  ): Promise<Entry[]> {
    if (userIds.length === 0) {
      return [];
    }
    const allowed = new Set(userIds);
    const fromDate = fromIso.slice(0, 10);
    const toDate = toIso.slice(0, 10);
    return Array.from(this.entries.values())
      .filter(
        (entry) =>
          allowed.has(entry.userId) &&
          entry.occurredOn >= fromDate &&
          entry.occurredOn <= toDate,
      )
      .sort(
        (a, b) =>
          b.occurredOn.localeCompare(a.occurredOn) ||
          b.createdAt.localeCompare(a.createdAt),
      )
      .map((entry) => this.hydrateEntry(entry));
  }

  async findEntryByExternalId(
    userId: string,
    externalSource: string,
    externalId: string,
  ): Promise<Entry | null> {
    for (const entry of this.entries.values()) {
      if (
        entry.userId === userId &&
        entry.externalSource === externalSource &&
        entry.externalId === externalId
      ) {
        return this.hydrateEntry(entry);
      }
    }
    return null;
  }

  async listEntriesByExternalIds(
    userId: string,
    externalSource: string,
    externalIds: readonly string[],
  ): Promise<Entry[]> {
    if (externalIds.length === 0) {
      return [];
    }
    const idSet = new Set(externalIds);
    const results: Entry[] = [];
    for (const entry of this.entries.values()) {
      if (
        entry.userId === userId &&
        entry.externalSource === externalSource &&
        entry.externalId != null &&
        idSet.has(entry.externalId)
      ) {
        results.push(this.hydrateEntry(entry));
      }
    }
    return results;
  }

  async listEntriesByExternalSource(
    userId: string,
    externalSource: string,
  ): Promise<Entry[]> {
    const results: Entry[] = [];
    for (const entry of this.entries.values()) {
      if (
        entry.userId === userId &&
        entry.externalSource === externalSource
      ) {
        results.push(this.hydrateEntry(entry));
      }
    }
    return results;
  }

  async createEntry(
    userId: string,
    input: CreateEntryInput,
    now: Date = new Date(),
  ): Promise<Entry> {
    if (input.recurrenceId != null && input.recurrenceMonth != null) {
      for (const existing of this.entries.values()) {
        if (
          existing.userId === userId &&
          existing.recurrenceId === input.recurrenceId &&
          existing.recurrenceMonth === input.recurrenceMonth
        ) {
          return { ...existing };
        }
      }
    }

    if (input.externalSource != null && input.externalId != null) {
      const existingExternal = await this.findEntryByExternalId(
        userId,
        input.externalSource,
        input.externalId,
      );
      if (existingExternal) {
        return existingExternal;
      }
    }

    const timestamp = now.toISOString();
    const entry: Entry = {
      id: crypto.randomUUID(),
      userId,
      kind: input.kind,
      amountCents: input.amountCents,
      occurredOn: input.occurredOn,
      competencia: input.competencia,
      description: input.description.trim(),
      ...(input.originalDescription !== undefined
        ? { originalDescription: input.originalDescription }
        : {}),
      categoryId: input.categoryId,
      cardId: input.cardId,
      recurrenceId: input.recurrenceId ?? null,
      recurrenceMonth: input.recurrenceMonth ?? null,
      ...(input.externalSource !== undefined
        ? { externalSource: input.externalSource }
        : {}),
      ...(input.externalId !== undefined
        ? { externalId: input.externalId }
        : {}),
      ...(input.isIgnored !== undefined ? { isIgnored: input.isIgnored } : {}),
      ...(input.ignoreReason !== undefined
        ? { ignoreReason: input.ignoreReason }
        : {}),
      ...(input.manualOverride !== undefined
        ? { manualOverride: input.manualOverride }
        : {}),
      ...(input.pluggyAccountId !== undefined
        ? { pluggyAccountId: input.pluggyAccountId }
        : {}),
      ...(input.pluggyBillId !== undefined
        ? { pluggyBillId: input.pluggyBillId }
        : {}),
      ...(input.installmentNumber !== undefined
        ? { installmentNumber: input.installmentNumber }
        : {}),
      ...(input.totalInstallments !== undefined
        ? { totalInstallments: input.totalInstallments }
        : {}),
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    this.entries.set(entry.id, entry);
    return { ...entry };
  }

  async createEntriesBulk(
    userId: string,
    inputs: readonly CreateEntryInput[],
    now: Date = new Date(),
  ): Promise<Entry[]> {
    if (inputs.length === 0) {
      return [];
    }
    const created: Entry[] = [];
    for (const input of inputs) {
      created.push(await this.createEntry(userId, input, now));
    }
    return created;
  }

  async getEntryById(userId: string, entryId: string): Promise<Entry | null> {
    return this.getEntryByIdForUsers([userId], entryId);
  }

  async getEntryByIdForUsers(
    userIds: readonly string[],
    entryId: string,
  ): Promise<Entry | null> {
    if (userIds.length === 0) {
      return null;
    }
    const entry = this.entries.get(entryId);
    if (!entry || !userIds.includes(entry.userId)) {
      return null;
    }
    return this.hydrateEntry(entry);
  }

  async updateEntry(
    userId: string,
    entryId: string,
    patch: UpdateEntryStoragePatch,
    now: Date = new Date(),
  ): Promise<Entry | null> {
    const existing = this.entries.get(entryId);
    if (!existing || existing.userId !== userId) {
      return null;
    }

    const updated: Entry = {
      ...existing,
      ...(patch.amountCents !== undefined
        ? { amountCents: patch.amountCents }
        : {}),
      ...(patch.occurredOn !== undefined
        ? { occurredOn: patch.occurredOn }
        : {}),
      ...(patch.competencia !== undefined
        ? { competencia: patch.competencia }
        : {}),
      ...(patch.description !== undefined
        ? { description: patch.description.trim() }
        : {}),
      ...(patch.originalDescription !== undefined
        ? { originalDescription: patch.originalDescription }
        : {}),
      ...(patch.categoryId !== undefined
        ? { categoryId: patch.categoryId }
        : {}),
      ...(patch.cardId !== undefined ? { cardId: patch.cardId } : {}),
      ...(patch.recurrenceId !== undefined
        ? { recurrenceId: patch.recurrenceId }
        : {}),
      ...(patch.recurrenceMonth !== undefined
        ? { recurrenceMonth: patch.recurrenceMonth }
        : {}),
      ...(patch.isIgnored !== undefined ? { isIgnored: patch.isIgnored } : {}),
      ...(patch.ignoreReason !== undefined
        ? { ignoreReason: patch.ignoreReason }
        : {}),
      ...(patch.manualOverride !== undefined
        ? { manualOverride: patch.manualOverride }
        : {}),
      ...(patch.reviewedAt !== undefined ? { reviewedAt: patch.reviewedAt } : {}),
      ...(patch.pluggyAccountId !== undefined
        ? { pluggyAccountId: patch.pluggyAccountId }
        : {}),
      ...(patch.pluggyBillId !== undefined
        ? { pluggyBillId: patch.pluggyBillId }
        : {}),
      ...(patch.installmentNumber !== undefined
        ? { installmentNumber: patch.installmentNumber }
        : {}),
      ...(patch.totalInstallments !== undefined
        ? { totalInstallments: patch.totalInstallments }
        : {}),
      updatedAt: now.toISOString(),
    };
    this.entries.set(entryId, updated);
    return this.hydrateEntry(updated);
  }

  async updateEntriesBulk(
    userId: string,
    updates: ReadonlyArray<{ existing: Entry; patch: UpdateEntryStoragePatch }>,
    now: Date = new Date(),
  ): Promise<Entry[]> {
    if (updates.length === 0) {
      return [];
    }
    const updatedList: Entry[] = [];
    for (const { existing, patch } of updates) {
      const updated = await this.updateEntry(userId, existing.id, patch, now);
      if (updated) {
        updatedList.push(updated);
      }
    }
    return updatedList;
  }

  async markEntriesIgnoredBulk(
    userId: string,
    entryIds: readonly string[],
    ignoreReason: string,
    now: Date = new Date(),
  ): Promise<number> {
    if (entryIds.length === 0) {
      return 0;
    }
    const timestamp = now.toISOString();
    let count = 0;
    for (const id of entryIds) {
      const existing = this.entries.get(id);
      if (!existing || existing.userId !== userId) {
        continue;
      }
      this.entries.set(id, {
        ...existing,
        isIgnored: true,
        ignoreReason,
        updatedAt: timestamp,
      });
      count += 1;
    }
    return count;
  }

  async deleteEntry(userId: string, entryId: string): Promise<boolean> {
    const existing = this.entries.get(entryId);
    if (!existing || existing.userId !== userId) {
      return false;
    }
    this.entries.delete(entryId);
    this.entrySplits.delete(entryId);
    return true;
  }

  async replaceEntrySplits(
    userId: string,
    entryId: string,
    splits: readonly EntrySplit[],
    now: Date = new Date(),
  ): Promise<EntrySplit[]> {
    const existing = this.entries.get(entryId);
    if (!existing || existing.userId !== userId) {
      return [];
    }
    if (splits.length < 2) {
      this.entrySplits.delete(entryId);
      return [];
    }
    const timestamp = now.toISOString();
    const stored: StoredEntrySplit[] = splits.map((split) => ({
      id: split.id ?? crypto.randomUUID(),
      entryId,
      userId,
      categoryId: split.categoryId,
      amountCents: split.amountCents,
      createdAt: timestamp,
      updatedAt: timestamp,
    }));
    this.entrySplits.set(entryId, stored);
    return stored.map(({ id, categoryId, amountCents }) => ({
      id,
      categoryId,
      amountCents,
    }));
  }

  async listRecurrences(userId: string): Promise<Recurrence[]> {
    return Array.from(this.recurrences.values())
      .filter((recurrence) => recurrence.userId === userId)
      .map((recurrence) => ({ ...recurrence }));
  }

  async getRecurrenceById(
    userId: string,
    recurrenceId: string,
  ): Promise<Recurrence | null> {
    const recurrence = this.recurrences.get(recurrenceId);
    if (!recurrence || recurrence.userId !== userId) {
      return null;
    }
    return { ...recurrence };
  }

  async createRecurrence(
    userId: string,
    input: CreateRecurrenceInput,
    now: Date = new Date(),
  ): Promise<Recurrence> {
    const timestamp = now.toISOString();
    const recurrence: Recurrence = {
      id: crypto.randomUUID(),
      userId,
      kind: input.kind,
      amountCents: input.amountCents,
      description: input.description.trim(),
      categoryId: input.categoryId,
      cardId: input.cardId,
      dayOfMonth: input.dayOfMonth,
      startMonth: input.startMonth,
      endMonth: input.endMonth ?? null,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    this.recurrences.set(recurrence.id, recurrence);
    return { ...recurrence };
  }

  async updateRecurrence(
    userId: string,
    recurrenceId: string,
    patch: UpdateRecurrencePatch,
    now: Date = new Date(),
  ): Promise<Recurrence | null> {
    const existing = this.recurrences.get(recurrenceId);
    if (!existing || existing.userId !== userId) {
      return null;
    }
    const nextStartMonth = patch.startMonth ?? existing.startMonth;
    const nextEndMonth =
      patch.endMonth !== undefined ? patch.endMonth : existing.endMonth;
    if (nextEndMonth !== null && nextEndMonth < nextStartMonth) {
      throw new Error(
        `Violação de integridade: endMonth (${nextEndMonth}) menor que startMonth (${nextStartMonth}).`,
      );
    }

    const updated: Recurrence = {
      ...existing,
      ...(patch.amountCents !== undefined
        ? { amountCents: patch.amountCents }
        : {}),
      ...(patch.description !== undefined
        ? { description: patch.description.trim() }
        : {}),
      ...(patch.categoryId !== undefined
        ? { categoryId: patch.categoryId }
        : {}),
      ...(patch.cardId !== undefined ? { cardId: patch.cardId } : {}),
      ...(patch.dayOfMonth !== undefined
        ? { dayOfMonth: patch.dayOfMonth }
        : {}),
      startMonth: nextStartMonth,
      endMonth: nextEndMonth,
      updatedAt: now.toISOString(),
    };
    this.recurrences.set(recurrenceId, updated);
    return { ...updated };
  }

  async deleteRecurrence(
    userId: string,
    recurrenceId: string,
  ): Promise<boolean> {
    const existing = this.recurrences.get(recurrenceId);
    if (!existing || existing.userId !== userId) {
      return false;
    }
    this.recurrences.delete(recurrenceId);
    for (const [id, exception] of this.recurrenceExceptions.entries()) {
      if (exception.userId === userId && exception.recurrenceId === recurrenceId) {
        this.recurrenceExceptions.delete(id);
      }
    }
    for (const [id, entry] of this.entries.entries()) {
      if (entry.userId === userId && entry.recurrenceId === recurrenceId) {
        this.entries.set(id, {
          ...entry,
          recurrenceId: null,
          recurrenceMonth: null,
        });
      }
    }
    return true;
  }

  async listRecurrenceExceptions(
    userId: string,
    competencia: Competencia,
  ): Promise<RecurrenceException[]> {
    return Array.from(this.recurrenceExceptions.values())
      .filter(
        (exception) =>
          exception.userId === userId && exception.competencia === competencia,
      )
      .map((exception) => ({ ...exception }));
  }

  async upsertRecurrenceException(
    userId: string,
    input: UpsertRecurrenceExceptionInput,
    now: Date = new Date(),
  ): Promise<RecurrenceException> {
    for (const [id, existing] of this.recurrenceExceptions.entries()) {
      if (
        existing.userId === userId &&
        existing.recurrenceId === input.recurrenceId &&
        existing.competencia === input.competencia
      ) {
        const updated: RecurrenceException = {
          ...existing,
          action: input.action,
          overrideEntryId: input.overrideEntryId,
        };
        this.recurrenceExceptions.set(id, updated);
        return { ...updated };
      }
    }

    const created: RecurrenceException = {
      id: crypto.randomUUID(),
      userId,
      recurrenceId: input.recurrenceId,
      competencia: input.competencia,
      action: input.action,
      overrideEntryId: input.overrideEntryId,
      createdAt: now.toISOString(),
    };
    this.recurrenceExceptions.set(created.id, created);
    return { ...created };
  }

  async deleteRecurrenceEntriesFromMonth(
    userId: string,
    recurrenceId: string,
    fromCompetencia: Competencia,
    excludeEntryId?: string,
  ): Promise<number> {
    let deletedCount = 0;
    for (const [id, entry] of this.entries.entries()) {
      if (
        entry.userId === userId &&
        entry.recurrenceId === recurrenceId &&
        entry.recurrenceMonth !== null &&
        entry.recurrenceMonth >= fromCompetencia &&
        id !== excludeEntryId
      ) {
        this.entries.delete(id);
        this.entrySplits.delete(id);
        deletedCount += 1;
      }
    }
    return deletedCount;
  }

  async deleteRecurrenceExceptionsFromMonth(
    userId: string,
    recurrenceId: string,
    fromCompetencia: Competencia,
  ): Promise<number> {
    let deletedCount = 0;
    for (const [id, exception] of this.recurrenceExceptions.entries()) {
      if (
        exception.userId === userId &&
        exception.recurrenceId === recurrenceId &&
        exception.competencia >= fromCompetencia
      ) {
        this.recurrenceExceptions.delete(id);
        deletedCount += 1;
      }
    }
    return deletedCount;
  }

  async listPluggyConnections(userId: string): Promise<PluggyConnectionRecord[]> {
    return Array.from(this.pluggyConnections.values())
      .filter((conn) => conn.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((conn) => ({ ...conn }));
  }

  async getPluggyConnectionById(
    userId: string,
    connectionId: string,
  ): Promise<PluggyConnectionRecord | null> {
    const conn = this.pluggyConnections.get(connectionId);
    if (!conn || conn.userId !== userId) {
      return null;
    }
    return { ...conn };
  }

  async findPluggyConnectionsByItemId(
    pluggyItemId: string,
  ): Promise<PluggyConnectionRecord[]> {
    const matches: PluggyConnectionRecord[] = [];
    for (const conn of this.pluggyConnections.values()) {
      if (conn.pluggyItemId === pluggyItemId) {
        matches.push({ ...conn });
      }
    }
    return matches;
  }

  async listAllActivePluggyConnections(): Promise<PluggyConnectionRecord[]> {
    return Array.from(this.pluggyConnections.values()).map((conn) => ({
      ...conn,
    }));
  }

  async createPluggyConnection(
    userId: string,
    input: CreatePluggyConnectionStorageInput,
    now: Date = new Date(),
  ): Promise<PluggyConnectionRecord> {
    for (const candidate of this.pluggyConnections.values()) {
      if (
        candidate.userId === userId &&
        candidate.pluggyItemId === input.pluggyItemId
      ) {
        throw new Error("CONNECTION_DUPLICATE");
      }
    }

    const timestamp = now.toISOString();
    const record: PluggyConnectionRecord = {
      id: crypto.randomUUID(),
      userId,
      pluggyItemId: input.pluggyItemId,
      label: input.label.trim(),
      institutionName: input.institutionName.trim(),
      pluggyClientId: input.pluggyClientId.trim(),
      encryptedClientSecret: input.encryptedClientSecret,
      secretIv: input.secretIv,
      status: input.status ?? "active",
      lastSyncedAt: input.lastSyncedAt ?? null,
      lastError: input.lastError ?? null,
      bankUpdatedAt: input.bankUpdatedAt ?? null,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    this.pluggyConnections.set(record.id, record);
    return { ...record };
  }

  async updatePluggyConnection(
    userId: string,
    connectionId: string,
    patch: UpdatePluggyConnectionStoragePatch,
    now: Date = new Date(),
  ): Promise<PluggyConnectionRecord | null> {
    const existing = this.pluggyConnections.get(connectionId);
    if (!existing || existing.userId !== userId) {
      return null;
    }

    const updated: PluggyConnectionRecord = {
      ...existing,
      ...(patch.label !== undefined ? { label: patch.label.trim() } : {}),
      ...(patch.institutionName !== undefined
        ? { institutionName: patch.institutionName.trim() }
        : {}),
      ...(patch.pluggyClientId !== undefined
        ? { pluggyClientId: patch.pluggyClientId.trim() }
        : {}),
      ...(patch.encryptedClientSecret !== undefined
        ? { encryptedClientSecret: patch.encryptedClientSecret }
        : {}),
      ...(patch.secretIv !== undefined ? { secretIv: patch.secretIv } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.lastSyncedAt !== undefined
        ? { lastSyncedAt: patch.lastSyncedAt }
        : {}),
      ...(patch.lastError !== undefined ? { lastError: patch.lastError } : {}),
      ...(patch.bankUpdatedAt !== undefined
        ? { bankUpdatedAt: patch.bankUpdatedAt }
        : {}),
      updatedAt: now.toISOString(),
    };
    this.pluggyConnections.set(connectionId, updated);
    return { ...updated };
  }

  async deletePluggyConnection(
    userId: string,
    connectionId: string,
  ): Promise<boolean> {
    const existing = this.pluggyConnections.get(connectionId);
    if (!existing || existing.userId !== userId) {
      return false;
    }

    const deletedAccountIds = new Set<string>();
    for (const [accountId, account] of this.pluggyAccounts.entries()) {
      if (account.userId === userId && account.connectionId === connectionId) {
        this.pluggyAccounts.delete(accountId);
        deletedAccountIds.add(accountId);
      }
    }

    if (deletedAccountIds.size > 0) {
      for (const [entryId, entry] of this.entries.entries()) {
        if (
          entry.pluggyAccountId &&
          deletedAccountIds.has(entry.pluggyAccountId)
        ) {
          this.entries.set(entryId, { ...entry, pluggyAccountId: null });
        }
      }
    }

    this.pluggyConnections.delete(connectionId);
    return true;
  }

  async listPluggyAccountsByConnection(
    userId: string,
    connectionId: string,
  ): Promise<PluggyAccount[]> {
    return Array.from(this.pluggyAccounts.values())
      .filter(
        (account) =>
          account.userId === userId && account.connectionId === connectionId,
      )
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
      .map((account) => ({ ...account }));
  }

  async listPluggyAccountsForUsers(
    userIds: readonly string[],
  ): Promise<PluggyAccount[]> {
    if (userIds.length === 0) {
      return [];
    }
    const allowed = new Set(userIds);
    return Array.from(this.pluggyAccounts.values())
      .filter((account) => allowed.has(account.userId))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
      .map((account) => ({ ...account }));
  }

  async upsertPluggyAccount(
    userId: string,
    input: UpsertPluggyAccountStorageInput,
    now: Date = new Date(),
  ): Promise<PluggyAccount> {
    const timestamp = now.toISOString();
    for (const [id, existing] of this.pluggyAccounts.entries()) {
      if (
        existing.userId === userId &&
        existing.pluggyAccountId === input.pluggyAccountId
      ) {
        const updated: PluggyAccount = {
          ...existing,
          connectionId: input.connectionId,
          type: input.type,
          subtype: input.subtype,
          name: input.name,
          numberMask: input.numberMask,
          balanceCents: input.balanceCents,
          currencyCode: input.currencyCode,
          cardId: input.cardId !== undefined ? input.cardId : existing.cardId,
          syncEnabled:
            input.syncEnabled !== undefined
              ? input.syncEnabled
              : existing.syncEnabled,
          updatedAt: timestamp,
        };
        this.pluggyAccounts.set(id, updated);
        return { ...updated };
      }
    }

    const created: PluggyAccount = {
      id: crypto.randomUUID(),
      userId,
      connectionId: input.connectionId,
      pluggyAccountId: input.pluggyAccountId,
      type: input.type,
      subtype: input.subtype,
      name: input.name,
      numberMask: input.numberMask,
      balanceCents: input.balanceCents,
      currencyCode: input.currencyCode,
      cardId: input.cardId ?? null,
      syncEnabled: input.syncEnabled ?? true,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    this.pluggyAccounts.set(created.id, created);
    return { ...created };
  }

  async updatePluggyAccount(
    userId: string,
    accountId: string,
    patch: UpdatePluggyAccountStoragePatch,
    now: Date = new Date(),
  ): Promise<PluggyAccount | null> {
    const existing = this.pluggyAccounts.get(accountId);
    if (!existing || existing.userId !== userId) {
      return null;
    }

    const updated: PluggyAccount = {
      ...existing,
      ...(patch.syncEnabled !== undefined
        ? { syncEnabled: patch.syncEnabled }
        : {}),
      ...(patch.cardId !== undefined ? { cardId: patch.cardId } : {}),
      updatedAt: now.toISOString(),
    };
    this.pluggyAccounts.set(accountId, updated);
    return { ...updated };
  }

  async listPluggyCategoryRulesForUsers(
    userIds: readonly string[],
  ): Promise<PluggyCategoryRule[]> {
    if (userIds.length === 0) {
      return [];
    }
    const allowed = new Set(userIds);
    return Array.from(this.pluggyCategoryRules.values())
      .filter((rule) => allowed.has(rule.userId))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((rule) => ({ ...rule }));
  }

  async upsertPluggyCategoryRule(
    userId: string,
    matchPattern: string,
    categoryId: string | null | undefined,
    now: Date = new Date(),
    customDescription?: string | null | undefined,
  ): Promise<PluggyCategoryRule> {
    const trimmed = matchPattern.trim();
    const normalized = trimmed.toLowerCase();
    const normalizedCustom =
      customDescription === undefined
        ? undefined
        : customDescription === null
          ? null
          : customDescription.trim() || null;

    for (const [id, existing] of this.pluggyCategoryRules.entries()) {
      if (
        existing.userId === userId &&
        existing.matchPattern.trim().toLowerCase() === normalized
      ) {
        const nextCategoryId =
          categoryId !== undefined ? categoryId : existing.categoryId;
        const nextCustomDescription =
          normalizedCustom !== undefined
            ? normalizedCustom
            : (existing.customDescription ?? null);
        const updated: PluggyCategoryRule = {
          ...existing,
          matchPattern: trimmed,
          categoryId: nextCategoryId,
          ...(nextCustomDescription !== null
            ? { customDescription: nextCustomDescription }
            : { customDescription: null }),
        };
        this.pluggyCategoryRules.set(id, updated);
        return { ...updated };
      }
    }

    const created: PluggyCategoryRule = {
      id: crypto.randomUUID(),
      userId,
      matchPattern: trimmed,
      categoryId: categoryId ?? null,
      customDescription: normalizedCustom ?? null,
      createdAt: now.toISOString(),
    };
    this.pluggyCategoryRules.set(created.id, created);
    return { ...created };
  }

  async deletePluggyCategoryRule(
    userId: string,
    ruleId: string,
  ): Promise<boolean> {
    const existing = this.pluggyCategoryRules.get(ruleId);
    if (!existing || existing.userId !== userId) {
      return false;
    }
    this.pluggyCategoryRules.delete(ruleId);
    return true;
  }

  async listReservesForUsers(userIds: readonly string[]): Promise<Reserve[]> {
    const allowed = new Set(userIds);
    return Array.from(this.reserves.values())
      .filter((r) => allowed.has(r.userId))
      .sort(
        (a, b) =>
          b.balanceCents - a.balanceCents ||
          a.name.localeCompare(b.name, "pt-BR"),
      )
      .map((r) => ({ ...r }));
  }

  async getReserveByIdForUsers(
    userIds: readonly string[],
    reserveId: string,
  ): Promise<Reserve | null> {
    const allowed = new Set(userIds);
    const found = this.reserves.get(reserveId);
    if (!found || !allowed.has(found.userId)) {
      return null;
    }
    return { ...found };
  }

  async createReserve(
    userId: string,
    input: CreateReserveStorageInput,
    now: Date = new Date(),
  ): Promise<Reserve> {
    const timestamp = now.toISOString();
    const created: Reserve = {
      id: crypto.randomUUID(),
      userId,
      connectionId: input.connectionId ?? null,
      externalSource: input.externalSource ?? null,
      externalId: input.externalId ?? null,
      name: input.name.trim(),
      customName: input.customName?.trim() || null,
      institutionName: (input.institutionName ?? "").trim(),
      investmentType: input.investmentType ?? "MANUAL",
      investmentSubtype: (input.investmentSubtype ?? "").trim(),
      rateLabel: (input.rateLabel ?? "").trim(),
      balanceCents: input.balanceCents,
      goalCents: input.goalCents ?? null,
      flavor: input.flavor ?? "ceu",
      isHidden: input.isHidden ?? false,
      syncedAt: input.syncedAt ?? null,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    this.reserves.set(created.id, created);
    return { ...created };
  }

  async upsertPluggyReservesBulk(
    userId: string,
    inputs: readonly UpsertPluggyReserveStorageInput[],
    now: Date = new Date(),
  ): Promise<Reserve[]> {
    const timestamp = now.toISOString();
    const results: Reserve[] = [];

    for (const input of inputs) {
      let existing: Reserve | undefined;
      for (const candidate of this.reserves.values()) {
        if (
          candidate.userId === userId &&
          candidate.externalSource === "pluggy" &&
          candidate.externalId === input.externalId
        ) {
          existing = candidate;
          break;
        }
      }

      if (existing) {
        const updated: Reserve = {
          ...existing,
          connectionId: input.connectionId,
          name: input.name.trim(),
          institutionName: input.institutionName.trim(),
          investmentType: input.investmentType,
          investmentSubtype: input.investmentSubtype.trim(),
          rateLabel: input.rateLabel.trim(),
          balanceCents: input.balanceCents,
          syncedAt: input.syncedAt,
          updatedAt: timestamp,
        };
        this.reserves.set(updated.id, updated);
        results.push({ ...updated });
      } else {
        const created: Reserve = {
          id: crypto.randomUUID(),
          userId,
          connectionId: input.connectionId,
          externalSource: "pluggy",
          externalId: input.externalId,
          name: input.name.trim(),
          customName: null,
          institutionName: input.institutionName.trim(),
          investmentType: input.investmentType,
          investmentSubtype: input.investmentSubtype.trim(),
          rateLabel: input.rateLabel.trim(),
          balanceCents: input.balanceCents,
          goalCents: null,
          flavor: input.flavor,
          isHidden: false,
          syncedAt: input.syncedAt,
          createdAt: timestamp,
          updatedAt: timestamp,
        };
        this.reserves.set(created.id, created);
        results.push({ ...created });
      }
    }

    return results;
  }

  async updateReserve(
    userId: string,
    reserveId: string,
    patch: UpdateReserveStoragePatch,
    now: Date = new Date(),
  ): Promise<Reserve | null> {
    const existing = this.reserves.get(reserveId);
    if (!existing || existing.userId !== userId) {
      return null;
    }
    const updated: Reserve = {
      ...existing,
      ...(patch.customName !== undefined
        ? { customName: patch.customName?.trim() || null }
        : {}),
      ...(patch.balanceCents !== undefined
        ? { balanceCents: patch.balanceCents }
        : {}),
      ...(patch.goalCents !== undefined ? { goalCents: patch.goalCents } : {}),
      ...(patch.flavor !== undefined ? { flavor: patch.flavor } : {}),
      ...(patch.institutionName !== undefined
        ? { institutionName: patch.institutionName.trim() }
        : {}),
      ...(patch.isHidden !== undefined ? { isHidden: patch.isHidden } : {}),
      updatedAt: now.toISOString(),
    };
    this.reserves.set(reserveId, updated);
    return { ...updated };
  }

  async deleteReserve(userId: string, reserveId: string): Promise<boolean> {
    const existing = this.reserves.get(reserveId);
    if (!existing || existing.userId !== userId) {
      return false;
    }
    this.reserves.delete(reserveId);
    return true;
  }

  seedCards(cards: readonly Card[]): void {
    for (const card of cards) {
      this.cards.set(card.id, { ...card });
    }
  }

  seedEntries(entries: readonly Entry[]): void {
    for (const entry of entries) {
      const { splits, ...rest } = entry;
      this.entries.set(entry.id, { ...rest });
      if (splits && splits.length >= 2) {
        this.entrySplits.set(
          entry.id,
          splits.map((split) => ({
            id: split.id ?? crypto.randomUUID(),
            entryId: entry.id,
            userId: entry.userId,
            categoryId: split.categoryId,
            amountCents: split.amountCents,
            createdAt: entry.createdAt,
            updatedAt: entry.updatedAt,
          })),
        );
      } else {
        this.entrySplits.delete(entry.id);
      }
    }
  }

  seedRecurrences(recurrences: readonly Recurrence[]): void {
    for (const recurrence of recurrences) {
      this.recurrences.set(recurrence.id, { ...recurrence });
    }
  }

  reset(): void {
    this.profiles.clear();
    this.households.clear();
    this.householdMembers.clear();
    this.categories.clear();
    this.cards.clear();
    this.entries.clear();
    this.entrySplits.clear();
    this.recurrences.clear();
    this.recurrenceExceptions.clear();
    this.pluggyConnections.clear();
    this.pluggyAccounts.clear();
    this.pluggyCategoryRules.clear();
    this.reserves.clear();
  }
}
