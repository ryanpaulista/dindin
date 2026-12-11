import { lazy, Suspense, useState, type ComponentType } from "react";

interface PreloadableComponent<P extends object> {
  (props: P): React.JSX.Element;
  preload(): Promise<unknown>;
}

/**
 * Componente carregado sob demanda (chunk separado) que pode ser pré-carregado.
 * Depois de carregado, novas montagens renderizam direto, sem passar pelo
 * Suspense; cada montagem fixa a sua versão para não remontar no meio do uso.
 */
export function lazyWithPreload<P extends object>(
  load: () => Promise<ComponentType<P>>,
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
    const [Component] = useState<ComponentType<P>>(
      () => loaded ?? LazyComponent,
    );
    return (
      <Suspense fallback={null}>
        <Component {...props} />
      </Suspense>
    );
  }
  Preloadable.preload = preload;
  return Preloadable;
}

export const PanelScreen = lazyWithPreload(() =>
  import("./screens/PanelScreen.tsx").then((m) => m.PanelScreen),
);
export const IncomeScreen = lazyWithPreload(() =>
  import("./screens/IncomeScreen.tsx").then((m) => m.IncomeScreen),
);
export const QuickAddScreen = lazyWithPreload(() =>
  import("./screens/QuickAddScreen.tsx").then((m) => m.QuickAddScreen),
);
export const AuthScreen = lazyWithPreload(() =>
  import("./screens/AuthScreen.tsx").then((m) => m.AuthScreen),
);
export const CardsManager = lazyWithPreload(() =>
  import("./components/CardsManager.tsx").then((m) => m.CardsManager),
);
export const CategoriesManager = lazyWithPreload(() =>
  import("./components/CategoriesManager.tsx").then((m) => m.CategoriesManager),
);
export const CategoryFormModal = lazyWithPreload(() =>
  import("./components/CategoriesManager.tsx").then((m) => m.CategoryFormModal),
);
export const OpenFinanceManager = lazyWithPreload(() =>
  import("./components/OpenFinanceManager.tsx").then(
    (m) => m.OpenFinanceManager,
  ),
);
export const PreferencesSheet = lazyWithPreload(() =>
  import("./components/PreferencesSheet.tsx").then((m) => m.PreferencesSheet),
);

const LAZY_SCREENS = [
  PanelScreen,
  IncomeScreen,
  QuickAddScreen,
  AuthScreen,
  CardsManager,
  CategoriesManager,
  CategoryFormModal,
  OpenFinanceManager,
  PreferencesSheet,
];

/** Baixa em segundo plano os chunks de todas as telas sob demanda. */
export function preloadLazyScreens(): Promise<unknown> {
  return Promise.allSettled(LAZY_SCREENS.map((screen) => screen.preload()));
}
