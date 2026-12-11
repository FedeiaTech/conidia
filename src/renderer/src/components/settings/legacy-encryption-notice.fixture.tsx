import { defineFixture } from '../../component-fixtures/component-fixture'
import { RuntimeAccessGrantList } from './runtime-environments/pairing/RuntimeAccessGrantList'

const day = Date.UTC(2026, 10, 1)

export const accessLinks = defineFixture({
  width: 480,
  render: () => (
    <RuntimeAccessGrantList
      currentGrantId={null}
      isLoading={false}
      revokingGrantId={null}
      onRevoke={() => {}}
      grants={[
        { deviceId: 'l1', name: 'Work laptop', createdAt: day, lastSeenAt: day },
        {
          deviceId: 'l2',
          name: 'Build server CLI',
          createdAt: day,
          lastSeenAt: day,
          usesLegacyEncryption: true
        }
      ]}
    />
  )
})
