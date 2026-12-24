import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { signOut } from "@/app/actions/auth";
import { getViewer } from "@/lib/auth/viewer";
import { getPrisma } from "@/lib/db";
import { listPersonas, ROLE_LABEL } from "@/lib/demo/world";

export const metadata: Metadata = { title: "Account" };

// The heading is static; everything about the account reads the session, so it streams in.
export default function AccountPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-8 sm:px-8 sm:py-12">
      <h1 className="text-2xl font-semibold sm:text-3xl">Your demo account</h1>
      <Suspense fallback={<p className="text-zinc-600 dark:text-zinc-400">Loading…</p>}>
        <AccountDetails />
      </Suspense>
    </main>
  );
}

async function AccountDetails() {
  const viewer = await getViewer();
  if (!viewer) redirect("/");
  const personas = await listPersonas(getPrisma(), viewer.authUserId);
  return (
    <>
      <p>
        {viewer.isAnonymous
          ? "You are using a private, anonymous demo account. Nothing you enter is shared with other visitors. The account and everything in it are deleted 30 days after you started it."
          : "You are signed in."}
      </p>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Account reference: <span data-testid="account-reference">{viewer.authUserId.slice(0, 8)}</span>
      </p>
      <section aria-labelledby="roles-heading" className="flex flex-col gap-2">
        <h2 id="roles-heading" className="text-lg font-semibold">
          Your roles
        </h2>
        {personas.length === 0 ? (
          <p>You have no roles yet.</p>
        ) : (
          <ul className="list-disc pl-5">
            {personas.map((p) => (
              <li key={p.role}>
                {ROLE_LABEL[p.role]}: {p.fullName}
              </li>
            ))}
          </ul>
        )}
        <Link href="/onboarding" className="self-start underline">
          Manage your roles
        </Link>
      </section>
      <form action={signOut} className="flex flex-col gap-2">
        {viewer.isAnonymous && (
          <p className="text-sm text-zinc-700 dark:text-zinc-300">
            Signing out ends this demo for good: an anonymous account can&apos;t be signed back into, so you would start
            again with a new, empty demo.
          </p>
        )}
        <button
          type="submit"
          className="self-start rounded border border-zinc-500 px-4 py-2 dark:border-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          Sign out
        </button>
      </form>
    </>
  );
}
