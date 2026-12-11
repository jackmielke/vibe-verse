/**
 * The quiet "something new" pip on New.
 *
 * Amber core, mint glow: the same two accents as the dark glass HUD
 * (`hsl(160 80% 50%)` is the mint). It never opens anything by itself.
 */
export default function NewsDot() {
  return (
    <span
      data-testid="daily-unread-dot"
      aria-hidden
      className="inline-block h-2 w-2 shrink-0 rounded-full"
      style={{
        background: "hsl(160 72% 42%)",
        boxShadow: "0 0 0 1.5px hsl(45 96% 68%), 0 0 8px 2px hsl(160 80% 50% / 0.95)",
      }}
    />
  );
}
