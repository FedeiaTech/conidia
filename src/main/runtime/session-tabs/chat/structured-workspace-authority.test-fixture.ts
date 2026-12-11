import type { ConidiaRuntimeService } from '../../conidia-runtime'

export const availableRevealWorkspace: ConidiaRuntimeService['prepareStructuredAgentSessionRevealWorkspace'] =
  async () => ({
    current: () => true,
    check: () => {},
    release: Object.assign(() => {}, { isCurrent: () => true })
  })
