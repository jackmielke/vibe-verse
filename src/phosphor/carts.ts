/**
 * The cartridge shelf, in the order it is shown. A new game is one file in
 * `games/` and one line here.
 */
import type { Cart } from "./core";
import { blip } from "./games/blip";
import { chisel } from "./games/chisel";
import { drift } from "./games/drift";
import { jelly } from "./games/jelly";
import { starfall } from "./games/starfall";
import { glowworm } from "./games/glowworm";
import { duck } from "./games/duck";
import { treads } from "./games/treads";
import { vine } from "./games/vine";
import { midnight } from "./games/midnight";
import { hopper } from "./games/hopper";
import { bucket } from "./games/bucket";

export const CARTS: Cart[] = [blip, chisel, drift, jelly, starfall, glowworm, duck, treads, vine, midnight, hopper, bucket];

export const cartById = (id: string | null | undefined) => CARTS.find((c) => c.id === id);
