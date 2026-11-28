import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

export function NotFoundPage() {
  return (
    <section className="mx-auto flex w-full max-w-xl flex-col items-center py-16 text-center">
      <p className="font-display text-5xl font-semibold text-primary">404</p>
      <h1 className="mt-4 font-display text-3xl font-semibold tracking-tight">
        Page not found
      </h1>
      <p className="mt-3 text-muted-foreground">
        The page you are looking for doesn&apos;t exist or has moved.
      </p>
      <Button asChild variant="secondary" className="mt-6">
        <Link to="/">Back to home</Link>
      </Button>
    </section>
  );
}
