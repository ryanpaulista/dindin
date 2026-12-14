import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MASCOT_FLAVOR_IDS,
  getCurrentCompetencia,
  shiftCompetencia,
  type Card,
  type Competencia,
  type CreateCardRequest,
  type CreateCategoryRequest,
  type CreateEntryRequest,
  type CreatePluggyConnectionRequest,
  type CreateReserveRequest,
  type DeleteCategoryRequest,
  type Household,
  type MascotFlavorId,
  type MeResponse,
  type MonthOwnerScope,
  type MonthSummaryResponse,
  type TodayResponse,
  type PluggyCategoryRule,
  type PluggySyncResponse,
  type PublicPluggyConnection,
  type RecurrenceScope,
  type ReservesListResponse,
  type ThemeMode,
  type UpdateCardRequest,
  type UpdateCategoryRequest,
  type UpdateEntryRequest,
  type UpdateProfileRequest,
  type UpdateReserveRequest,
} from "../shared/index.ts";
import {
  createSupabaseAuthClient,
  type AuthAdapterClient,
  type AuthSession,
} from "./adapters/auth.ts";
import {
  ApiClientError,
  createHttpApiClient,
  type ApiClient,
} from "./adapters/http.ts";
import { AppShell } from "./components/AppShell.tsx";
import { BootLoadingScreen } from "./components/BootLoadingScreen.tsx";
import type { DockTab } from "./components/FloatingDock.tsx";
import {
  HIDE_VALUES_STORAGE_KEY,
  PrivacyProvider,
} from "./components/PrivacyContext.tsx";
import {
  addDemoEntry,
  copyPreviousDemoIncome,
  countDemoEntriesByCard,
  countDemoLinkedItemsByCategory,
  createDemoCard,
  createDemoCategory,
  createDemoReserve,
  deleteDemoCard,
  deleteDemoCategory,
  deleteDemoEntry,
  deleteDemoReserve,
  listDemoReserves,
  loadDemoState,
  resetDemoState,
  setDemoCompetencia,
  summarizeDemoCompetencia,
  updateDemoCard,
  updateDemoCategory,
  updateDemoEntry,
  updateDemoProfile,
  updateDemoReserve,
  type DemoState,
} from "./demo/demoStore.ts";
import type { AuthScreenMode } from "./screens/AuthScreen.tsx";
import { HomeScreen } from "./screens/HomeScreen.tsx";
import { TodayScreen } from "./screens/TodayScreen.tsx";
import {
  AuthScreen,
  CardsManager,
  CategoriesManager,
  CategoryFormModal,
  IncomeScreen,
  OpenFinanceManager,
  PanelScreen,
  PreferencesSheet,
  QuickAddScreen,
  preloadLazyScreens,
} from "./lazyScreens.tsx";

const THEME_STORAGE_KEY = "dindin:theme";
const MASCOT_FLAVOR_STORAGE_KEY = "dindin:mascot-flavor";
const DEMO_REFERENCE_DATE = new Date("2026-12-18T12:00:00.000Z");

export interface AppProps {
  apiClient?: ApiClient;
  authClient?: AuthAdapterClient;
  storage?: Storage;
  now?: () => Date;
  allowSignUp?: boolean;
}

type AppScreen =
  | { kind: "home" }
  | { kind: "panel" }
  | { kind: "demo" }
  | { kind: "income"; origin: "panel" | "demo" }
  | {
      kind: "quick-add";
      origin: "panel" | "demo";
      returnTo?: "panel" | "demo" | "income";
    }
  | { kind: "auth"; mode: AuthScreenMode };

function getSafeStorage(explicitStorage?: Storage): Storage | null {
  if (explicitStorage) {
    return explicitStorage;
  }
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

function readInitialTheme(storage: Storage | null): ThemeMode {
  try {
    const saved = storage?.getItem(THEME_STORAGE_KEY);
    if (saved === "light" || saved === "dark") {
      return saved;
    }
  } catch {
    // Storage indisponível; usa claro por padrão.
  }
  return "light";
}

function isMascotFlavorId(value: string | null | undefined): value is MascotFlavorId {
  return (
    typeof value === "string" &&
    (MASCOT_FLAVOR_IDS as readonly string[]).includes(value)
  );
}

function readInitialMascotFlavor(storage: Storage | null): MascotFlavorId {
  try {
    const saved = storage?.getItem(MASCOT_FLAVOR_STORAGE_KEY);
    if (isMascotFlavorId(saved)) {
      return saved;
    }
  } catch {
    // Storage indisponível; usa limão padrão.
  }
  return "limao";
}

function readInitialHideValues(storage: Storage | null): boolean {
  try {
    return storage?.getItem(HIDE_VALUES_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function applyThemeToDocument(theme: ThemeMode): void {
  if (typeof document === "undefined") {
    return;
  }
  document.documentElement.dataset.theme = theme;
  const isDark = theme === "dark";

  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute("content", isDark ? "#0D1015" : "#F6F8FA");
  }

  const appleStatusMeta = document.querySelector(
    'meta[name="apple-mobile-web-app-status-bar-style"]',
  );
  if (appleStatusMeta) {
    appleStatusMeta.setAttribute(
      "content",
      isDark ? "black-translucent" : "default",
    );
  }
}

export function resolveAllowSignUp(rawValue?: string): boolean {
  if (typeof rawValue !== "string") {
    return true;
  }
  const normalized = rawValue.trim().toLowerCase();
  return !["false", "0", "no", "off"].includes(normalized);
}

export function App({
  apiClient,
  authClient,
  storage,
  now,
  allowSignUp = resolveAllowSignUp(import.meta.env.VITE_ALLOW_SIGNUP),
}: AppProps) {
  const resolvedStorage = useMemo(() => getSafeStorage(storage), [storage]);
  const resolvedClient = useMemo(
    () => apiClient ?? createHttpApiClient(),
    [apiClient],
  );
  const resolvedAuthClient = useMemo(
    () => authClient ?? createSupabaseAuthClient(),
    [authClient],
  );
  const getNow = useCallback(() => (now ? now() : new Date()), [now]);

  const [theme, setTheme] = useState<ThemeMode>(() => {
    const initial = readInitialTheme(resolvedStorage);
    applyThemeToDocument(initial);
    return initial;
  });

  const [activeFlavor, setActiveFlavor] = useState<MascotFlavorId>(() =>
    readInitialMascotFlavor(resolvedStorage),
  );
  const [hideValues, setHideValues] = useState<boolean>(() =>
    readInitialHideValues(resolvedStorage),
  );
  const [screen, setScreen] = useState<AppScreen>({ kind: "home" });
  const [isRestoringSession, setIsRestoringSession] = useState(
    () => resolvedAuthClient.mayRestoreSession?.() ?? false,
  );
  const [demoState, setDemoState] = useState<DemoState | null>(null);

  const [account, setAccount] = useState<MeResponse | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [household, setHousehold] = useState<Household | null>(null);
  const [householdBusy, setHouseholdBusy] = useState(false);
  const [householdError, setHouseholdError] = useState<string | null>(null);
  const [ownerScope, setOwnerScope] = useState<MonthOwnerScope>("all");
  const [activeCompetencia, setActiveCompetencia] = useState<Competencia>(() =>
    getCurrentCompetencia(getNow()),
  );
  const [monthSummary, setMonthSummary] = useState<MonthSummaryResponse | null>(
    null,
  );
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [today, setToday] = useState<TodayResponse | null>(null);
  const [todayLoading, setTodayLoading] = useState(false);
  const [todayError, setTodayError] = useState<string | null>(null);
  const [todayShowAll, setTodayShowAll] = useState(false);
  const [todayReloadKey, setTodayReloadKey] = useState(0);
  const [preferencesError, setPreferencesError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [categoryEntryCounts, setCategoryEntryCounts] = useState<
    Record<string, number>
  >({});
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [categoriesError, setCategoriesError] = useState<string | null>(null);
  const [quickAddCategoryOpen, setQuickAddCategoryOpen] = useState(false);
  const [quickAddSelectedCategoryId, setQuickAddSelectedCategoryId] = useState<
    string | null
  >(null);
  const [quickAddSelectedCardId, setQuickAddSelectedCardId] = useState<
    string | null
  >(null);
  const [cardsOpen, setCardsOpen] = useState(false);
  const [accountCards, setAccountCards] = useState<Card[]>([]);
  const [cardEntryCounts, setCardEntryCounts] = useState<
    Record<string, number>
  >({});
  const [cardsLoading, setCardsLoading] = useState(false);
  const [cardsError, setCardsError] = useState<string | null>(null);
  const [openFinanceOpen, setOpenFinanceOpen] = useState(false);
  const [pluggyConnections, setPluggyConnections] = useState<
    PublicPluggyConnection[]
  >([]);
  const [pluggyRules, setPluggyRules] = useState<PluggyCategoryRule[]>([]);
  const [pluggyLoading, setPluggyLoading] = useState(false);
  const [pluggySyncing, setPluggySyncing] = useState(false);
  const [pluggyError, setPluggyError] = useState<string | null>(null);
  const [pluggyLastSyncResult, setPluggyLastSyncResult] =
    useState<PluggySyncResponse | null>(null);
  const [reservesSummary, setReservesSummary] =
    useState<ReservesListResponse | null>(null);
  const [syncToast, setSyncToast] = useState<{
    tone: "ok" | "error";
    message: string;
  } | null>(null);

  const hydratedTokenRef = useRef<string | null>(null);
  const hydratingRef = useRef<{ token: string; promise: Promise<void> } | null>(
    null,
  );
  const profilePatchSeqRef = useRef(0);
  const themeRef = useRef(theme);
  const activeFlavorRef = useRef(activeFlavor);
  const screenRef = useRef(screen);
  themeRef.current = theme;
  activeFlavorRef.current = activeFlavor;
  screenRef.current = screen;

  useEffect(() => {
    if (!syncToast || syncToast.tone !== "ok") {
      return;
    }
    const timer = window.setTimeout(() => setSyncToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [syncToast]);

  useEffect(() => {
    applyThemeToDocument(theme);
    try {
      resolvedStorage?.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignora falha de escrita em storage restrito.
    }
  }, [theme, resolvedStorage]);

  useEffect(() => {
    try {
      resolvedStorage?.setItem(MASCOT_FLAVOR_STORAGE_KEY, activeFlavor);
    } catch {
      // Ignora falha de escrita em storage restrito.
    }
  }, [activeFlavor, resolvedStorage]);

  useEffect(() => {
    try {
      resolvedStorage?.setItem(
        HIDE_VALUES_STORAGE_KEY,
        hideValues ? "true" : "false",
      );
    } catch {
      // Ignora falha de escrita em storage restrito.
    }
  }, [hideValues, resolvedStorage]);

  const clearAuthenticatedState = useCallback(
    (options?: { resetFlavor?: boolean }) => {
      hydratedTokenRef.current = null;
      hydratingRef.current = null;
      setAccessToken(null);
      setAccount(null);
      setHousehold(null);
      setHouseholdBusy(false);
      setHouseholdError(null);
      setOwnerScope("all");
      setMonthSummary(null);
      setSummaryLoading(false);
      setSummaryError(null);
      setPreferencesOpen(false);
      setPreferencesError(null);
      setCategoriesOpen(false);
      setCategoryEntryCounts({});
      setCategoriesError(null);
      setCardsOpen(false);
      setAccountCards([]);
      setCardEntryCounts({});
      setCardsError(null);
      setOpenFinanceOpen(false);
      setPluggyConnections([]);
      setPluggyRules([]);
      setPluggyLoading(false);
      setPluggySyncing(false);
      setPluggyError(null);
      setPluggyLastSyncResult(null);
      setReservesSummary(null);
      setQuickAddSelectedCategoryId(null);
      setQuickAddSelectedCardId(null);
      setQuickAddCategoryOpen(false);
      if (options?.resetFlavor) {
        setActiveFlavor("limao");
      }
    },
    [],
  );

  const hydrateAuthenticatedSession = useCallback(
    (
      session: AuthSession,
      options?: { isSignUp?: boolean; displayName?: string },
    ): Promise<void> => {
      if (!options?.isSignUp) {
        if (hydratedTokenRef.current === session.accessToken) {
          return Promise.resolve();
        }
        if (hydratingRef.current?.token === session.accessToken) {
          return hydratingRef.current.promise;
        }
      }

      const wasUnauthenticated = hydratedTokenRef.current === null;
      const promise = (async () => {
        try {
          const me = options?.isSignUp
            ? await resolvedClient.onboarding(
                session.accessToken,
                options.displayName ?? session.user.displayName,
              )
            : await resolvedClient.getMe(session.accessToken);
          const [householdRes, pluggyConnRes, pluggyRulesRes] = await Promise.all(
            [
              resolvedClient
                .getHousehold(session.accessToken)
                .catch(() => ({ household: null })),
              resolvedClient
                .listPluggyConnections(session.accessToken)
                .catch(() => ({ connections: [] })),
              resolvedClient
                .listPluggyRules(session.accessToken)
                .catch(() => ({ rules: [] })),
            ],
          );

          let resolvedAccount = me;
          if (options?.isSignUp) {
            const patch: UpdateProfileRequest = {};
            const localTheme = themeRef.current;
            const localFlavor = activeFlavorRef.current;
            if (localTheme !== me.profile.theme) {
              patch.theme = localTheme;
            }
            if (localFlavor !== me.profile.mascotFlavor) {
              patch.mascotFlavor = localFlavor;
            }
            if (
              patch.theme !== undefined ||
              patch.mascotFlavor !== undefined
            ) {
              const updatedProfile = await resolvedClient.updateProfile(
                session.accessToken,
                patch,
              );
              resolvedAccount = { ...me, profile: updatedProfile };
            }
          } else {
            setTheme(me.profile.theme);
            setActiveFlavor(me.profile.mascotFlavor);
          }

          hydratedTokenRef.current = session.accessToken;
          setAccessToken(session.accessToken);
          setAccount(resolvedAccount);
          setHousehold(householdRes.household);
          setHouseholdError(null);
          setPluggyConnections(pluggyConnRes.connections);
          setPluggyRules(pluggyRulesRes.rules);
          setPluggyError(null);
          setPluggyLastSyncResult(null);
          setOwnerScope("all");
          if (wasUnauthenticated || options !== undefined) {
            setActiveCompetencia(getCurrentCompetencia(getNow()));
            setPreferencesOpen(false);
            setScreen({ kind: "home" });
          }
        } catch (error) {
          if (
            error instanceof ApiClientError &&
            error.status === 403 &&
            error.code === "ACCESS_RESTRICTED"
          ) {
            clearAuthenticatedState();
            await resolvedAuthClient.signOut();
          }
          throw error;
        } finally {
          if (hydratingRef.current?.token === session.accessToken) {
            hydratingRef.current = null;
          }
        }
      })();

      hydratingRef.current = { token: session.accessToken, promise };
      return promise;
    },
    [resolvedClient, resolvedAuthClient, getNow, clearAuthenticatedState],
  );

  useEffect(() => {
    // Baixa as demais telas em segundo plano para a navegação não esperar rede.
    const preload = () => {
      void preloadLazyScreens();
    };
    if (typeof window.requestIdleCallback === "function") {
      const handle = window.requestIdleCallback(preload, { timeout: 2000 });
      return () => window.cancelIdleCallback(handle);
    }
    const timer = window.setTimeout(preload, 200);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    let active = true;
    let inPasswordRecovery = false;

    const unsubscribeRecovery = resolvedAuthClient.onPasswordRecovery?.(() => {
      if (!active) {
        return;
      }
      inPasswordRecovery = true;
      setIsRestoringSession(false);
      setPreferencesOpen(false);
      setScreen({ kind: "auth", mode: "recovery" });
    });

    resolvedAuthClient
      .getSession()
      .then((session) => {
        if (active && session && !inPasswordRecovery) {
          return hydrateAuthenticatedSession(session);
        }
        return undefined;
      })
      .catch(() => {
        // Falha silenciosa na restauração inicial; usuário permanece deslogado.
      })
      .finally(() => {
        if (active) {
          setIsRestoringSession(false);
        }
      });

    const unsubscribe = resolvedAuthClient.onAuthStateChange((session) => {
      if (!active) {
        return;
      }
      if (!session) {
        inPasswordRecovery = false;
        clearAuthenticatedState();
        setScreen((prev) =>
          prev.kind === "panel" ||
          ((prev.kind === "income" || prev.kind === "quick-add") &&
            prev.origin === "panel")
            ? { kind: "home" }
            : prev,
        );
        return;
      }
      inPasswordRecovery = false;
      if (
        screenRef.current.kind === "auth" &&
        screenRef.current.mode === "signup"
      ) {
        return;
      }
      void hydrateAuthenticatedSession(session).catch(() => {
        // Falha tratada pelo fluxo de login quando interativo.
      });
    });

    return () => {
      active = false;
      unsubscribe();
      unsubscribeRecovery?.();
    };
  }, [resolvedAuthClient, hydrateAuthenticatedSession, clearAuthenticatedState]);

  const accountUserId = account?.user.id ?? null;

  const refreshMonthSummary = useCallback(
    async (
      token: string,
      competencia: Competencia,
      scope: MonthOwnerScope = ownerScope,
    ) => {
      setSummaryLoading(true);
      setSummaryError(null);
      try {
        const summary = await resolvedClient.getMonthSummary(
          token,
          competencia,
          scope,
        );
        setMonthSummary(summary);
        if (scope !== "partner" && accountUserId) {
          setAccountCards(
            summary.cards.filter((card) => card.userId === accountUserId),
          );
        }
      } catch (error) {
        setSummaryError(
          error instanceof Error
            ? error.message
            : "Não foi possível carregar o painel do mês.",
        );
      } finally {
        setSummaryLoading(false);
      }
    },
    [resolvedClient, ownerScope, accountUserId],
  );

  const refreshReserves = useCallback(
    async (token: string, scope: MonthOwnerScope = ownerScope) => {
      if (!resolvedClient.listReserves) {
        return;
      }
      try {
        const res = await resolvedClient.listReserves(token, scope);
        setReservesSummary(res);
      } catch {
        // Mantém estado anterior de reservas se a listagem falhar silenciosamente.
      }
    },
    [resolvedClient, ownerScope],
  );

  // Hoje também alimenta o contador da aba (#29): carrega logado em qualquer
  // tela e recarrega ao entrar em Hoje, após editar e após sincronizar.
  const isLoggedIn = Boolean(accountUserId && accessToken);
  const isTodayVisible = isLoggedIn && screen.kind === "home";
  const wasTodayVisibleRef = useRef(isTodayVisible);
  useEffect(() => {
    const leftToday = wasTodayVisibleRef.current && !isTodayVisible;
    wasTodayVisibleRef.current = isTodayVisible;
    if (!isLoggedIn || !accessToken || leftToday) {
      // Ao sair de Hoje o contador já está em dia: não refaz a busca.
      return;
    }
    let cancelled = false;
    setTodayLoading(true);
    setTodayError(null);
    resolvedClient
      // "Ver todos" só vale dentro de Hoje; nas outras telas basta o total.
      .getToday(accessToken, { reviewAll: todayShowAll && isTodayVisible })
      .then((res) => {
        if (!cancelled) setToday(res);
      })
      .catch((error) => {
        if (!cancelled) {
          setTodayError(
            error instanceof Error ? error.message : "Não foi possível carregar Hoje.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setTodayLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isLoggedIn, isTodayVisible, accessToken, todayShowAll, todayReloadKey, resolvedClient]);

  useEffect(() => {
    if (!accountUserId || !accessToken || !resolvedClient.listReserves) {
      return;
    }
    let cancelled = false;
    resolvedClient
      .listReserves(accessToken, ownerScope)
      .then((res) => {
        if (!cancelled) {
          setReservesSummary(res);
        }
      })
      .catch(() => {
        // Ignora erro silencioso de reservas.
      });
    return () => {
      cancelled = true;
    };
  }, [accountUserId, accessToken, ownerScope, resolvedClient]);

  useEffect(() => {
    if (!accountUserId || !accessToken) {
      return;
    }

    let cancelled = false;
    setSummaryLoading(true);
    setSummaryError(null);

    resolvedClient
      .getMonthSummary(accessToken, activeCompetencia, ownerScope)
      .then((summary) => {
        if (!cancelled) {
          setMonthSummary(summary);
          if (ownerScope !== "partner") {
            setAccountCards(
              summary.cards.filter((card) => card.userId === accountUserId),
            );
          }
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setSummaryError(
            error instanceof Error
              ? error.message
              : "Não foi possível carregar o painel do mês.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setSummaryLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [accountUserId, accessToken, activeCompetencia, ownerScope, resolvedClient]);

  const persistAuthenticatedProfilePatch = useCallback(
    async (patch: UpdateProfileRequest) => {
      if (!accessToken) {
        return;
      }
      const seq = ++profilePatchSeqRef.current;
      setPreferencesError(null);
      try {
        const updatedProfile = await resolvedClient.updateProfile(
          accessToken,
          patch,
        );
        if (seq === profilePatchSeqRef.current) {
          setAccount((prev) =>
            prev ? { ...prev, profile: updatedProfile } : prev,
          );
        }
      } catch (error) {
        if (seq === profilePatchSeqRef.current) {
          setPreferencesError(
            error instanceof Error
              ? error.message
              : "Não foi possível salvar suas preferências.",
          );
        }
      }
    },
    [accessToken, resolvedClient],
  );

  const handleSelectTheme = (nextTheme: ThemeMode) => {
    setTheme(nextTheme);
    if (account && accessToken) {
      void persistAuthenticatedProfilePatch({ theme: nextTheme });
    } else if (
      demoState &&
      (screen.kind === "demo" ||
        (screen.kind === "income" && screen.origin === "demo"))
    ) {
      setDemoState(
        updateDemoProfile(
          resolvedStorage,
          demoState,
          { theme: nextTheme },
          getNow(),
        ),
      );
    }
  };

  const handleSelectFlavor = (nextFlavor: MascotFlavorId) => {
    setActiveFlavor(nextFlavor);
    if (account && accessToken) {
      void persistAuthenticatedProfilePatch({ mascotFlavor: nextFlavor });
    } else if (
      demoState &&
      (screen.kind === "demo" ||
        (screen.kind === "income" && screen.origin === "demo"))
    ) {
      setDemoState(
        updateDemoProfile(
          resolvedStorage,
          demoState,
          { mascotFlavor: nextFlavor },
          getNow(),
        ),
      );
    }
  };

  const toggleTheme = () => {
    handleSelectTheme(theme === "light" ? "dark" : "light");
  };

  const openDemoMode = () => {
    const loaded = loadDemoState(resolvedStorage);
    const synced =
      loaded.profile.theme !== theme ||
      loaded.profile.mascotFlavor !== activeFlavor
        ? updateDemoProfile(
            resolvedStorage,
            loaded,
            { theme, mascotFlavor: activeFlavor },
            getNow(),
          )
        : loaded;
    setDemoState(synced);
    setPreferencesOpen(false);
    setPreferencesError(null);
    setScreen({ kind: "demo" });
  };

  const handleResetDemo = () => {
    const reset = resetDemoState(resolvedStorage);
    setDemoState(
      updateDemoProfile(
        resolvedStorage,
        reset,
        { theme, mascotFlavor: activeFlavor },
        getNow(),
      ),
    );
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await resolvedAuthClient.signOut();
      clearAuthenticatedState({ resetFlavor: true });
      setScreen({ kind: "home" });
    } finally {
      setSigningOut(false);
    }
  };

  // Slots limpos para os tickets paralelos #6 (Lançar Gasto), #7 (Categorias), #8 (Renda), #10 (Cartões)
  const handleOpenQuickAdd = () => {
    setQuickAddSelectedCategoryId(null);
    setQuickAddSelectedCardId(null);
    setQuickAddCategoryOpen(false);
    if (account && accessToken) {
      setScreen({ kind: "quick-add", origin: "panel", returnTo: "panel" });
      return;
    }
    if (demoState) {
      setScreen({ kind: "quick-add", origin: "demo", returnTo: "demo" });
    }
  };

  const handleAddToInvoice = (cardId: string) => {
    setQuickAddSelectedCategoryId(null);
    setQuickAddSelectedCardId(cardId);
    setQuickAddCategoryOpen(false);
    if (account && accessToken) {
      setScreen({ kind: "quick-add", origin: "panel", returnTo: "income" });
      return;
    }
    if (demoState) {
      setScreen({ kind: "quick-add", origin: "demo", returnTo: "income" });
    }
  };

  const handleSubmitQuickAdd = async (payload: CreateEntryRequest) => {
    if (
      account &&
      accessToken &&
      screen.kind === "quick-add" &&
      screen.origin === "panel"
    ) {
      const created = await resolvedClient.createEntry(accessToken, payload);
      const targetCompetencia = created.competencia;
      const summary = await resolvedClient.getMonthSummary(
        accessToken,
        targetCompetencia,
        ownerScope,
      );
      setMonthSummary(summary);
      if (ownerScope !== "partner") {
        setAccountCards(
          summary.cards.filter((card) => card.userId === account.user.id),
        );
      }
      setActiveCompetencia(targetCompetencia);
      setScreen(
        screen.returnTo === "income"
          ? { kind: "income", origin: "panel" }
          : { kind: "panel" },
      );
      return;
    }

    if (demoState && screen.kind === "quick-add" && screen.origin === "demo") {
      const nextDemo = addDemoEntry(
        resolvedStorage,
        demoState,
        payload,
        DEMO_REFERENCE_DATE,
      );
      setDemoState(nextDemo);
      setScreen(
        screen.returnTo === "income"
          ? { kind: "income", origin: "demo" }
          : { kind: "demo" },
      );
    }
  };

  const handleOpenIncome = () => {
    if (account && accessToken) {
      setScreen({ kind: "income", origin: "panel" });
      return;
    }
    if (demoState) {
      setScreen({ kind: "income", origin: "demo" });
    }
  };

  const handleCreateIncome = async (payload: CreateEntryRequest) => {
    if (account && accessToken) {
      const created = await resolvedClient.createEntry(accessToken, payload);
      const targetCompetencia = created.competencia;
      const summary = await resolvedClient.getMonthSummary(
        accessToken,
        targetCompetencia,
        ownerScope,
      );
      setMonthSummary(summary);
      setActiveCompetencia(targetCompetencia);
      return;
    }

    if (demoState) {
      setDemoState(
        addDemoEntry(
          resolvedStorage,
          demoState,
          payload,
          DEMO_REFERENCE_DATE,
        ),
      );
    }
  };

  const handleUpdateEntry = async (
    entryId: string,
    patch: UpdateEntryRequest,
  ) => {
    if (account && accessToken) {
      await resolvedClient.updateEntry(accessToken, entryId, patch);
      setTodayReloadKey((key) => key + 1);
      const summary = await resolvedClient.getMonthSummary(
        accessToken,
        activeCompetencia,
        ownerScope,
      );
      setMonthSummary(summary);
      if (ownerScope !== "partner") {
        setAccountCards(
          summary.cards.filter((card) => card.userId === account.user.id),
        );
      }
      if (patch.applyCategoryRule || patch.applyDescriptionRule) {
        const rulesRes = await resolvedClient
          .listPluggyRules(accessToken)
          .catch(() => null);
        if (rulesRes) {
          setPluggyRules(rulesRes.rules);
        }
      }
      return;
    }

    if (demoState) {
      setDemoState(
        updateDemoEntry(
          resolvedStorage,
          demoState,
          entryId,
          patch,
          DEMO_REFERENCE_DATE,
        ),
      );
    }
  };

  const handleDeleteEntry = async (
    entryId: string,
    scope?: RecurrenceScope,
  ) => {
    if (account && accessToken) {
      await resolvedClient.deleteEntry(accessToken, entryId, scope);
      const summary = await resolvedClient.getMonthSummary(
        accessToken,
        activeCompetencia,
        ownerScope,
      );
      setMonthSummary(summary);
      return;
    }

    if (demoState) {
      setDemoState(
        deleteDemoEntry(
          resolvedStorage,
          demoState,
          entryId,
          scope,
          DEMO_REFERENCE_DATE,
        ),
      );
    }
  };

  const handleCopyPreviousIncome = async () => {
    if (account && accessToken) {
      await resolvedClient.copyPreviousIncome(accessToken, activeCompetencia);
      const summary = await resolvedClient.getMonthSummary(
        accessToken,
        activeCompetencia,
        ownerScope,
      );
      setMonthSummary(summary);
      return;
    }

    if (demoState) {
      setDemoState(
        copyPreviousDemoIncome(
          resolvedStorage,
          demoState,
          demoState.activeCompetencia,
          DEMO_REFERENCE_DATE,
        ),
      );
    }
  };

  const handleOpenCategories = () => {
    setCategoriesOpen(true);
    setCategoriesError(null);

    if (account && accessToken) {
      setCategoriesLoading(true);
      void resolvedClient
        .listCategories(accessToken)
        .then((res) => {
          setAccount((prev) =>
            prev ? { ...prev, categories: res.categories } : prev,
          );
          setCategoryEntryCounts(res.entryCounts);
        })
        .catch((error) => {
          setCategoriesError(
            error instanceof Error
              ? error.message
              : "Não foi possível carregar as categorias.",
          );
        })
        .finally(() => {
          setCategoriesLoading(false);
        });
    }
  };

  const handleAuthCreateCategory = async (input: CreateCategoryRequest) => {
    if (!accessToken) {
      throw new Error("Sessão inválida.");
    }
    const res = await resolvedClient.createCategory(accessToken, input);
    setAccount((prev) =>
      prev
        ? {
            ...prev,
            categories: [...prev.categories, res.category].sort(
              (a, b) => a.sortOrder - b.sortOrder,
            ),
          }
        : prev,
    );
    void refreshMonthSummary(accessToken, activeCompetencia);
    return res.category;
  };

  const handleAuthUpdateCategory = async (
    categoryId: string,
    patch: UpdateCategoryRequest,
  ) => {
    if (!accessToken) {
      throw new Error("Sessão inválida.");
    }
    const res = await resolvedClient.updateCategory(
      accessToken,
      categoryId,
      patch,
    );
    setAccount((prev) =>
      prev
        ? {
            ...prev,
            categories: prev.categories
              .map((c) => (c.id === categoryId ? res.category : c))
              .sort((a, b) => a.sortOrder - b.sortOrder),
          }
        : prev,
    );
    void refreshMonthSummary(accessToken, activeCompetencia);
    return res.category;
  };

  const handleAuthDeleteCategory = async (
    categoryId: string,
    options?: DeleteCategoryRequest,
  ) => {
    if (!accessToken) {
      throw new Error("Sessão inválida.");
    }
    const res = await resolvedClient.deleteCategory(
      accessToken,
      categoryId,
      options,
    );
    setAccount((prev) =>
      prev ? { ...prev, categories: res.categories } : prev,
    );
    const listRes = await resolvedClient.listCategories(accessToken);
    setAccount((prev) =>
      prev ? { ...prev, categories: listRes.categories } : prev,
    );
    setCategoryEntryCounts(listRes.entryCounts);
    void refreshMonthSummary(accessToken, activeCompetencia);
    return res;
  };

  const handleDemoCreateCategory = async (input: CreateCategoryRequest) => {
    if (!demoState) {
      throw new Error("Modo exemplo indisponível.");
    }
    const { state: nextState, category } = createDemoCategory(
      resolvedStorage,
      demoState,
      input,
      getNow(),
    );
    setDemoState(nextState);
    return category;
  };

  const handleDemoUpdateCategory = async (
    categoryId: string,
    patch: UpdateCategoryRequest,
  ) => {
    if (!demoState) {
      throw new Error("Modo exemplo indisponível.");
    }
    const { state: nextState, category } = updateDemoCategory(
      resolvedStorage,
      demoState,
      categoryId,
      patch,
      getNow(),
    );
    setDemoState(nextState);
    return category;
  };

  const handleDemoDeleteCategory = async (
    categoryId: string,
    options?: DeleteCategoryRequest,
  ) => {
    if (!demoState) {
      throw new Error("Modo exemplo indisponível.");
    }
    const { state: nextState, result } = deleteDemoCategory(
      resolvedStorage,
      demoState,
      categoryId,
      options,
      getNow(),
    );
    setDemoState(nextState);
    return result;
  };

  const handleOpenCards = () => {
    setCardsOpen(true);
    setCardsError(null);

    if (account && accessToken) {
      setCardsLoading(true);
      void resolvedClient
        .listCards(accessToken)
        .then((res) => {
          setAccountCards(res.cards);
          setCardEntryCounts(res.entryCounts);
        })
        .catch((error) => {
          setCardsError(
            error instanceof Error
              ? error.message
              : "Não foi possível carregar os cartões.",
          );
        })
        .finally(() => {
          setCardsLoading(false);
        });
    }
  };

  const handleAuthCreateCard = async (input: CreateCardRequest) => {
    if (!accessToken) {
      throw new Error("Sessão inválida.");
    }
    const res = await resolvedClient.createCard(accessToken, input);
    setAccountCards((prev) =>
      [...prev, res.card].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    );
    void refreshMonthSummary(accessToken, activeCompetencia);
    return res.card;
  };

  const handleAuthUpdateCard = async (
    cardId: string,
    patch: UpdateCardRequest,
  ) => {
    if (!accessToken) {
      throw new Error("Sessão inválida.");
    }
    const res = await resolvedClient.updateCard(accessToken, cardId, patch);
    setAccountCards((prev) =>
      prev
        .map((c) => (c.id === cardId ? res.card : c))
        .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    );
    void refreshMonthSummary(accessToken, activeCompetencia);
    return res.card;
  };

  const handleAuthDeleteCard = async (cardId: string) => {
    if (!accessToken) {
      throw new Error("Sessão inválida.");
    }
    const res = await resolvedClient.deleteCard(accessToken, cardId);
    setAccountCards(res.cards);
    const listRes = await resolvedClient.listCards(accessToken);
    setAccountCards(listRes.cards);
    setCardEntryCounts(listRes.entryCounts);
    void refreshMonthSummary(accessToken, activeCompetencia);
    return res;
  };

  const handleDemoCreateCard = async (input: CreateCardRequest) => {
    if (!demoState) {
      throw new Error("Modo exemplo indisponível.");
    }
    const { state: nextState, card } = createDemoCard(
      resolvedStorage,
      demoState,
      input,
      getNow(),
    );
    setDemoState(nextState);
    return card;
  };

  const handleDemoUpdateCard = async (
    cardId: string,
    patch: UpdateCardRequest,
  ) => {
    if (!demoState) {
      throw new Error("Modo exemplo indisponível.");
    }
    const { state: nextState, card } = updateDemoCard(
      resolvedStorage,
      demoState,
      cardId,
      patch,
      getNow(),
    );
    setDemoState(nextState);
    return card;
  };

  const handleDemoDeleteCard = async (cardId: string) => {
    if (!demoState) {
      throw new Error("Modo exemplo indisponível.");
    }
    const { state: nextState, result } = deleteDemoCard(
      resolvedStorage,
      demoState,
      cardId,
      getNow(),
    );
    setDemoState(nextState);
    return result;
  };

  const handleDockSelectTab = (tab: DockTab) => {
    if (tab === "home") {
      setScreen({ kind: "home" });
    } else if (tab === "panel") {
      setScreen({ kind: account ? "panel" : "demo" });
    } else if (tab === "income") {
      handleOpenIncome();
    }
  };

  const handleCreateHousehold = async (name?: string) => {
    if (!accessToken || householdBusy) {
      return;
    }
    setHouseholdBusy(true);
    setHouseholdError(null);
    try {
      const res = await resolvedClient.createHousehold(
        accessToken,
        name ? { name } : {},
      );
      setHousehold(res.household);
      setOwnerScope("all");
      void refreshMonthSummary(accessToken, activeCompetencia, "all");
    } catch (error) {
      setHouseholdError(
        error instanceof Error
          ? error.message
          : "Não foi possível criar o espaço do casal.",
      );
    } finally {
      setHouseholdBusy(false);
    }
  };

  const handleJoinHousehold = async (inviteCode: string) => {
    if (!accessToken || householdBusy) {
      return;
    }
    setHouseholdBusy(true);
    setHouseholdError(null);
    try {
      const res = await resolvedClient.joinHousehold(accessToken, {
        inviteCode,
      });
      setHousehold(res.household);
      setOwnerScope("all");
      void refreshMonthSummary(accessToken, activeCompetencia, "all");
    } catch (error) {
      setHouseholdError(
        error instanceof Error
          ? error.message
          : "Não foi possível entrar no espaço do casal.",
      );
    } finally {
      setHouseholdBusy(false);
    }
  };

  const handleLeaveHousehold = async () => {
    if (!accessToken || householdBusy) {
      return;
    }
    setHouseholdBusy(true);
    setHouseholdError(null);
    try {
      await resolvedClient.leaveHousehold(accessToken);
      setHousehold(null);
      setOwnerScope("all");
      void refreshMonthSummary(accessToken, activeCompetencia, "all");
    } catch (error) {
      setHouseholdError(
        error instanceof Error
          ? error.message
          : "Não foi possível sair do espaço do casal.",
      );
    } finally {
      setHouseholdBusy(false);
    }
  };

  const handleOpenOpenFinance = () => {
    setPreferencesOpen(false);
    setOpenFinanceOpen(true);
    setPluggyError(null);

    if (account && accessToken) {
      setPluggyLoading(true);
      void Promise.all([
        resolvedClient.listPluggyConnections(accessToken),
        resolvedClient.listPluggyRules(accessToken),
      ])
        .then(([connRes, rulesRes]) => {
          setPluggyConnections(connRes.connections);
          setPluggyRules(rulesRes.rules);
        })
        .catch((error) => {
          setPluggyError(
            error instanceof Error
              ? error.message
              : "Não foi possível carregar as conexões Open Finance.",
          );
        })
        .finally(() => {
          setPluggyLoading(false);
        });
    }
  };

  const handleCreatePluggyConnection = async (
    input: CreatePluggyConnectionRequest,
  ) => {
    if (!accessToken) {
      throw new Error("Sessão inválida.");
    }
    const res = await resolvedClient.createPluggyConnection(accessToken, input);
    setPluggyConnections((prev) => [...prev, res.connection]);
    setPluggyError(null);
    await refreshMonthSummary(accessToken, activeCompetencia);
    return res.connection;
  };

  const handleDeletePluggyConnection = async (connectionId: string) => {
    if (!accessToken) {
      throw new Error("Sessão inválida.");
    }
    await resolvedClient.deletePluggyConnection(accessToken, connectionId);
    setPluggyConnections((prev) =>
      prev.filter((conn) => conn.id !== connectionId),
    );
    await refreshMonthSummary(accessToken, activeCompetencia);
  };

  const handleTogglePluggyAccount = async (
    accountId: string,
    syncEnabled: boolean,
  ) => {
    if (!accessToken) {
      throw new Error("Sessão inválida.");
    }
    const res = await resolvedClient.updatePluggyAccount(
      accessToken,
      accountId,
      { syncEnabled },
    );
    setPluggyConnections((prev) =>
      prev.map((conn) => ({
        ...conn,
        accounts: conn.accounts.map((acc) =>
          acc.id === accountId ? res.account : acc,
        ),
      })),
    );
  };

  const handleSyncPluggy = async (connectionId?: string) => {
    if (!accessToken || pluggySyncing) {
      return;
    }
    setPluggySyncing(true);
    setPluggyError(null);
    setSyncToast(null);
    try {
      const syncResult = await resolvedClient.syncPluggy(
        accessToken,
        connectionId ? { connectionId } : undefined,
      );
      setPluggyLastSyncResult(syncResult);
      setTodayReloadKey((key) => key + 1);
      const [connRes, rulesRes] = await Promise.all([
        resolvedClient.listPluggyConnections(accessToken),
        resolvedClient.listPluggyRules(accessToken),
      ]);
      setPluggyConnections(connRes.connections);
      setPluggyRules(rulesRes.rules);
      await Promise.all([
        refreshMonthSummary(accessToken, activeCompetencia),
        refreshReserves(accessToken, ownerScope),
      ]);

      if (!openFinanceOpen) {
        const failed = syncResult.results.find((r) => r.status === "error");
        if (failed) {
          setSyncToast({
            tone: "error",
            message: failed.errorMessage ?? "Falha ao sincronizar banco.",
          });
        } else if (syncResult.createdCount > 0 || syncResult.updatedCount > 0) {
          setSyncToast({
            tone: "ok",
            message: `Sincronizado: ${syncResult.createdCount} novos · ${syncResult.updatedCount} atualizados`,
          });
        } else {
          setSyncToast({
            tone: "ok",
            message: "Tudo em dia com seus bancos.",
          });
        }
      }
      return syncResult;
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Não foi possível sincronizar suas contas agora.";
      setPluggyError(message);
      if (!openFinanceOpen) {
        setSyncToast({ tone: "error", message });
      }
    } finally {
      setPluggySyncing(false);
    }
  };

  const handleDeletePluggyRule = async (ruleId: string) => {
    if (!accessToken) {
      throw new Error("Sessão inválida.");
    }
    await resolvedClient.deletePluggyRule(accessToken, ruleId);
    setPluggyRules((prev) => prev.filter((rule) => rule.id !== ruleId));
  };

  const handleAuthCreateReserve = async (input: CreateReserveRequest) => {
    if (!accessToken || !resolvedClient.createReserve) {
      throw new Error("Sessão inválida.");
    }
    await resolvedClient.createReserve(accessToken, input);
    await refreshReserves(accessToken, ownerScope);
  };

  const handleAuthUpdateReserve = async (
    reserveId: string,
    patch: UpdateReserveRequest,
  ) => {
    if (!accessToken || !resolvedClient.updateReserve) {
      throw new Error("Sessão inválida.");
    }
    await resolvedClient.updateReserve(accessToken, reserveId, patch);
    await refreshReserves(accessToken, ownerScope);
  };

  const handleAuthDeleteReserve = async (reserveId: string) => {
    if (!accessToken || !resolvedClient.deleteReserve) {
      throw new Error("Sessão inválida.");
    }
    await resolvedClient.deleteReserve(accessToken, reserveId);
    await refreshReserves(accessToken, ownerScope);
  };

  const handleDemoCreateReserve = async (input: CreateReserveRequest) => {
    if (!demoState) return;
    const { state: next } = createDemoReserve(
      resolvedStorage,
      demoState,
      input,
      DEMO_REFERENCE_DATE,
    );
    setDemoState(next);
  };

  const handleDemoUpdateReserve = async (
    reserveId: string,
    patch: UpdateReserveRequest,
  ) => {
    if (!demoState) return;
    const { state: next } = updateDemoReserve(
      resolvedStorage,
      demoState,
      reserveId,
      patch,
      DEMO_REFERENCE_DATE,
    );
    setDemoState(next);
  };

  const handleDemoDeleteReserve = async (reserveId: string) => {
    if (!demoState) return;
    const { state: next } = deleteDemoReserve(
      resolvedStorage,
      demoState,
      reserveId,
    );
    setDemoState(next);
  };

  const partnerLabel = useMemo(() => {
    if (!household || !account) {
      return null;
    }
    const partner = household.members.find(
      (member) => member.userId !== account.user.id,
    );
    if (!partner) {
      return null;
    }
    const trimmed = partner.displayName.trim();
    if (!trimmed) {
      return "Parceiro(a)";
    }
    return trimmed.split(/\s+/)[0] ?? trimmed;
  }, [household, account]);

  const preferencesDisplayName =
    account?.profile.displayName ||
    account?.user.displayName ||
    account?.user.email ||
    "Modo exemplo";

  const preferencesSheet = (
    <PreferencesSheet
      open={preferencesOpen}
      theme={theme}
      mascotFlavor={activeFlavor}
      displayName={preferencesDisplayName}
      email={account?.user.email}
      isAuthenticated={Boolean(account)}
      isSigningOut={signingOut}
      errorMessage={preferencesError}
      household={household}
      isHouseholdBusy={householdBusy}
      householdError={householdError}
      pluggyConnectionsCount={pluggyConnections.length}
      onOpenOpenFinance={account ? handleOpenOpenFinance : undefined}
      onCreateHousehold={handleCreateHousehold}
      onJoinHousehold={handleJoinHousehold}
      onLeaveHousehold={handleLeaveHousehold}
      onSelectTheme={handleSelectTheme}
      onSelectFlavor={handleSelectFlavor}
      onSignOut={() => void handleSignOut()}
      onClose={() => {
        setPreferencesOpen(false);
        setPreferencesError(null);
        setHouseholdError(null);
      }}
    />
  );

  const screenLoading = (
    <BootLoadingScreen flavor={activeFlavor} theme={theme} label="Abrindo…" />
  );

  if (isRestoringSession && !account) {
    return (
      <AppShell>
        <BootLoadingScreen flavor={activeFlavor} theme={theme} />
      </AppShell>
    );
  }

  const content = (() => {
  if (account && accessToken && screen.kind === "quick-add") {
    const activeCategories = account.categories;
    const ownSummaryCards = (monthSummary?.cards ?? []).filter(
      (card) => card.userId === account.user.id,
    );
    const activeCards =
      accountCards.length > 0 ? accountCards : ownSummaryCards;
    return (
      <AppShell loadingFallback={screenLoading}>
        <QuickAddScreen
          categories={activeCategories}
          cards={activeCards}
          currentSobraCents={monthSummary?.sobraCents ?? 0}
          theme={theme}
          referenceDate={getNow()}
          initialSelectedCategoryId={quickAddSelectedCategoryId}
          initialSelectedCardId={quickAddSelectedCardId}
          onCreateCategory={() => setQuickAddCategoryOpen(true)}
          onBack={() =>
            setScreen(
              screen.returnTo === "income"
                ? { kind: "income", origin: "panel" }
                : { kind: "panel" },
            )
          }
          onSubmit={handleSubmitQuickAdd}
        />
        <CategoryFormModal
          open={quickAddCategoryOpen}
          theme={theme}
          mode="create"
          existingNames={activeCategories.map((c) => c.name)}
          onClose={() => setQuickAddCategoryOpen(false)}
          onSubmit={handleAuthCreateCategory}
          onSaved={(created) => setQuickAddSelectedCategoryId(created.id)}
        />
      </AppShell>
    );
  }

  if (account && accessToken && screen.kind === "home") {
    return (
      <AppShell loadingFallback={screenLoading}>
        <TodayScreen
          today={today}
          isLoading={todayLoading}
          errorMessage={todayError}
          theme={theme}
          mascotFlavor={activeFlavor}
          showingAllToReview={todayShowAll}
          onOpenPreferences={() => {
            setPreferencesError(null);
            setPreferencesOpen(true);
          }}
          onOpenPanel={() => {
            setOwnerScope("all");
            setActiveCompetencia(getCurrentCompetencia(getNow()));
            setScreen({ kind: "panel" });
          }}
          onShowAllToReview={() => setTodayShowAll(true)}
          onRetry={() => setTodayReloadKey((key) => key + 1)}
          onSelectTab={handleDockSelectTab}
          onQuickAdd={handleOpenQuickAdd}
          categories={account.categories}
          // handleUpdateEntry recarrega Hoje logo após salvar, antes do resumo do mês.
          onReviewEntry={handleUpdateEntry}
        />
        {preferencesSheet}
      </AppShell>
    );
  }

  if (account && accessToken && screen.kind !== "home") {
    const ownSummaryCards = (monthSummary?.cards ?? []).filter(
      (card) => card.userId === account.user.id,
    );
    const activeAuthCards =
      accountCards.length > 0 ? accountCards : ownSummaryCards;
    if (screen.kind === "income") {
      return (
        <AppShell loadingFallback={screenLoading}>
          <IncomeScreen
            toReviewCount={today?.toReviewTotal}
            summary={monthSummary}
            cards={activeAuthCards}
            competencia={activeCompetencia}
            theme={theme}
            mascotFlavor={activeFlavor}
            referenceDate={getNow()}
            isLoading={summaryLoading}
            errorMessage={summaryError}
            ownerScope={ownerScope}
            partnerLabel={partnerLabel}
            onChangeOwnerScope={setOwnerScope}
            onRetry={() =>
              void refreshMonthSummary(accessToken, activeCompetencia)
            }
            onPreviousCompetencia={() =>
              setActiveCompetencia((prev) => shiftCompetencia(prev, -1))
            }
            onNextCompetencia={() =>
              setActiveCompetencia((prev) => shiftCompetencia(prev, 1))
            }
            onOpenPreferences={() => {
              setPreferencesError(null);
              setPreferencesOpen(true);
            }}
            onOpenQuickAdd={handleOpenQuickAdd}
            onOpenCategories={handleOpenCategories}
            onOpenCards={handleOpenCards}
            onOpenOpenFinance={handleOpenOpenFinance}
            pluggyConnectionsCount={pluggyConnections.length}
            onAddToInvoice={handleAddToInvoice}
            onSelectTab={handleDockSelectTab}
            onCreateIncome={handleCreateIncome}
            onUpdateEntry={handleUpdateEntry}
            onDeleteEntry={handleDeleteEntry}
            onCopyPreviousIncome={handleCopyPreviousIncome}
            reservesSummary={reservesSummary}
            onCreateReserve={handleAuthCreateReserve}
            onUpdateReserve={handleAuthUpdateReserve}
            onDeleteReserve={handleAuthDeleteReserve}
          />
          <CategoriesManager
            open={categoriesOpen}
            theme={theme}
            categories={account.categories}
            entryCounts={categoryEntryCounts}
            isLoading={categoriesLoading}
            errorMessage={categoriesError}
            onClose={() => setCategoriesOpen(false)}
            onCreateCategory={handleAuthCreateCategory}
            onUpdateCategory={handleAuthUpdateCategory}
            onDeleteCategory={handleAuthDeleteCategory}
          />
          <CardsManager
            open={cardsOpen}
            theme={theme}
            cards={activeAuthCards}
            entryCounts={cardEntryCounts}
            isLoading={cardsLoading}
            errorMessage={cardsError}
            onClose={() => setCardsOpen(false)}
            onCreateCard={handleAuthCreateCard}
            onUpdateCard={handleAuthUpdateCard}
            onDeleteCard={handleAuthDeleteCard}
          />
          <OpenFinanceManager
            open={openFinanceOpen}
            connections={pluggyConnections}
            rules={pluggyRules}
            categories={monthSummary?.categoryCatalog ?? account.categories}
            isLoading={pluggyLoading}
            isSyncing={pluggySyncing}
            errorMessage={pluggyError}
            lastSyncResult={pluggyLastSyncResult}
            onClose={() => setOpenFinanceOpen(false)}
            onCreateConnection={handleCreatePluggyConnection}
            onDeleteConnection={handleDeletePluggyConnection}
            onToggleAccountSync={handleTogglePluggyAccount}
            onSync={handleSyncPluggy}
            onDeleteRule={handleDeletePluggyRule}
          />
          {syncToast && !openFinanceOpen && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-auto absolute inset-x-4 bottom-[90px] z-20 flex items-center justify-between gap-2 rounded-[14px] border border-border bg-surface/95 px-3.5 py-2.5 text-[12px] font-medium shadow-sm backdrop-blur-md"
          >
            <span
              className={
                syncToast.tone === "error"
                  ? "text-danger"
                  : "text-accent-limao-text"
              }
            >
              {syncToast.message}
            </span>
            <button
              type="button"
              onClick={() => setSyncToast(null)}
              aria-label="Fechar aviso de sincronização"
              className="text-[11px] font-semibold text-ink-muted"
            >
              OK
            </button>
          </div>
        )}
        {preferencesSheet}
        </AppShell>
      );
    }

    return (
      <AppShell loadingFallback={screenLoading}>
        <PanelScreen
          toReviewCount={today?.toReviewTotal}
          summary={monthSummary}
          competencia={activeCompetencia}
          theme={theme}
          mascotFlavor={activeFlavor}
          referenceDate={getNow()}
          isLoading={summaryLoading}
          errorMessage={summaryError}
          ownerScope={ownerScope}
          partnerLabel={partnerLabel}
          hasPluggyConnections={pluggyConnections.length > 0}
          isSyncingPluggy={pluggySyncing}
          onSyncPluggy={() => void handleSyncPluggy()}
          onChangeOwnerScope={setOwnerScope}
          onRetry={() => void refreshMonthSummary(accessToken, activeCompetencia)}
          onPreviousCompetencia={() =>
            setActiveCompetencia((prev) => shiftCompetencia(prev, -1))
          }
          onNextCompetencia={() =>
            setActiveCompetencia((prev) => shiftCompetencia(prev, 1))
          }
          onOpenPreferences={() => {
            setPreferencesError(null);
            setPreferencesOpen(true);
          }}
          onOpenIncome={handleOpenIncome}
          onCopyPreviousIncome={handleCopyPreviousIncome}
          onOpenQuickAdd={handleOpenQuickAdd}
          onOpenCategories={handleOpenCategories}
          onUpdateEntry={handleUpdateEntry}
          onSelectTab={handleDockSelectTab}
        />
        <CategoriesManager
          open={categoriesOpen}
          theme={theme}
          categories={account.categories}
          entryCounts={categoryEntryCounts}
          isLoading={categoriesLoading}
          errorMessage={categoriesError}
          onClose={() => setCategoriesOpen(false)}
          onCreateCategory={handleAuthCreateCategory}
          onUpdateCategory={handleAuthUpdateCategory}
          onDeleteCategory={handleAuthDeleteCategory}
        />
        <OpenFinanceManager
          open={openFinanceOpen}
          connections={pluggyConnections}
          rules={pluggyRules}
          categories={monthSummary?.categoryCatalog ?? account.categories}
          isLoading={pluggyLoading}
          isSyncing={pluggySyncing}
          errorMessage={pluggyError}
          lastSyncResult={pluggyLastSyncResult}
          onClose={() => setOpenFinanceOpen(false)}
          onCreateConnection={handleCreatePluggyConnection}
          onDeleteConnection={handleDeletePluggyConnection}
          onToggleAccountSync={handleTogglePluggyAccount}
          onSync={handleSyncPluggy}
          onDeleteRule={handleDeletePluggyRule}
        />
        {syncToast && !openFinanceOpen && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-auto absolute inset-x-4 bottom-[90px] z-20 flex items-center justify-between gap-2 rounded-[14px] border border-border bg-surface/95 px-3.5 py-2.5 text-[12px] font-medium shadow-sm backdrop-blur-md"
          >
            <span
              className={
                syncToast.tone === "error"
                  ? "text-danger"
                  : "text-accent-limao-text"
              }
            >
              {syncToast.message}
            </span>
            <button
              type="button"
              onClick={() => setSyncToast(null)}
              aria-label="Fechar aviso de sincronização"
              className="text-[11px] font-semibold text-ink-muted"
            >
              OK
            </button>
          </div>
        )}
        {preferencesSheet}
      </AppShell>
    );
  }

  return (
    <AppShell loadingFallback={screenLoading}>
      {screen.kind === "home" && (
        <HomeScreen
          theme={theme}
          mascotFlavor={activeFlavor}
          privateMode={!allowSignUp}
          onToggleTheme={toggleTheme}
          onStartMonth={() =>
            account
              ? setScreen({ kind: "panel" })
              : setScreen({
                  kind: "auth",
                  mode: allowSignUp ? "signup" : "login",
                })
          }
          onOpenPanel={() =>
            account
              ? setScreen({ kind: "panel" })
              : setScreen({ kind: "auth", mode: "login" })
          }
          onOpenDemo={openDemoMode}
        />
      )}

      {screen.kind === "demo" && demoState && (
        <>
          <PanelScreen
            summary={summarizeDemoCompetencia(
              demoState,
              demoState.activeCompetencia,
              DEMO_REFERENCE_DATE,
            )}
            competencia={demoState.activeCompetencia}
            theme={theme}
            mascotFlavor={activeFlavor}
            referenceDate={DEMO_REFERENCE_DATE}
            isDemo
            onPreviousCompetencia={() =>
              setDemoState((prev) =>
                prev
                  ? setDemoCompetencia(
                      resolvedStorage,
                      prev,
                      shiftCompetencia(prev.activeCompetencia, -1),
                    )
                  : prev,
              )
            }
            onNextCompetencia={() =>
              setDemoState((prev) =>
                prev
                  ? setDemoCompetencia(
                      resolvedStorage,
                      prev,
                      shiftCompetencia(prev.activeCompetencia, 1),
                    )
                  : prev,
              )
            }
            onOpenPreferences={() => {
              setPreferencesError(null);
              setPreferencesOpen(true);
            }}
            onOpenIncome={handleOpenIncome}
            onCopyPreviousIncome={handleCopyPreviousIncome}
            onOpenQuickAdd={handleOpenQuickAdd}
            onOpenCategories={handleOpenCategories}
            onUpdateEntry={handleUpdateEntry}
            onSelectTab={(tab) => {
              if (tab === "home") {
                setScreen({ kind: "home" });
              } else if (tab === "income") {
                handleOpenIncome();
              }
            }}
            onCreateAccount={() =>
              setScreen({
                kind: "auth",
                mode: allowSignUp ? "signup" : "login",
              })
            }
            demoAuthLabel={allowSignUp ? "Criar conta" : "Entrar"}
            onResetDemo={handleResetDemo}
            onBackHome={() => setScreen({ kind: "home" })}
          />
          <CategoriesManager
            open={categoriesOpen}
            theme={theme}
            categories={demoState.categories}
            entryCounts={countDemoLinkedItemsByCategory(demoState)}
            onClose={() => setCategoriesOpen(false)}
            onCreateCategory={handleDemoCreateCategory}
            onUpdateCategory={handleDemoUpdateCategory}
            onDeleteCategory={handleDemoDeleteCategory}
          />
          {syncToast && !openFinanceOpen && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-auto absolute inset-x-4 bottom-[90px] z-20 flex items-center justify-between gap-2 rounded-[14px] border border-border bg-surface/95 px-3.5 py-2.5 text-[12px] font-medium shadow-sm backdrop-blur-md"
          >
            <span
              className={
                syncToast.tone === "error"
                  ? "text-danger"
                  : "text-accent-limao-text"
              }
            >
              {syncToast.message}
            </span>
            <button
              type="button"
              onClick={() => setSyncToast(null)}
              aria-label="Fechar aviso de sincronização"
              className="text-[11px] font-semibold text-ink-muted"
            >
              OK
            </button>
          </div>
        )}
        {preferencesSheet}
        </>
      )}

      {screen.kind === "income" && screen.origin === "demo" && demoState && (
        <>
          <IncomeScreen
            summary={summarizeDemoCompetencia(
              demoState,
              demoState.activeCompetencia,
              DEMO_REFERENCE_DATE,
            )}
            cards={demoState.cards}
            competencia={demoState.activeCompetencia}
            theme={theme}
            mascotFlavor={activeFlavor}
            referenceDate={DEMO_REFERENCE_DATE}
            isDemo
            onPreviousCompetencia={() =>
              setDemoState((prev) =>
                prev
                  ? setDemoCompetencia(
                      resolvedStorage,
                      prev,
                      shiftCompetencia(prev.activeCompetencia, -1),
                    )
                  : prev,
              )
            }
            onNextCompetencia={() =>
              setDemoState((prev) =>
                prev
                  ? setDemoCompetencia(
                      resolvedStorage,
                      prev,
                      shiftCompetencia(prev.activeCompetencia, 1),
                    )
                  : prev,
              )
            }
            onOpenPreferences={() => {
              setPreferencesError(null);
              setPreferencesOpen(true);
            }}
            onOpenQuickAdd={handleOpenQuickAdd}
            onOpenCategories={handleOpenCategories}
            onOpenCards={handleOpenCards}
            onOpenOpenFinance={handleOpenOpenFinance}
            pluggyConnectionsCount={pluggyConnections.length}
            onAddToInvoice={handleAddToInvoice}
            onSelectTab={(tab) => {
              if (tab === "home") {
                setScreen({ kind: "home" });
              } else if (tab === "panel") {
                setScreen({ kind: "demo" });
              }
            }}
            onCreateAccount={() =>
              setScreen({
                kind: "auth",
                mode: allowSignUp ? "signup" : "login",
              })
            }
            demoAuthLabel={allowSignUp ? "Criar conta" : "Entrar"}
            onResetDemo={handleResetDemo}
            onBackHome={() => setScreen({ kind: "home" })}
            onCreateIncome={handleCreateIncome}
            onUpdateEntry={handleUpdateEntry}
            onDeleteEntry={handleDeleteEntry}
            onCopyPreviousIncome={handleCopyPreviousIncome}
            reservesSummary={listDemoReserves(demoState)}
            onCreateReserve={handleDemoCreateReserve}
            onUpdateReserve={handleDemoUpdateReserve}
            onDeleteReserve={handleDemoDeleteReserve}
          />
          <CategoriesManager
            open={categoriesOpen}
            theme={theme}
            categories={demoState.categories}
            entryCounts={countDemoLinkedItemsByCategory(demoState)}
            onClose={() => setCategoriesOpen(false)}
            onCreateCategory={handleDemoCreateCategory}
            onUpdateCategory={handleDemoUpdateCategory}
            onDeleteCategory={handleDemoDeleteCategory}
          />
          <CardsManager
            open={cardsOpen}
            theme={theme}
            cards={demoState.cards}
            entryCounts={countDemoEntriesByCard(demoState)}
            onClose={() => setCardsOpen(false)}
            onCreateCard={handleDemoCreateCard}
            onUpdateCard={handleDemoUpdateCard}
            onDeleteCard={handleDemoDeleteCard}
          />
          {syncToast && !openFinanceOpen && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-auto absolute inset-x-4 bottom-[90px] z-20 flex items-center justify-between gap-2 rounded-[14px] border border-border bg-surface/95 px-3.5 py-2.5 text-[12px] font-medium shadow-sm backdrop-blur-md"
          >
            <span
              className={
                syncToast.tone === "error"
                  ? "text-danger"
                  : "text-accent-limao-text"
              }
            >
              {syncToast.message}
            </span>
            <button
              type="button"
              onClick={() => setSyncToast(null)}
              aria-label="Fechar aviso de sincronização"
              className="text-[11px] font-semibold text-ink-muted"
            >
              OK
            </button>
          </div>
        )}
        {preferencesSheet}
        </>
      )}

      {screen.kind === "quick-add" &&
        screen.origin === "demo" &&
        demoState && (
          <>
            <QuickAddScreen
              categories={demoState.categories}
              cards={demoState.cards}
              currentSobraCents={
                summarizeDemoCompetencia(
                  demoState,
                  demoState.activeCompetencia,
                  DEMO_REFERENCE_DATE,
                ).sobraCents
              }
              theme={theme}
              referenceDate={DEMO_REFERENCE_DATE}
              initialSelectedCategoryId={quickAddSelectedCategoryId}
              initialSelectedCardId={quickAddSelectedCardId}
              onCreateCategory={() => setQuickAddCategoryOpen(true)}
              onBack={() =>
                setScreen(
                  screen.returnTo === "income"
                    ? { kind: "income", origin: "demo" }
                    : { kind: "demo" },
                )
              }
              onSubmit={handleSubmitQuickAdd}
            />
            <CategoryFormModal
              open={quickAddCategoryOpen}
              theme={theme}
              mode="create"
              existingNames={demoState.categories.map((c) => c.name)}
              onClose={() => setQuickAddCategoryOpen(false)}
              onSubmit={handleDemoCreateCategory}
              onSaved={(created) => setQuickAddSelectedCategoryId(created.id)}
            />
          </>
        )}

      {screen.kind === "auth" && (
        <AuthScreen
          mode={screen.mode}
          theme={theme}
          mascotFlavor={activeFlavor}
          allowSignUp={allowSignUp}
          authClient={resolvedAuthClient}
          onModeChange={(nextMode) =>
            setScreen({
              kind: "auth",
              mode: !allowSignUp && nextMode === "signup" ? "login" : nextMode,
            })
          }
          onBack={() => setScreen({ kind: "home" })}
          onAuthenticated={hydrateAuthenticatedSession}
        />
      )}
    </AppShell>
  );
  })();

  return (
    <PrivacyProvider hideValues={hideValues} onChange={setHideValues}>
      {content}
    </PrivacyProvider>
  );
}
