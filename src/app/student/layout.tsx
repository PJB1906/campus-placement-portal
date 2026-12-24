import { AreaShell } from "@/components/area-shell";

export default function StudentLayout({ children }: LayoutProps<"/student">) {
  return <AreaShell role="STUDENT">{children}</AreaShell>;
}
