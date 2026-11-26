/** Pages that need a signed-in visitor. The proxy redirects signed-out visitors away from them. */
const SIGNED_IN_ONLY = ["/account"];

export function needsSignIn(pathname: string): boolean {
  return SIGNED_IN_ONLY.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}
