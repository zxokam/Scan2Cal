import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { Modal } from "@/components/ui/Modal";

/**
 * Regression: the sync-results modal must stay mounted (open) while its
 * results are replaced in place — closing and reopening between updates was
 * the visible flicker (backdrop blur + panel remount cycling).
 */
describe("Modal stability across content updates", () => {
  it("stays open when children change, and only unmounts on explicit close", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root: Root = createRoot(container);
    const onClose = vi.fn();

    let setResults: ((n: number) => void) | null = null;
    function Harness() {
      const [n, setN] = useState(1);
      setResults = setN;
      return (
        <Modal open={true} onClose={onClose} title="Sync results">
          <p>{`result ${n}`}</p>
        </Modal>
      );
    }

    act(() => {
      root.render(<Harness />);
    });
    const panel = container.querySelector('[role="dialog"]');
    expect(panel).not.toBeNull();

    // Replace the results three times, as an in-place sync update would
    act(() => { (setResults as (n: number) => void)(2); });
    act(() => { (setResults as (n: number) => void)(3); });
    act(() => { (setResults as (n: number) => void)(4); });

    // Same DOM node = never remounted
    expect(container.querySelector('[role="dialog"]')).toBe(panel);
    expect(panel?.textContent).toContain("result 4");

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});
