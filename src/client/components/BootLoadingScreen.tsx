import { useId } from "react";
import {
  MASCOT_FLAVORS,
  type MascotFlavorId,
  type ThemeMode,
} from "../../shared/index.ts";
import { DINDIN_BOT_BODY_PATH, DINDIN_BOT_KNOT_PATH } from "./DindinBot.tsx";

export interface BootLoadingScreenProps {
  flavor: MascotFlavorId;
  theme: ThemeMode;
}

/**
 * Tela de carregamento inicial: o saquinho do Dindin Bot enche de baixo para
 * cima com a cor do sabor enquanto a sessão salva é restaurada.
 */
export function BootLoadingScreen({ flavor, theme }: BootLoadingScreenProps) {
  const palette = MASCOT_FLAVORS[flavor][theme];
  const clipId = `boot-bag-${useId().replace(/:/g, "")}`;
  const outline =
    palette.bodyStroke !== "transparent" ? palette.bodyStroke : palette.body;

  return (
    <div
      data-testid="boot-loading"
      role="status"
      aria-live="polite"
      className="flex flex-1 flex-col items-center justify-center gap-6 px-8"
    >
      <svg
        width={112}
        height={137}
        viewBox="0 0 144 176"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label={`Dindin Bot sabor ${MASCOT_FLAVORS[flavor].label}`}
        data-flavor={flavor}
        data-theme={theme}
      >
        <defs>
          <clipPath id={clipId}>
            <path d={DINDIN_BOT_KNOT_PATH} />
            <path d={DINDIN_BOT_BODY_PATH} />
          </clipPath>
        </defs>

        {/* Saquinho vazio: só o contorno e um véu do sabor */}
        <path d={DINDIN_BOT_KNOT_PATH} fill={palette.body} fillOpacity={0.16} />
        <path
          d={DINDIN_BOT_BODY_PATH}
          fill={palette.body}
          fillOpacity={0.16}
          stroke={outline}
          strokeWidth={2}
          strokeLinejoin="round"
        />

        {/* Recheio subindo, recortado pela silhueta */}
        <g clipPath={`url(#${clipId})`}>
          <g className="dindin-boot-fill">
            <path
              d="M-144 14 Q-126 6 -108 14 T-72 14 T-36 14 T0 14 T36 14 T72 14 T108 14 T144 14 T180 14 T216 14 T252 14 T288 14 V200 H-144 Z"
              fill={palette.body}
              className="dindin-boot-wave"
            />
          </g>
        </g>

        <rect x={52} y={33} width={40} height={8} rx={4} fill={palette.tie} />
        <rect x={40} y={64} width={64} height={36} rx={18} fill={palette.visor} />
        <rect x={54} y={73} width={11} height={18} rx={5.5} fill={palette.eyes} />
        <rect x={79} y={73} width={11} height={18} rx={5.5} fill={palette.eyes} />
        <circle cx={61.2} cy={77.5} r={2.2} fill={palette.eyeShine} />
        <circle cx={86.2} cy={77.5} r={2.2} fill={palette.eyeShine} />
      </svg>

      <div className="text-center">
        <p className="font-display text-[18px] font-bold tracking-[-0.02em] text-ink">
          Entrando…
        </p>
        <p className="mt-1 text-[13px] font-medium text-ink-muted">
          Enchendo o saquinho com o seu mês
        </p>
      </div>
    </div>
  );
}
