import type {
  Card,
  Category,
  CategoryFlavorId,
  Competencia,
  CreateCardInput,
  CreateCategoryInput,
  CreateEntryInput,
  CreateRecurrenceInput,
  Entry,
  EntrySplit,
  Household,
  PluggyAccount,
  PluggyAccountType,
  PluggyCategoryRule,
  PluggyConnectionRecord,
  PluggyConnectionStatus,
  Profile,
  Recurrence,
  RecurrenceException,
  Reserve,
  ReserveInvestmentType,
  UpdateCardPatch,
  UpdateCategoryPatch,
  UpdateEntryStoragePatch,
  UpdateRecurrencePatch,
  UpsertRecurrenceExceptionInput,
} from "../../shared/index.ts";

export interface AuthenticatedUser {
  id: string;
  email: string;
  displayName?: string;
}

export interface AuthAdapter {
  verifyToken(token: string): Promise<AuthenticatedUser | null>;
}

export type JoinHouseholdResult =
  | { status: "joined"; household: Household }
  | { status: "not_found" | "full" | "already_member" };

export interface CreatePluggyConnectionStorageInput {
  pluggyItemId: string;
  label: string;
  institutionName: string;
  pluggyClientId: string;
  encryptedClientSecret: string;
  secretIv: string;
  status?: PluggyConnectionStatus;
  lastSyncedAt?: string | null;
  lastError?: string | null;
  bankUpdatedAt?: string | null;
}

export interface UpdatePluggyConnectionStoragePatch {
  label?: string;
  institutionName?: string;
  pluggyClientId?: string;
  encryptedClientSecret?: string;
  secretIv?: string;
  status?: PluggyConnectionStatus;
  lastSyncedAt?: string | null;
  lastError?: string | null;
  bankUpdatedAt?: string | null;
}

export interface UpsertPluggyAccountStorageInput {
  connectionId: string;
  pluggyAccountId: string;
  type: PluggyAccountType;
  subtype: string;
  name: string;
  numberMask: string;
  balanceCents: number;
  currencyCode: string;
  cardId?: string | null;
  syncEnabled?: boolean;
}

export interface UpdatePluggyAccountStoragePatch {
  syncEnabled?: boolean;
  cardId?: string | null;
}

export interface CreateReserveStorageInput {
  connectionId?: string | null;
  externalSource?: "pluggy" | null;
  externalId?: string | null;
  name: string;
  customName?: string | null;
  institutionName?: string;
  investmentType?: ReserveInvestmentType;
  investmentSubtype?: string;
  rateLabel?: string;
  balanceCents: number;
  goalCents?: number | null;
  flavor?: CategoryFlavorId;
  isHidden?: boolean;
  syncedAt?: string | null;
}

export interface UpsertPluggyReserveStorageInput {
  connectionId: string;
  externalId: string;
  name: string;
  institutionName: string;
  investmentType: ReserveInvestmentType;
  investmentSubtype: string;
  rateLabel: string;
  balanceCents: number;
  flavor: CategoryFlavorId;
  syncedAt: string;
}

export interface UpdateReserveStoragePatch {
  customName?: string | null;
  balanceCents?: number;
  goalCents?: number | null;
  flavor?: CategoryFlavorId;
  institutionName?: string;
  isHidden?: boolean;
}

export interface StorageAdapter {
  getProfile(userId: string): Promise<Profile | null>;
  upsertProfile(profile: Profile): Promise<Profile>;
  getHouseholdForUser(userId: string): Promise<Household | null>;
  createHousehold(
    userId: string,
    name: string,
    inviteCode: string,
    now?: Date,
  ): Promise<Household>;
  joinHouseholdByCode(
    userId: string,
    inviteCode: string,
    now?: Date,
  ): Promise<JoinHouseholdResult>;
  leaveHousehold(userId: string): Promise<boolean>;
  listCategories(userId: string): Promise<Category[]>;
  listCategoriesForUsers(userIds: readonly string[]): Promise<Category[]>;
  createCategories(
    userId: string,
    categories: readonly CreateCategoryInput[],
    now?: Date,
  ): Promise<Category[]>;
  countEntriesByCategory(userId: string): Promise<Record<string, number>>;
  countRecurrencesByCategory(userId: string): Promise<Record<string, number>>;
  updateCategory(
    userId: string,
    categoryId: string,
    patch: UpdateCategoryPatch,
    now?: Date,
  ): Promise<Category | null>;
  reassignAndDeleteCategory(
    userId: string,
    categoryId: string,
    targetCategoryId: string | null,
    now?: Date,
  ): Promise<{ deleted: boolean; movedEntriesCount: number }>;
  listCards(userId: string): Promise<Card[]>;
  listCardsForUsers(userIds: readonly string[]): Promise<Card[]>;
  countEntriesByCard(userId: string): Promise<Record<string, number>>;
  createCard(
    userId: string,
    input: CreateCardInput,
    now?: Date,
  ): Promise<Card>;
  updateCard(
    userId: string,
    cardId: string,
    patch: UpdateCardPatch,
    now?: Date,
  ): Promise<Card | null>;
  unlinkAndDeleteCard(
    userId: string,
    cardId: string,
    now?: Date,
  ): Promise<{ deleted: boolean; unlinkedEntriesCount: number }>;
  listEntriesByCompetencia(
    userId: string,
    competencia: Competencia,
  ): Promise<Entry[]>;
  listEntriesByCompetenciasForUsers(
    userIds: readonly string[],
    competencias: readonly Competencia[],
  ): Promise<Entry[]>;
  listEntriesByDateRange(
    userIds: readonly string[],
    fromIso: string,
    toIso: string,
  ): Promise<Entry[]>;
  findEntryByExternalId(
    userId: string,
    externalSource: string,
    externalId: string,
  ): Promise<Entry | null>;
  listEntriesByExternalIds(
    userId: string,
    externalSource: string,
    externalIds: readonly string[],
  ): Promise<Entry[]>;
  listEntriesByExternalSource(
    userId: string,
    externalSource: string,
  ): Promise<Entry[]>;
  createEntry(
    userId: string,
    input: CreateEntryInput,
    now?: Date,
  ): Promise<Entry>;
  createEntriesBulk(
    userId: string,
    inputs: readonly CreateEntryInput[],
    now?: Date,
  ): Promise<Entry[]>;
  getEntryById(userId: string, entryId: string): Promise<Entry | null>;
  getEntryByIdForUsers(
    userIds: readonly string[],
    entryId: string,
  ): Promise<Entry | null>;
  updateEntry(
    userId: string,
    entryId: string,
    patch: UpdateEntryStoragePatch,
    now?: Date,
  ): Promise<Entry | null>;
  updateEntriesBulk(
    userId: string,
    updates: ReadonlyArray<{ existing: Entry; patch: UpdateEntryStoragePatch }>,
    now?: Date,
  ): Promise<Entry[]>;
  markEntriesIgnoredBulk(
    userId: string,
    entryIds: readonly string[],
    ignoreReason: string,
    now?: Date,
  ): Promise<number>;
  deleteEntry(userId: string, entryId: string): Promise<boolean>;
  replaceEntrySplits(
    userId: string,
    entryId: string,
    splits: readonly EntrySplit[],
    now?: Date,
  ): Promise<EntrySplit[]>;
  listRecurrences(userId: string): Promise<Recurrence[]>;
  getRecurrenceById(
    userId: string,
    recurrenceId: string,
  ): Promise<Recurrence | null>;
  createRecurrence(
    userId: string,
    input: CreateRecurrenceInput,
    now?: Date,
  ): Promise<Recurrence>;
  updateRecurrence(
    userId: string,
    recurrenceId: string,
    patch: UpdateRecurrencePatch,
    now?: Date,
  ): Promise<Recurrence | null>;
  deleteRecurrence(userId: string, recurrenceId: string): Promise<boolean>;
  listRecurrenceExceptions(
    userId: string,
    competencia: Competencia,
  ): Promise<RecurrenceException[]>;
  upsertRecurrenceException(
    userId: string,
    input: UpsertRecurrenceExceptionInput,
    now?: Date,
  ): Promise<RecurrenceException>;
  deleteRecurrenceEntriesFromMonth(
    userId: string,
    recurrenceId: string,
    fromCompetencia: Competencia,
    excludeEntryId?: string,
  ): Promise<number>;
  deleteRecurrenceExceptionsFromMonth(
    userId: string,
    recurrenceId: string,
    fromCompetencia: Competencia,
  ): Promise<number>;
  listPluggyConnections(userId: string): Promise<PluggyConnectionRecord[]>;
  getPluggyConnectionById(
    userId: string,
    connectionId: string,
  ): Promise<PluggyConnectionRecord | null>;
  findPluggyConnectionsByItemId(
    pluggyItemId: string,
  ): Promise<PluggyConnectionRecord[]>;
  listAllActivePluggyConnections(): Promise<PluggyConnectionRecord[]>;
  createPluggyConnection(
    userId: string,
    input: CreatePluggyConnectionStorageInput,
    now?: Date,
  ): Promise<PluggyConnectionRecord>;
  updatePluggyConnection(
    userId: string,
    connectionId: string,
    patch: UpdatePluggyConnectionStoragePatch,
    now?: Date,
  ): Promise<PluggyConnectionRecord | null>;
  deletePluggyConnection(
    userId: string,
    connectionId: string,
  ): Promise<boolean>;
  listPluggyAccountsByConnection(
    userId: string,
    connectionId: string,
  ): Promise<PluggyAccount[]>;
  listPluggyAccountsForUsers(
    userIds: readonly string[],
  ): Promise<PluggyAccount[]>;
  upsertPluggyAccount(
    userId: string,
    input: UpsertPluggyAccountStorageInput,
    now?: Date,
  ): Promise<PluggyAccount>;
  updatePluggyAccount(
    userId: string,
    accountId: string,
    patch: UpdatePluggyAccountStoragePatch,
    now?: Date,
  ): Promise<PluggyAccount | null>;
  listPluggyCategoryRulesForUsers(
    userIds: readonly string[],
  ): Promise<PluggyCategoryRule[]>;
  upsertPluggyCategoryRule(
    userId: string,
    matchPattern: string,
    categoryId: string | null | undefined,
    now?: Date,
    customDescription?: string | null | undefined,
  ): Promise<PluggyCategoryRule>;
  deletePluggyCategoryRule(userId: string, ruleId: string): Promise<boolean>;
  listReservesForUsers(userIds: readonly string[]): Promise<Reserve[]>;
  getReserveByIdForUsers(
    userIds: readonly string[],
    reserveId: string,
  ): Promise<Reserve | null>;
  createReserve(
    userId: string,
    input: CreateReserveStorageInput,
    now?: Date,
  ): Promise<Reserve>;
  upsertPluggyReservesBulk(
    userId: string,
    inputs: readonly UpsertPluggyReserveStorageInput[],
    now?: Date,
  ): Promise<Reserve[]>;
  updateReserve(
    userId: string,
    reserveId: string,
    patch: UpdateReserveStoragePatch,
    now?: Date,
  ): Promise<Reserve | null>;
  deleteReserve(userId: string, reserveId: string): Promise<boolean>;
}
