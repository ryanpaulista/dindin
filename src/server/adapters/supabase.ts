import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  Card,
  CardColorId,
  Category,
  CategoryFlavorId,
  CategoryIconId,
  Competencia,
  CreateCardInput,
  CreateCategoryInput,
  CreateEntryInput,
  CreateRecurrenceInput,
  Entry,
  EntryKind,
  EntrySplit,
  Household,
  HouseholdMember,
  HouseholdRole,
  MascotFlavorId,
  PluggyAccount,
  PluggyAccountType,
  PluggyCategoryRule,
  PluggyConnectionRecord,
  PluggyConnectionStatus,
  Profile,
  Recurrence,
  RecurrenceException,
  RecurrenceExceptionAction,
  Reserve,
  ReserveInvestmentType,
  ThemeMode,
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

export interface SupabaseConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  serviceRoleKey?: string;
}

interface HouseholdRow {
  id: string;
  name: string;
  invite_code: string;
  created_by: string;
  created_at: string;
}

interface HouseholdMemberRow {
  household_id: string;
  user_id: string;
  role: HouseholdRole;
  joined_at: string;
}

interface ProfileRow {
  user_id: string;
  display_name: string;
  theme: ThemeMode;
  mascot_flavor: MascotFlavorId;
  created_at: string;
  updated_at: string;
}

interface CategoryRow {
  id: string;
  user_id: string;
  name: string;
  icon: CategoryIconId;
  flavor: CategoryFlavorId;
  is_default: boolean;
  sort_order: number;
  monthly_limit_cents?: number | null;
  created_at: string;
  updated_at: string;
}

interface CardRow {
  id: string;
  user_id: string;
  name: string;
  color: CardColorId;
  created_at: string;
  updated_at: string;
}

interface EntryRow {
  id: string;
  user_id: string;
  kind: EntryKind;
  amount_cents: number;
  occurred_on: string;
  competencia: Competencia;
  description: string;
  original_description?: string | null;
  category_id: string | null;
  card_id: string | null;
  recurrence_id: string | null;
  recurrence_month: Competencia | null;
  external_source?: string | null;
  external_id?: string | null;
  is_ignored?: boolean;
  ignore_reason?: string | null;
  manual_override?: boolean;
  pluggy_account_id?: string | null;
  pluggy_bill_id?: string | null;
  installment_number?: number | null;
  total_installments?: number | null;
  reviewed_at?: string | null;
  created_at: string;
  updated_at: string;
}

interface EntrySplitRow {
  id: string;
  entry_id: string;
  user_id: string;
  category_id: string;
  amount_cents: number;
  created_at: string;
  updated_at: string;
}

interface PluggyConnectionRow {
  id: string;
  user_id: string;
  pluggy_item_id: string;
  label: string;
  institution_name: string;
  pluggy_client_id: string;
  encrypted_client_secret: string;
  secret_iv: string;
  status: PluggyConnectionStatus;
  last_synced_at: string | null;
  last_error: string | null;
  bank_updated_at: string | null;
  created_at: string;
  updated_at: string;
}

interface PluggyAccountRow {
  id: string;
  user_id: string;
  connection_id: string;
  pluggy_account_id: string;
  type: PluggyAccountType;
  subtype: string;
  name: string;
  number_mask: string;
  balance_cents: number;
  currency_code: string;
  card_id: string | null;
  sync_enabled: boolean;
  created_at: string;
  updated_at: string;
}

interface PluggyCategoryRuleRow {
  id: string;
  user_id: string;
  match_pattern: string;
  category_id: string | null;
  custom_description?: string | null;
  created_at: string;
}

interface RecurrenceRow {
  id: string;
  user_id: string;
  kind: EntryKind;
  amount_cents: number;
  description: string;
  category_id: string | null;
  card_id: string | null;
  day_of_month: number;
  start_month: Competencia;
  end_month: Competencia | null;
  created_at: string;
  updated_at: string;
}

interface RecurrenceExceptionRow {
  id: string;
  user_id: string;
  recurrence_id: string;
  competencia: Competencia;
  action: RecurrenceExceptionAction;
  override_entry_id: string | null;
  created_at: string;
}

function mapProfileRow(row: ProfileRow): Profile {
  return {
    userId: row.user_id,
    displayName: row.display_name,
    theme: row.theme,
    mascotFlavor: row.mascot_flavor,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapCategoryRow(row: CategoryRow): Category {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    icon: row.icon,
    flavor: row.flavor,
    isDefault: row.is_default,
    sortOrder: row.sort_order,
    monthlyLimitCents: row.monthly_limit_cents ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapCardRow(row: CardRow): Card {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    color: row.color,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapEntryRow(row: EntryRow): Entry {
  return {
    id: row.id,
    userId: row.user_id,
    kind: row.kind,
    amountCents: row.amount_cents,
    occurredOn: row.occurred_on,
    competencia: row.competencia,
    description: row.description,
    ...(row.original_description !== undefined
      ? { originalDescription: row.original_description }
      : {}),
    categoryId: row.category_id,
    cardId: row.card_id,
    recurrenceId: row.recurrence_id,
    recurrenceMonth: row.recurrence_month,
    ...(row.external_source !== undefined
      ? { externalSource: row.external_source }
      : {}),
    ...(row.external_id !== undefined ? { externalId: row.external_id } : {}),
    ...(row.is_ignored !== undefined ? { isIgnored: row.is_ignored } : {}),
    ...(row.ignore_reason !== undefined
      ? { ignoreReason: row.ignore_reason }
      : {}),
    ...(row.manual_override !== undefined
      ? { manualOverride: row.manual_override }
      : {}),
    ...(row.pluggy_account_id !== undefined
      ? { pluggyAccountId: row.pluggy_account_id }
      : {}),
    ...(row.pluggy_bill_id !== undefined
      ? { pluggyBillId: row.pluggy_bill_id }
      : {}),
    ...(row.installment_number !== undefined
      ? { installmentNumber: row.installment_number }
      : {}),
    ...(row.total_installments !== undefined
      ? { totalInstallments: row.total_installments }
      : {}),
    ...(row.reviewed_at !== undefined ? { reviewedAt: row.reviewed_at } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPluggyConnectionRow(
  row: PluggyConnectionRow,
): PluggyConnectionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    pluggyItemId: row.pluggy_item_id,
    label: row.label,
    institutionName: row.institution_name,
    pluggyClientId: row.pluggy_client_id,
    encryptedClientSecret: row.encrypted_client_secret,
    secretIv: row.secret_iv,
    status: row.status,
    lastSyncedAt: row.last_synced_at,
    lastError: row.last_error,
    bankUpdatedAt: row.bank_updated_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPluggyAccountRow(row: PluggyAccountRow): PluggyAccount {
  return {
    id: row.id,
    userId: row.user_id,
    connectionId: row.connection_id,
    pluggyAccountId: row.pluggy_account_id,
    type: row.type,
    subtype: row.subtype,
    name: row.name,
    numberMask: row.number_mask,
    balanceCents: row.balance_cents,
    currencyCode: row.currency_code,
    cardId: row.card_id,
    syncEnabled: row.sync_enabled,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPluggyCategoryRuleRow(
  row: PluggyCategoryRuleRow,
): PluggyCategoryRule {
  return {
    id: row.id,
    userId: row.user_id,
    matchPattern: row.match_pattern,
    categoryId: row.category_id,
    ...(row.custom_description !== undefined
      ? { customDescription: row.custom_description }
      : {}),
    createdAt: row.created_at,
  };
}

function mapRecurrenceRow(row: RecurrenceRow): Recurrence {
  return {
    id: row.id,
    userId: row.user_id,
    kind: row.kind,
    amountCents: row.amount_cents,
    description: row.description,
    categoryId: row.category_id,
    cardId: row.card_id,
    dayOfMonth: row.day_of_month,
    startMonth: row.start_month,
    endMonth: row.end_month,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapRecurrenceExceptionRow(
  row: RecurrenceExceptionRow,
): RecurrenceException {
  return {
    id: row.id,
    userId: row.user_id,
    recurrenceId: row.recurrence_id,
    competencia: row.competencia,
    action: row.action,
    overrideEntryId: row.override_entry_id,
    createdAt: row.created_at,
  };
}

export class SupabaseAuthAdapter implements AuthAdapter {
  private readonly client: SupabaseClient;

  constructor(config: SupabaseConfig) {
    this.client = createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }

  async verifyToken(token: string): Promise<AuthenticatedUser | null> {
    if (!token) {
      return null;
    }

    const { data, error } = await this.client.auth.getUser(token);
    if (error || !data.user || !data.user.email) {
      return null;
    }

    const metadataName = data.user.user_metadata?.["full_name"] ??
      data.user.user_metadata?.["name"];

    return {
      id: data.user.id,
      email: data.user.email,
      displayName: typeof metadataName === "string" ? metadataName : undefined,
    };
  }
}

export class SupabaseStorageAdapter implements StorageAdapter {
  private readonly client: SupabaseClient;

  constructor(config: SupabaseConfig, accessToken?: string) {
    const apiKey =
      !accessToken && config.serviceRoleKey
        ? config.serviceRoleKey
        : config.supabaseAnonKey;
    this.client = createClient(config.supabaseUrl, apiKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
      global: accessToken
        ? {
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          }
        : undefined,
    });
  }

  async getProfile(userId: string): Promise<Profile | null> {
    const { data, error } = await this.client
      .from("profiles")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle<ProfileRow>();

    if (error) {
      throw new Error(`Falha ao consultar perfil: ${error.message}`);
    }

    return data ? mapProfileRow(data) : null;
  }

  async upsertProfile(profile: Profile): Promise<Profile> {
    const { data, error } = await this.client
      .from("profiles")
      .upsert(
        {
          user_id: profile.userId,
          display_name: profile.displayName,
          theme: profile.theme,
          mascot_flavor: profile.mascotFlavor,
        },
        { onConflict: "user_id" },
      )
      .select("*")
      .single<ProfileRow>();

    if (error) {
      throw new Error(`Falha ao salvar perfil: ${error.message}`);
    }

    return mapProfileRow(data);
  }

  async getHouseholdForUser(userId: string): Promise<Household | null> {
    const { data: selfMember, error: selfError } = await this.client
      .from("household_members")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle<HouseholdMemberRow>();

    if (selfError) {
      throw new Error(`Falha ao consultar espaço do casal: ${selfError.message}`);
    }
    if (!selfMember) {
      return null;
    }

    const { data: householdRow, error: householdError } = await this.client
      .from("households")
      .select("*")
      .eq("id", selfMember.household_id)
      .maybeSingle<HouseholdRow>();

    if (householdError) {
      throw new Error(
        `Falha ao consultar dados do espaço do casal: ${householdError.message}`,
      );
    }
    if (!householdRow) {
      return null;
    }

    const { data: memberRows, error: membersError } = await this.client
      .from("household_members")
      .select("*")
      .eq("household_id", householdRow.id)
      .order("joined_at", { ascending: true })
      .returns<HouseholdMemberRow[]>();

    if (membersError) {
      throw new Error(
        `Falha ao listar membros do espaço: ${membersError.message}`,
      );
    }

    const membersList = memberRows ?? [];
    const memberUserIds = membersList.map((m) => m.user_id);

    const profilesByUserId = new Map<string, ProfileRow>();
    if (memberUserIds.length > 0) {
      const { data: profileRows, error: profilesError } = await this.client
        .from("profiles")
        .select("*")
        .in("user_id", memberUserIds)
        .returns<ProfileRow[]>();

      if (profilesError) {
        throw new Error(
          `Falha ao consultar perfis do casal: ${profilesError.message}`,
        );
      }

      for (const row of profileRows ?? []) {
        profilesByUserId.set(row.user_id, row);
      }
    }

    const members: HouseholdMember[] = [...membersList]
      .sort(
        (a, b) =>
          (a.role === "owner" ? 0 : 1) - (b.role === "owner" ? 0 : 1) ||
          a.joined_at.localeCompare(b.joined_at),
      )
      .map((member) => {
        const profile = profilesByUserId.get(member.user_id);
        return {
          userId: member.user_id,
          displayName: profile?.display_name ?? "",
          role: member.role,
          mascotFlavor: profile?.mascot_flavor ?? "limao",
          joinedAt: member.joined_at,
        };
      });

    return {
      id: householdRow.id,
      name: householdRow.name,
      inviteCode: householdRow.invite_code,
      members,
      createdAt: householdRow.created_at,
    };
  }

  async createHousehold(
    userId: string,
    name: string,
    inviteCode: string,
  ): Promise<Household> {
    const { data, error } = await this.client.rpc(
      "create_household_with_owner",
      {
        p_name: name.trim() || "Nosso dindin",
        p_invite_code: inviteCode.trim().toUpperCase(),
      },
    );

    if (error) {
      if (error.message.includes("ALREADY_IN_HOUSEHOLD")) {
        throw new Error("ALREADY_IN_HOUSEHOLD");
      }
      if (error.code === "23505") {
        throw new Error("INVITE_CODE_CONFLICT");
      }
      throw new Error(`Falha ao criar espaço do casal: ${error.message}`);
    }

    if (!data) {
      throw new Error("Espaço do casal não retornou identificador.");
    }

    const household = await this.getHouseholdForUser(userId);
    if (!household) {
      throw new Error(
        "Espaço do casal criado, mas não foi possível carregá-lo.",
      );
    }
    return household;
  }

  async joinHouseholdByCode(
    userId: string,
    inviteCode: string,
  ): Promise<JoinHouseholdResult> {
    const { data, error } = await this.client.rpc("join_household_by_code", {
      p_invite_code: inviteCode.trim().toUpperCase(),
    });

    if (error) {
      if (error.message.includes("ALREADY_IN_HOUSEHOLD")) {
        return { status: "already_member" };
      }
      if (error.message.includes("HOUSEHOLD_FULL")) {
        return { status: "full" };
      }
      throw new Error(`Falha ao entrar no espaço do casal: ${error.message}`);
    }

    if (!data) {
      return { status: "not_found" };
    }

    const household = await this.getHouseholdForUser(userId);
    if (!household) {
      return { status: "not_found" };
    }
    return { status: "joined", household };
  }

  async leaveHousehold(userId: string): Promise<boolean> {
    const { data, error } = await this.client
      .from("household_members")
      .delete()
      .eq("user_id", userId)
      .select("household_id")
      .maybeSingle<{ household_id: string }>();

    if (error) {
      throw new Error(`Falha ao sair do espaço do casal: ${error.message}`);
    }

    return data !== null;
  }

  async listCategories(userId: string): Promise<Category[]> {
    return this.listCategoriesForUsers([userId]);
  }

  async listCategoriesForUsers(userIds: readonly string[]): Promise<Category[]> {
    if (userIds.length === 0) {
      return [];
    }
    const { data, error } = await this.client
      .from("categories")
      .select("*")
      .in("user_id", [...userIds])
      .order("sort_order", { ascending: true })
      .returns<CategoryRow[]>();

    if (error) {
      throw new Error(`Falha ao listar categorias: ${error.message}`);
    }

    return (data ?? []).map(mapCategoryRow);
  }

  async createCategories(
    userId: string,
    inputs: readonly CreateCategoryInput[],
  ): Promise<Category[]> {
    if (inputs.length === 0) {
      return [];
    }

    const rows = inputs.map((input) => ({
      user_id: userId,
      name: input.name.trim(),
      icon: input.icon,
      flavor: input.flavor,
      is_default: input.isDefault,
      sort_order: input.sortOrder,
      monthly_limit_cents: input.monthlyLimitCents ?? null,
    }));

    const { data, error } = await this.client
      .from("categories")
      .insert(rows)
      .select("*")
      .returns<CategoryRow[]>();

    if (error) {
      if (
        error.code === "23505" &&
        inputs.every((input) => input.isDefault)
      ) {
        return this.listCategories(userId);
      }
      throw new Error(`Falha ao criar categorias: ${error.message}`);
    }

    return (data ?? [])
      .map(mapCategoryRow)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }

  private async countByCategoryTable(
    table: "entries" | "recurrences",
    userId: string,
  ): Promise<Record<string, number>> {
    const { data, error } = await this.client
      .from(table)
      .select("category_id")
      .eq("user_id", userId)
      .not("category_id", "is", null)
      .returns<Array<{ category_id: string | null }>>();

    if (error) {
      throw new Error(
        `Falha ao contar vínculos em ${table}: ${error.message}`,
      );
    }

    const counts: Record<string, number> = {};
    for (const row of data ?? []) {
      if (!row.category_id) continue;
      counts[row.category_id] = (counts[row.category_id] ?? 0) + 1;
    }
    return counts;
  }

  async countEntriesByCategory(userId: string): Promise<Record<string, number>> {
    const [entriesResult, splitsResult] = await Promise.all([
      this.client
        .from("entries")
        .select("id, category_id")
        .eq("user_id", userId)
        .not("category_id", "is", null)
        .returns<Array<{ id: string; category_id: string | null }>>(),
      this.client
        .from("entry_splits")
        .select("entry_id, category_id")
        .eq("user_id", userId)
        .returns<Array<{ entry_id: string; category_id: string }>>(),
    ]);

    if (entriesResult.error) {
      throw new Error(
        `Falha ao contar vínculos em entries: ${entriesResult.error.message}`,
      );
    }
    if (splitsResult.error) {
      throw new Error(
        `Falha ao contar vínculos em entry_splits: ${splitsResult.error.message}`,
      );
    }

    const categoriesByEntryId = new Map<string, Set<string>>();
    for (const row of entriesResult.data ?? []) {
      if (!row.category_id) continue;
      let set = categoriesByEntryId.get(row.id);
      if (!set) {
        set = new Set();
        categoriesByEntryId.set(row.id, set);
      }
      set.add(row.category_id);
    }
    for (const row of splitsResult.data ?? []) {
      let set = categoriesByEntryId.get(row.entry_id);
      if (!set) {
        set = new Set();
        categoriesByEntryId.set(row.entry_id, set);
      }
      set.add(row.category_id);
    }

    const counts: Record<string, number> = {};
    for (const catSet of categoriesByEntryId.values()) {
      for (const categoryId of catSet) {
        counts[categoryId] = (counts[categoryId] ?? 0) + 1;
      }
    }
    return counts;
  }

  async countRecurrencesByCategory(
    userId: string,
  ): Promise<Record<string, number>> {
    return this.countByCategoryTable("recurrences", userId);
  }

  async updateCategory(
    userId: string,
    categoryId: string,
    patch: UpdateCategoryPatch,
  ): Promise<Category | null> {
    const updatePayload: {
      name?: string;
      icon?: CategoryIconId;
      flavor?: CategoryFlavorId;
      monthly_limit_cents?: number | null;
    } = {};

    if (patch.name !== undefined) {
      updatePayload.name = patch.name.trim();
    }
    if (patch.icon !== undefined) {
      updatePayload.icon = patch.icon;
    }
    if (patch.flavor !== undefined) {
      updatePayload.flavor = patch.flavor;
    }
    if (patch.monthlyLimitCents !== undefined) {
      updatePayload.monthly_limit_cents = patch.monthlyLimitCents;
    }

    const { data, error } = await this.client
      .from("categories")
      .update(updatePayload)
      .eq("user_id", userId)
      .eq("id", categoryId)
      .select("*")
      .maybeSingle<CategoryRow>();

    if (error) {
      throw new Error(`Falha ao atualizar categoria: ${error.message}`);
    }

    return data ? mapCategoryRow(data) : null;
  }

  async reassignAndDeleteCategory(
    _userId: string,
    categoryId: string,
    targetCategoryId: string | null,
  ): Promise<{ deleted: boolean; movedEntriesCount: number }> {
    const { data, error } = await this.client.rpc(
      "reassign_and_delete_category",
      {
        p_category_id: categoryId,
        p_target_category_id: targetCategoryId,
      },
    );

    if (error) {
      throw new Error(`Falha ao excluir categoria: ${error.message}`);
    }

    const row = Array.isArray(data)
      ? (data[0] as
          | { deleted?: boolean; moved_entries_count?: number }
          | undefined)
      : (data as
          | { deleted?: boolean; moved_entries_count?: number }
          | null
          | undefined);

    return {
      deleted: Boolean(row?.deleted),
      movedEntriesCount: Number(row?.moved_entries_count ?? 0),
    };
  }

  async listCards(userId: string): Promise<Card[]> {
    return this.listCardsForUsers([userId]);
  }

  async listCardsForUsers(userIds: readonly string[]): Promise<Card[]> {
    if (userIds.length === 0) {
      return [];
    }
    const { data, error } = await this.client
      .from("cards")
      .select("*")
      .in("user_id", [...userIds])
      .order("name", { ascending: true })
      .returns<CardRow[]>();

    if (error) {
      throw new Error(`Falha ao listar cartões: ${error.message}`);
    }

    return (data ?? []).map(mapCardRow);
  }

  async countEntriesByCard(userId: string): Promise<Record<string, number>> {
    const { data, error } = await this.client
      .from("entries")
      .select("card_id")
      .eq("user_id", userId)
      .not("card_id", "is", null)
      .returns<Array<{ card_id: string | null }>>();

    if (error) {
      throw new Error(`Falha ao contar gastos por cartão: ${error.message}`);
    }

    const counts: Record<string, number> = {};
    for (const row of data ?? []) {
      if (!row.card_id) continue;
      counts[row.card_id] = (counts[row.card_id] ?? 0) + 1;
    }
    return counts;
  }

  async createCard(userId: string, input: CreateCardInput): Promise<Card> {
    const { data, error } = await this.client
      .from("cards")
      .insert({
        user_id: userId,
        name: input.name.trim(),
        color: input.color,
      })
      .select("*")
      .single<CardRow>();

    if (error) {
      throw new Error(`Falha ao criar cartão: ${error.message}`);
    }

    return mapCardRow(data);
  }

  async updateCard(
    userId: string,
    cardId: string,
    patch: UpdateCardPatch,
  ): Promise<Card | null> {
    const updatePayload: {
      name?: string;
      color?: CardColorId;
    } = {};

    if (patch.name !== undefined) {
      updatePayload.name = patch.name.trim();
    }
    if (patch.color !== undefined) {
      updatePayload.color = patch.color;
    }

    const { data, error } = await this.client
      .from("cards")
      .update(updatePayload)
      .eq("user_id", userId)
      .eq("id", cardId)
      .select("*")
      .maybeSingle<CardRow>();

    if (error) {
      throw new Error(`Falha ao atualizar cartão: ${error.message}`);
    }

    return data ? mapCardRow(data) : null;
  }

  async unlinkAndDeleteCard(
    userId: string,
    cardId: string,
  ): Promise<{ deleted: boolean; unlinkedEntriesCount: number }> {
    let unlinkedEntriesCount = 0;

    const { data: unlinkedEntries, error: entriesError } = await this.client
      .from("entries")
      .update({ card_id: null })
      .eq("user_id", userId)
      .eq("card_id", cardId)
      .select("id")
      .returns<Array<{ id: string }>>();

    if (entriesError) {
      throw new Error(
        `Falha ao desvincular lançamentos do cartão: ${entriesError.message}`,
      );
    }
    unlinkedEntriesCount += unlinkedEntries?.length ?? 0;

    const { data: unlinkedRecurrences, error: recurrencesError } =
      await this.client
        .from("recurrences")
        .update({ card_id: null })
        .eq("user_id", userId)
        .eq("card_id", cardId)
        .select("id")
        .returns<Array<{ id: string }>>();

    if (recurrencesError) {
      throw new Error(
        `Falha ao desvincular recorrências do cartão: ${recurrencesError.message}`,
      );
    }
    unlinkedEntriesCount += unlinkedRecurrences?.length ?? 0;

    const { data: deletedRow, error: deleteError } = await this.client
      .from("cards")
      .delete()
      .eq("user_id", userId)
      .eq("id", cardId)
      .select("id")
      .maybeSingle<{ id: string }>();

    if (deleteError) {
      throw new Error(`Falha ao excluir cartão: ${deleteError.message}`);
    }

    return {
      deleted: Boolean(deletedRow),
      unlinkedEntriesCount,
    };
  }

  private async attachSplitsToEntries(entries: Entry[]): Promise<Entry[]> {
    if (entries.length === 0) {
      return entries;
    }

    const entryIds = Array.from(new Set(entries.map((entry) => entry.id)));
    const CHUNK_SIZE = 200;
    const splitsByEntryId = new Map<string, EntrySplit[]>();

    for (let i = 0; i < entryIds.length; i += CHUNK_SIZE) {
      const chunk = entryIds.slice(i, i + CHUNK_SIZE);
      const { data, error } = await this.client
        .from("entry_splits")
        .select("*")
        .in("entry_id", chunk)
        .order("created_at", { ascending: true })
        .returns<EntrySplitRow[]>();

      if (error) {
        throw new Error(
          `Falha ao carregar divisões de lançamentos: ${error.message}`,
        );
      }

      for (const row of data ?? []) {
        const list = splitsByEntryId.get(row.entry_id) ?? [];
        list.push({
          id: row.id,
          categoryId: row.category_id,
          amountCents: row.amount_cents,
        });
        splitsByEntryId.set(row.entry_id, list);
      }
    }

    return entries.map((entry) => {
      const splits = splitsByEntryId.get(entry.id);
      return splits && splits.length >= 2 ? { ...entry, splits } : entry;
    });
  }

  async listEntriesByCompetencia(
    userId: string,
    competencia: Competencia,
  ): Promise<Entry[]> {
    const { data, error } = await this.client
      .from("entries")
      .select("*")
      .eq("user_id", userId)
      .eq("competencia", competencia)
      .order("occurred_on", { ascending: false })
      .order("created_at", { ascending: false })
      .returns<EntryRow[]>();

    if (error) {
      throw new Error(`Falha ao listar lançamentos: ${error.message}`);
    }

    return this.attachSplitsToEntries((data ?? []).map(mapEntryRow));
  }

  async listEntriesByCompetenciasForUsers(
    userIds: readonly string[],
    competencias: readonly Competencia[],
  ): Promise<Entry[]> {
    if (userIds.length === 0 || competencias.length === 0) {
      return [];
    }
    const { data, error } = await this.client
      .from("entries")
      .select("*")
      .in("user_id", [...userIds])
      .in("competencia", [...competencias])
      .order("occurred_on", { ascending: false })
      .order("created_at", { ascending: false })
      .returns<EntryRow[]>();

    if (error) {
      throw new Error(
        `Falha ao listar lançamentos por competências: ${error.message}`,
      );
    }

    return (data ?? []).map(mapEntryRow);
  }

  async listEntriesByDateRange(
    userIds: readonly string[],
    fromIso: string,
    toIso: string,
  ): Promise<Entry[]> {
    if (userIds.length === 0) {
      return [];
    }
    const fromDate = fromIso.slice(0, 10);
    const toDate = toIso.slice(0, 10);
    const { data, error } = await this.client
      .from("entries")
      .select("*")
      .in("user_id", [...userIds])
      .gte("occurred_on", fromDate)
      .lte("occurred_on", toDate)
      .order("occurred_on", { ascending: false })
      .order("created_at", { ascending: false })
      .returns<EntryRow[]>();

    if (error) {
      throw new Error(
        `Falha ao listar lançamentos por intervalo: ${error.message}`,
      );
    }

    return this.attachSplitsToEntries((data ?? []).map(mapEntryRow));
  }

  async findEntryByExternalId(
    userId: string,
    externalSource: string,
    externalId: string,
  ): Promise<Entry | null> {
    const { data, error } = await this.client
      .from("entries")
      .select("*")
      .eq("user_id", userId)
      .eq("external_source", externalSource)
      .eq("external_id", externalId)
      .maybeSingle<EntryRow>();

    if (error) {
      throw new Error(
        `Falha ao consultar lançamento externo: ${error.message}`,
      );
    }

    return data ? mapEntryRow(data) : null;
  }

  async listEntriesByExternalIds(
    userId: string,
    externalSource: string,
    externalIds: readonly string[],
  ): Promise<Entry[]> {
    const uniqueIds = Array.from(new Set(externalIds.filter(Boolean)));
    if (uniqueIds.length === 0) {
      return [];
    }

    const CHUNK_SIZE = 200;
    const results: Entry[] = [];
    for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
      const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
      const { data, error } = await this.client
        .from("entries")
        .select("*")
        .eq("user_id", userId)
        .eq("external_source", externalSource)
        .in("external_id", chunk)
        .returns<EntryRow[]>();

      if (error) {
        throw new Error(
          `Falha ao consultar lançamentos externos em lote: ${error.message}`,
        );
      }

      for (const row of data ?? []) {
        results.push(mapEntryRow(row));
      }
    }

    return results;
  }

  async listEntriesByExternalSource(
    userId: string,
    externalSource: string,
  ): Promise<Entry[]> {
    const PAGE_SIZE = 1000;
    const MAX_PAGES = 5;
    const entries: Entry[] = [];

    for (let page = 0; page < MAX_PAGES; page += 1) {
      const from = page * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      const { data, error } = await this.client
        .from("entries")
        .select("*")
        .eq("user_id", userId)
        .eq("external_source", externalSource)
        .order("occurred_on", { ascending: false })
        .range(from, to)
        .returns<EntryRow[]>();

      if (error) {
        throw new Error(
          `Falha ao listar lançamentos externos por origem: ${error.message}`,
        );
      }

      const batch = data ?? [];
      for (const row of batch) {
        entries.push(mapEntryRow(row));
      }
      if (batch.length < PAGE_SIZE) {
        break;
      }
    }

    return entries;
  }

  async createEntry(
    userId: string,
    input: CreateEntryInput,
  ): Promise<Entry> {
    const { data, error } = await this.client
      .from("entries")
      .insert({
        user_id: userId,
        kind: input.kind,
        amount_cents: input.amountCents,
        occurred_on: input.occurredOn,
        competencia: input.competencia,
        description: input.description.trim(),
        ...(input.originalDescription !== undefined
          ? { original_description: input.originalDescription }
          : {}),
        category_id: input.categoryId,
        card_id: input.cardId,
        recurrence_id: input.recurrenceId ?? null,
        recurrence_month: input.recurrenceMonth ?? null,
        ...(input.externalSource !== undefined
          ? { external_source: input.externalSource }
          : {}),
        ...(input.externalId !== undefined
          ? { external_id: input.externalId }
          : {}),
        ...(input.isIgnored !== undefined
          ? { is_ignored: input.isIgnored }
          : {}),
        ...(input.ignoreReason !== undefined
          ? { ignore_reason: input.ignoreReason }
          : {}),
        ...(input.manualOverride !== undefined
          ? { manual_override: input.manualOverride }
          : {}),
        ...(input.pluggyAccountId !== undefined
          ? { pluggy_account_id: input.pluggyAccountId }
          : {}),
        ...(input.pluggyBillId !== undefined
          ? { pluggy_bill_id: input.pluggyBillId }
          : {}),
        ...(input.installmentNumber !== undefined
          ? { installment_number: input.installmentNumber }
          : {}),
        ...(input.totalInstallments !== undefined
          ? { total_installments: input.totalInstallments }
          : {}),
      })
      .select("*")
      .single<EntryRow>();

    if (error) {
      if (
        error.code === "23505" &&
        input.recurrenceId != null &&
        input.recurrenceMonth != null
      ) {
        const { data: existingRow, error: lookupError } = await this.client
          .from("entries")
          .select("*")
          .eq("user_id", userId)
          .eq("recurrence_id", input.recurrenceId)
          .eq("recurrence_month", input.recurrenceMonth)
          .maybeSingle<EntryRow>();
        if (lookupError) {
          throw new Error(
            `Falha ao consultar lançamento recorrente existente: ${lookupError.message}`,
          );
        }
        if (existingRow) {
          return mapEntryRow(existingRow);
        }
      }
      if (
        error.code === "23505" &&
        input.externalSource != null &&
        input.externalId != null
      ) {
        const existingExternal = await this.findEntryByExternalId(
          userId,
          input.externalSource,
          input.externalId,
        );
        if (existingExternal) {
          return existingExternal;
        }
      }
      throw new Error(`Falha ao criar lançamento: ${error.message}`);
    }

    return mapEntryRow(data);
  }

  async createEntriesBulk(
    userId: string,
    inputs: readonly CreateEntryInput[],
  ): Promise<Entry[]> {
    if (inputs.length === 0) {
      return [];
    }

    const CHUNK_SIZE = 200;
    const created: Entry[] = [];

    for (let i = 0; i < inputs.length; i += CHUNK_SIZE) {
      const chunk = inputs.slice(i, i + CHUNK_SIZE);
      const rows = chunk.map((input) => ({
        user_id: userId,
        kind: input.kind,
        amount_cents: input.amountCents,
        occurred_on: input.occurredOn,
        competencia: input.competencia,
        description: input.description.trim(),
        original_description: input.originalDescription ?? null,
        category_id: input.categoryId,
        card_id: input.cardId,
        recurrence_id: input.recurrenceId ?? null,
        recurrence_month: input.recurrenceMonth ?? null,
        external_source: input.externalSource ?? null,
        external_id: input.externalId ?? null,
        is_ignored: input.isIgnored ?? false,
        ignore_reason: input.ignoreReason ?? null,
        manual_override: input.manualOverride ?? false,
        pluggy_account_id: input.pluggyAccountId ?? null,
        pluggy_bill_id: input.pluggyBillId ?? null,
        installment_number: input.installmentNumber ?? null,
        total_installments: input.totalInstallments ?? null,
      }));

      const { data, error } = await this.client
        .from("entries")
        .insert(rows)
        .select("*")
        .returns<EntryRow[]>();

      if (error) {
        if (error.code === "23505") {
          for (const input of chunk) {
            created.push(await this.createEntry(userId, input));
          }
          continue;
        }
        throw new Error(
          `Falha ao criar lançamentos em lote: ${error.message}`,
        );
      }

      for (const row of data ?? []) {
        created.push(mapEntryRow(row));
      }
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
    const { data, error } = await this.client
      .from("entries")
      .select("*")
      .eq("id", entryId)
      .in("user_id", [...userIds])
      .maybeSingle<EntryRow>();

    if (error) {
      throw new Error(`Falha ao consultar lançamento: ${error.message}`);
    }

    if (!data) {
      return null;
    }
    const [hydrated] = await this.attachSplitsToEntries([mapEntryRow(data)]);
    return hydrated ?? null;
  }

  async updateEntry(
    userId: string,
    entryId: string,
    patch: UpdateEntryStoragePatch,
  ): Promise<Entry | null> {
    const updatePayload: Record<string, unknown> = {};
    if (patch.amountCents !== undefined) {
      updatePayload["amount_cents"] = patch.amountCents;
    }
    if (patch.occurredOn !== undefined) {
      updatePayload["occurred_on"] = patch.occurredOn;
    }
    if (patch.competencia !== undefined) {
      updatePayload["competencia"] = patch.competencia;
    }
    if (patch.description !== undefined) {
      updatePayload["description"] = patch.description.trim();
    }
    if (patch.originalDescription !== undefined) {
      updatePayload["original_description"] = patch.originalDescription;
    }
    if (patch.categoryId !== undefined) {
      updatePayload["category_id"] = patch.categoryId;
    }
    if (patch.cardId !== undefined) {
      updatePayload["card_id"] = patch.cardId;
    }
    if (patch.recurrenceId !== undefined) {
      updatePayload["recurrence_id"] = patch.recurrenceId;
    }
    if (patch.recurrenceMonth !== undefined) {
      updatePayload["recurrence_month"] = patch.recurrenceMonth;
    }
    if (patch.isIgnored !== undefined) {
      updatePayload["is_ignored"] = patch.isIgnored;
    }
    if (patch.ignoreReason !== undefined) {
      updatePayload["ignore_reason"] = patch.ignoreReason;
    }
    if (patch.manualOverride !== undefined) {
      updatePayload["manual_override"] = patch.manualOverride;
    }
    if (patch.reviewedAt !== undefined) {
      updatePayload["reviewed_at"] = patch.reviewedAt;
    }
    if (patch.pluggyAccountId !== undefined) {
      updatePayload["pluggy_account_id"] = patch.pluggyAccountId;
    }
    if (patch.pluggyBillId !== undefined) {
      updatePayload["pluggy_bill_id"] = patch.pluggyBillId;
    }
    if (patch.installmentNumber !== undefined) {
      updatePayload["installment_number"] = patch.installmentNumber;
    }
    if (patch.totalInstallments !== undefined) {
      updatePayload["total_installments"] = patch.totalInstallments;
    }
    if (Object.keys(updatePayload).length === 0) {
      updatePayload["updated_at"] = new Date().toISOString();
    }

    const { data, error } = await this.client
      .from("entries")
      .update(updatePayload)
      .eq("id", entryId)
      .eq("user_id", userId)
      .select("*")
      .maybeSingle<EntryRow>();

    if (error) {
      throw new Error(`Falha ao atualizar lançamento: ${error.message}`);
    }

    if (!data) {
      return null;
    }
    const [hydrated] = await this.attachSplitsToEntries([mapEntryRow(data)]);
    return hydrated ?? null;
  }

  async updateEntriesBulk(
    userId: string,
    updates: ReadonlyArray<{ existing: Entry; patch: UpdateEntryStoragePatch }>,
  ): Promise<Entry[]> {
    const ownUpdates = updates.filter((item) => item.existing.userId === userId);
    if (ownUpdates.length === 0) {
      return [];
    }

    const CHUNK_SIZE = 200;
    const updated: Entry[] = [];

    for (let i = 0; i < ownUpdates.length; i += CHUNK_SIZE) {
      const chunk = ownUpdates.slice(i, i + CHUNK_SIZE);
      const rows = chunk.map(({ existing, patch }) => ({
        id: existing.id,
        user_id: userId,
        kind: existing.kind,
        amount_cents: patch.amountCents ?? existing.amountCents,
        occurred_on: patch.occurredOn ?? existing.occurredOn,
        competencia: patch.competencia ?? existing.competencia,
        description: (patch.description ?? existing.description).trim(),
        original_description:
          patch.originalDescription !== undefined
            ? patch.originalDescription
            : (existing.originalDescription ?? null),
        category_id:
          patch.categoryId !== undefined ? patch.categoryId : existing.categoryId,
        card_id: patch.cardId !== undefined ? patch.cardId : existing.cardId,
        recurrence_id:
          patch.recurrenceId !== undefined
            ? patch.recurrenceId
            : existing.recurrenceId,
        recurrence_month:
          patch.recurrenceMonth !== undefined
            ? patch.recurrenceMonth
            : existing.recurrenceMonth,
        external_source: existing.externalSource ?? null,
        external_id: existing.externalId ?? null,
        // Sempre presente: o upsert grava a linha inteira e não pode apagar a revisão.
        reviewed_at:
          patch.reviewedAt !== undefined
            ? patch.reviewedAt
            : (existing.reviewedAt ?? null),
        is_ignored:
          patch.isIgnored !== undefined
            ? patch.isIgnored
            : Boolean(existing.isIgnored),
        ignore_reason:
          patch.ignoreReason !== undefined
            ? patch.ignoreReason
            : (existing.ignoreReason ?? null),
        manual_override:
          patch.manualOverride !== undefined
            ? patch.manualOverride
            : Boolean(existing.manualOverride),
        pluggy_account_id:
          patch.pluggyAccountId !== undefined
            ? patch.pluggyAccountId
            : (existing.pluggyAccountId ?? null),
        pluggy_bill_id:
          patch.pluggyBillId !== undefined
            ? patch.pluggyBillId
            : (existing.pluggyBillId ?? null),
        installment_number:
          patch.installmentNumber !== undefined
            ? patch.installmentNumber
            : (existing.installmentNumber ?? null),
        total_installments:
          patch.totalInstallments !== undefined
            ? patch.totalInstallments
            : (existing.totalInstallments ?? null),
      }));

      const { data, error } = await this.client
        .from("entries")
        .upsert(rows, { onConflict: "id" })
        .select("*")
        .returns<EntryRow[]>();

      if (error) {
        throw new Error(
          `Falha ao atualizar lançamentos em lote: ${error.message}`,
        );
      }

      for (const row of data ?? []) {
        updated.push(mapEntryRow(row));
      }
    }

    return updated;
  }

  async markEntriesIgnoredBulk(
    userId: string,
    entryIds: readonly string[],
    ignoreReason: string,
  ): Promise<number> {
    const uniqueIds = Array.from(new Set(entryIds.filter(Boolean)));
    if (uniqueIds.length === 0) {
      return 0;
    }

    const CHUNK_SIZE = 200;
    let totalMarked = 0;

    for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
      const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
      const { data, error } = await this.client
        .from("entries")
        .update({
          is_ignored: true,
          ignore_reason: ignoreReason,
        })
        .eq("user_id", userId)
        .in("id", chunk)
        .select("id")
        .returns<Array<{ id: string }>>();

      if (error) {
        throw new Error(
          `Falha ao ignorar lançamentos em lote: ${error.message}`,
        );
      }

      totalMarked += (data ?? []).length;
    }

    return totalMarked;
  }

  async deleteEntry(userId: string, entryId: string): Promise<boolean> {
    const { data, error } = await this.client
      .from("entries")
      .delete()
      .eq("id", entryId)
      .eq("user_id", userId)
      .select("id")
      .maybeSingle<{ id: string }>();

    if (error) {
      throw new Error(`Falha ao excluir lançamento: ${error.message}`);
    }

    return data !== null;
  }

  async replaceEntrySplits(
    userId: string,
    entryId: string,
    splits: readonly EntrySplit[],
  ): Promise<EntrySplit[]> {
    const { error: deleteError } = await this.client
      .from("entry_splits")
      .delete()
      .eq("entry_id", entryId)
      .eq("user_id", userId);

    if (deleteError) {
      throw new Error(
        `Falha ao limpar divisão de categorias do lançamento: ${deleteError.message}`,
      );
    }

    if (splits.length < 2) {
      return [];
    }

    const rows = splits.map((split) => ({
      entry_id: entryId,
      user_id: userId,
      category_id: split.categoryId,
      amount_cents: split.amountCents,
    }));

    const { data, error: insertError } = await this.client
      .from("entry_splits")
      .insert(rows)
      .select("*")
      .returns<EntrySplitRow[]>();

    if (insertError) {
      throw new Error(
        `Falha ao salvar divisão de categorias do lançamento: ${insertError.message}`,
      );
    }

    return (data ?? []).map((row) => ({
      id: row.id,
      categoryId: row.category_id,
      amountCents: row.amount_cents,
    }));
  }

  async listRecurrences(userId: string): Promise<Recurrence[]> {
    const { data, error } = await this.client
      .from("recurrences")
      .select("*")
      .eq("user_id", userId)
      .returns<RecurrenceRow[]>();

    if (error) {
      throw new Error(`Falha ao listar recorrências: ${error.message}`);
    }

    return (data ?? []).map(mapRecurrenceRow);
  }

  async getRecurrenceById(
    userId: string,
    recurrenceId: string,
  ): Promise<Recurrence | null> {
    const { data, error } = await this.client
      .from("recurrences")
      .select("*")
      .eq("id", recurrenceId)
      .eq("user_id", userId)
      .maybeSingle<RecurrenceRow>();

    if (error) {
      throw new Error(`Falha ao consultar recorrência: ${error.message}`);
    }

    return data ? mapRecurrenceRow(data) : null;
  }

  async createRecurrence(
    userId: string,
    input: CreateRecurrenceInput,
  ): Promise<Recurrence> {
    const { data, error } = await this.client
      .from("recurrences")
      .insert({
        user_id: userId,
        kind: input.kind,
        amount_cents: input.amountCents,
        description: input.description.trim(),
        category_id: input.categoryId,
        card_id: input.cardId,
        day_of_month: input.dayOfMonth,
        start_month: input.startMonth,
        end_month: input.endMonth ?? null,
      })
      .select("*")
      .single<RecurrenceRow>();

    if (error) {
      throw new Error(`Falha ao criar recorrência: ${error.message}`);
    }

    return mapRecurrenceRow(data);
  }

  async updateRecurrence(
    userId: string,
    recurrenceId: string,
    patch: UpdateRecurrencePatch,
  ): Promise<Recurrence | null> {
    const updatePayload: Record<string, unknown> = {};
    if (patch.amountCents !== undefined) {
      updatePayload["amount_cents"] = patch.amountCents;
    }
    if (patch.description !== undefined) {
      updatePayload["description"] = patch.description.trim();
    }
    if (patch.categoryId !== undefined) {
      updatePayload["category_id"] = patch.categoryId;
    }
    if (patch.cardId !== undefined) {
      updatePayload["card_id"] = patch.cardId;
    }
    if (patch.dayOfMonth !== undefined) {
      updatePayload["day_of_month"] = patch.dayOfMonth;
    }
    if (patch.startMonth !== undefined) {
      updatePayload["start_month"] = patch.startMonth;
    }
    if (patch.endMonth !== undefined) {
      updatePayload["end_month"] = patch.endMonth;
    }

    const { data, error } = await this.client
      .from("recurrences")
      .update(updatePayload)
      .eq("id", recurrenceId)
      .eq("user_id", userId)
      .select("*")
      .maybeSingle<RecurrenceRow>();

    if (error) {
      throw new Error(`Falha ao atualizar recorrência: ${error.message}`);
    }

    return data ? mapRecurrenceRow(data) : null;
  }

  async deleteRecurrence(
    userId: string,
    recurrenceId: string,
  ): Promise<boolean> {
    const { data, error } = await this.client
      .from("recurrences")
      .delete()
      .eq("id", recurrenceId)
      .eq("user_id", userId)
      .select("id")
      .maybeSingle<{ id: string }>();

    if (error) {
      throw new Error(`Falha ao excluir recorrência: ${error.message}`);
    }

    return data !== null;
  }

  async listRecurrenceExceptions(
    userId: string,
    competencia: Competencia,
  ): Promise<RecurrenceException[]> {
    const { data, error } = await this.client
      .from("recurrence_exceptions")
      .select("*")
      .eq("user_id", userId)
      .eq("competencia", competencia)
      .returns<RecurrenceExceptionRow[]>();

    if (error) {
      throw new Error(`Falha ao listar exceções de recorrência: ${error.message}`);
    }

    return (data ?? []).map(mapRecurrenceExceptionRow);
  }

  async upsertRecurrenceException(
    userId: string,
    input: UpsertRecurrenceExceptionInput,
  ): Promise<RecurrenceException> {
    const { data, error } = await this.client
      .from("recurrence_exceptions")
      .upsert(
        {
          user_id: userId,
          recurrence_id: input.recurrenceId,
          competencia: input.competencia,
          action: input.action,
          override_entry_id: input.overrideEntryId,
        },
        { onConflict: "recurrence_id,competencia" },
      )
      .select("*")
      .single<RecurrenceExceptionRow>();

    if (error) {
      throw new Error(`Falha ao registrar exceção de recorrência: ${error.message}`);
    }

    return mapRecurrenceExceptionRow(data);
  }

  async deleteRecurrenceEntriesFromMonth(
    userId: string,
    recurrenceId: string,
    fromCompetencia: Competencia,
    excludeEntryId?: string,
  ): Promise<number> {
    let query = this.client
      .from("entries")
      .delete()
      .eq("user_id", userId)
      .eq("recurrence_id", recurrenceId)
      .gte("recurrence_month", fromCompetencia);

    if (excludeEntryId) {
      query = query.neq("id", excludeEntryId);
    }

    const { data, error } = await query
      .select("id")
      .returns<Array<{ id: string }>>();

    if (error) {
      throw new Error(
        `Falha ao remover lançamentos futuros da recorrência: ${error.message}`,
      );
    }

    return data?.length ?? 0;
  }

  async deleteRecurrenceExceptionsFromMonth(
    userId: string,
    recurrenceId: string,
    fromCompetencia: Competencia,
  ): Promise<number> {
    const { data, error } = await this.client
      .from("recurrence_exceptions")
      .delete()
      .eq("user_id", userId)
      .eq("recurrence_id", recurrenceId)
      .gte("competencia", fromCompetencia)
      .select("id")
      .returns<Array<{ id: string }>>();

    if (error) {
      throw new Error(
        `Falha ao remover exceções futuras da recorrência: ${error.message}`,
      );
    }

    return data?.length ?? 0;
  }

  async listPluggyConnections(userId: string): Promise<PluggyConnectionRecord[]> {
    const { data, error } = await this.client
      .from("pluggy_connections")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .returns<PluggyConnectionRow[]>();

    if (error) {
      throw new Error(`Falha ao listar conexões Pluggy: ${error.message}`);
    }

    return (data ?? []).map(mapPluggyConnectionRow);
  }

  async getPluggyConnectionById(
    userId: string,
    connectionId: string,
  ): Promise<PluggyConnectionRecord | null> {
    const { data, error } = await this.client
      .from("pluggy_connections")
      .select("*")
      .eq("id", connectionId)
      .eq("user_id", userId)
      .maybeSingle<PluggyConnectionRow>();

    if (error) {
      throw new Error(`Falha ao consultar conexão Pluggy: ${error.message}`);
    }

    return data ? mapPluggyConnectionRow(data) : null;
  }

  async findPluggyConnectionsByItemId(
    pluggyItemId: string,
  ): Promise<PluggyConnectionRecord[]> {
    const { data, error } = await this.client
      .from("pluggy_connections")
      .select("*")
      .eq("pluggy_item_id", pluggyItemId)
      .returns<PluggyConnectionRow[]>();

    if (error) {
      throw new Error(
        `Falha ao localizar conexões Pluggy por itemId: ${error.message}`,
      );
    }

    return (data ?? []).map(mapPluggyConnectionRow);
  }

  async listAllActivePluggyConnections(): Promise<PluggyConnectionRecord[]> {
    const { data, error } = await this.client
      .from("pluggy_connections")
      .select("*")
      .returns<PluggyConnectionRow[]>();

    if (error) {
      throw new Error(
        `Falha ao listar conexões Pluggy: ${error.message}`,
      );
    }

    return (data ?? []).map(mapPluggyConnectionRow);
  }

  async createPluggyConnection(
    userId: string,
    input: CreatePluggyConnectionStorageInput,
  ): Promise<PluggyConnectionRecord> {
    const { data, error } = await this.client
      .from("pluggy_connections")
      .insert({
        user_id: userId,
        pluggy_item_id: input.pluggyItemId.trim(),
        label: input.label.trim(),
        institution_name: input.institutionName.trim(),
        pluggy_client_id: input.pluggyClientId.trim(),
        encrypted_client_secret: input.encryptedClientSecret,
        secret_iv: input.secretIv,
        status: input.status ?? "active",
        last_synced_at: input.lastSyncedAt ?? null,
        last_error: input.lastError ?? null,
        // Só envia quando há valor: mantém compatível com bancos sem a migration 0008.
        ...(input.bankUpdatedAt
          ? { bank_updated_at: input.bankUpdatedAt }
          : {}),
      })
      .select("*")
      .single<PluggyConnectionRow>();

    if (error) {
      if (error.code === "23505") {
        throw new Error("CONNECTION_DUPLICATE");
      }
      throw new Error(`Falha ao criar conexão Pluggy: ${error.message}`);
    }

    return mapPluggyConnectionRow(data);
  }

  async updatePluggyConnection(
    userId: string,
    connectionId: string,
    patch: UpdatePluggyConnectionStoragePatch,
  ): Promise<PluggyConnectionRecord | null> {
    const updatePayload: Record<string, unknown> = {};
    if (patch.label !== undefined) {
      updatePayload["label"] = patch.label.trim();
    }
    if (patch.institutionName !== undefined) {
      updatePayload["institution_name"] = patch.institutionName.trim();
    }
    if (patch.pluggyClientId !== undefined) {
      updatePayload["pluggy_client_id"] = patch.pluggyClientId.trim();
    }
    if (patch.encryptedClientSecret !== undefined) {
      updatePayload["encrypted_client_secret"] = patch.encryptedClientSecret;
    }
    if (patch.secretIv !== undefined) {
      updatePayload["secret_iv"] = patch.secretIv;
    }
    if (patch.status !== undefined) {
      updatePayload["status"] = patch.status;
    }
    if (patch.lastSyncedAt !== undefined) {
      updatePayload["last_synced_at"] = patch.lastSyncedAt;
    }
    if (patch.lastError !== undefined) {
      updatePayload["last_error"] = patch.lastError;
    }
    if (patch.bankUpdatedAt !== undefined) {
      updatePayload["bank_updated_at"] = patch.bankUpdatedAt;
    }

    const { data, error } = await this.client
      .from("pluggy_connections")
      .update(updatePayload)
      .eq("id", connectionId)
      .eq("user_id", userId)
      .select("*")
      .maybeSingle<PluggyConnectionRow>();

    if (error) {
      throw new Error(`Falha ao atualizar conexão Pluggy: ${error.message}`);
    }

    return data ? mapPluggyConnectionRow(data) : null;
  }

  async deletePluggyConnection(
    userId: string,
    connectionId: string,
  ): Promise<boolean> {
    const { data, error } = await this.client
      .from("pluggy_connections")
      .delete()
      .eq("id", connectionId)
      .eq("user_id", userId)
      .select("id")
      .maybeSingle<{ id: string }>();

    if (error) {
      throw new Error(`Falha ao excluir conexão Pluggy: ${error.message}`);
    }

    return data !== null;
  }

  async listPluggyAccountsByConnection(
    userId: string,
    connectionId: string,
  ): Promise<PluggyAccount[]> {
    const { data, error } = await this.client
      .from("pluggy_accounts")
      .select("*")
      .eq("user_id", userId)
      .eq("connection_id", connectionId)
      .order("name", { ascending: true })
      .returns<PluggyAccountRow[]>();

    if (error) {
      throw new Error(`Falha ao listar contas conectadas: ${error.message}`);
    }

    return (data ?? []).map(mapPluggyAccountRow);
  }

  async listPluggyAccountsForUsers(
    userIds: readonly string[],
  ): Promise<PluggyAccount[]> {
    if (userIds.length === 0) {
      return [];
    }
    const { data, error } = await this.client
      .from("pluggy_accounts")
      .select("*")
      .in("user_id", [...userIds])
      .order("name", { ascending: true })
      .returns<PluggyAccountRow[]>();

    if (error) {
      throw new Error(
        `Falha ao listar contas conectadas do casal: ${error.message}`,
      );
    }

    return (data ?? []).map(mapPluggyAccountRow);
  }

  async upsertPluggyAccount(
    userId: string,
    input: UpsertPluggyAccountStorageInput,
  ): Promise<PluggyAccount> {
    const { data: existing, error: lookupError } = await this.client
      .from("pluggy_accounts")
      .select("*")
      .eq("user_id", userId)
      .eq("pluggy_account_id", input.pluggyAccountId)
      .maybeSingle<PluggyAccountRow>();

    if (lookupError) {
      throw new Error(
        `Falha ao consultar conta conectada: ${lookupError.message}`,
      );
    }

    if (existing) {
      const updatePayload: Record<string, unknown> = {
        connection_id: input.connectionId,
        type: input.type,
        subtype: input.subtype,
        name: input.name,
        number_mask: input.numberMask,
        balance_cents: input.balanceCents,
        currency_code: input.currencyCode,
      };
      if (input.cardId !== undefined) {
        updatePayload["card_id"] = input.cardId;
      }
      if (input.syncEnabled !== undefined) {
        updatePayload["sync_enabled"] = input.syncEnabled;
      }

      const { data: updated, error: updateError } = await this.client
        .from("pluggy_accounts")
        .update(updatePayload)
        .eq("id", existing.id)
        .eq("user_id", userId)
        .select("*")
        .single<PluggyAccountRow>();

      if (updateError) {
        throw new Error(
          `Falha ao atualizar conta conectada: ${updateError.message}`,
        );
      }

      return mapPluggyAccountRow(updated);
    }

    const { data: inserted, error: insertError } = await this.client
      .from("pluggy_accounts")
      .insert({
        user_id: userId,
        connection_id: input.connectionId,
        pluggy_account_id: input.pluggyAccountId,
        type: input.type,
        subtype: input.subtype,
        name: input.name,
        number_mask: input.numberMask,
        balance_cents: input.balanceCents,
        currency_code: input.currencyCode,
        card_id: input.cardId ?? null,
        sync_enabled: input.syncEnabled ?? true,
      })
      .select("*")
      .single<PluggyAccountRow>();

    if (insertError) {
      throw new Error(
        `Falha ao salvar conta conectada: ${insertError.message}`,
      );
    }

    return mapPluggyAccountRow(inserted);
  }

  async updatePluggyAccount(
    userId: string,
    accountId: string,
    patch: UpdatePluggyAccountStoragePatch,
  ): Promise<PluggyAccount | null> {
    const updatePayload: Record<string, unknown> = {};
    if (patch.syncEnabled !== undefined) {
      updatePayload["sync_enabled"] = patch.syncEnabled;
    }
    if (patch.cardId !== undefined) {
      updatePayload["card_id"] = patch.cardId;
    }

    const { data, error } = await this.client
      .from("pluggy_accounts")
      .update(updatePayload)
      .eq("id", accountId)
      .eq("user_id", userId)
      .select("*")
      .maybeSingle<PluggyAccountRow>();

    if (error) {
      throw new Error(`Falha ao atualizar conta conectada: ${error.message}`);
    }

    return data ? mapPluggyAccountRow(data) : null;
  }

  async listPluggyCategoryRulesForUsers(
    userIds: readonly string[],
  ): Promise<PluggyCategoryRule[]> {
    if (userIds.length === 0) {
      return [];
    }
    const { data, error } = await this.client
      .from("pluggy_category_rules")
      .select("*")
      .in("user_id", [...userIds])
      .order("created_at", { ascending: true })
      .returns<PluggyCategoryRuleRow[]>();

    if (error) {
      throw new Error(
        `Falha ao listar regras de categorização: ${error.message}`,
      );
    }

    return (data ?? []).map(mapPluggyCategoryRuleRow);
  }

  async upsertPluggyCategoryRule(
    userId: string,
    matchPattern: string,
    categoryId: string | null | undefined,
    _now?: Date,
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

    const { data: existingList, error: lookupError } = await this.client
      .from("pluggy_category_rules")
      .select("*")
      .eq("user_id", userId)
      .returns<PluggyCategoryRuleRow[]>();

    if (lookupError) {
      throw new Error(
        `Falha ao consultar regras de categorização: ${lookupError.message}`,
      );
    }

    const existing = (existingList ?? []).find(
      (rule) => rule.match_pattern.trim().toLowerCase() === normalized,
    );

    if (existing) {
      const nextCategoryId =
        categoryId !== undefined ? categoryId : existing.category_id;
      const nextCustomDescription =
        normalizedCustom !== undefined
          ? normalizedCustom
          : (existing.custom_description ?? null);

      const { data: updated, error: updateError } = await this.client
        .from("pluggy_category_rules")
        .update({
          match_pattern: trimmed,
          category_id: nextCategoryId,
          custom_description: nextCustomDescription,
        })
        .eq("id", existing.id)
        .eq("user_id", userId)
        .select("*")
        .single<PluggyCategoryRuleRow>();

      if (updateError) {
        throw new Error(
          `Falha ao atualizar regra de categorização: ${updateError.message}`,
        );
      }

      return mapPluggyCategoryRuleRow(updated);
    }

    const { data: inserted, error: insertError } = await this.client
      .from("pluggy_category_rules")
      .insert({
        user_id: userId,
        match_pattern: trimmed,
        category_id: categoryId ?? null,
        custom_description: normalizedCustom ?? null,
      })
      .select("*")
      .single<PluggyCategoryRuleRow>();

    if (insertError) {
      throw new Error(
        `Falha ao criar regra de categorização: ${insertError.message}`,
      );
    }

    return mapPluggyCategoryRuleRow(inserted);
  }

  async deletePluggyCategoryRule(
    userId: string,
    ruleId: string,
  ): Promise<boolean> {
    const { data, error } = await this.client
      .from("pluggy_category_rules")
      .delete()
      .eq("id", ruleId)
      .eq("user_id", userId)
      .select("id")
      .maybeSingle<{ id: string }>();

    if (error) {
      throw new Error(
        `Falha ao excluir regra de categorização: ${error.message}`,
      );
    }

    return data !== null;
  }

  async listReservesForUsers(userIds: readonly string[]): Promise<Reserve[]> {
    if (userIds.length === 0) {
      return [];
    }
    const { data, error } = await this.client
      .from("reserves")
      .select("*")
      .in("user_id", [...userIds])
      .order("balance_cents", { ascending: false })
      .order("name", { ascending: true })
      .returns<ReserveRow[]>();

    if (error) {
      throw new Error(`Falha ao listar reservas: ${error.message}`);
    }

    return (data ?? []).map(mapReserveRow);
  }

  async getReserveByIdForUsers(
    userIds: readonly string[],
    reserveId: string,
  ): Promise<Reserve | null> {
    if (userIds.length === 0) {
      return null;
    }
    const { data, error } = await this.client
      .from("reserves")
      .select("*")
      .eq("id", reserveId)
      .in("user_id", [...userIds])
      .maybeSingle<ReserveRow>();

    if (error) {
      throw new Error(`Falha ao consultar reserva: ${error.message}`);
    }

    return data ? mapReserveRow(data) : null;
  }

  async createReserve(
    userId: string,
    input: CreateReserveStorageInput,
  ): Promise<Reserve> {
    const { data, error } = await this.client
      .from("reserves")
      .insert({
        user_id: userId,
        connection_id: input.connectionId ?? null,
        external_source: input.externalSource ?? null,
        external_id: input.externalId ?? null,
        name: input.name.trim(),
        custom_name: input.customName?.trim() || null,
        institution_name: (input.institutionName ?? "").trim(),
        investment_type: input.investmentType ?? "MANUAL",
        investment_subtype: (input.investmentSubtype ?? "").trim(),
        rate_label: (input.rateLabel ?? "").trim(),
        balance_cents: input.balanceCents,
        goal_cents: input.goalCents ?? null,
        flavor: input.flavor ?? "ceu",
        is_hidden: input.isHidden ?? false,
        synced_at: input.syncedAt ?? null,
      })
      .select("*")
      .single<ReserveRow>();

    if (error) {
      throw new Error(`Falha ao criar reserva: ${error.message}`);
    }

    return mapReserveRow(data);
  }

  async upsertPluggyReservesBulk(
    userId: string,
    inputs: readonly UpsertPluggyReserveStorageInput[],
  ): Promise<Reserve[]> {
    if (inputs.length === 0) {
      return [];
    }

    const CHUNK_SIZE = 200;
    const externalIds = Array.from(
      new Set(inputs.map((item) => item.externalId)),
    );
    const existingByExternalId = new Map<string, ReserveRow>();

    for (let i = 0; i < externalIds.length; i += CHUNK_SIZE) {
      const chunk = externalIds.slice(i, i + CHUNK_SIZE);
      const { data: existingRows, error: lookupError } = await this.client
        .from("reserves")
        .select("*")
        .eq("user_id", userId)
        .eq("external_source", "pluggy")
        .in("external_id", chunk)
        .returns<ReserveRow[]>();

      if (lookupError) {
        throw new Error(
          `Falha ao consultar reservas Pluggy existentes: ${lookupError.message}`,
        );
      }

      for (const row of existingRows ?? []) {
        if (row.external_id) {
          existingByExternalId.set(row.external_id, row);
        }
      }
    }

    const results: Reserve[] = [];
    const toUpdate: Array<Record<string, unknown>> = [];
    const toInsert: Array<Record<string, unknown>> = [];

    for (const input of inputs) {
      const nextName = input.name.trim();
      const nextInstitution = input.institutionName.trim();
      const nextSubtype = input.investmentSubtype.trim();
      const nextRateLabel = input.rateLabel.trim();
      const existing = existingByExternalId.get(input.externalId);

      if (existing) {
        const unchanged =
          existing.connection_id === input.connectionId &&
          existing.name === nextName &&
          existing.institution_name === nextInstitution &&
          existing.investment_type === input.investmentType &&
          existing.investment_subtype === nextSubtype &&
          existing.rate_label === nextRateLabel &&
          existing.balance_cents === input.balanceCents;

        if (unchanged) {
          results.push(mapReserveRow(existing));
          continue;
        }

        toUpdate.push({
          id: existing.id,
          user_id: userId,
          connection_id: input.connectionId,
          external_source: existing.external_source,
          external_id: existing.external_id,
          name: nextName,
          custom_name: existing.custom_name,
          institution_name: nextInstitution,
          investment_type: input.investmentType,
          investment_subtype: nextSubtype,
          rate_label: nextRateLabel,
          balance_cents: input.balanceCents,
          goal_cents: existing.goal_cents,
          flavor: existing.flavor,
          is_hidden: existing.is_hidden,
          synced_at: input.syncedAt,
        });
      } else {
        toInsert.push({
          user_id: userId,
          connection_id: input.connectionId,
          external_source: "pluggy",
          external_id: input.externalId,
          name: nextName,
          custom_name: null,
          institution_name: nextInstitution,
          investment_type: input.investmentType,
          investment_subtype: nextSubtype,
          rate_label: nextRateLabel,
          balance_cents: input.balanceCents,
          goal_cents: null,
          flavor: input.flavor,
          is_hidden: false,
          synced_at: input.syncedAt,
        });
      }
    }

    for (let i = 0; i < toUpdate.length; i += CHUNK_SIZE) {
      const chunk = toUpdate.slice(i, i + CHUNK_SIZE);
      const { data: updatedRows, error: updateError } = await this.client
        .from("reserves")
        .upsert(chunk, { onConflict: "id" })
        .select("*")
        .returns<ReserveRow[]>();

      if (updateError) {
        throw new Error(
          `Falha ao atualizar reservas Pluggy em lote: ${updateError.message}`,
        );
      }
      for (const row of updatedRows ?? []) {
        results.push(mapReserveRow(row));
      }
    }

    for (let i = 0; i < toInsert.length; i += CHUNK_SIZE) {
      const chunk = toInsert.slice(i, i + CHUNK_SIZE);
      const { data: insertedRows, error: insertError } = await this.client
        .from("reserves")
        .insert(chunk)
        .select("*")
        .returns<ReserveRow[]>();

      if (insertError) {
        throw new Error(
          `Falha ao inserir reservas Pluggy: ${insertError.message}`,
        );
      }
      for (const row of insertedRows ?? []) {
        results.push(mapReserveRow(row));
      }
    }

    return results;
  }

  async updateReserve(
    userId: string,
    reserveId: string,
    patch: UpdateReserveStoragePatch,
  ): Promise<Reserve | null> {
    const updatePayload: Record<string, unknown> = {};
    if (patch.customName !== undefined) {
      updatePayload["custom_name"] = patch.customName?.trim() || null;
    }
    if (patch.balanceCents !== undefined) {
      updatePayload["balance_cents"] = patch.balanceCents;
    }
    if (patch.goalCents !== undefined) {
      updatePayload["goal_cents"] = patch.goalCents;
    }
    if (patch.flavor !== undefined) {
      updatePayload["flavor"] = patch.flavor;
    }
    if (patch.institutionName !== undefined) {
      updatePayload["institution_name"] = patch.institutionName.trim();
    }
    if (patch.isHidden !== undefined) {
      updatePayload["is_hidden"] = patch.isHidden;
    }

    const { data, error } = await this.client
      .from("reserves")
      .update(updatePayload)
      .eq("id", reserveId)
      .eq("user_id", userId)
      .select("*")
      .maybeSingle<ReserveRow>();

    if (error) {
      throw new Error(`Falha ao atualizar reserva: ${error.message}`);
    }

    return data ? mapReserveRow(data) : null;
  }

  async deleteReserve(userId: string, reserveId: string): Promise<boolean> {
    const { data, error } = await this.client
      .from("reserves")
      .delete()
      .eq("id", reserveId)
      .eq("user_id", userId)
      .select("id")
      .maybeSingle<{ id: string }>();

    if (error) {
      throw new Error(`Falha ao excluir reserva: ${error.message}`);
    }

    return data !== null;
  }
}

interface ReserveRow {
  id: string;
  user_id: string;
  connection_id: string | null;
  external_source: "pluggy" | null;
  external_id: string | null;
  name: string;
  custom_name: string | null;
  institution_name: string;
  investment_type: ReserveInvestmentType;
  investment_subtype: string;
  rate_label: string;
  balance_cents: number;
  goal_cents: number | null;
  flavor: CategoryFlavorId;
  is_hidden: boolean;
  synced_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapReserveRow(row: ReserveRow): Reserve {
  return {
    id: row.id,
    userId: row.user_id,
    connectionId: row.connection_id,
    externalSource: row.external_source,
    externalId: row.external_id,
    name: row.name,
    customName: row.custom_name,
    institutionName: row.institution_name,
    investmentType: row.investment_type,
    investmentSubtype: row.investment_subtype,
    rateLabel: row.rate_label,
    balanceCents: row.balance_cents,
    goalCents: row.goal_cents,
    flavor: row.flavor,
    isHidden: row.is_hidden,
    syncedAt: row.synced_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
