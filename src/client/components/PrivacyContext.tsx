import { Eye, EyeOff } from "lucide-react";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { formatCurrencyBRL } from "../../shared/index.ts";

export const HIDE_VALUES_STORAGE_KEY = "dindin:hide-values";
export const MASKED_CURRENCY = "R$ ••••";
export const MASKED_PERCENT = "••%";

export function formatDisplayCurrency(
  cents: number,
  hideValues: boolean,
): string {
  return hideValues ? MASKED_CURRENCY : formatCurrencyBRL(cents);
}

export function formatDisplayPercent(
  percent: number,
  hideValues: boolean,
): string {
  return hideValues ? MASKED_PERCENT : `${percent}%`;
}

export interface PrivacyContextValue {
  hideValues: boolean;
  toggleHideValues: () => void;
  setHideValues: (next: boolean) => void;
}

const DEFAULT_PRIVACY_CONTEXT: PrivacyContextValue = {
  hideValues: false,
  toggleHideValues: () => {},
  setHideValues: () => {},
};

const PrivacyContext = createContext<PrivacyContextValue>(
  DEFAULT_PRIVACY_CONTEXT,
);

export interface PrivacyProviderProps {
  hideValues: boolean;
  onChange: (next: boolean) => void;
  children: ReactNode;
}

export function PrivacyProvider({
  hideValues,
  onChange,
  children,
}: PrivacyProviderProps) {
  const value = useMemo<PrivacyContextValue>(
    () => ({
      hideValues,
      toggleHideValues: () => onChange(!hideValues),
      setHideValues: onChange,
    }),
    [hideValues, onChange],
  );

  return (
    <PrivacyContext.Provider value={value}>{children}</PrivacyContext.Provider>
  );
}

export function usePrivacyMode(): PrivacyContextValue {
  return useContext(PrivacyContext);
}

export function PrivacyToggleButton() {
  const { hideValues, toggleHideValues } = usePrivacyMode();

  return (
    <button
      type="button"
      onClick={toggleHideValues}
      aria-pressed={hideValues}
      aria-label={hideValues ? "Mostrar valores" : "Ocultar valores"}
      className="dindin-card-frost inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink transition-opacity hover:opacity-85 active:scale-95"
    >
      {hideValues ? (
        <EyeOff className="h-4 w-4" strokeWidth={2.1} />
      ) : (
        <Eye className="h-4 w-4" strokeWidth={2.1} />
      )}
    </button>
  );
}
