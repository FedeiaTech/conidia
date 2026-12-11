// The tile each logo is drawn on, where it isn't the plain white one: the colour the brand itself sits on.
// `brand`: Conidia's bundled marks, by connector or AGENT_MCP_APPS id, drawn mark-sized on the tile.

/** The near-black tile a white monochrome mark is drawn on. */
const DARK_TILE = 'var(--brand-mark-foreground)'

export const LOGO_TILES: {
  readonly brand: Readonly<Record<string, string>>
} = {
  brand: {
    linear: DARK_TILE,
    vercel: DARK_TILE,
    sentry: '#362d59',
    context7: '#007a55',
    neon: '#000000',
    supabase: '#1c1c1c',
    granola: '#b2c248',
    intercom: DARK_TILE
  }
}
