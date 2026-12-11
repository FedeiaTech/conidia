import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { SkillDiscoveryTargetSchema } from '../../skills/discovery/skills'

export const SkillsDiscoverParams = lazyZodSchema(() => SkillDiscoveryTargetSchema.default({}))
