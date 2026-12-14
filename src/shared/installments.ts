export interface InstallmentInfo {
  installmentNumber: number;
  totalInstallments: number;
}

export interface ExtractInstallmentParams {
  metadata?: {
    installmentNumber?: number | null;
    totalInstallments?: number | null;
  } | null;
  description?: string | null;
}

const MAX_FALLBACK_TOTAL_INSTALLMENTS = 60;
const DATE_PREFIX_REGEX = /\b(?:em|dia|data|dt\.?)\s*$/i;

const EXPLICIT_PARC_REGEX =
  /\bparc(?:ela)?\.?\s*[(\[]?\s*(\d{1,2})\s*(?:\/|\bde\b)\s*(\d{1,2})\s*[)\]]?(?![\d/])/gi;
const WORD_DE_REGEX =
  /(?<![\p{L}\d/])(\d{1,2})\s+de\s+(\d{1,2})(?![\p{L}\d/])/giu;
const SLASH_REGEX =
  /(?<![\p{L}\d/])(\d{1,2})\s*\/\s*(\d{1,2})(?![\p{L}\d/])/gu;

const STRIP_EXPLICIT_PARC_REGEX =
  /(?:[-–—·•*]\s*)?\bparc(?:ela)?\.?\s*[(\[]?\s*(\d{1,2})\s*(?:\/|\bde\b)\s*(\d{1,2})\s*[)\]]?(?![\d/])/gi;
const STRIP_ENCLOSED_REGEX =
  /(?:[-–—·•*]\s*)?[(\[]\s*(\d{1,2})\s*(?:\/|\bde\b)\s*(\d{1,2})\s*[)\]]/gi;
const STRIP_WORD_DE_REGEX =
  /(?:[-–—·•*]\s*)?(?<![\p{L}\d/])(\d{1,2})\s+de\s+(\d{1,2})(?![\p{L}\d/])/giu;
const STRIP_SLASH_REGEX =
  /(?:[-–—·•*]\s*)?(?<![\p{L}\d/])(\d{1,2})\s*\/\s*(\d{1,2})(?![\p{L}\d/])/gu;

function isValidInstallmentPair(
  num: unknown,
  total: unknown,
  maxTotal?: number,
): num is number {
  if (typeof num !== "number" || typeof total !== "number") {
    return false;
  }
  if (!Number.isInteger(num) || !Number.isInteger(total)) {
    return false;
  }
  if (num < 1 || total < 2 || num > total) {
    return false;
  }
  if (maxTotal !== undefined && total > maxTotal) {
    return false;
  }
  return true;
}

function findLastValidMatch(
  text: string,
  regex: RegExp,
  options?: { checkDatePrefix?: boolean },
): InstallmentInfo | null {
  let found: InstallmentInfo | null = null;
  for (const match of text.matchAll(regex)) {
    const num = Number(match[1]);
    const total = Number(match[2]);
    if (!isValidInstallmentPair(num, total, MAX_FALLBACK_TOTAL_INSTALLMENTS)) {
      continue;
    }
    if (options?.checkDatePrefix && typeof match.index === "number") {
      const prefix = text.slice(0, match.index);
      if (DATE_PREFIX_REGEX.test(prefix)) {
        continue;
      }
    }
    found = { installmentNumber: num, totalInstallments: total };
  }
  return found;
}

/**
 * Extrai informações de parcela (`installmentNumber` e `totalInstallments`)
 * priorizando metadados estruturados do Meu Pluggy e usando fallback seguro
 * na descrição do extrato para bancos que não preenchem `creditCardMetadata`.
 */
export function extractInstallmentInfo(
  params: ExtractInstallmentParams,
): InstallmentInfo | null {
  const { metadata, description } = params;

  if (metadata) {
    const num = metadata.installmentNumber;
    const total = metadata.totalInstallments;
    if (isValidInstallmentPair(num, total)) {
      return {
        installmentNumber: num,
        totalInstallments: total as number,
      };
    }
  }

  const trimmed = (description ?? "").trim();
  if (!trimmed) {
    return null;
  }

  const explicitMatch = findLastValidMatch(trimmed, EXPLICIT_PARC_REGEX);
  if (explicitMatch) {
    return explicitMatch;
  }

  const deMatch = findLastValidMatch(trimmed, WORD_DE_REGEX, {
    checkDatePrefix: true,
  });
  if (deMatch) {
    return deMatch;
  }

  return findLastValidMatch(trimmed, SLASH_REGEX, {
    checkDatePrefix: true,
  });
}

function stripInstallmentMarkers(description: string): string {
  const replaceValid = (
    input: string,
    regex: RegExp,
    checkDatePrefix = false,
  ): string =>
    input.replace(regex, (fullMatch, numStr: string, totalStr: string, offset: number, source: string) => {
      const num = Number(numStr);
      const total = Number(totalStr);
      if (!isValidInstallmentPair(num, total, MAX_FALLBACK_TOTAL_INSTALLMENTS)) {
        return fullMatch;
      }
      if (checkDatePrefix && DATE_PREFIX_REGEX.test(source.slice(0, offset))) {
        return fullMatch;
      }
      return " ";
    });

  let result = description;
  result = replaceValid(result, STRIP_EXPLICIT_PARC_REGEX);
  result = replaceValid(result, STRIP_ENCLOSED_REGEX);
  result = replaceValid(result, STRIP_WORD_DE_REGEX, true);
  result = replaceValid(result, STRIP_SLASH_REGEX, true);

  return result
    .replace(/^[\s\-–—·•*:/]+|[\s\-–—·•*:/]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Remove sufixos de parcela preservando capitalização legível para exibição
 * em parcelas projetadas de meses futuros.
 */
export function stripInstallmentSuffixForDisplay(description: string): string {
  const cleaned = stripInstallmentMarkers(description);
  return cleaned || description.trim();
}

/**
 * Remove sufixos de parcela (`02/06`, `PARC 3/10`, `PARCELA 1 DE 5`, etc.)
 * e normaliza o texto para casar a mesma compra entre meses diferentes na deduplicação.
 */
export function normalizeInstallmentBaseDescription(
  description: string,
): string {
  const normalizeRaw = (value: string): string =>
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  const cleaned = normalizeRaw(stripInstallmentMarkers(description));
  return cleaned || normalizeRaw(description);
}
