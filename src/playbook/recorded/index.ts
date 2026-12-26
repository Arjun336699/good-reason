import "server-only";
import type { Recording } from "@/store/recordings";
import runs from "./runs.json";

/**
 * Real runs that every new desk starts with, so that a first visit shows what comes out and
 * costs nothing. scripts/live-check.ts writes runs.json from a live site. Nothing in it is
 * made up or edited by hand.
 */
export const RECORDINGS = runs as unknown as Recording[];
