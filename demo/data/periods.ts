import type { Range } from '@reel/engine';

/** Demodata dækker 30 dage. Sidste datadag fungerer som "i dag". */
export const DATA_RANGE: Range = { from: '2026-10-24', to: '2026-11-22' };
export const FACIT_RANGE: Range = { from: '2026-11-02', to: '2026-11-08' };
export const LAST_7_DAYS: Range = { from: '2026-11-16', to: '2026-11-22' };
/** Ekstra historik til sammenligning med forrige periode. */
export const HISTORY_RANGE: Range = { from: '2026-09-24', to: '2026-10-23' };
export const FULL_RANGE: Range = { from: HISTORY_RANGE.from, to: DATA_RANGE.to };
/** Samme butik året før, til sammenligning: Black Friday, julehandel og januarudsalg. */
export const LAST_YEAR_RANGE: Range = { from: '2025-10-24', to: '2026-01-31' };
