import { AreaShell } from "@/components/area-shell";

export default function OfficerLayout({ children }: LayoutProps<"/officer">) {
  return <AreaShell role="OFFICER">{children}</AreaShell>;
}
