import { expect, it } from 'vitest'
import { subagentMessageText } from './native-chat-subagent-entry-detail'

it('drops the whole address of a link whose address contains parentheses', () => {
  expect(
    subagentMessageText(
      'Updated [page.tsx](app/(marketing)/page.tsx), see [Conidia](https://en.wikipedia.org/wiki/Spore).'
    )
  ).toBe('Updated page.tsx, see Conidia.')
})

it('drops a ~~~ fence line with its info string, like a ``` one', () => {
  expect(subagentMessageText('Run:\n~~~bash\npnpm test\n~~~')).toBe('Run:\n\npnpm test')
})
