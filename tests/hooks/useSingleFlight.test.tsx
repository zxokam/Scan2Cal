import { describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { useSingleFlight } from "@/hooks/useSingleFlight";

function renderHook() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  let current: ReturnType<typeof useSingleFlight<[], number>>;
  function Probe() {
    current = useSingleFlight(async () => {
      await new Promise((r2) => setTimeout(r2, 20));
      return 42;
    });
    return null;
  }
  act(() => {
    root.render(createElement(Probe));
  });
  return {
    get current() {
      return current;
    },
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

describe("useSingleFlight", () => {
  it("a second call while one is in flight is dropped, not queued", async () => {
    const hook = renderHook();
    const first = hook.current.guarded();
    expect(hook.current.isRunning()).toBe(true);
    const second = hook.current.guarded();
    expect(second).resolves.toBeUndefined();
    await expect(first).resolves.toBe(42);
    expect(hook.current.isRunning()).toBe(false);
    hook.unmount();
  });

  it("after settling, a new call runs again", async () => {
    const hook = renderHook();
    await hook.current.guarded();
    const again = hook.current.guarded();
    expect(again).resolves.toBe(42);
    await again;
    hook.unmount();
  });
});
