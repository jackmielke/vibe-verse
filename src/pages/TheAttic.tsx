/**
 * /the-attic: the room behind the round door in the First Drawing (src/mystery).
 * Deliberately not in the registry; in Vibe City it is the round door on Vibe
 * Island, which only opens once all four pieces are found.
 */
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import Rooms from "@/lounge/Rooms";
import { markVisited } from "@/mystery/firstDrawing";

export default function TheAttic() {
  const go = useNavigate(); const q = new URLSearchParams(window.location.search);
  useEffect(() => { const t = document.title; document.title = "The Attic | Vibe Verse"; markVisited(); return () => { document.title = t; }; }, []);
  return <Rooms first="attic" onLeave={() => go("/city?spawn=firstdoor")} onTravel={(spawn) => go(`/city?spawn=${spawn}`)} leaveLabel="Back to Vibe Island" blue={q.has("blue") ? 1 : 0} bare={q.has("shot")} />;
}
