import { stripCredentialsFromMessage } from '../../git/remotes/git-remote-error'
import type { ConidiaVmRecipe } from '../../workspace-setup/conidia-yaml-hook-types'

export function getProvisionedRootRecipeRepoUrl(
  checkoutMode: ConidiaVmRecipe['checkoutMode'],
  remoteUrl: string | undefined
): string | undefined {
  if (checkoutMode !== 'provisioned-root' || !remoteUrl) {
    return undefined
  }
  return stripCredentialsFromMessage(remoteUrl)
}
