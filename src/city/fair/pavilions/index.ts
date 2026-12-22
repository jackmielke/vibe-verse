/**
 * Builders' Row at Vibe '64: who owns which hall, west to east. Six halls;
 * an owner's hall is its own file here, an unclaimed one is `openHall(n)`.
 */
import type { PavilionDef } from "./kit";
import { jack } from "./jack";
import { kai } from "./kai";
import { openHall } from "./open";

export type { PavilionDef, PavilionKit } from "./kit";

export const PAVILIONS: PavilionDef[] = [openHall(1), kai, jack, openHall(2), openHall(3), openHall(4)];
