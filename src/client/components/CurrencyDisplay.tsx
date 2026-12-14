import { splitCurrencyParts } from "../../shared/index.ts";
import { usePrivacyMode } from "./PrivacyContext.tsx";

export interface CurrencyDisplayProps {
  cents: number;
  testId?: string;
  className?: string;
  integerClassName?: string;
  mutedClassName?: string;
  /** Permite forçar visibilidade (ex.: display de digitação no QuickAdd). */
  masked?: boolean;
}

/**
 * Exibe valor monetário seguindo a regra Centavos Recede (DESIGN.md):
 * parte inteira lidera em peso 800 e prefixo R$ + centavos recuam em escala e tom.
 */
export function CurrencyDisplay({
  cents,
  testId,
  className = "",
  integerClassName = "text-ink",
  mutedClassName = "text-ink-soft",
  masked,
}: CurrencyDisplayProps) {
  const { hideValues } = usePrivacyMode();
  const isMasked = masked ?? hideValues;

  if (isMasked) {
    return (
      <span
        data-testid={testId}
        className={`inline-flex items-baseline font-display font-extrabold tracking-[-0.035em] tabular-nums ${className}`.trim()}
      >
        <span className={`mr-1.5 text-[0.52em] font-bold ${mutedClassName}`}>
          R${" "}
        </span>
        <span className={integerClassName}>••••</span>
      </span>
    );
  }

  const { sign, symbol, integerPart, decimalPart } = splitCurrencyParts(cents);

  return (
    <span
      data-testid={testId}
      className={`inline-flex items-baseline font-display font-extrabold tracking-[-0.035em] tabular-nums ${className}`.trim()}
    >
      <span className={`mr-1.5 text-[0.52em] font-bold ${mutedClassName}`}>
        {sign}
        {symbol}{" "}
      </span>
      <span className={integerClassName}>{integerPart}</span>
      <span className={`text-[0.63em] font-bold ${mutedClassName}`}>
        {decimalPart}
      </span>
    </span>
  );
}
