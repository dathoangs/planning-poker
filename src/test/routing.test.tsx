import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AppRoutes } from "@/App";

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
}

describe("routing", () => {
  it("renders the home page at /", () => {
    renderAt("/");

    expect(
      screen.getByRole("heading", { name: "Estimate together. Decide faster." }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Custom decks · Hidden votes · Realtime"),
    ).toBeInTheDocument();
  });

  it("renders the room page and resolves a missing room", async () => {
    renderAt("/room/ABC234");

    expect(await screen.findByText("Room not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to home" })).toHaveAttribute(
      "href",
      "/",
    );
  });

  it("renders the not found page for unknown routes", () => {
    renderAt("/does-not-exist");

    expect(
      screen.getByRole("heading", { name: "Page not found" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to home" })).toHaveAttribute(
      "href",
      "/",
    );
  });

  it("moves focus to the main content from the skip link", async () => {
    const user = userEvent.setup();
    renderAt("/");

    await user.tab();
    const skipLink = screen.getByRole("link", { name: "Skip to content" });
    expect(skipLink).toHaveFocus();

    await user.keyboard("{Enter}");
    expect(screen.getByRole("main")).toHaveFocus();
  });
});
