import { describe, expect, it } from "vitest";
import { createBackend } from "@/lib/backend/factory";
import { LocalBackend } from "@/lib/backend/localBackend";

describe("createBackend", () => {
  it("returns the local demo backend when Supabase is not configured", () => {
    const backend = createBackend();
    expect(backend).toBeInstanceOf(LocalBackend);
    expect(backend.mode).toBe("local");
  });
});
