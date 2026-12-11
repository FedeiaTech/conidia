import { createRoot, type Root } from 'react-dom/client'

type RendererRootHotData = {
  conidiaRendererRoot?: Root
}

export function getOrCreateRendererRoot(
  container: HTMLElement,
  hotData?: RendererRootHotData
): Root {
  const existingRoot = hotData?.conidiaRendererRoot
  if (existingRoot) {
    return existingRoot
  }
  const root = createRoot(container)
  if (hotData) {
    hotData.conidiaRendererRoot = root
  }
  return root
}
