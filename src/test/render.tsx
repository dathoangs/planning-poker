import type { ReactNode } from "react";
import { render } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useParams } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { BackendProvider } from "@/lib/backend/BackendProvider";
import type { Backend } from "@/lib/backend/types";
import { createFakeBackend } from "@/test/fakeBackend";

export interface RenderWithBackendOptions {
  /** Preconfigured fake backend; a fresh one is used when omitted. */
  backend?: Backend;
  /** Initial history entry; defaults to "/". */
  route?: string;
  /** Route path that renders `ui`; defaults to "/". */
  path?: string;
}

function RoomRouteStub() {
  const { code } = useParams<{ code: string }>();
  return <div>Room route {code}</div>;
}

/** Renders a page with the backend provider, a memory router, and toasts. */
export function renderWithBackend(
  ui: ReactNode,
  options: RenderWithBackendOptions = {},
) {
  const backend = options.backend ?? createFakeBackend();

  return {
    backend,
    ...render(
      <BackendProvider backend={backend}>
        <MemoryRouter initialEntries={[options.route ?? "/"]}>
          <Routes>
            <Route path={options.path ?? "/"} element={ui} />
            <Route path="/room/:code" element={<RoomRouteStub />} />
            <Route path="/" element={<div>Home route</div>} />
          </Routes>
          <Toaster />
        </MemoryRouter>
      </BackendProvider>,
    ),
  };
}
