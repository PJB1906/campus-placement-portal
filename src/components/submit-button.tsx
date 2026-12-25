"use client";
/**
 * The button of a form with nothing to fill in, or of a form that filters. While the server works on it, it says so and
 * does nothing when it is pressed again. It isn't `disabled` then: that would take the keyboard's place away from it.
 */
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
    <button
      type="submit"
      aria-disabled={pending || undefined}
      onClick={(event) => pending && event.preventDefault()}
      className={`${className} aria-disabled:cursor-not-allowed aria-disabled:opacity-60`}
    >
      {shown && <Icon name={shown} className={`size-5 ${pending ? "animate-spin" : iconClassName}`} />}
      {children}
    </button>
  );
}
