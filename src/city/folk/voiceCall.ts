/**
 * Talking out loud to a Vibe City local.
 *
 * Some folk (`FolkDef.voice`) are ElevenLabs Conversational AI agents: you
 * press Talk, the browser asks for the microphone, and you have a real
 * spoken conversation with them. Their agent has client tools, so what they
 * say they will do, they do: change the sky, bring a storm, start the
 * airshow, send you across the map. Those tools land here and are carried
 * out through `GuideWorld`, which City registers with `setGuideWorld`.
 *
 * The call is a little store outside React because it outlives the chat
 * panel: walk off, or get teleported to the carrier, and the voice stays in
 * your ear (the pill at the top of the screen) until you or they hang up.
 *
 * The key never reaches the page: `elevenlabs-conversation-token` trades the
 * agent id for a one-call WebRTC token server-side.
 */
import { Conversation } from "@elevenlabs/client";
import { supabase } from "@/integrations/supabase/client";
import { voiceRefusal } from "@/lib/vibeyVoice";
import type { FolkDef } from "./cast";

export type GuideSky = "day" | "sunset" | "night" | "aurora";
export type GuideWeather = "clear" | "rain" | "snow" | "storm";

/** What a voice character may do to the world. Everything is this device only. */
export interface GuideWorld {
  setSky(look: GuideSky): void;
  setWeather(kind: GuideWeather): void;
  airshow(): void;
  /** Place names a teleport can resolve. */
  places(): string[];
  goTo(place: string): { ok: true; name: string } | { ok: false; reason: string };
  status(): { sky: string; weather: string; playerName: string };
  /** Speech bubble over the character's head. */
  say(id: string, text: string): void;
  /** How loud they are speaking right now, 0..1, for their glow. */
  talk(id: string, level: number): void;
}

export type CallStatus = "idle" | "connecting" | "live" | "ending";
export interface CallLine {
  who: "you" | "them" | "tool";
  text: string;
}
export interface CallState {
  status: CallStatus;
  def: FolkDef | null;
  speaking: boolean;
  lines: CallLine[];
  error: string | null;
}

let world: GuideWorld | null = null;
let state: CallState = { status: "idle", def: null, speaking: false, lines: [], error: null };
const listeners = new Set<() => void>();
type Session = Awaited<ReturnType<typeof Conversation.startSession>>;
let session: Session | null = null;
let meter = 0;
/** A call that was hung up while it was still connecting. */
let cancelled = false;

function set(patch: Partial<CallState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
function push(line: CallLine) {
  set({ lines: [...state.lines, line].slice(-30) });
}

export const voiceCall = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  /** Typed words go into the live call as if spoken. */
  send(text: string) {
    if (!session || state.status !== "live") return false;
    session.sendUserMessage(text);
    push({ who: "you", text });
    return true;
  },
  async start(def: FolkDef) {
    if (!def.voice || state.status === "connecting" || state.status === "live") return;
    cancelled = false;
    set({ status: "connecting", def, speaking: false, error: null, lines: state.def?.id === def.id ? state.lines : [] });
    try {
      // Ask for the mic first: a refusal is the most common failure and the
      // clearest one to explain.
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: true });
        s.getTracks().forEach((t) => t.stop());
      } catch {
        throw new Error("Your microphone is blocked. Allow it in the address bar to talk out loud.");
      }
      const { data, error } = await supabase.functions.invoke("elevenlabs-conversation-token", { body: { agentId: def.voice.agentId } });
      if (error) throw new Error(await voiceRefusal(error, "The voice line is busy right now. Try again in a moment."));
      const token = (data as { token?: string } | null)?.token;
      if (!token) throw new Error("The voice line did not answer. Try again in a moment.");
      if (cancelled) return;
      const st = world?.status() ?? { sky: "day", weather: "clear", playerName: "friend" };
      const conv = await Conversation.startSession({
        conversationToken: token,
        connectionType: "webrtc",
        dynamicVariables: { player_name: st.playerName, sky: st.sky, weather: st.weather },
        clientTools: guideTools,
        onConnect: () => set({ status: "live", error: null }),
        onDisconnect: () => end(),
        onError: (message) => set({ error: message || "The voice line dropped." }),
        onModeChange: ({ mode }) => set({ speaking: mode === "speaking" }),
        onMessage: ({ message, source, role }) => {
          const text = message?.trim();
          if (!text) return;
          const mine = role === "user" || source === "user";
          push({ who: mine ? "you" : "them", text });
          if (!mine && state.def) world?.say(state.def.id, text);
        },
      });
      if (cancelled) {
        void conv.endSession().catch(() => undefined);
        return;
      }
      session = conv;
      // Drive their glow from the loudness of their voice.
      const id = def.id;
      const tick = () => {
        if (!session) return;
        let v = 0;
        try {
          v = session.getOutputVolume();
        } catch {
          /* not ready */
        }
        world?.talk(id, Math.min(1, v * 2.2));
      };
      meter = window.setInterval(tick, 80);
    } catch (e) {
      set({ status: "idle", speaking: false, error: e instanceof Error ? e.message : String(e) });
    }
  },
  async stop() {
    cancelled = true;
    if (!session) {
      end();
      return;
    }
    set({ status: "ending" });
    const s = session;
    try {
      await s.endSession();
    } catch {
      /* ignore */
    }
    end();
  },
};

/**
 * The agent's client tools. Exported so a script can run the exact code a
 * spoken request runs (`window.__cityVoice.tools`), with no microphone.
 */
const tool = (label: string, run: () => string) => {
  try {
    const out = run();
    push({ who: "tool", text: label });
    return out;
  } catch (e) {
    return `failed: ${e instanceof Error ? e.message : String(e)}`;
  }
};
export const guideTools: Record<string, (p: any) => string> = {
    set_sky: ({ look }: { look: GuideSky }) =>
      tool(`${skyEmoji(look)} Sky set to ${look}`, () => {
        if (!world) return "not available";
        world.setSky(look);
        return `done, the sky is now ${look}`;
      }),
    set_weather: ({ kind }: { kind: GuideWeather }) =>
      tool(`${weatherEmoji(kind)} Weather set to ${kind}`, () => {
        if (!world) return "not available";
        world.setWeather(kind);
        return `done, the weather is now ${kind}`;
      }),
    start_airshow: () =>
      tool("✈️ Vibe Angels airshow started", () => {
        if (!world) return "not available";
        world.airshow();
        return "the Vibe Angels are taking off now, they fly west of the island for about two minutes";
      }),
    list_places: () => (world ? world.places().join(", ") : "not available"),
    teleport_player: ({ place }: { place: string }) => {
      if (!world) return "not available";
      const r = world.goTo(String(place ?? ""));
      if (r.ok === false) return `did not work: ${r.reason}`;
      push({ who: "tool", text: `✨ Whoosh! Sent to ${r.name}` });
      return `done, the player is now at ${r.name}`;
    },
};

function end() {
  if (meter) window.clearInterval(meter);
  meter = 0;
  if (state.def) world?.talk(state.def.id, 0);
  session = null;
  set({ status: "idle", speaking: false });
}

export function setGuideWorld(w: GuideWorld | null) {
  world = w;
  if (!w) void voiceCall.stop();
}

const skyEmoji = (l: string) => ({ day: "☀️", sunset: "🌅", night: "🌙", aurora: "🌌" })[l] ?? "🌤";
const weatherEmoji = (k: string) => ({ clear: "🌤", rain: "🌧", snow: "❄️", storm: "⛈" })[k] ?? "🌦";
