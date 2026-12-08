/**
 * GRATITUDE LANTERN UI — release a message of thanks into the sky.
 *
 * A button opens a minimal input; type, press release, and watch it drift up.
 * Local storage persists lanterns; they restore on next visit.
 */

import { useState, useEffect, useCallback } from "react";

interface LanternInputProps {
  onRelease: (message: string) => void;
  onClose: () => void;
}

function LanternInput({ onRelease, onClose }: LanternInputProps) {
  const [message, setMessage] = useState("");
  const maxLength = 120;

  const handleSubmit = useCallback((e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (trimmed.length > 0 && trimmed.length <= maxLength) {
      onRelease(trimmed);
      setMessage("");
      onClose();
    }
  }, [message, onRelease, onClose]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 backdrop-blur-sm bg-black/20">
      <div className="w-full max-w-md rounded-2xl border border-white/20 bg-black/60 p-6 backdrop-blur-xl">
        <h2 className="mb-1 text-lg font-semibold text-white">Release a Gratitude Lantern</h2>
        <p className="mb-4 text-sm text-white/70">
          Name one thing you are grateful for. The lantern drifts into the sky and stays on this device.
        </p>
        <form onSubmit={handleSubmit}>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value.slice(0, maxLength))}
            onKeyDown={handleKeyDown}
            placeholder="I'm grateful for..."
            autoFocus
            rows={3}
            className="w-full resize-none rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-sm text-white placeholder:text-white/40 focus:border-amber-300/50 focus:outline-none focus:ring-2 focus:ring-amber-300/30"
          />
          <div className="mt-2 flex items-center justify-between">
            <span className="text-xs text-white/50">
              {message.length}/{maxLength}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-white/20 px-4 py-2 text-sm text-white/80 transition-colors hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={message.trim().length === 0}
                className="rounded-full bg-gradient-to-r from-amber-400 to-amber-500 px-5 py-2 text-sm font-semibold text-white shadow-lg transition-all hover:shadow-amber-400/40 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:shadow-none"
              >
                🏮 Release
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ReadLanternProps {
  message: string;
  timestamp: number;
  onClose: () => void;
}

function ReadLantern({ message, timestamp, onClose }: ReadLanternProps) {
  const timeAgo = useCallback((ts: number) => {
    const seconds = Math.floor((Date.now() - ts) / 1000);
    if (seconds < 60) return "just now";
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  }, []);

  return (
    <div 
      className="fixed inset-0 z-40 flex items-center justify-center p-4 backdrop-blur-sm bg-black/20"
      onClick={onClose}
    >
      <div 
        className="w-full max-w-sm rounded-2xl border border-amber-200/30 bg-gradient-to-br from-amber-900/40 to-amber-800/40 p-6 backdrop-blur-xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs uppercase tracking-wider text-amber-200/70">
            Gratitude Lantern
          </span>
          <span className="text-xs text-amber-200/60">{timeAgo(timestamp)}</span>
        </div>
        <p className="mb-4 text-base leading-relaxed text-white">
          {message}
        </p>
        <button
          onClick={onClose}
          className="w-full rounded-full border border-amber-200/30 bg-amber-100/10 py-2 text-sm text-amber-100 transition-colors hover:bg-amber-100/20"
        >
          Close
        </button>
      </div>
    </div>
  );
}

interface GratitudeLanternUIProps {
  /** Whether the chrome is visible (not in photo mode, etc) */
  showChrome: boolean;
  /** Callback when player wants to release a lantern */
  onRelease: (message: string) => void;
}

export default function GratitudeLanternUI({ showChrome, onRelease }: GratitudeLanternUIProps) {
  const [inputOpen, setInputOpen] = useState(false);
  const [reading, setReading] = useState<{ message: string; timestamp: number } | null>(null);

  useEffect(() => {
    const handleRead = (e: Event) => {
      const event = e as CustomEvent<{ message: string; timestamp: number }>;
      setReading(event.detail);
    };
    const open = () => setInputOpen(true);

    window.addEventListener("lantern:read", handleRead);
    window.addEventListener("wellbeing:compose", open);
    return () => {
      window.removeEventListener("lantern:read", handleRead);
      window.removeEventListener("wellbeing:compose", open);
    };
  }, []);

  if (!showChrome) return null;

  return (
    <>
      {/* Lantern release button */}
      <button
        onClick={() => setInputOpen(true)}
        className="fixed bottom-6 left-3 z-20 flex items-center gap-2 rounded-full border border-amber-200/30 bg-black/45 px-4 py-2 text-sm font-medium text-amber-100 shadow-lg backdrop-blur-md transition-colors hover:bg-black/60 max-sm:bottom-44"
        title="Release a gratitude lantern"
      >
        🏮 <span className="hidden sm:inline">Gratitude Lantern</span>
      </button>

      {/* Input modal */}
      {inputOpen && (
        <LanternInput
          onRelease={onRelease}
          onClose={() => setInputOpen(false)}
        />
      )}

      {/* Reading modal */}
      {reading && (
        <ReadLantern
          message={reading.message}
          timestamp={reading.timestamp}
          onClose={() => setReading(null)}
        />
      )}
    </>
  );
}
