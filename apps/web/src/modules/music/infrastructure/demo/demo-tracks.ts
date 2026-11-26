// Demonstration catalogue of the Music widget (MVP.md §4: labelled as demo in the UI, nothing is
// fetched or played). Raw data — the adapter validates it through the domain.

export const DEMO_TRACKS = [
  { id: 't1', title: 'Midnight Echo', artists: ['Ambient Session'], durationMs: 381_000 },
  { id: 't2', title: 'Northern Lights', artists: ['Glasshouse'], durationMs: 245_000 },
  { id: 't3', title: 'Тиша над Дніпром', artists: ['Kyiv Nocturne'], durationMs: 312_000 },
  { id: 't4', title: 'Low Tide', artists: ['Mareva'], durationMs: 228_000 },
] as const;

/** The demo queue: every track once, in catalogue order, the first one current. */
export const DEMO_QUEUE = {
  items: DEMO_TRACKS.map((track, index) => ({ id: `q${index + 1}`, trackId: track.id })),
  currentIndex: 0,
} as const;
