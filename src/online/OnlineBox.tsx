/**
 * The front page's "who's online" box: a green dot, how many and who, in the
 * HUD row. Shows only when somebody else is here. Tapping it lists everybody
 * with their character's face and the world they are in.
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { onlineSnapshot, subscribeOnline, type OnlinePerson } from "@/lib/whoOnline";
import { characterFace } from "@/lib/characterFaces";

export function useOnline(): OnlinePerson[] {
  return useSyncExternalStore(subscribeOnline, onlineSnapshot, onlineSnapshot);
}

export function namesLine(people: OnlinePerson[]): string {
  const first = (n: string) => n.split(" ")[0];
  if (people.length === 1) return first(people[0].name);
  if (people.length === 2) return `${first(people[0].name)}, ${first(people[1].name)}`;
  return `${first(people[0].name)} +${people.length - 1}`;
}

export default function OnlineBox({
  className,
  style,
  font,
  ink,
}: {
  className: string;
  style: CSSProperties;
  font: string;
  ink: string;
}) {
  const people = useOnline();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  if (!people.length) return null;
  const dot = (
    <span className="relative inline-flex h-2 w-2 shrink-0">
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#22c55e] opacity-60 motion-reduce:animate-none" />
      <span className="relative inline-flex h-2 w-2 rounded-full bg-[#16a34a]" />
    </span>
  );

  return (
    <div ref={ref} className="relative" data-testid="online-box">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`${people.length} online: ${people.map((p) => p.name).join(", ")}`}
        className={className}
        style={style}
      >
        <span className="whitespace-nowrap text-[10px] leading-none tracking-[0.12em] opacity-55">{people.length} ONLINE</span>
        <span className="flex max-w-[11rem] items-center gap-1.5 text-[13px] leading-none sm:text-[15px]">
          {dot}
          <span className="truncate">{namesLine(people)}</span>
        </span>
      </button>
      {open && (
        <div
          className="absolute left-0 top-[calc(100%+8px)] z-40 w-64 max-w-[calc(100vw-2rem)] overflow-hidden rounded-[8px] bg-white"
          style={{ border: `3px solid ${ink}`, boxShadow: `4px 4px 0 ${ink}`, color: ink }}
        >
          <div className="px-3 pb-1.5 pt-2.5 text-[10px] tracking-[0.12em] opacity-55" style={{ fontFamily: font }}>
            ONLINE NOW
          </div>
          <ul className="max-h-72 overflow-y-auto pb-1.5">
            {people.map((p) => {
              const face = p.c ? characterFace(p.c) : null;
              return (
                <li key={p.id} className="flex items-center gap-2.5 px-3 py-1.5">
                  <span className="relative flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#ffd23f]" style={{ border: `2px solid ${ink}` }}>
                    {face ? <img src={face} alt="" className="h-full w-full scale-[1.18] object-contain" /> : <span className="text-sm font-bold">{p.name[0]?.toUpperCase()}</span>}
                    <span className="absolute bottom-0 right-0 h-2 w-2 rounded-full bg-[#16a34a] ring-2 ring-white" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-semibold leading-tight">{p.name}</span>
                    <span className="block truncate text-[12px] leading-tight opacity-60">{p.w ? `in ${p.w}` : "looking around"}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
