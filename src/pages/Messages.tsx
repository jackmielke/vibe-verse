/**
 * /messages: Vibe Chat as its own page, which is where the email alerts link
 * (`?with=<account id>` opens that conversation). Anywhere else it opens as a
 * sheet over the page you are on; see src/chat.
 */
import { useNavigate, useSearchParams } from "react-router-dom";
import ChatSheet from "@/chat/ChatSheet";

export default function Messages() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const w = params.get("with");
  return (
    <div className="min-h-[100dvh] bg-[#070912]">
      <ChatSheet page onClose={() => navigate("/")} startWith={w && /^[0-9a-f-]{36}$/.test(w) ? w : undefined} />
    </div>
  );
}
