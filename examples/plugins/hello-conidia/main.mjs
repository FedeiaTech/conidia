// Sample plugin runs in a lazily forked plain-Node worker; its default export receives commands, events and capability-gated host API.
export default function activate(conidia) {
  conidia.commands.register('hello-ping', async () => {
    const stored = await conidia.host.call('storage.get', { key: 'pings' })
    const count = (typeof stored?.value === 'number' ? stored.value : 0) + 1
    await conidia.host.call('storage.set', { key: 'pings', value: count })
    // A string result is shown as-is in Conidia; objects are shown as JSON.
    return count === 1 ? 'Pong! First ping.' : `Pong! ${count} pings so far.`
  })

  conidia.events.on('workspace.created', async (payload) => {
    conidia.log(`${payload.kind} created: ${payload.workspaceId} at ${payload.path}`)
    await conidia.host.call('notifications.show', {
      title: 'Workspace created',
      body: payload.path
    })
  })

  conidia.events.on('agent.status.changed', (payload) => {
    conidia.log(`agent status: ${payload.state} in ${payload.workspaceId ?? 'unknown workspace'}`)
  })
}
