/**
 * Sign in, or who you are. The same dialog the global nav opens; each
 * direction only decides what the button looks like.
 */
import { useState, type CSSProperties, type ReactNode } from "react";

import { useVibeIdentity } from "@/hooks/use-vibe-identity";
import VibeAuthDialog from "@/components/vibe-auth/VibeAuthDialog";
import LogInWithVibe from "@/components/vibe-auth/LogInWithVibe";

export default function Account({
  className,
  style,
  signedOut = "Sign in",
  children,
  face = "h-9 w-9",
  faceStyle,
}: {
  /** Signed in: the size of your character's face, which opens the profile
   * menu (Jack, Dec 4: a photo, not a name, like everywhere else). */
  face?: string;
  faceStyle?: CSSProperties;
  className: string;
  style?: CSSProperties;
  signedOut?: ReactNode;
  /** Unused since the face replaced the name; kept so callers still compile. */
  children?: (name: string) => ReactNode;
}) {
  const id = useVibeIdentity();
  className = `inline-flex shrink-0 items-center justify-center whitespace-nowrap ${className}`;
  const [open, setOpen] = useState(false);

  /* Same footprint while loading, so the bar does not reflow when the session
     resolves. */
  if (id.loading) return <span className={`${className} invisible`} style={style}>{signedOut}</span>;

  if (!id.isGuest) {
    return <LogInWithVibe faceClass={face} faceStyle={faceStyle} />;
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className} style={style}>
        {signedOut}
      </button>
      <VibeAuthDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
