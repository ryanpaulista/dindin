function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

const CREDIT_CARD_PAYMENT_PATTERNS = [
  "pagamento fatura",
  "pagamento de fatura",
  "pagamento da fatura",
  "pagto fatura",
  "pgto fatura",
  "pagto cartao",
  "pgto cartao",
  "pagamento cartao",
  "pagamento de cartao",
  "pagamento do cartao",
  "fatura cartao",
  "fatura do cartao",
  "fatura nubank",
  "fatura itau",
  "fatura inter",
  "fatura santander",
  "fatura bradesco",
  "fatura c6",
  "fatura xp",
] as const;

/**
 * Detecta pela descrição do extrato se o lançamento é um pagamento de fatura
 * de cartão de crédito (ex.: "Pagamento de fatura", "Pgto cartão Nubank").
 */
export function isCreditCardPaymentDescription(description: string): boolean {
  const normalized = normalizeText(description);
  if (CREDIT_CARD_PAYMENT_PATTERNS.some((p) => normalized.includes(p))) {
    return true;
  }
  return /\b(pag(?:amento|to)|pgto)\b.*\b(fatura|cartao)\b/.test(normalized);
}
