// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PublicPluggyConnection } from "../../shared/index.ts";
import { OpenFinanceManager } from "./OpenFinanceManager.tsx";

afterEach(cleanup);

function makeConnection(
  overrides: Partial<PublicPluggyConnection> = {},
): PublicPluggyConnection {
  return {
    id: "conn-1",
    userId: "user-1",
    pluggyItemId: "item-1",
    label: "Nubank",
    institutionName: "Nubank",
    clientIdPreview: "abcd…wxyz",
    hasClientSecret: true,
    status: "active",
    lastSyncedAt: "2026-12-15T14:00:00.000Z",
    lastError: null,
    bankUpdatedAt: null,
    accounts: [],
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-15T14:00:00.000Z",
    ...overrides,
  };
}

function renderManager(connection: PublicPluggyConnection) {
  render(
    <OpenFinanceManager
      open
      connections={[connection]}
      rules={[]}
      categories={[]}
      onClose={vi.fn()}
      onCreateConnection={vi.fn()}
      onDeleteConnection={vi.fn()}
      onToggleAccountSync={vi.fn()}
      onSync={vi.fn()}
      onDeleteRule={vi.fn()}
    />,
  );
}

describe("OpenFinanceManager · última atualização do banco", () => {
  it("mostra quando o Meu Pluggy trouxe dados do banco pela última vez", () => {
    renderManager(
      makeConnection({ bankUpdatedAt: "2026-12-14T12:30:00.000Z" }),
    );

    expect(screen.getByText(/Banco atualizado em 14\/12/)).toBeInTheDocument();
  });

  it("não mostra a linha quando a data ainda é desconhecida", () => {
    renderManager(makeConnection({ bankUpdatedAt: null }));

    expect(screen.queryByText(/Banco atualizado em/)).not.toBeInTheDocument();
  });
});
