/**
 * /undersea-lounge: the glass gallery on the reef below The World. The room is
 * src/undersea, run by the Owner's Lounge's engine; from the lounge itself it is
 * down the stairs behind the books.
 */
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import Rooms from "@/lounge/Rooms";

export default function UnderseaLounge() {
  const go = useNavigate(); const q = new URLSearchParams(window.location.search);
  useEffect(() => { const t = document.title; document.title = "The Undersea Lounge | Vibe Verse"; return () => { document.title = t; }; }, []);
  return <Rooms first="undersea" onLeave={() => go("/city?spawn=lounge&out")} onTravel={(spawn) => go(`/city?spawn=${spawn}`)} leaveLabel="Out on deck" blue={q.has("blue") ? 1 : 0} bare={q.has("shot")} />;
}
