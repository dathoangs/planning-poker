import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AppRoutes } from "@/App";
import { createBackend } from "@/lib/backend/factory";

function renderApp(path = "/") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
}

describe("demo mode", () => {
  it("creates the local backend when Supabase is not configured", () => {
    expect(createBackend().mode).toBe("local");
  });

  it("shows the demo banner with the full explanation", () => {
    renderApp();

    const banner = screen.getByRole("status");
    expect(banner).toHaveTextContent("Demo mode");
    expect(banner).toHaveTextContent(
      "rooms are stored in this browser. Configure Supabase to sync across devices.",
    );
  });

  it("renders the app without Supabase environment variables", async () => {
    renderApp("/room/ABC234");
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(await screen.findByText("Room not found")).toBeInTheDocument();
  });
});
