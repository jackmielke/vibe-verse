/**
 * /life-star-bridge: the Life Star's bridge on its own. The room is src/bridge;
 * in Vibe City you reach it through the wooden door in the Command Center.
 */
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import BridgeScreen from "@/bridge/BridgeScreen";

export default function LifeStarBridge() {
  const go = useNavigate(); const q = new URLSearchParams(window.location.search);
  useEffect(() => { const t = document.title; document.title = "The Bridge, aboard the Life Star | Vibe Verse"; return () => { document.title = t; }; }, []);
  return <BridgeScreen onLeave={() => go("/city?spawn=commandcenter")} leaveLabel="Back to the Command Center" bare={q.has("shot")} />;
}
