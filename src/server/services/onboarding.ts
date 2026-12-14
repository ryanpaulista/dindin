import {
  DEFAULT_CATEGORIES,
  type Category,
  type MeResponse,
  type Profile,
} from "../../shared/index.ts";
import type { AuthenticatedUser, StorageAdapter } from "../adapters/types.ts";

export interface OnboardingOptions {
  displayName?: string;
  now?: Date;
}

function resolveInitialDisplayName(
  requestedDisplayName: string | undefined,
  userDisplayName: string | undefined,
): string {
  const candidate = requestedDisplayName?.trim() || userDisplayName?.trim() || "";
  return candidate.slice(0, 80);
}

/**
 * Garante de forma idempotente que o usuário autenticado possua perfil e as
 * 5 Categorias padrão (Moradia, Mercado, Transporte, Lazer, Assinaturas).
 */
export async function ensureUserOnboarding(
  storage: StorageAdapter,
  user: AuthenticatedUser,
  options: OnboardingOptions = {},
): Promise<MeResponse> {
  const now = options.now ?? new Date();
  const timestamp = now.toISOString();

  let profile: Profile | null = await storage.getProfile(user.id);

  if (!profile) {
    profile = await storage.upsertProfile({
      userId: user.id,
      displayName: resolveInitialDisplayName(
        options.displayName,
        user.displayName,
      ),
      theme: "light",
      mascotFlavor: "limao",
      createdAt: timestamp,
      updatedAt: timestamp,
    });
  } else if (!profile.displayName) {
    const filledName = resolveInitialDisplayName(
      options.displayName,
      user.displayName,
    );
    if (filledName) {
      profile = await storage.upsertProfile({
        ...profile,
        displayName: filledName,
        updatedAt: timestamp,
      });
    }
  }

  let categories: Category[] = await storage.listCategories(user.id);
  if (categories.length === 0) {
    categories = await storage.createCategories(
      user.id,
      DEFAULT_CATEGORIES.map((seed) => ({
        name: seed.name,
        icon: seed.icon,
        flavor: seed.flavor,
        isDefault: true,
        sortOrder: seed.sortOrder,
      })),
      now,
    );
  }

  return {
    user: {
      id: user.id,
      email: user.email,
      ...(user.displayName !== undefined ? { displayName: user.displayName } : {}),
    },
    profile,
    categories: categories.map((cat) => ({
      ...cat,
      monthlyLimitCents: cat.monthlyLimitCents ?? null,
    })),
  };
}
