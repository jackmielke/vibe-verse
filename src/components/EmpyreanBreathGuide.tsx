/**
 * BREATH GUIDE — a quiet circle that follows the Still Pool.
 *
 * The engine already publishes this at about ten hertz on `EmpyreanState`.
 * Listening to a per-frame event and calling setState from it re-rendered the
 * whole page sixty times a second, and the old timeout cleared the guide
 * whenever it was showing.
 */

interface BreathGuideProps {
  showChrome: boolean;
  calm: { inhaling: boolean; breath: number } | null;
}

export default function BreathGuide({ showChrome, calm }: BreathGuideProps) {
  if (!showChrome || !calm) return null;

  const size = 52 + calm.breath * 28;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-36 z-20 flex flex-col items-center">
      <div
        className="rounded-full border border-cyan-100/50 transition-[width,height,opacity] duration-200 ease-out"
        style={{
          width: size,
          height: size,
          opacity: 0.45 + calm.breath * 0.45,
          boxShadow: `0 0 ${12 + calm.breath * 22}px rgba(150, 220, 240, ${0.25 + calm.breath * 0.35})`,
        }}
      />
      <p className="mt-3 text-[12px] tracking-wide text-cyan-50/80">
        {calm.inhaling ? "Breathe in" : "Breathe out"}
      </p>
    </div>
  );
}
