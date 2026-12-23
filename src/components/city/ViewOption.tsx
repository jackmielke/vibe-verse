/**
 * First person or third, as one of the chips in the More menu. V does the same
 * on a keyboard. It used to be a pill under the minimap (Jack, Dec 23 2026:
 * take it off the screen, "V should always change the perspective", and keep
 * it as an option in More). `read` says what the camera is doing now, or null
 * while a game or a film with a single view has it.
 */
import { useEffect, useState } from "react";

export interface ViewNow {
  first: boolean;
}

export function ViewOption({ read, onToggle, isTouch, className = "" }: { read: () => ViewNow | null; onToggle: () => void; isTouch: boolean; className?: string }) {
  const [first, setFirst] = useState<boolean | null>(null);
  useEffect(() => {
    const look = () => setFirst(read()?.first ?? null);
    look();
    const id = window.setInterval(look, 200);
    return () => window.clearInterval(id);
  }, [read]);
  return (
    <button
      type="button"
      disabled={first === null}
      onClick={(e) => {
        onToggle();
        setFirst(read()?.first ?? null);
        e.currentTarget.blur();
      }}
      className={`glass-panel rounded-full px-3.5 py-2 text-xs transition-colors hover:bg-muted/50 disabled:opacity-50 ${first ? "text-sky-300" : ""} ${className}`}
      title={first === null ? "This one has a single view" : `Switch to ${first ? "third" : "first"} person${isTouch ? "" : " (V)"}`}
      data-testid="view-option"
    >
      {first ? "👀 First person" : "🧍 Third person"}
      {!isTouch && <span className="ml-1.5 text-white/50">V</span>}
    </button>
  );
}
