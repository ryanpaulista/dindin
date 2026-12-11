// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { lazyWithPreload } from "./lazyScreens.tsx";

afterEach(() => {
  cleanup();
});

function Greeting({ name }: { name: string }) {
  return <p>Olá, {name}</p>;
}

describe("lazyWithPreload", () => {
  it("sem pré-carregamento, mostra a tela assim que o chunk chega", async () => {
    let resolveLoad!: (component: typeof Greeting) => void;
    const LazyGreeting = lazyWithPreload(
      () =>
        new Promise<typeof Greeting>((resolve) => {
          resolveLoad = resolve;
        }),
    );

    render(<LazyGreeting name="Ryan" />);
    expect(screen.queryByText("Olá, Ryan")).not.toBeInTheDocument();

    resolveLoad(Greeting);
    expect(await screen.findByText("Olá, Ryan")).toBeInTheDocument();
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

  it("se o download falhar, tenta de novo no próximo pré-carregamento", async () => {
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
