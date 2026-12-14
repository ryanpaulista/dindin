import {
  Component,
  lazy,
  Suspense,
  useState,
  type ComponentType,
  type ErrorInfo,
  type ReactNode,
} from "react";

interface ChunkErrorBoundaryProps {
  children: ReactNode;
  onRetry?: () => void;
}

/**
 * Captura a falha ao baixar uma tela (sem internet ou arquivos trocados por um
 * deploy) e oferece recarregar, em vez de deixar o app em branco.
 */
export class ChunkErrorBoundary extends Component<
  ChunkErrorBoundaryProps,
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Falha ao abrir tela sob demanda", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) {
      return this.props.children;
    }
    const retry = this.props.onRetry ?? (() => window.location.reload());
    return (
      <div
        role="alert"
        data-testid="chunk-error"
        className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center"
      >
        <p className="text-[15px] font-semibold text-ink">
          Não deu para abrir esta tela.
        </p>
        <p className="text-[13px] font-medium text-ink-muted">
          Confira a internet e tente de novo.
        </p>
        <button
          type="button"
          onClick={retry}
          className="h-[44px] rounded-full bg-ink px-6 text-[14px] font-semibold text-ground transition-opacity hover:opacity-95"
        >
          Tentar de novo
        </button>
      </div>
    );
  }
}

export interface LazyOptions {
  /**
   * `screen` (padrão): enquanto baixa, quem mostra a espera é o Suspense da
   * moldura (`AppShell`). `overlay`: folhas e modais abertos por cima da tela
   * atual não mostram nada até chegarem, para não cobrir a tela.
   */
  kind?: "screen" | "overlay";
  onRetry?: () => void;
}

export interface PreloadableComponent<P extends object> {
  (props: P): ReactNode;
  preload(): Promise<unknown>;
}

/**
 * Componente carregado sob demanda (chunk separado) que pode ser pré-carregado.
 * Depois de carregado, novas montagens renderizam direto, sem suspender; cada
 * montagem fixa a sua versão para não remontar no meio do uso.
 */
export function lazyWithPreload<P extends object>(
  load: () => Promise<ComponentType<P>>,
  options: LazyOptions = {},
): PreloadableComponent<P> {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;

  const preload = () => {
    pending ??= load().then(
      (component) => {
        loaded = component;
        return component;
      },
      (error: unknown) => {
        pending = null;
        throw error;
      },
    );
    return pending;
  };

  const LazyComponent = lazy(() =>
    preload().then((component) => ({ default: component })),
  );

  function Preloadable(props: P) {
    const [Resolved] = useState<ComponentType<P>>(
      () => loaded ?? LazyComponent,
    );
    const content = <Resolved {...props} />;
    return (
      <ChunkErrorBoundary onRetry={options.onRetry}>
        {options.kind === "overlay" ? (
          <Suspense fallback={null}>{content}</Suspense>
        ) : (
          content
        )}
      </ChunkErrorBoundary>
    );
  }
  Preloadable.preload = preload;
  return Preloadable;
}

const lazyScreens = {
  PanelScreen: lazyWithPreload(() =>
    import("./screens/PanelScreen.tsx").then((m) => m.PanelScreen),
  ),
  IncomeScreen: lazyWithPreload(() =>
    import("./screens/IncomeScreen.tsx").then((m) => m.IncomeScreen),
  ),
  QuickAddScreen: lazyWithPreload(() =>
    import("./screens/QuickAddScreen.tsx").then((m) => m.QuickAddScreen),
  ),
  AuthScreen: lazyWithPreload(() =>
    import("./screens/AuthScreen.tsx").then((m) => m.AuthScreen),
  ),
  CardsManager: lazyWithPreload(
    () => import("./components/CardsManager.tsx").then((m) => m.CardsManager),
    { kind: "overlay" },
  ),
  CategoriesManager: lazyWithPreload(
    () =>
      import("./components/CategoriesManager.tsx").then(
        (m) => m.CategoriesManager,
      ),
    { kind: "overlay" },
  ),
  CategoryFormModal: lazyWithPreload(
    () =>
      import("./components/CategoriesManager.tsx").then(
        (m) => m.CategoryFormModal,
      ),
    { kind: "overlay" },
  ),
  OpenFinanceManager: lazyWithPreload(
    () =>
      import("./components/OpenFinanceManager.tsx").then(
        (m) => m.OpenFinanceManager,
      ),
    { kind: "overlay" },
  ),
  PreferencesSheet: lazyWithPreload(
    () =>
      import("./components/PreferencesSheet.tsx").then(
        (m) => m.PreferencesSheet,
      ),
    { kind: "overlay" },
  ),
};

export const {
  PanelScreen,
  IncomeScreen,
  QuickAddScreen,
  AuthScreen,
  CardsManager,
  CategoriesManager,
  CategoryFormModal,
  OpenFinanceManager,
  PreferencesSheet,
} = lazyScreens;

/** Baixa em segundo plano os chunks de todas as telas sob demanda. */
export function preloadLazyScreens(): Promise<unknown> {
  return Promise.allSettled(
    Object.values(lazyScreens).map((screen) => screen.preload()),
  );
}
