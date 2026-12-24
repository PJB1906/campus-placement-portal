import type { Metadata } from "next";
import { RoleLoginPage } from "@/components/role-login";

export const metadata: Metadata = { title: "Student login" };

export default function StudentLoginPage() {
  return <RoleLoginPage role="STUDENT" />;
}
