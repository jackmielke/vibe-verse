/**
 * ELIZA in the Hall of Firsts: the real 1966 program (Anthony Hay's faithful
 * recreation, CC0) running the DOCTOR script that was printed after its
 * source code in Joseph Weizenbaum's MIT archive (CC0, from his estate).
 * Nothing here is an AI model: it is the same keyword matching people poured
 * their hearts out to in 1966.
 */
import { Eliza, nullTracer, readScript } from "./eliza1966.js";
import DOCTOR from "./doctor1965.js";

export interface ElizaChat {
  hello: string;
  reply(text: string): Promise<string>;
}

/** ELIZA spoke only in capitals, on a teletype. We keep that. */
export function startEliza(): ElizaChat {
  const [status, script] = readScript(DOCTOR) as [string, { helloMessage: string[]; rules: unknown; memoryRule: unknown }];
  if (status !== "success") throw new Error(`ELIZA script: ${status}`);
  const eliza = new Eliza(script.rules, script.memoryRule, new nullTracer());
  return {
    hello: script.helloMessage.join(" "),
    reply: async (text: string) => {
      const clean = text.replace(/[^\x20-\x7e]/g, " ").slice(0, 200);
      const out = (await eliza.response(clean)) as string;
      return out.trim() || "PLEASE GO ON";
    },
  };
}
