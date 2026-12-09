import { Hono } from "hono";
import { cors } from "hono/cors";
import type { HealthResponse } from "../shared/index.ts";
import { HttpPluggyAdapter, type PluggyAdapter } from "./adapters/pluggy.ts";
import type {
  AuthAdapter,
  AuthenticatedUser,
  StorageAdapter,
} from "./adapters/types.ts";
import { createCardsRoutes } from "./routes/cards.ts";
import { createCategoriesRoutes } from "./routes/categories.ts";
import { createEntriesRoutes } from "./routes/entries.ts";
import { createHouseholdRoutes } from "./routes/household.ts";
import { createMonthsRoutes } from "./routes/months.ts";
import { createTodayRoutes } from "./routes/today.ts";
import { createPluggyRoutes } from "./routes/pluggy.ts";
import { createProfileRoutes } from "./routes/profile.ts";
import { createReservesRoutes } from "./routes/reserves.ts";
import { createSessionRoutes } from "./routes/session.ts";

export const DEFAULT_CORS_ORIGINS = [
  "https://localhost",
  "capacitor://localhost",
] as const;

export interface CreateAppOptions {
  authAdapter: AuthAdapter;
  storageAdapter?: StorageAdapter;
  adminStorageAdapter?: StorageAdapter;
  createStorageForToken?: (accessToken: string) => StorageAdapter;
  pluggyAdapter?: PluggyAdapter;
  pluggyEncryptionKey?: string;
  pluggyWebhookSecret?: string;
  corsOrigins?: readonly string[];
  allowedEmails?: readonly string[];
  now?: () => Date;
}

export interface AppBindings {
  Variables: {
    authAdapter: AuthAdapter;
    pluggyAdapter: PluggyAdapter;
    pluggyEncryptionKey: string | undefined;
    pluggyWebhookSecret: string | undefined;
    allowedEmails: ReadonlySet<string> | null;
    getStorage: (accessToken?: string) => StorageAdapter;
    getAdminStorage: () => StorageAdapter | null;
    now: () => Date;
    user: AuthenticatedUser;
    accessToken: string;
  };
}

function normalizeAllowedEmails(
  emails?: readonly string[],
): ReadonlySet<string> | null {
  if (!emails) {
    return null;
  }
  const normalized = emails
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  return normalized.length > 0 ? new Set(normalized) : null;
}

export function createApp(options: CreateAppOptions): Hono<AppBindings> {
  const allowedOrigins = new Set(options.corsOrigins ?? DEFAULT_CORS_ORIGINS);
  const allowedEmails = normalizeAllowedEmails(options.allowedEmails);
  const pluggyAdapter = options.pluggyAdapter ?? new HttpPluggyAdapter();
  const now = options.now ?? (() => new Date());

  const app = new Hono<AppBindings>();

  app.use(
    "/api/*",
    cors({
      origin: (origin) => (origin && allowedOrigins.has(origin) ? origin : ""),
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: ["Authorization", "Content-Type"],
      maxAge: 86400,
    }),
  );

  app.use("/api/*", async (c, next) => {
    c.set("authAdapter", options.authAdapter);
    c.set("pluggyAdapter", pluggyAdapter);
    c.set("pluggyEncryptionKey", options.pluggyEncryptionKey);
    c.set("pluggyWebhookSecret", options.pluggyWebhookSecret);
    c.set("allowedEmails", allowedEmails);
    c.set("now", now);
    c.set("getStorage", (accessToken?: string) => {
      if (options.createStorageForToken && accessToken) {
        return options.createStorageForToken(accessToken);
      }
      if (options.storageAdapter) {
        return options.storageAdapter;
      }
      throw new Error("StorageAdapter não configurado para esta requisição.");
    });
    c.set("getAdminStorage", () => {
      if (options.adminStorageAdapter) {
        return options.adminStorageAdapter;
      }
      if (!options.createStorageForToken && options.storageAdapter) {
        return options.storageAdapter;
      }
      return null;
    });
    await next();
  });

  app.get("/api/health", (c) => {
    const payload: HealthResponse = {
      status: "ok",
      service: "dindin-api",
      timestamp: now().toISOString(),
    };
    return c.json(payload, 200);
  });

  app.route("/api", createSessionRoutes());
  app.route("/api", createProfileRoutes());
  app.route("/api", createMonthsRoutes());
  app.route("/api", createTodayRoutes());
  app.route("/api", createCategoriesRoutes());
  app.route("/api", createCardsRoutes());
  app.route("/api", createEntriesRoutes());
  app.route("/api", createHouseholdRoutes());
  app.route("/api", createPluggyRoutes());
  app.route("/api", createReservesRoutes());

  app.all("/api/*", (c) =>
    c.json(
      {
        error: {
          code: "NOT_FOUND",
          message: "Rota não encontrada.",
        },
      },
      404,
    ),
  );

  return app;
}
