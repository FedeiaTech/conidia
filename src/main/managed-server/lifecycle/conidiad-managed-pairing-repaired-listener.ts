let listener: (environmentId: string) => void | Promise<void> = () => {}

export function setManagedConidiadPairingRepairedListener(
  next: (environmentId: string) => void | Promise<void>
): void {
  listener = next
}

export function notifyManagedConidiadPairingRepaired(environmentId: string): void | Promise<void> {
  return listener(environmentId)
}
