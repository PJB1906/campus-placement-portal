import { AreaShell } from "@/components/area-shell";

export default function RecruiterLayout({ children }: LayoutProps<"/recruiter">) {
  return <AreaShell role="RECRUITER">{children}</AreaShell>;
}
