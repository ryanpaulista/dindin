import { useId } from "react";
import {
  MASCOT_FLAVORS,
  type MascotFlavorId,
  type ThemeMode,
} from "../../shared/index.ts";
import {
  DINDIN_BOT_BODY_PATH,
  DindinBotFace,
  DindinBotKnot,
} from "./DindinBot.tsx";

export interface BootLoadingScreenProps {
  flavor: MascotFlavorId;
  theme: ThemeMode;
  /** Texto de status só para leitor de tela; "Entrando…" na restauração da sessão. */
  label?: string;
}

/**
 * Tela de carregamento: o corpo do Dindin Bot enche de baixo para cima com a
 * cor do sabor. Usada ao restaurar a sessão salva e enquanto uma tela ainda
 * está sendo baixada.
 */
export function BootLoadingScreen({
  flavor,
  theme,
  label = "Entrando…",
}: BootLoadingScreenProps) {
  const palette = MASCOT_FLAVORS[flavor][theme];
  const clipId = `boot-bag-${useId().replace(/:/g, "")}`;
  const outline =
    palette.bodyStroke !== "transparent" ? palette.bodyStroke : palette.body;

  return (
    <div
      data-testid="boot-loading"
      role="status"
      aria-live="polite"
      className="flex flex-1 flex-col items-center justify-center px-8"
    >
      <svg
        width={112}
        height={137}
        viewBox="0 0 144 176"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        data-flavor={flavor}
        data-theme={theme}
      >
        <defs>
          <clipPath id={clipId}>
            <path d={DINDIN_BOT_BODY_PATH} />
          </clipPath>
        </defs>

        <DindinBotKnot palette={palette} />

        {/* Corpo vazio: contorno e um véu do sabor */}
        <path
          d={DINDIN_BOT_BODY_PATH}
          fill={palette.body}
          fillOpacity={0.16}
          stroke={outline}
          strokeWidth={2}
          strokeLinejoin="round"
        />

        {/* Recheio subindo, recortado pela silhueta do corpo */}
        <g clipPath={`url(#${clipId})`}>
          <g className="dindin-boot-fill">
            <path
              d="M-144 40 Q-126 32 -108 40 T-72 40 T-36 40 T0 40 T36 40 T72 40 T108 40 T144 40 T180 40 T216 40 T252 40 T288 40 V200 H-144 Z"
              fill={palette.body}
              className="dindin-boot-wave"
            />
          </g>
        </g>

        <DindinBotFace palette={palette} />
      </svg>

      {/* Só o mascote enchendo na tela; o texto fica para o leitor de tela */}
      <p className="sr-only">{label}</p>
    </div>
  );
}
