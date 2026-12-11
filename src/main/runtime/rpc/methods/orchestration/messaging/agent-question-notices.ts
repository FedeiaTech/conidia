/** The notice writer for every question a taker holds: worker asks tell their worker, here or on the
 *  paired computer that runs it. */

import type { ConidiaRuntimeService } from '../../../../conidia-runtime'
import type { QuestionNoticeWriter } from '../../../../orchestration/mailbox/questions/question-reconcile'
import { workerAskNotices } from './worker-ask-notices'
import { remoteAskNotices } from './remote-ask-notices'

export async function agentQuestionNotices(
  runtime: ConidiaRuntimeService,
  taker: string
): Promise<QuestionNoticeWriter> {
  const worker = workerAskNotices(runtime, taker)
  const remote = remoteAskNotices(runtime, taker)
  return (notice) => {
    switch (notice.kind) {
      case 'remote-ask':
        return remote(notice)
      case 'worker-ask':
        return worker(notice)
    }
  }
}
