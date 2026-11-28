/** A plain bar: the number is always written beside it, so the bar only helps the eye. */
export function Bar({ share }: { share: number }) {
  return (
    <div aria-hidden="true" className="h-2 w-full rounded bg-zinc-200 dark:bg-zinc-800">
      <div className="h-2 rounded bg-zinc-700 dark:bg-zinc-300" style={{ width: `${Math.round(share * 100)}%` }} />
    </div>
  );
}
