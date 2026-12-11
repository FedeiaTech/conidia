import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type {
  ConidiaUninstallFinishAction,
  ConidiaUninstallPlan,
  ConidiaUninstallRunStepArgs,
  ConidiaUninstallStep
} from '../../../../../../shared/uninstall/conidia-uninstall-types'
import { useMountedRef } from '@/hooks/useMountedRef'
import { translate } from '@/i18n/i18n'
import {
  markConidiaUninstallStepFailed,
  mergeConidiaUninstallStepResult,
  runConidiaUninstallSteps,
  shouldRemoveHookScriptsAfterAgentRetry
} from './conidia-uninstall-plan-state'

export type ConidiaUninstallPhase = 'idle' | 'running' | 'done'

export type ConidiaUninstallModel = {
  plan: ConidiaUninstallPlan | null
  loadFailed: boolean
  phase: ConidiaUninstallPhase
  runningStep: ConidiaUninstallStep | null
  /** `step` or `step:id` keys with a retry in flight. */
  retrying: ReadonlySet<string>
  start: () => void
  retry: (args: ConidiaUninstallRunStepArgs) => void
  reload: () => void
  finish: (action: ConidiaUninstallFinishAction) => void
}

export function conidiaUninstallRetryKey(step: ConidiaUninstallStep, id?: string): string {
  return id ? `${step}:${id}` : step
}

const failureDetail = (): string =>
  translate('settings.uninstall.stepFailed', 'Conidia could not finish this step.')

/** Loads the plan on mount (the collapsed summary names every part) and drives the step runner. */
export function useConidiaUninstall(): ConidiaUninstallModel {
  const mountedRef = useMountedRef()
  const [plan, setPlan] = useState<ConidiaUninstallPlan | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [phase, setPhase] = useState<ConidiaUninstallPhase>('idle')
  const [runningStep, setRunningStep] = useState<ConidiaUninstallStep | null>(null)
  const [retrying, setRetrying] = useState<ReadonlySet<string>>(() => new Set())
  const planRef = useRef<ConidiaUninstallPlan | null>(null)

  const applyPlan = useCallback((next: ConidiaUninstallPlan): void => {
    planRef.current = next
    setPlan(next)
  }, [])

  const reload = useCallback((): void => {
    setLoadFailed(false)
    window.api.conidiaUninstall.getPlan().then(
      (next) => {
        if (mountedRef.current) {
          applyPlan(next)
        }
      },
      (error) => {
        console.error('[uninstall] failed to read the uninstall plan:', error)
        if (mountedRef.current) {
          setLoadFailed(true)
        }
      }
    )
  }, [applyPlan, mountedRef])

  useEffect(() => {
    reload()
  }, [reload])

  const start = useCallback((): void => {
    const initial = planRef.current
    if (!initial || phase !== 'idle') {
      return
    }
    setPhase('running')
    void runConidiaUninstallSteps(
      initial,
      (args) => window.api.conidiaUninstall.runStep(args),
      failureDetail(),
      (next, step) => {
        if (mountedRef.current) {
          applyPlan(next)
          setRunningStep(step)
        }
      }
    ).then(() => {
      if (mountedRef.current) {
        setPhase('done')
      }
    })
  }, [applyPlan, mountedRef, phase])

  const retry = useCallback(
    (args: ConidiaUninstallRunStepArgs): void => {
      const run = (stepArgs: ConidiaUninstallRunStepArgs): void => {
        const keys = stepArgs.only?.map((id) => conidiaUninstallRetryKey(stepArgs.step, id)) ?? [
          conidiaUninstallRetryKey(stepArgs.step)
        ]
        setRetrying((prev) => new Set([...prev, ...keys]))
        const fold = (update: (current: ConidiaUninstallPlan) => ConidiaUninstallPlan): void => {
          if (mountedRef.current && planRef.current) {
            // Into the latest plan, since retries can finish out of order.
            applyPlan(update(planRef.current))
          }
        }
        window.api.conidiaUninstall
          .runStep(stepArgs)
          .then(
            (next) => {
              fold((current) => mergeConidiaUninstallStepResult(current, next, stepArgs))
              // The run kept the scripts for the agent that failed; now nothing uses them.
              if (
                stepArgs.step === 'agent-hooks' &&
                mountedRef.current &&
                planRef.current &&
                shouldRemoveHookScriptsAfterAgentRetry(planRef.current)
              ) {
                run({ step: 'hook-scripts' })
              }
            },
            (error) => {
              console.error(`[uninstall] retry of ${stepArgs.step} failed:`, error)
              fold((current) => markConidiaUninstallStepFailed(current, stepArgs, failureDetail()))
            }
          )
          .finally(() => {
            if (mountedRef.current) {
              setRetrying((prev) => new Set([...prev].filter((key) => !keys.includes(key))))
            }
          })
      }
      run(args)
    },
    [applyPlan, mountedRef]
  )

  const finish = useCallback((action: ConidiaUninstallFinishAction): void => {
    window.api.conidiaUninstall.finish(action).catch((error) => {
      console.error(`[uninstall] finish(${action}) failed:`, error)
      toast.error(translate('settings.uninstall.finishFailed', 'Conidia could not do that.'))
    })
  }, [])

  return { plan, loadFailed, phase, runningStep, retrying, start, retry, reload, finish }
}
