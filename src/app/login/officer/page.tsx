import type { Metadata } from "next";
import { RoleLoginPage } from "@/components/role-login";

export const metadata: Metadata = { title: "Placement officer login" };

export default function OfficerLoginPage() {
  return <RoleLoginPage role="OFFICER" />;
}
