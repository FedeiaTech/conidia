export type ConidiadTunnelTransport = 'tcp_forward' | 'stdio_bridge'

const transports = new Map<string, ConidiadTunnelTransport>()

export function rememberConidiadTunnelTransport(
  targetId: string,
  transport: ConidiadTunnelTransport
): void {
  transports.set(targetId, transport)
}

export function knownConidiadTunnelTransport(targetId: string): ConidiadTunnelTransport | null {
  return transports.get(targetId) ?? null
}
