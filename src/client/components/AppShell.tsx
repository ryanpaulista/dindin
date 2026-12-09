import type { ReactNode } from "react";

export interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  return (
    <main
      data-testid="dindin-shell"
      className="dindin-safe-top relative flex h-dvh w-full flex-col overflow-x-hidden overflow-y-hidden bg-ground text-ink"
    >
      {children}
    </main>
  );
}
