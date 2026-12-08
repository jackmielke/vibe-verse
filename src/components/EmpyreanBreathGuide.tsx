/**
 * BREATH GUIDE UI — subtle visual guide for the breathing pool.
 *
 * Shows an expanding/contracting circle that syncs with the pool's breath cycle.
 * Only visible when near the pool.
 */

import { useEffect, useState } from "react";

interface BreathState {
  phase: number;
  breathValue: number;
  inhaling: boolean;
}

interface BreathGuideProps {
  /** Whether the chrome is visible */
  showChrome: boolean;
}

export default function BreathGuide({ showChrome }: BreathGuideProps) {
  const [breathState, setBreathState] = useState<BreathState | null>(null);

  useEffect(() => {
    const handleProximity = (e: Event) => {
      const event = e as CustomEvent<BreathState>;
      setBreathState(event.detail);
    };

    window.addEventListener("breathingpool:proximity", handleProximity);

    // Clear state when leaving proximity (timeout)
    const clearTimer = setInterval(() => {
      setBreathState(prev => {
        if (prev) {
          // Clear if no update in last 200ms
          return null;
        }
        return prev;
      });
    }, 200);

    return () => {
      window.removeEventListener("breathingpool:proximity", handleProximity);
      clearInterval(clearTimer);
    };
  }, []);

  if (!showChrome || !breathState) return null;

  // Calculate scale based on breath value
  const baseSize = 60;
  const scale = 1 + breathState.breathValue * 0.4;
  const size = baseSize * scale;
  
  return (
    <div className="fixed inset-x-0 top-1/3 z-20 flex flex-col items-center pointer-events-none">
      {/* Breathing circle */}
      <div
        className="relative rounded-full border-2 border-cyan-200/40 transition-all duration-300 ease-out"
        style={{
          width: `${size}px`,
          height: `${size}px`,
          boxShadow: `0 0 ${20 + breathState.breathValue * 30}px rgba(126, 211, 232, ${0.2 + breathState.breathValue * 0.3})`,
        }}
      >
        {/* Inner glow */}
        <div
          className="absolute inset-0 rounded-full bg-cyan-300/10 blur-sm"
          style={{
            opacity: 0.3 + breathState.breathValue * 0.4,
          }}
        />
      </div>
      
      {/* Breath instruction text */}
      <div
        className="mt-6 rounded-full border border-cyan-200/20 bg-black/40 px-4 py-2 backdrop-blur-md transition-opacity duration-300"
        style={{
          opacity: 0.6 + breathState.breathValue * 0.3,
        }}
      >
        <p className="text-sm font-medium text-cyan-100">
          {breathState.inhaling ? "Breathe in" : "Breathe out"}
        </p>
      </div>
    </div>
  );
}
