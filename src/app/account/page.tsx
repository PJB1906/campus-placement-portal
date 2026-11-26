import { redirect } from "next/navigation";
import { Suspense } from "react";
import { signOut } from "@/app/actions/auth";
import { getViewer } from "@/lib/auth/viewer";

// The heading is static; everything about the account reads the session, so it streams in.
export default function AccountPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-12 sm:px-8">
      <h1 className="text-2xl font-semibold sm:text-3xl">Your demo account</h1>
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
        <AccountDetails />
      </Suspense>
    </main>
  );
}

async function AccountDetails() {
  const viewer = await getViewer();
  if (!viewer) redirect("/");
  return (
    <>
      <p>
        {viewer.isAnonymous
          ? "You are using a private, anonymous demo account. Nothing you enter is shared with other visitors."
          : "You are signed in."}
      </p>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Account reference: <span data-testid="account-reference">{viewer.authUserId.slice(0, 8)}</span>
      </p>
      <form action={signOut}>
        <button
          type="submit"
          className="rounded border border-zinc-400 px-4 py-2 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          Sign out
        </button>
      </form>
    </>
  );
}
