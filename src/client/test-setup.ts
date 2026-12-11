import { beforeAll } from "vitest";
import { preloadLazyScreens } from "./lazyScreens.tsx";

// Em produção o App baixa as telas sob demanda em segundo plano; nos testes
// elas já ficam prontas para as asserções síncronas após navegar.
beforeAll(async () => {
  await preloadLazyScreens();
});
