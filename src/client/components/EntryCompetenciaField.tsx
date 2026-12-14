import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  formatCompetenciaShort,
  formatDayMonth,
  shiftCompetencia,
  type Competencia,
} from "../../shared/index.ts";

export interface EntryCompetenciaFieldProps {
  value: Competencia;
  originalCompetencia: Competencia;
  occurredOn: string;
  referenceDate?: Date;
  onChange: (next: Competencia) => void;
}

/**
 * Seletor tátil de Competência (< Mês >) para transferir um lançamento não recorrente
 * para outro mês mantendo intacta a data original (occurredOn).
 */
export function EntryCompetenciaField({
  value,
  originalCompetencia,
  occurredOn,
  referenceDate,
  onChange,
}: EntryCompetenciaFieldProps) {
  const changed = value !== originalCompetencia;

  return (
    <div data-testid="entry-competencia-field">
      <span className="mb-1.5 block text-[12px] font-semibold text-ink-muted">
        Competência (mês)
      </span>
      <div className="dindin-card-frost flex h-[46px] items-center justify-between rounded-[14px] px-2">
        <button
          type="button"
          onClick={() => onChange(shiftCompetencia(value, -1))}
          aria-label="Mês anterior"
          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-ink-muted transition-colors hover:text-ink active:scale-95"
        >
          <ChevronLeft className="h-4 w-4" strokeWidth={2.2} />
        </button>

        <span
          data-testid="entry-competencia-label"
          className="px-2 text-center text-[13px] font-semibold text-ink"
        >
          {formatCompetenciaShort(value, referenceDate)}
        </span>

        <button
          type="button"
          onClick={() => onChange(shiftCompetencia(value, 1))}
          aria-label="Próximo mês"
          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-ink-muted transition-colors hover:text-ink active:scale-95"
        >
          <ChevronRight className="h-4 w-4" strokeWidth={2.2} />
        </button>
      </div>
      {changed && (
        <p className="mt-1.5 text-[11px] font-medium text-accent-limao-text">
          A data original ({formatDayMonth(occurredOn)}) será mantida.
        </p>
      )}
    </div>
  );
}
