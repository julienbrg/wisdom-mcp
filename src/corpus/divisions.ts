import type { Divisions } from './english.js';

/** Each work's divisions, made anew for each reading, since they count as they go. */
export const ENGLISH: Record<string, () => Divisions> = {};
