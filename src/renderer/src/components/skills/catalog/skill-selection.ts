import type { DiscoveredSkill } from '../../../../../shared/skills/discovery/skills'

export type SkillSelectionPolicy = {
  isEligible: (skill: DiscoveredSkill) => boolean
  maxSelection: number
}

/** How many rows "Select all" would end up holding. */
export function eligibleSkillSelectionCount(
  results: readonly DiscoveredSkill[],
  policy: SkillSelectionPolicy
): number {
  return Math.min(results.filter(policy.isEligible).length, policy.maxSelection)
}

export function addSelectableSkillResults(
  current: ReadonlySet<string>,
  results: readonly DiscoveredSkill[],
  policy: SkillSelectionPolicy
): Set<string> {
  const next = new Set(current)
  for (const skill of results) {
    if (next.size >= policy.maxSelection) {
      break
    }
    if (policy.isEligible(skill)) {
      next.add(skill.id)
    }
  }
  return next
}

/** Drop missing/ineligible scan results, preserving selection identity when membership stays equal. */
export function retainedSkillSelection(
  current: Set<string>,
  skills: readonly DiscoveredSkill[],
  policy: SkillSelectionPolicy
): Set<string> {
  const next = new Set(
    skills.filter((skill) => current.has(skill.id) && policy.isEligible(skill)).map(({ id }) => id)
  )
  return next.size === current.size ? current : next
}

export function updatedSkillSelection(
  current: ReadonlySet<string>,
  skillId: string,
  selected: boolean,
  maxSelection: number
): Set<string> {
  const next = new Set(current)
  if (selected && next.size < maxSelection) {
    next.add(skillId)
  } else {
    next.delete(skillId)
  }
  return next
}
