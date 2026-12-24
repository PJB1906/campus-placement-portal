import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { endDemo, logOut } from "@/app/actions/login";
import { ActionForm } from "@/components/action-form";
import { getActor } from "@/lib/auth/actor";
import { LOGIN } from "@/lib/auth/routes";
import { getViewer } from "@/lib/auth/viewer";
import { getPrisma } from "@/lib/db";
import { listPersonas } from "@/lib/demo/world";
import { ROLE_LABEL } from "@/lib/roles";

export const metadata: Metadata = { title: "Account" };

// The heading is static; everything about the account reads the session, so it streams in.
export default function AccountPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8 sm:px-8 sm:py-12">
      <h1 className="text-2xl font-semibold sm:text-3xl">Your demo account</h1>
      <Suspense fallback={<p className="text-zinc-600 dark:text-zinc-400">Loading…</p>}>
        <AccountDetails />
      </Suspense>
    </main>
  );
}

async function AccountDetails() {
  const viewer = await getViewer();
  if (!viewer) redirect(LOGIN);
  const [personas, actor] = await Promise.all([listPersonas(getPrisma(), viewer.authUserId), getActor()]);
  return (
    <>
      <div className="flex flex-col gap-2">
        <p>
          {viewer.isAnonymous
            ? "You are using a private, anonymous demo account. Nothing you enter is shared with other visitors. The account and everything in it are deleted 30 days after you started it."
            : "You are signed in."}
        </p>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Account reference: <span data-testid="account-reference">{viewer.authUserId.slice(0, 8)}</span>
        </p>
      </div>
      <section aria-labelledby="roles-heading" className="flex flex-col gap-3">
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
                {actor?.role === p.role && " (logged in)"}
              </li>
            ))}
          </ul>
        )}
        <Link href={LOGIN} className="self-start underline">
          Log in to a role
        </Link>
        {actor && (
          <form action={logOut} className="flex flex-col gap-2">
            <p className="text-sm text-zinc-700 dark:text-zinc-300">
              Logging out leaves the role. You can log in to it again whenever you like.
            </p>
            <button
              type="submit"
              className="self-start rounded border border-zinc-500 px-4 py-2 hover:bg-zinc-100 dark:border-zinc-400 dark:hover:bg-zinc-800"
            >
              Log out
            </button>
          </form>
        )}
      </section>
      <section aria-labelledby="end-heading" className="flex flex-col gap-3">
        <h2 id="end-heading" className="text-lg font-semibold">
          End this demo
        </h2>
        <p className="text-zinc-700 dark:text-zinc-300">
          Until you end it, your demo stays in this browser, and anyone who uses this browser can log in to it. Ending
          closes it for good: you can&apos;t get back into it, and would start again with a new, empty one. It
          doesn&apos;t delete anything sooner, so if you typed a real name, change it first.
        </p>
        <ActionForm
          action={endDemo}
          submitLabel="End this demo"
          pendingLabel="Ending…"
          fieldLabels={{ confirm: "Confirmation" }}
        >
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="confirm" required className="size-5" />
            <span>Yes, end this demo for good.</span>
          </label>
        </ActionForm>
      </section>
    </>
  );
}
