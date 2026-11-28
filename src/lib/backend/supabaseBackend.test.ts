import { describe, expect, it } from "vitest";
import { SupabaseBackend } from "@/lib/backend/supabaseBackend";
import { BackendError } from "@/lib/backend/types";
import { mapSupabaseError } from "@/lib/supabase";

function captureError(callback: () => void): unknown {
  try {
    callback();
  } catch (error) {
    return error;
  }
  throw new Error("Expected the callback to throw");
}

describe("mapSupabaseError", () => {
  it("maps a backend error code embedded in the message", () => {
    expect(mapSupabaseError(new Error("ROOM_NOT_FOUND")).code).toBe(
      "ROOM_NOT_FOUND",
    );
  });

  it("maps disabled anonymous sign-ins to AUTH_DISABLED", () => {
    expect(
      mapSupabaseError(new Error("Anonymous sign-ins are disabled")).code,
    ).toBe("AUTH_DISABLED");
  });

  it("maps a failed fetch to NETWORK", () => {
    expect(mapSupabaseError(new Error("Failed to fetch")).code).toBe("NETWORK");
  });

  it("maps authentication failures to AUTH_REQUIRED", () => {
    expect(mapSupabaseError(new Error("JWT expired")).code).toBe(
      "AUTH_REQUIRED",
    );
  });

  it("falls back to UNKNOWN for unmapped messages", () => {
    expect(mapSupabaseError(new Error("boom")).code).toBe("UNKNOWN");
  });

  it("passes BackendError through unchanged", () => {
    const original = new BackendError("RATE_LIMITED");
    expect(mapSupabaseError(original)).toBe(original);
  });
});

describe("SupabaseBackend", () => {
  it("throws AUTH_REQUIRED when Supabase is not configured", () => {
    const error = captureError(() => new SupabaseBackend(null));
    expect(error).toBeInstanceOf(BackendError);
    expect((error as BackendError).code).toBe("AUTH_REQUIRED");
  });
});
