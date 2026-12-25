/**
 * /owners-lounge: the Owner's Lounge aboard The World, on its own. The room is
 * src/lounge; in Vibe City you reach it through the lounge doors on the sun deck.
 */
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import Rooms from "@/lounge/Rooms";

export default function OwnersLounge() {
  const go = useNavigate(); const q = new URLSearchParams(window.location.search);
  useEffect(() => { const t = document.title; document.title = "The Owner's Lounge | Vibe Verse"; return () => { document.title = t; }; }, []);
  return <Rooms onLeave={() => go("/city?spawn=lounge&out")} onTravel={(spawn) => go(`/city?spawn=${spawn}`)} leaveLabel="Out on deck" blue={q.has("blue") ? 1 : 0} bare={q.has("shot")} />;
}
