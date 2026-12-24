/** A page outside the role areas, with the way back to the role a visitor is logged in to. */
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { BRAND_LINK } from "@/components/button-style";
import { Icon, ROLE_ICON } from "@/components/icons";
import { LogInLink, SitePage } from "@/components/site-page";
import { claimedRole } from "@/lib/auth/actor";
import { ROLE_HOME } from "@/lib/auth/routes";
import { ROLE_LABEL } from "@/lib/roles";

export function PublicPage({ children }: { children: ReactNode }) {
  return (
    <SitePage
      wayIn={
        // The page is the same for everyone, and only this part of it reads the cookie.
        <Suspense fallback={<LogInLink />}>
          <WayIn />
        </Suspense>
      }
    >
      {children}
    </SitePage>
  );
}

async function WayIn() {
  // The cookie only claims a role. The area behind the link asks the database, and sends anyone else to its login.
  const role = await claimedRole();
  if (!role) return <LogInLink />;
  return (
    <Link href={ROLE_HOME[role]} className={BRAND_LINK}>
      <Icon name={ROLE_ICON[role]} />
      Back to the {ROLE_LABEL[role]} area
    </Link>
  );
}
