import { extname, isAbsolute, normalize } from 'node:path'
import beepSoundPath from '../../../../resources/notification-sounds/beep.wav?asset'
import blipSoundPath from '../../../../resources/notification-sounds/blip.wav?asset'
import blopSoundPath from '../../../../resources/notification-sounds/blop.wav?asset'
import bongSoundPath from '../../../../resources/notification-sounds/bong.wav?asset'
import clackSoundPath from '../../../../resources/notification-sounds/clack.wav?asset'
import dingSoundPath from '../../../../resources/notification-sounds/ding.wav?asset'
import sonarSoundPath from '../../../../resources/notification-sounds/sonar.wav?asset'
import thumpSoundPath from '../../../../resources/notification-sounds/thump.wav?asset'
import twoToneSoundPath from '../../../../resources/notification-sounds/two-tone.wav?asset'
import {
  type NotificationSettings,
  getEffectiveNotificationSoundId,
  usesCustomNotificationSound
} from '../../../shared/notifications/notification-settings-types'

export const NOTIFICATION_SOUND_MIME_BY_EXTENSION: ReadonlyMap<string, string> = new Map([
  ['.ogg', 'audio/ogg'],
  ['.mp3', 'audio/mpeg'],
  ['.wav', 'audio/wav'],
  ['.m4a', 'audio/mp4'],
  ['.aac', 'audio/aac'],
  ['.flac', 'audio/flac']
])
const BUILT_IN_NOTIFICATION_SOUNDS: ReadonlyMap<string, string> = new Map([
  ['two-tone', twoToneSoundPath],
  ['bong', bongSoundPath],
  ['thump', thumpSoundPath],
  ['blip', blipSoundPath],
  ['sonar', sonarSoundPath],
  ['blop', blopSoundPath],
  ['ding', dingSoundPath],
  ['clack', clackSoundPath],
  ['beep', beepSoundPath]
])
export function getSelectedNotificationSoundPath(settings: NotificationSettings): {
  path: string | null
  reason?: 'missing-path' | 'invalid-path' | 'unsupported-type'
} {
  const customSoundId = getEffectiveNotificationSoundId(settings)
  if (!usesCustomNotificationSound(customSoundId)) {
    return { path: null, reason: 'missing-path' }
  }
  if (customSoundId !== 'custom') {
    const builtInPath = BUILT_IN_NOTIFICATION_SOUNDS.get(customSoundId)
    return builtInPath ? { path: builtInPath } : { path: null, reason: 'missing-path' }
  }
  if (!settings.customSoundPath) {
    return { path: null, reason: 'missing-path' }
  }
  const normalizedPath = normalize(settings.customSoundPath)
  if (!isAbsolute(normalizedPath)) {
    return { path: null, reason: 'invalid-path' }
  }
  if (!NOTIFICATION_SOUND_MIME_BY_EXTENSION.has(extname(normalizedPath).toLowerCase())) {
    return { path: null, reason: 'unsupported-type' }
  }
  return { path: normalizedPath }
}
