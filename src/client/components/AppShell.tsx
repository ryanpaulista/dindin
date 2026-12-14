import { Suspense, type ReactNode } from "react";

export interface AppShellProps {
  children: ReactNode;
  /** Mostrado no lugar do conteúdo enquanto uma tela sob demanda é baixada. */
  loadingFallback?: ReactNode;
}

export function AppShell({ children, loadingFallback = null }: AppShellProps) {
  return (
    <main
      data-testid="dindin-shell"
      className="dindin-safe-top relative flex h-dvh w-full flex-col overflow-x-hidden overflow-y-hidden bg-ground text-ink"
    >
      <Suspense fallback={loadingFallback}>{children}</Suspense>
    </main>
  );
}
