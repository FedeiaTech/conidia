import {
  isPairedMobileDevice,
  type DeviceEntry,
  type DeviceConidiaAccount,
  type PairedDeviceTypist
} from './pairing/device-entry'
import type { DeviceSelfRpcContext } from '../core'
import { pairedDeviceTypistOf } from './pairing/paired-device-typist'
import type {
  DelegatedPhone,
  DelegatedMobileDeviceSyncResult
} from '../../../../shared/remote-runtime/pairing/delegated-mobile-device-contract'
import type {
  PairingListDevicesResult,
  PairingRevokeDeviceResult
} from '../../../../shared/remote-runtime/pairing/pairing-device-admin-contract'
import { RuntimeRpcRequestAdmission } from './runtime-rpc-request-admission'
import { droppedDelegatedPhones } from './pairing/delegated-mobile-devices'
import { forgetPairedDeviceBrowserTabs } from '../../browser/client-pages/client-hosted-browser-tab-records'

// Why: below dispatch so a caller-bound RPC context can revoke and mint mobile devices.
export class RuntimeRpcMobileDevices extends RuntimeRpcRequestAdmission {
  private relayPhonesChangeQueued = false

  protected listPairingDevices(): PairingListDevicesResult {
    const devices = this.readPairingDevices()
    return {
      devices: devices
        // Like Settings, include unused runtime links because their bearers already grant access.
        .filter((device) => device.scope === 'runtime' || isPairedMobileDevice(device))
        .sort((a, b) => b.pairedAt - a.pairedAt)
        .map(({ deviceId, name, scope, pairedAt, lastSeenAt }) => ({
          deviceId,
          name,
          scope,
          pairedAt,
          lastSeenAt: lastSeenAt > 0 ? lastSeenAt : null
        }))
    }
  }

  protected revokePairingDevice(deviceId: string): PairingRevokeDeviceResult {
    const device = this.readPairingDevices().find((d) => d.deviceId === deviceId)
    if (!device) {
      return { status: 'not_found' }
    }
    return { status: this.revokeDevicesNow([device]) ? 'revoked' : 'cleanup_failed' }
  }

  private readPairingDevices(): readonly DeviceEntry[] {
    const registry = this.deviceRegistry
    if (!registry?.isReadable()) {
      throw new Error('The server could not read its saved pairings.')
    }
    return registry.listDevices({ fresh: true })
  }

  async revokeMobileDevice(deviceId: string): Promise<boolean> {
    const device = this.deviceRegistry?.getDevice(deviceId)
    return device?.scope === 'mobile' && this.revokeDevicesNow([device])
  }

  /** Every removal counts, a cascade or a disk edit too, so relayed servers drop that phone. */
  protected announcePairedDevicesChanged(): void {
    this.queueRelayPhonesChanged()
    this.onPairedDevicesChanged?.()
  }

  // Deferred until the registry has taken the saved list.
  protected queueRelayPhonesChanged(): void {
    if (!this.relayPhonesChangeQueued) {
      this.relayPhonesChangeQueued = true
      queueMicrotask(() => {
        this.relayPhonesChangeQueued = false
        this.mobileDesktopRelay?.phonesChanged()
      })
    }
  }

  revokeRuntimeAccess(deviceId: string): boolean {
    const device = this.deviceRegistry?.getDevice(deviceId)
    return device?.scope === 'runtime' && this.revokeDevicesNow([device])
  }

  private revokeDevicesNow(roots: readonly DeviceEntry[]): boolean {
    const registry = this.deviceRegistry
    if (!registry || roots.length === 0) {
      return registry !== null
    }
    const childrenByDeviceId = new Map<string, DeviceEntry[]>()
    for (const device of registry.listDevices({ fresh: true })) {
      for (const parent of [device.parentDeviceId, device.forkedFrom, device.createdByDeviceId]) {
        if (parent !== undefined) {
          const children = childrenByDeviceId.get(parent)
          if (children) {
            children.push(device)
          } else {
            childrenByDeviceId.set(parent, [device])
          }
        }
      }
    }
    const plan: DeviceEntry[] = []
    const revokedIds = new Set<string>()
    const remaining = [...roots]
    for (const device of remaining) {
      if (!revokedIds.has(device.deviceId)) {
        revokedIds.add(device.deviceId)
        plan.push(device)
        for (const child of childrenByDeviceId.get(device.deviceId) ?? []) {
          remaining.push(child)
        }
      }
    }
    registry.removeDevices(revokedIds)
    for (const deviceId of revokedIds) {
      this.mobileSocketWiring?.terminateDeviceConnections(deviceId)
    }
    for (const device of plan) {
      const { deviceId } = device
      this.runtime.forgetClientNavigationState(deviceId)
      if (device.scope === 'runtime') {
        forgetPairedDeviceBrowserTabs(this.runtime, deviceId)
      }
    }
    return true
  }

  /** Who typed a paired device's message; see `pairedDeviceTypistOf`. */
  pairedDeviceTypist(
    deviceId: string,
    connectionClaim?: DeviceConidiaAccount | null
  ): PairedDeviceTypist | null {
    const registry = this.deviceRegistry
    return registry
      ? pairedDeviceTypistOf(
          deviceId,
          (id) => registry.getDevice(id),
          connectionClaim ?? null,
          (ownerId, instance) => this.declaredDesktopClients.accountOfInstance(ownerId, instance)
        )
      : null
  }

  /** A desktop socket's account claim: on its row (Slack naming) and the socket (who typed what). */
  protected desktopAccountSelf(
    device: Pick<DeviceEntry, 'deviceId' | 'scope'>,
    connectionId: string
  ): Pick<DeviceSelfRpcContext, 'declareConidiaAccount' | 'conidiaAccount' | 'clientInstanceId'> {
    return {
      declareConidiaAccount: (account, clientInstanceId) => {
        this.deviceRegistry?.setConidiaAccount(device.deviceId, account)
        if (device.scope === 'runtime') {
          this.declaredDesktopClients.declareAccount(connectionId, {
            deviceId: device.deviceId,
            account,
            ...(clientInstanceId ? { clientInstanceId } : {})
          })
        }
      },
      conidiaAccount: () => this.declaredDesktopClients.accountOf(connectionId),
      clientInstanceId: () => this.declaredDesktopClients.instanceOf(connectionId)
    }
  }

  /** Make the syncing installation's phones under `parentDeviceId` exactly `phones`; dropped ones are
   *  fully revoked. Several desktops can share one row, so another installation's phones stay. */
  protected syncDelegatedMobileDevices(
    parentDeviceId: string,
    phones: readonly DelegatedPhone[],
    caller: { connectionId?: string; clientInstanceId?: string } = {}
  ): DelegatedMobileDeviceSyncResult {
    // The declaration is fire-and-forget, so an older desktop's first sync may arrive before it.
    const originClientInstanceId =
      caller.clientInstanceId ??
      (caller.connectionId === undefined
        ? undefined
        : this.declaredDesktopClients.instanceOf(caller.connectionId))
    const registry = this.deviceRegistry
    const parent = registry?.getDevice(parentDeviceId)
    if (!registry || parent?.scope !== 'runtime') {
      throw new Error('delegated_device_parent_unavailable')
    }
    const dropped = droppedDelegatedPhones(
      registry.listDevices(),
      parentDeviceId,
      phones,
      originClientInstanceId
    )
    if (!this.revokeDevicesNow(dropped)) {
      throw new Error('delegated_device_revoke_failed')
    }

    let devices = registry.upsertDelegatedMobileDevices(parent, phones, originClientInstanceId)
    // A child removed on disk meanwhile is dropped by the save; one rerun mints it fresh.
    if (devices.length < phones.length) {
      const current = registry.getDevice(parentDeviceId)
      if (current?.scope !== 'runtime') {
        throw new Error('delegated_device_parent_unavailable')
      }
      devices = registry.upsertDelegatedMobileDevices(current, phones, originClientInstanceId)
    }
    return {
      devices: devices.map((device) => ({
        phoneKey: device.phoneKey,
        deviceId: device.deviceId,
        token: device.token
      }))
    }
  }
}
