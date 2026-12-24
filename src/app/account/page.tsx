import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { endDemo, logOut } from "@/app/actions/login";
import { BUTTON, TEXT_LINK } from "@/components/button-style";
import { ConfirmForm } from "@/components/confirm-form";
import { Icon, ROLE_ICON } from "@/components/icons";
import { Loading } from "@/components/loading";
import { Columns, PageHeader, Panel } from "@/components/page-parts";
import { PublicPage } from "@/components/public-page";
import { SubmitButton } from "@/components/submit-button";
import { getActor } from "@/lib/auth/actor";
import { LOGIN, ROLE_HOME } from "@/lib/auth/routes";
import { getViewer } from "@/lib/auth/viewer";
import { getPrisma } from "@/lib/db";
import { listPersonas } from "@/lib/demo/world";
import { ROLE_LABEL, ROLE_TITLE } from "@/lib/roles";

export const metadata: Metadata = { title: "Account" };

// The heading is static; everything about the account reads the session, so it streams in.
export default function AccountPage() {
  return (
    <PublicPage>
      <PageHeader title="Your demo account" />
      <Suspense fallback={<Loading shape="parts" />}>
        <AccountDetails />
      </Suspense>
    </PublicPage>
  );
}

async function AccountDetails() {
  const viewer = await getViewer();
  if (!viewer) redirect(LOGIN);
  const [personas, actor] = await Promise.all([listPersonas(getPrisma(), viewer.authUserId), getActor()]);
  return (
    <>
      <div className="flex max-w-prose flex-col gap-2">
        <p>
          {viewer.isAnonymous
            ? "You are using a private, anonymous demo account. Nothing you enter is shared with other visitors. The account and everything in it are deleted 30 days after you started it."
            : "You are signed in."}
        </p>
        <p className="text-sm text-muted">
          Account reference: <span data-testid="account-reference">{viewer.authUserId.slice(0, 8)}</span>
        </p>
      </div>

      <Columns>
        <Panel title="Your roles" icon="user" intro="One visitor plays all three roles, one at a time.">
          {personas.length === 0 ? (
            <p>You have no roles yet.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {personas.map((p) => (
                <li key={p.role} className="flex items-center gap-3 py-3 first:pt-0">
                  <Icon name={ROLE_ICON[p.role]} className="size-5 text-primary-strong" />
                  <div className="min-w-0">
                    <p className="font-medium">
                      {ROLE_TITLE[p.role]}: {p.fullName}
                    </p>
                    {actor?.role === p.role && (
                      <p className="text-sm">
                        You are logged in.{" "}
                        <Link href={ROLE_HOME[p.role]} className={`inline ${TEXT_LINK}`}>
                          Go to the {ROLE_LABEL[p.role]} area
                        </Link>
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-3">
            <Link href={LOGIN} className={BUTTON.secondary}>
              Log in to a role
            </Link>
            {actor && (
              <form action={logOut}>
                <SubmitButton icon="logout" className={BUTTON.secondary}>
                  Log out
                </SubmitButton>
              </form>
            )}
          </div>
          {actor && (
            <p className="text-sm text-muted">
              Logging out leaves the role. You can log in to it again whenever you like.
            </p>
          )}
        </Panel>

        <Panel
          title="End this demo"
          icon="logout"
          warm
          intro="Until you end it, your demo stays in this browser, and anyone who uses this browser can log in to it."
        >
          <p>
            Ending closes the demo for good: you can&apos;t get back into it, and would start again with a new, empty
            one. It doesn&apos;t delete anything sooner, so if you typed a real name, change it first.
          </p>
          <div>
            <ConfirmForm
              action={endDemo}
              label="End this demo"
              className={BUTTON.danger}
              question="End this demo for good?"
              answer="End this demo"
              pendingLabel="Ending…"
            >
              You can&apos;t get back into it afterwards. This can&apos;t be undone.
            </ConfirmForm>
          </div>
        </Panel>
      </Columns>
    </>
  );
}
