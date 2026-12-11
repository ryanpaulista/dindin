import {
  MASCOT_FLAVORS,
  type MascotFlavorId,
  type MascotThemePalette,
  type ThemeMode,
} from "../../shared/index.ts";

const DINDIN_BOT_KNOT_PATH =
  "M54 35 C46 25, 42 15, 49 10 C55 6, 61 12, 64 20 C66 10, 70 6, 72 6 C74 6, 78 10, 80 20 C83 12, 89 6, 95 10 C102 15, 98 25, 90 35 Z";
/** Silhueta do corpo no viewBox 0 0 144 176, reaproveitada pela tela de carregamento. */
export const DINDIN_BOT_BODY_PATH =
  "M56 38 C46 43, 33 50, 31 66 L27 154 C26.6 162.5, 29.5 166.5, 36 163.5 C56 155, 88 155, 108 163.5 C114.5 166.5, 117.4 162.5, 117 154 L113 66 C111 50, 98 43, 88 38 Z";

export type DindinBotSize = "hero" | "auth" | "compact" | "mini";

const BOT_DIMENSIONS: Record<DindinBotSize, { width: number; height: number }> = {
  hero: { width: 144, height: 176 },
  auth: { width: 96, height: 118 },
  compact: { width: 68, height: 84 },
  mini: { width: 28, height: 34 },
};

export interface DindinBotProps {
  flavor?: MascotFlavorId;
  theme?: ThemeMode;
  size?: DindinBotSize;
  className?: string;
}

/**
 * Mascote geométrico silencioso oficial do dindin (DESIGN.md).
 * Silhueta alongada de saquinho com boca franzida em 3 dobras, lacre e base
 * suavemente curvada entre duas pontinhas.
 */
export function DindinBot({
  flavor = "limao",
  theme = "light",
  size = "hero",
  className,
}: DindinBotProps) {
  const spec = MASCOT_FLAVORS[flavor];
  const palette = spec[theme];
  const { width, height } = BOT_DIMENSIONS[size];
  const hasStroke = palette.bodyStroke !== "transparent";

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 144 176"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={`Dindin Bot sabor ${spec.label}`}
      data-flavor={flavor}
      data-theme={theme}
      data-size={size}
      className={className}
    >
      <DindinBotKnot palette={palette} />

      {/* Corpo alongado de saquinho com ombros pinçados e base curvada entre duas pontinhas */}
      <path
        d={DINDIN_BOT_BODY_PATH}
        fill={palette.body}
        stroke={hasStroke ? palette.bodyStroke : undefined}
        strokeWidth={hasStroke ? 2 : undefined}
        strokeLinejoin="round"
      />

      <DindinBotFace palette={palette} />
    </svg>
  );
}

interface DindinBotPartProps {
  palette: MascotThemePalette;
}

/** Boca franzida em 3 dobras do topo do saquinho. */
export function DindinBotKnot({ palette }: DindinBotPartProps) {
  return (
    <>
      {/* Boca superior franzida em 3 dobras translúcidas */}
      <path
        d={DINDIN_BOT_KNOT_PATH}
        fill={palette.knotFill}
        fillOpacity={0.92}
      />
      <path
        d="M57 32 C54 24, 52 17, 54 13 M72 32 C72 22, 72 14, 72 9 M87 32 C90 24, 92 17, 90 13"
        stroke={palette.knotPleat}
        strokeWidth={2.4}
        strokeLinecap="round"
      />
    </>
  );
}

/** Lacre, visor e olhos em cápsula: o rosto do saquinho. */
export function DindinBotFace({ palette }: DindinBotPartProps) {
  return (
    <>
      {/* Lacre / amarração do topo */}
      <rect
        x={52}
        y={33}
        width={40}
        height={8}
        rx={4}
        fill={palette.tie}
      />

      {/* Visor geométrico */}
      <rect
        x={40}
        y={64}
        width={64}
        height={36}
        rx={18}
        fill={palette.visor}
      />

      {/* Olhos em cápsula */}
      <rect
        x={54}
        y={73}
        width={11}
        height={18}
        rx={5.5}
        fill={palette.eyes}
      />
      <rect
        x={79}
        y={73}
        width={11}
        height={18}
        rx={5.5}
        fill={palette.eyes}
      />

      {/* Brilho sutil dos olhos */}
      <circle cx={61.2} cy={77.5} r={2.2} fill={palette.eyeShine} />
      <circle cx={86.2} cy={77.5} r={2.2} fill={palette.eyeShine} />
    </>
  );
}
