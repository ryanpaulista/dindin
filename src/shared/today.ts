import { z } from "zod";
import {
  competenciaSchema,
  entrySchema,
  type Category,
  type Competencia,
  type Entry,
} from "./domain.ts";

export const TODAY_REVIEW_PREVIEW_LIMIT = 5;

export const todaySobraSchema = z.object({
  competencia: competenciaSchema,
  /** `casal` quando há parceiro no household; `meu` caso contrário. */
  scope: z.enum(["casal", "meu"]),
  sobraCents: z.number().int(),
  /** Dias restantes na Competência, contando hoje. */
  daysLeft: z.number().int().positive(),
  /** Sobra ÷ dias restantes; null quando a sobra é zero ou negativa. */
  dailyAllowanceCents: z.number().int().nonnegative().nullable(),
});

export type TodaySobra = z.infer<typeof todaySobraSchema>;

export const todayResponseSchema = z.object({
  sobra: todaySobraSchema,
  /** Os Lançamentos a revisar mais recentes (até TODAY_REVIEW_PREVIEW_LIMIT). */
  toReview: z.array(entrySchema),
  toReviewTotal: z.number().int().nonnegative(),
});

export type TodayResponse = z.infer<typeof todayResponseSchema>;

/** Origem dos lançamentos importados pela Conexão Open Finance (Meu Pluggy). */
export const OPEN_FINANCE_SOURCE = "pluggy";

/** Categorias "Outros", destino de gastos sincronizados que nenhuma regra reconheceu. */
export function findFallbackCategoryIds(
  categories: readonly Pick<Category, "id" | "name">[],
): Set<string> {
  return new Set(
    categories
      .filter((cat) => cat.name.trim().toLowerCase() === "outros")
      .map((cat) => cat.id),
  );
}

/**
 * Um Lançamento a revisar (GLOSSARY.md): vindo do Open Finance, ainda não
 * revisado, não ignorado nem editado à mão, e que o app não soube identificar —
 * gasto em Outros ou ganho sem apelido.
 */
export function isEntryToReview(
  entry: Entry,
  fallbackCategoryIds: ReadonlySet<string>,
): boolean {
  if (entry.externalSource !== OPEN_FINANCE_SOURCE) return false;
  if (entry.reviewedAt) return false;
  if (entry.isIgnored) return false;
  if (entry.manualOverride) return false;
  if (entry.kind === "expense") {
    return entry.categoryId !== null && fallbackCategoryIds.has(entry.categoryId);
  }
  const original = entry.originalDescription ?? entry.description;
  return entry.description.trim() === original.trim();
}

/** Tamanho máximo do padrão de uma regra de descrição (espelha o zod de rulePattern). */
export const RULE_PATTERN_MAX_LENGTH = 80;

/** "2026-12-09" → "09/12". */
export function formatDayMonth(isoDate: string): string {
  const [, month, day] = isoDate.slice(0, 10).split("-");
  if (!day || !month) {
    return isoDate;
  }
  return `${day}/${month}`;
}

/** Último dia (1–31) da Competência. */
export function lastDayOfCompetencia(competencia: Competencia): number {
  const [year, month] = competencia.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Dias restantes na Competência atual, contando o dia de hoje (UTC). */
export function daysLeftInCompetencia(
  competencia: Competencia,
  now: Date,
): number {
  return Math.max(1, lastDayOfCompetencia(competencia) - now.getUTCDate() + 1);
}

export function computeDailyAllowanceCents(
  sobraCents: number,
  daysLeft: number,
): number | null {
  if (sobraCents <= 0) return null;
  return Math.floor(sobraCents / daysLeft);
}
