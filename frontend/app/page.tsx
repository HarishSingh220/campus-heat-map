import { Show, UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { Suspense } from "react";

export default function Home() {
  return (
    <main className="flex min-h-screen items-center justify-center">
      <Suspense fallback={null}>
        <Show when="signed-out">
          <nav className="flex items-center gap-4" aria-label="Account">
            <Link href="/sign-in" className="underline underline-offset-4">
              Sign in
            </Link>
            <Link
              href="/sign-up"
              className="rounded-full bg-foreground px-5 py-3 text-background"
            >
              Create account
            </Link>
          </nav>
        </Show>
        <Show when="signed-in">
          <UserButton />
        </Show>
      </Suspense>
    </main>
  );
}
