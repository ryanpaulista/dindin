export interface PluggyCredentials {
  clientId: string;
  clientSecret: string;
}

export interface PluggyRemoteItem {
  id: string;
  connector?: {
    id: number;
    name: string;
    institutionUrl?: string;
  };
  status?: string;
  executionStatus?: string;
  lastUpdatedAt?: string | null;
}

export interface PluggyRemoteAccount {
  id: string;
  itemId: string;
  type: "BANK" | "CREDIT";
  subtype?: string;
  name: string;
  number?: string;
  balance: number;
  currencyCode: string;
}

export interface PluggyRemoteTransaction {
  id: string;
  accountId: string;
  date: string;
  description: string;
  amount: number;
  type: "DEBIT" | "CREDIT";
  currencyCode?: string;
  category?: string | null;
  status?: string;
  merchant?: {
    name?: string;
    businessName?: string;
    cnpj?: string;
  } | null;
  creditCardMetadata?: {
    billId?: string | null;
    installmentNumber?: number | null;
    totalInstallments?: number | null;
  } | null;
}

export interface PluggyRemoteBill {
  id: string;
  dueDate: string;
  totalAmount: number;
  totalAmountCurrencyCode?: string;
}

export interface PluggyRemoteInvestment {
  id: string;
  itemId?: string;
  type?: string;
  subtype?: string | null;
  name: string;
  balance?: number | null;
  amount?: number | null;
  currencyCode?: string;
  rate?: number | null;
  rateType?: string | null;
  annualRate?: number | null;
  status?: string | null;
  institution?: {
    name?: string | null;
  } | null;
}

export type PluggyAdapterErrorCode =
  | "PLUGGY_AUTH_FAILED"
  | "PLUGGY_ITEM_NOT_FOUND"
  | "PLUGGY_ITEM_UPDATE_NOT_ALLOWED"
  | "PLUGGY_UPSTREAM_ERROR";

export class PluggyAdapterError extends Error {
  readonly code: PluggyAdapterErrorCode;
  readonly status?: number;

  constructor(
    code: PluggyAdapterErrorCode,
    message: string,
    status?: number,
  ) {
    super(message);
    this.name = "PluggyAdapterError";
    this.code = code;
    this.status = status;
  }
}

export interface PluggyAdapter {
  verifyAndFetchItem(
    credentials: PluggyCredentials,
    itemId: string,
  ): Promise<PluggyRemoteItem>;
  listAccounts(
    credentials: PluggyCredentials,
    itemId: string,
  ): Promise<PluggyRemoteAccount[]>;
  listTransactions(
    credentials: PluggyCredentials,
    accountId: string,
    options?: { from?: string; to?: string },
  ): Promise<PluggyRemoteTransaction[]>;
  listBills(
    credentials: PluggyCredentials,
    accountId: string,
  ): Promise<PluggyRemoteBill[]>;
  listInvestments?(
    credentials: PluggyCredentials,
    itemId: string,
  ): Promise<PluggyRemoteInvestment[]>;
  /**
   * Pede ao Meu Pluggy que busque dados novos no banco (PATCH /items/{id})
   * e aguarda a execução terminar, até um tempo limite.
   */
  refreshItem(
    credentials: PluggyCredentials,
    itemId: string,
    options: { timeoutMs: number },
  ): Promise<PluggyRemoteItem>;
}

const DEFAULT_PLUGGY_BASE_URL = "https://api.pluggy.ai";
const API_KEY_TTL_MS = 100 * 60 * 1000;
const BILLS_PAGE_SIZE = 100;
const MAX_CURSOR_PAGES = 100;
const REFRESH_POLL_INTERVAL_MS = 2_000;
const REFRESH_IN_PROGRESS_STATUSES = new Set(["UPDATING"]);

interface CachedApiKey {
  apiKey: string;
  expiresAtMs: number;
}

async function computeCredentialsCacheKey(
  credentials: PluggyCredentials,
): Promise<string> {
  const input = `${credentials.clientId.trim()}:${credentials.clientSecret}`;
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

interface PluggyPaginatedResponse<T> {
  results?: T[];
  page?: number;
  totalPages?: number;
}

interface PluggyCursorPaginatedResponse<T> {
  results?: T[];
  next?: string | null;
}

function resolveNextCursorPath(
  basePath: string,
  next: string | null | undefined,
  baseUrl: string,
  baseParams: URLSearchParams,
): string | null {
  if (!next) {
    return null;
  }
  const trimmed = next.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.startsWith("?")) {
    return `${basePath}${trimmed}`;
  }
  if (trimmed.startsWith("/")) {
    return trimmed;
  }
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    try {
      const nextUrl = new URL(trimmed);
      const expectedOrigin = new URL(baseUrl).origin;
      if (nextUrl.origin !== expectedOrigin) {
        return null;
      }
      return `${nextUrl.pathname}${nextUrl.search}`;
    } catch {
      return null;
    }
  }
  const nextParams = new URLSearchParams(baseParams);
  nextParams.set("after", trimmed);
  return `${basePath}?${nextParams.toString()}`;
}

export interface HttpPluggyAdapterOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export class HttpPluggyAdapter implements PluggyAdapter {
  private readonly baseUrl: string;
  private readonly fetchImpl: (
    input: RequestInfo | URL,
    init?: RequestInit,
  ) => Promise<Response>;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly apiKeyCache = new Map<string, CachedApiKey>();

  constructor(options: HttpPluggyAdapterOptions = {}) {
    this.baseUrl = (options.baseUrl ?? DEFAULT_PLUGGY_BASE_URL).replace(
      /\/+$/,
      "",
    );
    const customFetch = options.fetchImpl;
    this.fetchImpl = customFetch
      ? (input, init) => customFetch.call(globalThis, input, init)
      : (input, init) => globalThis.fetch(input, init);
    this.now = options.now ?? (() => Date.now());
    this.sleep =
      options.sleep ??
      ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  private async authenticate(
    credentials: PluggyCredentials,
    forceRefresh = false,
  ): Promise<string> {
    const cacheKey = await computeCredentialsCacheKey(credentials);
    const cached = this.apiKeyCache.get(cacheKey);
    const currentMs = this.now();

    if (!forceRefresh && cached && cached.expiresAtMs > currentMs) {
      return cached.apiKey;
    }

    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}/auth`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          clientId: credentials.clientId,
          clientSecret: credentials.clientSecret,
        }),
      });
    } catch (error) {
      throw new PluggyAdapterError(
        "PLUGGY_UPSTREAM_ERROR",
        `Falha de rede ao autenticar no Meu Pluggy: ${error instanceof Error ? error.message : "erro desconhecido"}`,
      );
    }

    if (response.status === 401 || response.status === 403) {
      this.apiKeyCache.delete(cacheKey);
      throw new PluggyAdapterError(
        "PLUGGY_AUTH_FAILED",
        "Credenciais do Meu Pluggy inválidas ou sem permissão.",
        response.status,
      );
    }

    if (!response.ok) {
      throw new PluggyAdapterError(
        "PLUGGY_UPSTREAM_ERROR",
        `Erro ao autenticar no Meu Pluggy (HTTP ${response.status}).`,
        response.status,
      );
    }

    const payload = (await response.json()) as { apiKey?: string };
    if (!payload.apiKey) {
      throw new PluggyAdapterError(
        "PLUGGY_UPSTREAM_ERROR",
        "Resposta de autenticação do Meu Pluggy sem apiKey.",
        response.status,
      );
    }

    this.apiKeyCache.set(cacheKey, {
      apiKey: payload.apiKey,
      expiresAtMs: currentMs + API_KEY_TTL_MS,
    });

    return payload.apiKey;
  }

  private async requestJson<T>(
    credentials: PluggyCredentials,
    path: string,
    notFoundMessage: string,
    method: "GET" | "PATCH" = "GET",
  ): Promise<T> {
    const cacheKey = await computeCredentialsCacheKey(credentials);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const forceRefresh = attempt > 0;
      const apiKey = await this.authenticate(credentials, forceRefresh);

      let response: Response;
      try {
        response = await this.fetchImpl(`${this.baseUrl}${path}`, {
          method,
          headers: {
            Accept: "application/json",
            "X-API-KEY": apiKey,
            ...(method === "PATCH"
              ? { "Content-Type": "application/json" }
              : {}),
          },
          ...(method === "PATCH" ? { body: "{}" } : {}),
        });
      } catch (error) {
        throw new PluggyAdapterError(
          "PLUGGY_UPSTREAM_ERROR",
          `Falha de rede ao consultar Meu Pluggy: ${error instanceof Error ? error.message : "erro desconhecido"}`,
        );
      }

      if (response.status === 401 || response.status === 403) {
        this.apiKeyCache.delete(cacheKey);
        if (attempt === 0) {
          continue;
        }
        throw new PluggyAdapterError(
          "PLUGGY_AUTH_FAILED",
          "Credenciais do Meu Pluggy inválidas ou expiradas.",
          response.status,
        );
      }

      if (response.status === 404) {
        throw new PluggyAdapterError(
          "PLUGGY_ITEM_NOT_FOUND",
          notFoundMessage,
          404,
        );
      }

      if (!response.ok) {
        let upstreamCode = "";
        let detail = "";
        try {
          const text = await response.text();
          if (text) {
            const parsed = JSON.parse(text) as {
              codeDescription?: string;
              message?: string;
            };
            upstreamCode = parsed.codeDescription ?? "";
            const candidate = parsed.codeDescription || parsed.message || "";
            if (typeof candidate === "string" && candidate.trim()) {
              detail = ` - ${candidate.trim().slice(0, 120)}`;
            }
          }
        } catch {
          // Ignora corpo de erro que não seja JSON válido.
        }
        if (upstreamCode === "MEU_PLUGGY_ITEM_UPDATE_NOT_ALLOWED") {
          throw new PluggyAdapterError(
            "PLUGGY_ITEM_UPDATE_NOT_ALLOWED",
            "O Meu Pluggy não permite atualização manual; o item é atualizado pela agenda automática.",
            response.status,
          );
        }
        throw new PluggyAdapterError(
          "PLUGGY_UPSTREAM_ERROR",
          `Erro na API do Meu Pluggy (HTTP ${response.status}${detail}).`,
          response.status,
        );
      }

      return (await response.json()) as T;
    }

    throw new PluggyAdapterError(
      "PLUGGY_AUTH_FAILED",
      "Credenciais do Meu Pluggy inválidas ou expiradas.",
      401,
    );
  }

  async verifyAndFetchItem(
    credentials: PluggyCredentials,
    itemId: string,
  ): Promise<PluggyRemoteItem> {
    return this.requestJson<PluggyRemoteItem>(
      credentials,
      `/items/${encodeURIComponent(itemId)}`,
      "Item do Meu Pluggy não encontrado para estas credenciais.",
    );
  }

  async refreshItem(
    credentials: PluggyCredentials,
    itemId: string,
    options: { timeoutMs: number },
  ): Promise<PluggyRemoteItem> {
    const path = `/items/${encodeURIComponent(itemId)}`;
    const notFound = "Item do Meu Pluggy não encontrado para estas credenciais.";
    const deadline = this.now() + options.timeoutMs;
    let item = await this.requestJson<PluggyRemoteItem>(
      credentials,
      path,
      notFound,
      "PATCH",
    );
    while (
      REFRESH_IN_PROGRESS_STATUSES.has(item.status ?? "") &&
      this.now() + REFRESH_POLL_INTERVAL_MS <= deadline
    ) {
      await this.sleep(REFRESH_POLL_INTERVAL_MS);
      item = await this.requestJson<PluggyRemoteItem>(
        credentials,
        path,
        notFound,
      );
    }
    return item;
  }

  async listAccounts(
    credentials: PluggyCredentials,
    itemId: string,
  ): Promise<PluggyRemoteAccount[]> {
    const payload = await this.requestJson<
      PluggyPaginatedResponse<PluggyRemoteAccount> | PluggyRemoteAccount[]
    >(
      credentials,
      `/accounts?itemId=${encodeURIComponent(itemId)}`,
      "Item do Meu Pluggy não encontrado ao listar contas.",
    );

    const accounts = Array.isArray(payload)
      ? payload
      : (payload.results ?? []);
    return accounts.filter(
      (account) => account.type === "BANK" || account.type === "CREDIT",
    );
  }

  private async fetchAllPages<T>(
    credentials: PluggyCredentials,
    buildPath: (page: number) => string,
    notFoundMessage: string,
  ): Promise<T[]> {
    const allResults: T[] = [];
    let page = 1;
    let totalPages = 1;

    while (page <= totalPages) {
      const payload = await this.requestJson<
        PluggyPaginatedResponse<T> | T[]
      >(credentials, buildPath(page), notFoundMessage);

      if (Array.isArray(payload)) {
        allResults.push(...payload);
        break;
      }

      const pageResults = payload.results ?? [];
      allResults.push(...pageResults);
      totalPages = Math.max(1, payload.totalPages ?? 1);
      if (pageResults.length === 0) {
        break;
      }
      page += 1;
    }

    return allResults;
  }

  async listTransactions(
    credentials: PluggyCredentials,
    accountId: string,
    options?: { from?: string; to?: string },
  ): Promise<PluggyRemoteTransaction[]> {
    const basePath = "/v2/transactions";
    const baseParams = new URLSearchParams({ accountId });
    if (options?.from) {
      baseParams.set("dateFrom", options.from);
    }
    if (options?.to) {
      baseParams.set("dateTo", options.to);
    }

    const allResults: PluggyRemoteTransaction[] = [];
    const seenPaths = new Set<string>();
    let nextPath: string | null = `${basePath}?${baseParams.toString()}`;

    for (
      let pageCount = 0;
      nextPath !== null && pageCount < MAX_CURSOR_PAGES;
      pageCount += 1
    ) {
      if (seenPaths.has(nextPath)) {
        break;
      }
      seenPaths.add(nextPath);

      const payload:
        | PluggyCursorPaginatedResponse<PluggyRemoteTransaction>
        | PluggyRemoteTransaction[] = await this.requestJson(
        credentials,
        nextPath,
        "Conta do Meu Pluggy não encontrada ao listar transações.",
      );

      if (Array.isArray(payload)) {
        allResults.push(
          ...payload.map((tx) => ({
            ...tx,
            accountId: tx.accountId ?? accountId,
          })),
        );
        break;
      }

      const pageResults = payload.results ?? [];
      allResults.push(
        ...pageResults.map((tx) => ({
          ...tx,
          accountId: tx.accountId ?? accountId,
        })),
      );

      nextPath = resolveNextCursorPath(
        basePath,
        payload.next,
        this.baseUrl,
        baseParams,
      );
    }

    return allResults;
  }

  async listBills(
    credentials: PluggyCredentials,
    accountId: string,
  ): Promise<PluggyRemoteBill[]> {
    return this.fetchAllPages<PluggyRemoteBill>(
      credentials,
      (page) => {
        const params = new URLSearchParams({
          accountId,
          page: String(page),
          pageSize: String(BILLS_PAGE_SIZE),
        });
        return `/bills?${params.toString()}`;
      },
      "Conta de cartão não encontrada ao listar faturas.",
    );
  }

  async listInvestments(
    credentials: PluggyCredentials,
    itemId: string,
  ): Promise<PluggyRemoteInvestment[]> {
    return this.fetchAllPages<PluggyRemoteInvestment>(
      credentials,
      (page) => {
        const params = new URLSearchParams({
          itemId,
          page: String(page),
          pageSize: String(BILLS_PAGE_SIZE),
        });
        return `/investments?${params.toString()}`;
      },
      "Item do Meu Pluggy não encontrado ao listar investimentos.",
    );
  }
}

export class InMemoryPluggyAdapter implements PluggyAdapter {
  private readonly credentials = new Map<string, string>();
  private readonly items = new Map<string, PluggyRemoteItem>();
  private readonly accountsByItem = new Map<string, PluggyRemoteAccount[]>();
  private readonly transactionsByAccount = new Map<
    string,
    PluggyRemoteTransaction[]
  >();
  private readonly billsByAccount = new Map<string, PluggyRemoteBill[]>();
  private readonly investmentsByItem = new Map<
    string,
    PluggyRemoteInvestment[]
  >();
  private readonly pendingTransactionsByAccount = new Map<
    string,
    PluggyRemoteTransaction[]
  >();
  private refreshError: Error | null = null;
  private refreshOutcomeStatus = "UPDATED";

  registerCredentials(clientId: string, clientSecret: string): void {
    this.credentials.set(clientId.trim(), clientSecret);
  }

  seedItem(item: PluggyRemoteItem): void {
    this.items.set(item.id, { ...item });
  }

  seedAccounts(
    itemId: string,
    accounts: readonly PluggyRemoteAccount[],
  ): void {
    this.accountsByItem.set(
      itemId,
      accounts.map((account) => ({ ...account })),
    );
  }

  seedTransactions(
    accountId: string,
    transactions: readonly PluggyRemoteTransaction[],
  ): void {
    this.transactionsByAccount.set(
      accountId,
      transactions.map((tx) => ({ ...tx })),
    );
  }

  seedBills(accountId: string, bills: readonly PluggyRemoteBill[]): void {
    this.billsByAccount.set(
      accountId,
      bills.map((bill) => ({ ...bill })),
    );
  }

  seedInvestments(
    itemId: string,
    investments: readonly PluggyRemoteInvestment[],
  ): void {
    this.investmentsByItem.set(
      itemId,
      investments.map((inv) => ({ ...inv })),
    );
  }

  /** Transações que só ficam visíveis depois de `refreshItem`. */
  seedTransactionsAvailableAfterRefresh(
    accountId: string,
    transactions: readonly PluggyRemoteTransaction[],
  ): void {
    this.pendingTransactionsByAccount.set(
      accountId,
      transactions.map((tx) => ({ ...tx })),
    );
  }

  failRefreshWith(error: Error | null): void {
    this.refreshError = error;
  }

  /** Status final do item após `refreshItem` (ex.: LOGIN_ERROR). */
  setRefreshOutcomeStatus(status: string): void {
    this.refreshOutcomeStatus = status;
  }

  async refreshItem(
    credentials: PluggyCredentials,
    itemId: string,
    _options: { timeoutMs: number },
  ): Promise<PluggyRemoteItem> {
    this.assertCredentials(credentials);
    if (this.refreshError) {
      throw this.refreshError;
    }
    const item = this.items.get(itemId);
    if (!item) {
      throw new PluggyAdapterError(
        "PLUGGY_ITEM_NOT_FOUND",
        "Item do Meu Pluggy não encontrado.",
        404,
      );
    }
    const accountIds = new Set(
      (this.accountsByItem.get(itemId) ?? []).map((acc) => acc.id),
    );
    for (const [accountId, pending] of this.pendingTransactionsByAccount) {
      if (!accountIds.has(accountId)) continue;
      const current = this.transactionsByAccount.get(accountId) ?? [];
      this.transactionsByAccount.set(accountId, [...current, ...pending]);
      this.pendingTransactionsByAccount.delete(accountId);
    }
    const updated = { ...item, status: this.refreshOutcomeStatus };
    this.items.set(itemId, updated);
    return { ...updated };
  }

  reset(): void {
    this.pendingTransactionsByAccount.clear();
    this.refreshError = null;
    this.refreshOutcomeStatus = "UPDATED";
    this.credentials.clear();
    this.items.clear();
    this.accountsByItem.clear();
    this.transactionsByAccount.clear();
    this.billsByAccount.clear();
    this.investmentsByItem.clear();
  }

  private assertCredentials(credentials: PluggyCredentials): void {
    const expectedSecret = this.credentials.get(credentials.clientId.trim());
    if (!expectedSecret || expectedSecret !== credentials.clientSecret) {
      throw new PluggyAdapterError(
        "PLUGGY_AUTH_FAILED",
        "Credenciais do Meu Pluggy inválidas.",
        401,
      );
    }
  }

  async verifyAndFetchItem(
    credentials: PluggyCredentials,
    itemId: string,
  ): Promise<PluggyRemoteItem> {
    this.assertCredentials(credentials);
    const item = this.items.get(itemId);
    if (!item) {
      throw new PluggyAdapterError(
        "PLUGGY_ITEM_NOT_FOUND",
        "Item do Meu Pluggy não encontrado.",
        404,
      );
    }
    return { ...item };
  }

  async listAccounts(
    credentials: PluggyCredentials,
    itemId: string,
  ): Promise<PluggyRemoteAccount[]> {
    this.assertCredentials(credentials);
    if (!this.items.has(itemId)) {
      throw new PluggyAdapterError(
        "PLUGGY_ITEM_NOT_FOUND",
        "Item do Meu Pluggy não encontrado.",
        404,
      );
    }
    return (this.accountsByItem.get(itemId) ?? []).map((account) => ({
      ...account,
    }));
  }

  async listTransactions(
    credentials: PluggyCredentials,
    accountId: string,
    options?: { from?: string; to?: string },
  ): Promise<PluggyRemoteTransaction[]> {
    this.assertCredentials(credentials);
    const list = this.transactionsByAccount.get(accountId) ?? [];
    return list
      .filter((tx) => {
        const day = tx.date.slice(0, 10);
        if (options?.from && day < options.from.slice(0, 10)) {
          return false;
        }
        if (options?.to && day > options.to.slice(0, 10)) {
          return false;
        }
        return true;
      })
      .map((tx) => ({ ...tx }));
  }

  async listBills(
    credentials: PluggyCredentials,
    accountId: string,
  ): Promise<PluggyRemoteBill[]> {
    this.assertCredentials(credentials);
    return (this.billsByAccount.get(accountId) ?? []).map((bill) => ({
      ...bill,
    }));
  }

  async listInvestments(
    credentials: PluggyCredentials,
    itemId: string,
  ): Promise<PluggyRemoteInvestment[]> {
    this.assertCredentials(credentials);
    return (this.investmentsByItem.get(itemId) ?? []).map((inv) => ({
      ...inv,
    }));
  }
}
