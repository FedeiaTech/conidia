import { describe, expect, it } from 'vitest'
import { typedByOf } from './rpc-caller-typed-by'

const runtime = (claim: { id: string; name: string } | null) => ({
  pairedDeviceAccount: () => claim
})

describe('where a message was typed', () => {
  it('keeps the device an agent’s CLI used its pairing from', () => {
    const caller = { kind: 'paired-device', deviceId: 'd1', agent: true } as const
    expect(typedByOf({ caller, runtime: runtime(null) })).toEqual({ by: 'agent', deviceId: 'd1' })
    expect(typedByOf({ caller, runtime: runtime({ id: 'acct-sam', name: 'Sam' }) })).toEqual({
      by: 'agent',
      deviceId: 'd1'
    })
  })

  it('names no device for an agent on this host', () => {
    expect(typedByOf({ caller: { kind: 'local-cli' }, runtime: runtime(null) })).toEqual({
      by: 'agent'
    })
  })
})
