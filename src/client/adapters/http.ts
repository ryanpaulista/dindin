import {
  cardResponseSchema,
  cardsListResponseSchema,
  categoriesListResponseSchema,
  categoryResponseSchema,
  copyPreviousIncomeResponseSchema,
  createEntryResponseSchema,
  deleteCardResponseSchema,
  deleteCategoryResponseSchema,
  deleteEntryResponseSchema,
  deletePluggyConnectionResponseSchema,
  deletePluggyRuleResponseSchema,
  deleteReserveResponseSchema,
  healthResponseSchema,
  householdResponseSchema,
  leaveHouseholdResponseSchema,
  meResponseSchema,
  monthSummaryResponseSchema,
  todayResponseSchema,
  pluggyAccountResponseSchema,
  pluggyConnectionResponseSchema,
  pluggyConnectionsListResponseSchema,
  pluggyRulesListResponseSchema,
  pluggySyncResponseSchema,
  profileResponseSchema,
  reserveResponseSchema,
  reservesListResponseSchema,
  updateEntryResponseSchema,
  type CardResponse,
  type CardsListResponse,
  type CategoriesListResponse,
  type CategoryResponse,
  type Competencia,
  type CopyPreviousIncomeResponse,
  type CreateCardRequest,
  type CreateCategoryRequest,
  type CreateEntryRequest,
  type CreateHouseholdRequest,
  type CreatePluggyConnectionRequest,
  type CreateReserveRequest,
  type DeleteCardResponse,
  type DeleteCategoryRequest,
  type DeleteCategoryResponse,
  type DeletePluggyConnectionResponse,
  type DeletePluggyRuleResponse,
  type DeleteReserveResponse,
  type Entry,
  type HealthResponse,
  type HouseholdResponse,
  type JoinHouseholdRequest,
  type LeaveHouseholdResponse,
  type MeResponse,
  type MonthOwnerScope,
  type MonthSummaryResponse,
  type TodayResponse,
  type PluggyAccountResponse,
  type PluggyConnectionResponse,
  type PluggyConnectionsListResponse,
  type PluggyRulesListResponse,
  type PluggySyncRequest,
  type PluggySyncResponse,
  type Profile,
  type RecurrenceScope,
  type ReserveResponse,
  type ReservesListResponse,
  type UpdateCardRequest,
  type UpdateCategoryRequest,
  type UpdateEntryRequest,
  type UpdatePluggyAccountRequest,
  type UpdatePluggyConnectionRequest,
  type UpdateProfileRequest,
  type UpdateReserveRequest,
} from "../../shared/index.ts";

export interface ApiClient {
  getHealth(): Promise<HealthResponse>;
  onboarding(token: string, displayName?: string): Promise<MeResponse>;
  getMe(token: string): Promise<MeResponse>;
  getProfile(token: string): Promise<Profile>;
  updateProfile(token: string, patch: UpdateProfileRequest): Promise<Profile>;
  getMonthSummary(
    token: string,
    competencia: Competencia,
    ownerScope?: MonthOwnerScope,
  ): Promise<MonthSummaryResponse>;
  /** Superfície Hoje; `reviewAll` traz todos os Lançamentos a revisar, não só a prévia. */
  getToday(token: string, options?: { reviewAll?: boolean }): Promise<TodayResponse>;
  getHousehold(token: string): Promise<HouseholdResponse>;
  createHousehold(
    token: string,
    input?: CreateHouseholdRequest,
  ): Promise<HouseholdResponse>;
  joinHousehold(
    token: string,
    input: JoinHouseholdRequest,
  ): Promise<HouseholdResponse>;
  leaveHousehold(token: string): Promise<LeaveHouseholdResponse>;
  listCategories(token: string): Promise<CategoriesListResponse>;
  createCategory(
    token: string,
    input: CreateCategoryRequest,
  ): Promise<CategoryResponse>;
  updateCategory(
    token: string,
    id: string,
    patch: UpdateCategoryRequest,
  ): Promise<CategoryResponse>;
  deleteCategory(
    token: string,
    id: string,
    options?: DeleteCategoryRequest,
  ): Promise<DeleteCategoryResponse>;
  listCards(token: string): Promise<CardsListResponse>;
  createCard(token: string, input: CreateCardRequest): Promise<CardResponse>;
  updateCard(
    token: string,
    id: string,
    patch: UpdateCardRequest,
  ): Promise<CardResponse>;
  deleteCard(token: string, id: string): Promise<DeleteCardResponse>;
  createEntry(token: string, payload: CreateEntryRequest): Promise<Entry>;
  updateEntry(
    token: string,
    entryId: string,
    patch: UpdateEntryRequest,
  ): Promise<Entry>;
  deleteEntry(
    token: string,
    entryId: string,
    scope?: RecurrenceScope,
  ): Promise<string>;
  copyPreviousIncome(
    token: string,
    competencia: Competencia,
  ): Promise<CopyPreviousIncomeResponse>;
  listPluggyConnections(token: string): Promise<PluggyConnectionsListResponse>;
  createPluggyConnection(
    token: string,
    input: CreatePluggyConnectionRequest,
  ): Promise<PluggyConnectionResponse>;
  updatePluggyConnection(
    token: string,
    connectionId: string,
    patch: UpdatePluggyConnectionRequest,
  ): Promise<PluggyConnectionResponse>;
  deletePluggyConnection(
    token: string,
    connectionId: string,
  ): Promise<DeletePluggyConnectionResponse>;
  updatePluggyAccount(
    token: string,
    accountId: string,
    patch: UpdatePluggyAccountRequest,
  ): Promise<PluggyAccountResponse>;
  syncPluggy(
    token: string,
    input?: PluggySyncRequest,
  ): Promise<PluggySyncResponse>;
  listPluggyRules(token: string): Promise<PluggyRulesListResponse>;
  deletePluggyRule(
    token: string,
    ruleId: string,
  ): Promise<DeletePluggyRuleResponse>;
  listReserves?(
    token: string,
    ownerScope?: MonthOwnerScope,
  ): Promise<ReservesListResponse>;
  createReserve?(
    token: string,
    input: CreateReserveRequest,
  ): Promise<ReserveResponse>;
  updateReserve?(
    token: string,
    reserveId: string,
    patch: UpdateReserveRequest,
  ): Promise<ReserveResponse>;
  deleteReserve?(
    token: string,
    reserveId: string,
  ): Promise<DeleteReserveResponse>;
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly linkedEntriesCount?: number;

  constructor(
    message: string,
    status: number,
    code?: string,
    linkedEntriesCount?: number,
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.linkedEntriesCount = linkedEntriesCount;
  }
}

export interface HttpApiClientOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  getAccessToken?: () => string | null;
}

export interface AppRequestTarget {
  request(input: string, init?: RequestInit): Response | Promise<Response>;
}

type Transport = (path: string, init?: RequestInit) => Promise<Response>;

function buildHeaders(
  initHeaders: HeadersInit | undefined,
  accessToken: string | null | undefined,
): Headers {
  const headers = new Headers(initHeaders);
  if (!headers.has("Accept")) {
    headers.set("Accept", "application/json");
  }
  if (accessToken && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }
  return headers;
}

async function readErrorDetails(
  response: Response,
  path: string,
): Promise<{ message: string; code?: string; linkedEntriesCount?: number }> {
  try {
    const body = (await response.json()) as {
      error?: {
        code?: string;
        message?: string;
        linkedEntriesCount?: number;
      };
    };
    if (body?.error?.message) {
      return {
        message: body.error.message,
        code: body.error.code,
        linkedEntriesCount:
          typeof body.error.linkedEntriesCount === "number"
            ? body.error.linkedEntriesCount
            : undefined,
      };
    }
  } catch {
    // Corpo não-JSON; usa mensagem padrão.
  }

  return {
    message: `Falha na requisição para ${path} (${response.status}).`,
  };
}

function createApiClientFromTransport(
  transport: Transport,
  getAccessToken?: () => string | null,
): ApiClient {
  async function requestJson(
    path: string,
    init?: RequestInit,
    explicitToken?: string,
  ): Promise<unknown> {
    const token = explicitToken ?? (getAccessToken ? getAccessToken() : null);
    const response = await transport(path, {
      ...init,
      headers: buildHeaders(init?.headers, token),
    });

    if (!response.ok) {
      const details = await readErrorDetails(response, path);
      throw new ApiClientError(
        details.message,
        response.status,
        details.code,
        details.linkedEntriesCount,
      );
    }

    return response.json();
  }

  return {
    async getHealth(): Promise<HealthResponse> {
      const payload = await requestJson("/api/health", { method: "GET" });
      return healthResponseSchema.parse(payload);
    },

    async onboarding(token: string, displayName?: string): Promise<MeResponse> {
      const payload = await requestJson(
        "/api/onboarding",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            displayName !== undefined ? { displayName } : {},
          ),
        },
        token,
      );
      return meResponseSchema.parse(payload);
    },

    async getMe(token: string): Promise<MeResponse> {
      const payload = await requestJson("/api/me", { method: "GET" }, token);
      return meResponseSchema.parse(payload);
    },

    async getProfile(token: string): Promise<Profile> {
      const payload = await requestJson(
        "/api/profile",
        { method: "GET" },
        token,
      );
      return profileResponseSchema.parse(payload).profile;
    },

    async updateProfile(
      token: string,
      patch: UpdateProfileRequest,
    ): Promise<Profile> {
      const payload = await requestJson(
        "/api/profile",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        },
        token,
      );
      return profileResponseSchema.parse(payload).profile;
    },

    async getMonthSummary(
      token: string,
      competencia: Competencia,
      ownerScope?: MonthOwnerScope,
    ): Promise<MonthSummaryResponse> {
      const suffix = ownerScope
        ? `?owner=${encodeURIComponent(ownerScope)}`
        : "";
      const payload = await requestJson(
        `/api/months/${encodeURIComponent(competencia)}${suffix}`,
        { method: "GET" },
        token,
      );
      return monthSummaryResponseSchema.parse(payload);
    },

    async getToday(
      token: string,
      options?: { reviewAll?: boolean },
    ): Promise<TodayResponse> {
      const suffix = options?.reviewAll ? "?review=all" : "";
      const payload = await requestJson(
        `/api/today${suffix}`,
        { method: "GET" },
        token,
      );
      return todayResponseSchema.parse(payload);
    },

    async getHousehold(token: string): Promise<HouseholdResponse> {
      const payload = await requestJson(
        "/api/household",
        { method: "GET" },
        token,
      );
      return householdResponseSchema.parse(payload);
    },

    async createHousehold(
      token: string,
      input: CreateHouseholdRequest = {},
    ): Promise<HouseholdResponse> {
      const payload = await requestJson(
        "/api/household",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        },
        token,
      );
      return householdResponseSchema.parse(payload);
    },

    async joinHousehold(
      token: string,
      input: JoinHouseholdRequest,
    ): Promise<HouseholdResponse> {
      const payload = await requestJson(
        "/api/household/join",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        },
        token,
      );
      return householdResponseSchema.parse(payload);
    },

    async leaveHousehold(token: string): Promise<LeaveHouseholdResponse> {
      const payload = await requestJson(
        "/api/household/leave",
        { method: "DELETE" },
        token,
      );
      return leaveHouseholdResponseSchema.parse(payload);
    },

    async listCategories(token: string): Promise<CategoriesListResponse> {
      const payload = await requestJson(
        "/api/categories",
        { method: "GET" },
        token,
      );
      return categoriesListResponseSchema.parse(payload);
    },

    async createCategory(
      token: string,
      input: CreateCategoryRequest,
    ): Promise<CategoryResponse> {
      const payload = await requestJson(
        "/api/categories",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        },
        token,
      );
      return categoryResponseSchema.parse(payload);
    },

    async updateCategory(
      token: string,
      id: string,
      patch: UpdateCategoryRequest,
    ): Promise<CategoryResponse> {
      const payload = await requestJson(
        `/api/categories/${encodeURIComponent(id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        },
        token,
      );
      return categoryResponseSchema.parse(payload);
    },

    async deleteCategory(
      token: string,
      id: string,
      options?: DeleteCategoryRequest,
    ): Promise<DeleteCategoryResponse> {
      const payload = await requestJson(
        `/api/categories/${encodeURIComponent(id)}`,
        {
          method: "DELETE",
          headers: options ? { "Content-Type": "application/json" } : undefined,
          body: options ? JSON.stringify(options) : undefined,
        },
        token,
      );
      return deleteCategoryResponseSchema.parse(payload);
    },

    async listCards(token: string): Promise<CardsListResponse> {
      const payload = await requestJson(
        "/api/cards",
        { method: "GET" },
        token,
      );
      return cardsListResponseSchema.parse(payload);
    },

    async createCard(
      token: string,
      input: CreateCardRequest,
    ): Promise<CardResponse> {
      const payload = await requestJson(
        "/api/cards",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        },
        token,
      );
      return cardResponseSchema.parse(payload);
    },

    async updateCard(
      token: string,
      id: string,
      patch: UpdateCardRequest,
    ): Promise<CardResponse> {
      const payload = await requestJson(
        `/api/cards/${encodeURIComponent(id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        },
        token,
      );
      return cardResponseSchema.parse(payload);
    },

    async deleteCard(token: string, id: string): Promise<DeleteCardResponse> {
      const payload = await requestJson(
        `/api/cards/${encodeURIComponent(id)}`,
        { method: "DELETE" },
        token,
      );
      return deleteCardResponseSchema.parse(payload);
    },

    async createEntry(
      token: string,
      input: CreateEntryRequest,
    ): Promise<Entry> {
      const payload = await requestJson(
        "/api/entries",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        },
        token,
      );
      return createEntryResponseSchema.parse(payload).entry;
    },

    async updateEntry(
      token: string,
      entryId: string,
      patch: UpdateEntryRequest,
    ): Promise<Entry> {
      const payload = await requestJson(
        `/api/entries/${encodeURIComponent(entryId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        },
        token,
      );
      return updateEntryResponseSchema.parse(payload).entry;
    },

    async deleteEntry(
      token: string,
      entryId: string,
      scope?: RecurrenceScope,
    ): Promise<string> {
      const suffix = scope ? `?scope=${encodeURIComponent(scope)}` : "";
      const payload = await requestJson(
        `/api/entries/${encodeURIComponent(entryId)}${suffix}`,
        {
          method: "DELETE",
        },
        token,
      );
      return deleteEntryResponseSchema.parse(payload).deletedEntryId;
    },

    async copyPreviousIncome(
      token: string,
      competencia: Competencia,
    ): Promise<CopyPreviousIncomeResponse> {
      const payload = await requestJson(
        `/api/months/${encodeURIComponent(competencia)}/copy-previous-income`,
        {
          method: "POST",
        },
        token,
      );
      return copyPreviousIncomeResponseSchema.parse(payload);
    },

    async listPluggyConnections(
      token: string,
    ): Promise<PluggyConnectionsListResponse> {
      const payload = await requestJson(
        "/api/pluggy/connections",
        { method: "GET" },
        token,
      );
      return pluggyConnectionsListResponseSchema.parse(payload);
    },

    async createPluggyConnection(
      token: string,
      input: CreatePluggyConnectionRequest,
    ): Promise<PluggyConnectionResponse> {
      const payload = await requestJson(
        "/api/pluggy/connections",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        },
        token,
      );
      return pluggyConnectionResponseSchema.parse(payload);
    },

    async updatePluggyConnection(
      token: string,
      connectionId: string,
      patch: UpdatePluggyConnectionRequest,
    ): Promise<PluggyConnectionResponse> {
      const payload = await requestJson(
        `/api/pluggy/connections/${encodeURIComponent(connectionId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        },
        token,
      );
      return pluggyConnectionResponseSchema.parse(payload);
    },

    async deletePluggyConnection(
      token: string,
      connectionId: string,
    ): Promise<DeletePluggyConnectionResponse> {
      const payload = await requestJson(
        `/api/pluggy/connections/${encodeURIComponent(connectionId)}`,
        { method: "DELETE" },
        token,
      );
      return deletePluggyConnectionResponseSchema.parse(payload);
    },

    async updatePluggyAccount(
      token: string,
      accountId: string,
      patch: UpdatePluggyAccountRequest,
    ): Promise<PluggyAccountResponse> {
      const payload = await requestJson(
        `/api/pluggy/accounts/${encodeURIComponent(accountId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        },
        token,
      );
      return pluggyAccountResponseSchema.parse(payload);
    },

    async syncPluggy(
      token: string,
      input?: PluggySyncRequest,
    ): Promise<PluggySyncResponse> {
      const payload = await requestJson(
        "/api/pluggy/sync",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input ?? {}),
        },
        token,
      );
      return pluggySyncResponseSchema.parse(payload);
    },

    async listPluggyRules(token: string): Promise<PluggyRulesListResponse> {
      const payload = await requestJson(
        "/api/pluggy/rules",
        { method: "GET" },
        token,
      );
      return pluggyRulesListResponseSchema.parse(payload);
    },

    async deletePluggyRule(
      token: string,
      ruleId: string,
    ): Promise<DeletePluggyRuleResponse> {
      const payload = await requestJson(
        `/api/pluggy/rules/${encodeURIComponent(ruleId)}`,
        { method: "DELETE" },
        token,
      );
      return deletePluggyRuleResponseSchema.parse(payload);
    },

    async listReserves(
      token: string,
      ownerScope?: MonthOwnerScope,
    ): Promise<ReservesListResponse> {
      const suffix = ownerScope
        ? `?owner=${encodeURIComponent(ownerScope)}`
        : "";
      const payload = await requestJson(
        `/api/reserves${suffix}`,
        { method: "GET" },
        token,
      );
      return reservesListResponseSchema.parse(payload);
    },

    async createReserve(
      token: string,
      input: CreateReserveRequest,
    ): Promise<ReserveResponse> {
      const payload = await requestJson(
        "/api/reserves",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        },
        token,
      );
      return reserveResponseSchema.parse(payload);
    },

    async updateReserve(
      token: string,
      reserveId: string,
      patch: UpdateReserveRequest,
    ): Promise<ReserveResponse> {
      const payload = await requestJson(
        `/api/reserves/${encodeURIComponent(reserveId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        },
        token,
      );
      return reserveResponseSchema.parse(payload);
    },

    async deleteReserve(
      token: string,
      reserveId: string,
    ): Promise<DeleteReserveResponse> {
      const payload = await requestJson(
        `/api/reserves/${encodeURIComponent(reserveId)}`,
        { method: "DELETE" },
        token,
      );
      return deleteReserveResponseSchema.parse(payload);
    },
  };
}

function readDefaultApiBaseUrl(): string {
  const env = (import.meta as ImportMeta & {
    env?: Record<string, unknown>;
  }).env;
  const raw = env?.VITE_API_BASE_URL;
  return typeof raw === "string" ? raw.trim() : "";
}

export function createHttpApiClient(
  options: HttpApiClientOptions = {},
): ApiClient {
  const rawBaseUrl = options.baseUrl ?? readDefaultApiBaseUrl();
  const baseUrl = rawBaseUrl.replace(/\/+$/, "");
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);

  return createApiClientFromTransport(
    (path, init) => {
      const normalizedPath = path.startsWith("/") ? path : `/${path}`;
      return fetchImpl(`${baseUrl}${normalizedPath}`, init);
    },
    options.getAccessToken,
  );
}

/**
 * Adapter para testes na Seam 2: conecta o cliente React diretamente à instância
 * Hono via `app.request()`, sem subir servidor HTTP real.
 */
export function createAppRequestApiClient(app: AppRequestTarget): ApiClient {
  return createApiClientFromTransport(async (path, init) =>
    app.request(path, init),
  );
}
