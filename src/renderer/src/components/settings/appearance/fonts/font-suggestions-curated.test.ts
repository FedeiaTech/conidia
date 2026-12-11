import { describe, expect, it } from 'vitest'
import { mergeFontSuggestions } from './font-suggestions'

describe('mergeFontSuggestions', () => {
  it('lists installed curated coding fonts right after the default font', () => {
    const merged = mergeFontSuggestions(['Arial', 'hack', 'JetBrains Mono', 'Zapfino'], [])
    expect(merged.slice(1, 3)).toEqual(['JetBrains Mono', 'Hack'])
    expect(merged).toContain('Arial')
    expect(merged).toContain('Zapfino')
  })

  it('does not invent curated fonts that are not installed', () => {
    expect(mergeFontSuggestions(['Arial'], [])).not.toContain('Fira Code')
  })
})
