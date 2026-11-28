import { Outlet } from "react-router-dom";
import { DemoModeBanner } from "@/components/shared/DemoModeBanner";
import { Logo } from "@/components/shared/Logo";

export function AppShell() {
  return (
    <div className="flex min-h-svh flex-col">
      <a
        href="#main"
        onClick={(event) => {
          // The app uses HashRouter, so a real `#main` navigation would be
          // treated as a route change. Move focus to the main landmark instead.
          event.preventDefault();
          document.getElementById("main")?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:outline-none focus:ring-2 focus:ring-ring"
      >
        Skip to content
      </a>

      <header className="border-b border-border/60">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
          <Logo />
          {/* Right side reserved for the demo mode badge (T08). */}
        </div>
      </header>

      <DemoModeBanner />

      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
          <Outlet />
        </div>
      </main>

      <footer className="border-t border-border/60 py-6">
        <p className="mx-auto w-full max-w-6xl px-4 text-center text-xs text-muted-foreground sm:px-6">
          Planning Poker · Free on GitHub Pages + Supabase
        </p>
      </footer>
    </div>
  );
}
