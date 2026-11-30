import Link from "next/link";
import { Logo } from "@/components/pulse/logo";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center gap-4 px-4">
      <Logo size="sm" className="mb-2" />
      <h1 className="font-display text-3xl">Page not found</h1>
      <p className="text-muted-foreground">That page does not exist, or it has moved.</p>
      <Link
        href="/today"
        className="inline-flex h-11 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        Back to Today
      </Link>
    </main>
  );
}
