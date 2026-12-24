"use client";
/** The button of a form with nothing to fill in. While the server works on it, it says so and can't be pressed again. */
import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Icon, type IconName } from "@/components/icons";

export function SubmitButton({
  icon,
  iconClassName = "",
  className,
  children,
}: {
  icon?: IconName;
  iconClassName?: string;
  className: string;
  children: ReactNode;
}) {
  const { pending } = useFormStatus();
  const shown = pending ? "spinner" : icon;
  return (
    <button type="submit" disabled={pending} className={className}>
      {shown && <Icon name={shown} className={`size-5 ${pending ? "animate-spin" : iconClassName}`} />}
      {children}
    </button>
  );
}
