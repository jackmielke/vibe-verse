import { describe, expect, it } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { Suspense } from "react";
import { safeLazy } from "@/lib/safeLazy";

describe("safeLazy", () => {
  it("draws nothing instead of throwing when a chunk was deployed away", async () => {
    const Gone = safeLazy(() => Promise.reject(new TypeError("Failed to fetch dynamically imported module: /assets/x.js")));
    const { container } = render(<Suspense fallback={<i>wait</i>}><Gone /></Suspense>);
    await waitFor(() => expect(container.innerHTML).toBe(""));
  });
});
