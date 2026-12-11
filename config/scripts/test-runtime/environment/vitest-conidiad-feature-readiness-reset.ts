// A startConidiad test that fails partway must not leave latches closed: later tests in the worker would wait 10 s.
import { afterEach } from 'vitest'
import { _resetConidiadFeatureReadinessForTests } from '../../../../src/main/runtime/rpc/startup/conidiad-readiness'

afterEach(() => {
  _resetConidiadFeatureReadinessForTests()
})
