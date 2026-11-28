import { HashRouter, Route, Routes } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { Toaster } from "@/components/ui/sonner";
import { BackendProvider } from "@/lib/backend/BackendProvider";
import { createBackend } from "@/lib/backend/factory";
import { HomePage } from "@/pages/HomePage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { RoomPage } from "@/pages/RoomPage";

// One backend per app session; never recreated during render.
const backend = createBackend();

export function AppRoutes() {
  return (
    <BackendProvider backend={backend}>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
        <Route path="room/:code" element={<RoomPage />} />
      </Routes>
    </BackendProvider>
  );
}

export default function App() {
  return (
    <HashRouter>
      <AppRoutes />
      <Toaster position="top-center" richColors theme="dark" />
    </HashRouter>
  );
}
