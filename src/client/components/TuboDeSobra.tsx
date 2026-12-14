import type {
  CategoryFlavorId,
  SummaryTubeSegment,
} from "../../shared/index.ts";
import { usePrivacyMode } from "./PrivacyContext.tsx";

export interface TuboSegment {
  id: string;
  label: string;
  flavor: CategoryFlavorId;
  amountCents: number;
}

export interface TuboDeSobraProps {
  segments: readonly (TuboSegment | SummaryTubeSegment)[];
  incomeCents?: number;
  size?: "preview" | "panel";
  className?: string;
  masked?: boolean;
}

interface ComputedSegment {
  id: string;
  label: string;
  flavor: CategoryFlavorId | "limao";
  weight: number;
  percent: number;
}

const FLAVOR_CSS_VAR: Record<CategoryFlavorId | "limao", string> = {
  goiaba: "var(--dindin-flavor-goiaba)",
  maracuja: "var(--dindin-flavor-maracuja)",
  ceu: "var(--dindin-flavor-ceu)",
  acai: "var(--dindin-flavor-acai)",
  cupuacu: "var(--dindin-flavor-cupuacu)",
  chocolate: "var(--dindin-flavor-chocolate)",
  coco_queimado: "var(--dindin-flavor-coco-queimado)",
  pistache: "var(--dindin-flavor-pistache)",
  limao: "var(--dindin-accent-limao)",
};

function isSummaryTubeSegment(
  segment: TuboSegment | SummaryTubeSegment,
): segment is SummaryTubeSegment {
  return "percent" in segment && typeof segment.percent === "number";
}

function resolveTubeSegments(
  segments: readonly (TuboSegment | SummaryTubeSegment)[],
  incomeCents: number,
): ComputedSegment[] {
  if (segments.every(isSummaryTubeSegment)) {
    return segments
      .filter((s) => s.amountCents > 0)
      .map((s) => ({
        id: s.id,
        label: s.label,
        flavor: s.flavor,
        weight: s.amountCents,
        percent: s.percent,
      }));
  }
  return computeTubeSegments(segments as readonly TuboSegment[], incomeCents);
}

function computeTubeSegments(
  segments: readonly TuboSegment[],
  incomeCents: number,
): ComputedSegment[] {
  const positiveSegments = segments.filter((s) => s.amountCents > 0);
  const totalExpenses = positiveSegments.reduce(
    (sum, s) => sum + s.amountCents,
    0,
  );
  const safeIncome = Math.max(0, incomeCents);
  const sobraCents = safeIncome - totalExpenses;

  if (safeIncome <= 0 && totalExpenses <= 0) {
    return [];
  }

  if (safeIncome > 0 && sobraCents >= 0) {
    const computed: ComputedSegment[] = positiveSegments.map((s) => ({
      id: s.id,
      label: s.label,
      flavor: s.flavor,
      weight: s.amountCents,
      percent: Math.round((s.amountCents / safeIncome) * 100),
    }));

    if (sobraCents > 0) {
      computed.push({
        id: "sobra-limao",
        label: "Sobra livre",
        flavor: "limao",
        weight: sobraCents,
        percent: Math.round((sobraCents / safeIncome) * 100),
      });
    }

    return computed;
  }

  // Sobra negativa ou sem ganhos informados com gastos: categorias ocupam 100% sem Limão.
  return positiveSegments.map((s) => ({
    id: s.id,
    label: s.label,
    flavor: s.flavor,
    weight: s.amountCents,
    percent: totalExpenses > 0 ? Math.round((s.amountCents / totalExpenses) * 100) : 0,
  }));
}

/**
 * Barra horizontal segmentada pelos Sabores das Categorias e finalizada em Limão
 * para representar a Sobra livre do mês (DESIGN.md / GLOSSARY.md).
 */
export function TuboDeSobra({
  segments,
  incomeCents = 0,
  size = "panel",
  className = "",
  masked,
}: TuboDeSobraProps) {
  const { hideValues } = usePrivacyMode();
  const isMasked = masked ?? hideValues;
  const computed = resolveTubeSegments(segments, incomeCents);
  const heightClass = size === "preview" ? "h-[18px]" : "h-6";

  const ariaSummary = isMasked
    ? "Tubo de Sobra (valores ocultos)"
    : computed.length > 0
      ? `Tubo de Sobra: ${computed.map((s) => `${s.label} ${s.percent}%`).join(", ")}`
      : "Tubo de Sobra vazio";

  return (
    <div
      data-testid="tubo-de-sobra"
      data-size={size}
      role="img"
      aria-label={ariaSummary}
      className={`flex w-full items-center gap-[3px] rounded-full bg-tube-track p-1 ${heightClass} ${className}`.trim()}
    >
      {computed.map((segment) => {
        const backgroundColor = FLAVOR_CSS_VAR[segment.flavor];

        return (
          <span
            key={segment.id}
            data-segment-flavor={segment.flavor}
            data-percent={segment.percent}
            className="h-full min-w-[6px] rounded-full transition-all duration-300"
            style={{
              flexGrow: segment.weight,
              flexBasis: 0,
              backgroundColor,
            }}
          />
        );
      })}
    </div>
  );
}
