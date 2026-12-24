import type { Metadata } from "next";
import { RoleLoginPage } from "@/components/role-login";

export const metadata: Metadata = { title: "Recruiter login" };

export default function RecruiterLoginPage() {
  return <RoleLoginPage role="RECRUITER" />;
}
