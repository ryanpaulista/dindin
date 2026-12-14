import { ArrowRight, Moon, Sun } from "lucide-react";
import type { MascotFlavorId, ThemeMode } from "../../shared/index.ts";
import { DindinBot } from "../components/DindinBot.tsx";
import { TuboDeSobra, type TuboSegment } from "../components/TuboDeSobra.tsx";

const HOME_PREVIEW_SEGMENTS: readonly TuboSegment[] = [
  { id: "moradia", label: "Moradia", flavor: "goiaba", amountCents: 155000 },
  { id: "mercado", label: "Mercado", flavor: "maracuja", amountCents: 78000 },
  { id: "transporte", label: "Transporte", flavor: "ceu", amountCents: 42000 },
  { id: "lazer", label: "Lazer", flavor: "acai", amountCents: 36000 },
  { id: "assinaturas", label: "Assinaturas", flavor: "cupuacu", amountCents: 25000 },
];

const HOME_PREVIEW_INCOME_CENTS = 520000;

export interface HomeScreenProps {
  theme: ThemeMode;
  mascotFlavor?: MascotFlavorId;
  privateMode?: boolean;
  onToggleTheme: () => void;
  onStartMonth: () => void;
  onOpenPanel: () => void;
  onOpenDemo: () => void;
}

/**
 * 01 · Página Inicial (Gelado Fosco / Companion Noturno) — UC-02 / UC-12 / DESIGN.md.
 */
export function HomeScreen({
  theme,
  mascotFlavor = "limao",
  privateMode = false,
  onToggleTheme,
  onStartMonth,
  onOpenPanel,
  onOpenDemo,
}: HomeScreenProps) {
  const toggleLabel =
    theme === "light"
      ? "Alternar para tema escuro"
      : "Alternar para tema claro";

  const isDark = theme === "dark";

  return (
    <div className="dindin-split-screen flex min-h-0 flex-1 flex-col overflow-y-auto">
      {/* Topo minimalista: wordmark minúsculo + alternância de tema + pílula Painel */}
      <header className="flex items-center justify-between px-[22px] pt-7 pb-2">
        <span className="font-display text-[22px] font-extrabold tracking-[-0.03em] text-ink">
          dindin
        </span>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={toggleLabel}
            className="dindin-card-frost inline-flex h-9 w-9 items-center justify-center rounded-full text-ink transition-opacity hover:opacity-85 active:scale-95"
          >
            {theme === "light" ? (
              <Moon className="h-[16px] w-[16px]" strokeWidth={2} />
            ) : (
              <Sun className="h-[16px] w-[16px]" strokeWidth={2} />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenPanel}
            className="dindin-card-frost rounded-full px-[13px] py-[7px] text-[12px] font-semibold text-ink transition-opacity hover:opacity-85 active:scale-95"
          >
            Painel
          </button>
        </div>
      </header>

      {/* Palco Hero com névoa radial esmeralda sutil e Dindin Bot silencioso */}
      <section className="dindin-emerald-mist flex flex-1 flex-col items-center justify-center px-6 py-4 text-center">
        <DindinBot flavor={mascotFlavor} theme={theme} size="hero" />

        <h1 className="mt-5 font-display text-[34px] font-extrabold md:max-w-[11em] md:text-[clamp(2.5rem,5vw,4rem)] leading-[1.05] tracking-[-0.035em] text-ink">
          Seu dinheiro, leve como um dindin.
        </h1>

        <p className="mt-2.5 max-w-[300px] text-[14px] leading-[1.45] text-ink-muted md:max-w-[340px] md:text-base">
          {privateMode
            ? "Nossos ganhos, gastos por categoria e sobra do mês em um olhar."
            : "Ganho mensal, gastos por categoria e sobra do mês em um olhar."}
        </p>
      </section>

      {/* Painel inferior ancorado (Single-Elevation Rule: apenas hairline superior 1px) */}
      <section className="dindin-split-card dindin-safe-bottom-sheet rounded-t-[30px] border-t border-border bg-surface px-6 pt-[22px]">
        <div className="mb-2.5 flex items-baseline justify-between">
          <span className="text-[12px] font-semibold text-ink-muted">
            Prévia · Dezembro
          </span>
          <span className="font-display text-[15px] font-bold tracking-[-0.02em] text-accent-limao-text">
            R$ 1.840 livres
          </span>
        </div>

        <TuboDeSobra
          segments={HOME_PREVIEW_SEGMENTS}
          incomeCents={HOME_PREVIEW_INCOME_CENTS}
          size="preview"
          masked={false}
        />

        <div className="mt-2 flex items-center justify-between text-[11px] text-ink-muted">
          <span className="font-medium">Moradia · Mercado · Lazer</span>
          <span className="font-semibold">Entra R$ 5.200</span>
        </div>

        <button
          type="button"
          onClick={onStartMonth}
          className={`mt-5 flex h-[54px] w-full items-center justify-between rounded-full bg-ink pl-[22px] pr-3 text-[15px] font-semibold transition-opacity hover:opacity-95 active:scale-[0.99] ${
            isDark ? "text-ground" : "text-surface"
          }`}
        >
          <span>{privateMode ? "Entrar no dindin" : "Começar meu mês"}</span>
          <span
            className={`flex h-8 w-8 items-center justify-center rounded-full ${
              isDark
                ? "bg-ground text-accent-limao"
                : "bg-accent-limao text-ink"
            }`}
          >
            <ArrowRight className="h-4 w-4" strokeWidth={2.4} />
          </span>
        </button>

        <div className="mt-3 flex justify-center">
          <button
            type="button"
            onClick={onOpenDemo}
            className="py-1 text-[13px] font-semibold text-ink-muted transition-colors hover:text-ink"
          >
            Ver painel com exemplo
          </button>
        </div>
      </section>
    </div>
  );
}
