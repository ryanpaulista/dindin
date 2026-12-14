// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "./components/AppShell.tsx";
import { lazyWithPreload } from "./lazyScreens.tsx";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function Greeting({ name }: { name: string }) {
  return <p>Olá, {name}</p>;
}

function deferredLoader() {
  let resolve!: (component: typeof Greeting) => void;
  let reject!: (error: Error) => void;
  const load = () =>
    new Promise<typeof Greeting>((res, rej) => {
      resolve = res;
      reject = rej;
    });
  return {
    load,
    resolve: (component: typeof Greeting) => resolve(component),
    reject: (error: Error) => reject(error),
  };
}

describe("lazyWithPreload", () => {
  it("tela ainda baixando mostra o carregamento da moldura e depois a tela", async () => {
    const loader = deferredLoader();
    const LazyGreeting = lazyWithPreload(loader.load);

    render(
      <AppShell loadingFallback={<p>Abrindo…</p>}>
        <LazyGreeting name="Ryan" />
      </AppShell>,
    );
    expect(await screen.findByText("Abrindo…")).toBeInTheDocument();

    loader.resolve(Greeting);
    expect(await screen.findByText("Olá, Ryan")).toBeInTheDocument();
    expect(screen.queryByText("Abrindo…")).not.toBeInTheDocument();
  });

  it("folha por cima da tela não cobre a tela enquanto baixa", async () => {
    const loader = deferredLoader();
    const LazySheet = lazyWithPreload(loader.load, { kind: "overlay" });

    render(
      <AppShell loadingFallback={<p>Abrindo…</p>}>
        <p>Painel</p>
        <LazySheet name="Ana" />
      </AppShell>,
    );
    expect(screen.getByText("Painel")).toBeInTheDocument();
    expect(screen.queryByText("Abrindo…")).not.toBeInTheDocument();

    loader.resolve(Greeting);
    expect(await screen.findByText("Olá, Ana")).toBeInTheDocument();
  });

  it("se o download falhar, avisa e oferece tentar de novo em vez de tela branca", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const loader = deferredLoader();
    const onRetry = vi.fn();
    const LazyGreeting = lazyWithPreload(loader.load, { onRetry });

    render(
      <AppShell loadingFallback={<p>Abrindo…</p>}>
        <LazyGreeting name="Bia" />
      </AppShell>,
    );
    await screen.findByText("Abrindo…");

    loader.reject(new Error("Failed to fetch dynamically imported module"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Não deu para abrir esta tela/,
    );
    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("depois de pré-carregado, renderiza na hora sem esperar", async () => {
    let loads = 0;
    const LazyGreeting = lazyWithPreload(async () => {
      loads += 1;
      return Greeting;
    });

    await LazyGreeting.preload();
    await LazyGreeting.preload();
    render(<LazyGreeting name="Ana" />);

    expect(screen.getByText("Olá, Ana")).toBeInTheDocument();
    expect(loads).toBe(1);
  });

  it("se o pré-carregamento falhar, tenta de novo no próximo", async () => {
    let attempts = 0;
    const LazyGreeting = lazyWithPreload(async () => {
      attempts += 1;
      if (attempts === 1) {
        throw new Error("rede caiu");
      }
      return Greeting;
    });

    await expect(LazyGreeting.preload()).rejects.toThrow("rede caiu");
    await LazyGreeting.preload();
    render(<LazyGreeting name="Bia" />);

    expect(screen.getByText("Olá, Bia")).toBeInTheDocument();
  });
});
