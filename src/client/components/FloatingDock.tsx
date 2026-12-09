import { Home, LayoutGrid, Plus, Wallet } from "lucide-react";

export type DockTab = "home" | "panel" | "income";

export interface FloatingDockProps {
  activeTab: DockTab;
  onSelectTab: (tab: DockTab) => void;
  onQuickAdd: () => void;
  /** "Hoje" para quem está logado; "Início" (apresentação) no Modo Exemplo. */
  homeLabel?: string;
  /** Lançamentos a revisar (#29): número discreto na aba Hoje; nada quando é zero. */
  homeBadgeCount?: number;
}

const DOCK_TABS: readonly {
  id: DockTab;
  label: string;
  Icon: typeof Home;
}[] = [
  { id: "home", label: "Início", Icon: Home },
  { id: "panel", label: "Painel", Icon: LayoutGrid },
  { id: "income", label: "Renda", Icon: Wallet },
];

/**
 * Barra de navegação flutuante + FAB circular `+` (DESIGN.md · Single-Elevation Rule).
 */
export function FloatingDock({
  activeTab,
  onSelectTab,
  onQuickAdd,
  homeLabel = "Início",
  homeBadgeCount = 0,
}: FloatingDockProps) {
  return (
    <div className="dindin-dock dindin-safe-bottom-dock shrink-0 px-[22px] pt-2 lg:border-r lg:border-border lg:bg-surface lg:px-4 lg:pt-8">
      <div className="flex items-center gap-[10px] lg:flex-col lg:items-stretch lg:gap-6">
        <nav
          aria-label="Navegação principal"
          className="dindin-card-bordered flex h-[54px] flex-1 items-center rounded-full p-[5px] lg:h-auto lg:flex-col lg:items-stretch lg:gap-1 lg:rounded-none lg:p-0"
        >
          {DOCK_TABS.map(({ id, label, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                aria-current={isActive ? "page" : undefined}
                className={`flex h-[42px] flex-1 items-center justify-center gap-1.5 rounded-full text-[12px] font-semibold transition-colors lg:flex-none lg:justify-start lg:gap-3 lg:rounded-xl lg:px-3 lg:text-sm ${
                  isActive
                    ? "bg-surface-frost text-ink"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                <Icon className="h-[15px] w-[15px]" strokeWidth={2} />
                <span>{id === "home" ? homeLabel : label}</span>
                {id === "home" && homeBadgeCount > 0 && (
                  <>
                    <span
                      aria-hidden="true"
                      className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent-limao-soft px-1 text-[10px] font-bold tabular-nums text-accent-limao-text"
                    >
                      {homeBadgeCount > 99 ? "99+" : homeBadgeCount}
                    </span>
                    <span className="sr-only">, {homeBadgeCount} para revisar</span>
                  </>
                )}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={onQuickAdd}
          aria-label="Novo lançamento"
          className="dindin-cta-primary inline-flex h-[54px] w-[54px] shrink-0 items-center justify-center rounded-full transition-opacity hover:opacity-95 active:scale-95 lg:h-11 lg:w-full lg:gap-2 lg:rounded-xl lg:text-sm lg:font-semibold"
        >
          <Plus className="h-[22px] w-[22px] lg:h-[18px] lg:w-[18px]" strokeWidth={2.4} />
          <span className="hidden lg:inline">Novo lançamento</span>
        </button>
      </div>
    </div>
  );
}
