import { fireEvent, screen } from "@testing-library/react";

/** Após o login o app abre em Hoje (#27); navega ao Painel pelo atalho do card de sobra. */
export async function goToPanel(): Promise<void> {
  fireEvent.click(await screen.findByRole("button", { name: /Ver no Painel/i }));
}
