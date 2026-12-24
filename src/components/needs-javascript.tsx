/** For the pages of the demo: they arrive in parts that only appear with JavaScript. */
export function NeedsJavaScript() {
  return (
    <noscript>
      <p>The demo needs JavaScript.</p>
    </noscript>
  );
}
