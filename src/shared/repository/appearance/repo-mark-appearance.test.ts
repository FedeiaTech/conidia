import { describe, expect, it } from 'vitest'
import { repoMarkKey, resolveRepoMarkAppearances } from './repo-mark-appearance'

function repo(id: string, addedAt: number, extra: Record<string, unknown> = {}) {
  return { id, displayName: id, addedAt, badgeColor: '#737373', repoIcon: null, ...extra }
}

const markOf = (
  marks: ReturnType<typeof resolveRepoMarkAppearances>,
  id: string,
  addedAt: number
) => marks.get(repoMarkKey(repo(id, addedAt)))

describe('resolveRepoMarkAppearances', () => {
  it('gives projects without an icon a yellow folder, and lets a picked color win', () => {
    const marks = resolveRepoMarkAppearances([
      repo('a', 1),
      repo('b', 2, { badgeColor: '#ef4444' })
    ])
    expect(markOf(marks, 'a', 1)).toEqual({
      icon: { type: 'lucide', name: 'Folder' },
      color: '#eab308'
    })
    expect(markOf(marks, 'b', 2)?.color).toBe('#ef4444')
  })

  it('leaves images out of color groups', () => {
    const avatar = { type: 'image', src: 'https://github.com/acme.png', source: 'github' }
    const marks = resolveRepoMarkAppearances([repo('d', 4, { repoIcon: avatar })])
    expect(markOf(marks, 'd', 4)).toEqual({ icon: avatar, color: '#737373' })
  })

  it('never auto-colors icons grey', () => {
    const rocket = { type: 'lucide', name: 'Rocket' }
    const marks = resolveRepoMarkAppearances([repo('b', 2, { repoIcon: rocket })])
    expect(markOf(marks, 'b', 2)).toEqual({ icon: rocket, color: '#ef4444' })
  })
})
