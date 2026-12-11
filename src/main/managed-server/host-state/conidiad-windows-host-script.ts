// A content-addressed Node script avoids cmd/PowerShell quoting and EDR-scored encoded execution; base64 replies survive console code pages.
import { createHash } from 'node:crypto'
import {
  CONIDIAD_LAUNCHER_FILENAME,
  CONIDIAD_SERVER_ENTRY_FILENAME,
  CONIDIAD_NODE_RUNTIME_DIR_PREFIX,
  CONIDIAD_NODE_RUNTIME_MARKER_FILENAME,
  CONIDIAD_NODE_RUNTIME_WINDOWS_EXECUTABLE,
  CONIDIAD_RUNTIMES_DIRNAME,
  CONIDIAD_WINDOWS_PROCESS_TREE_FILENAME
} from '../../../shared/remote-runtime/conidiad-distribution/conidiad-artifacts'
import { CONIDIAD_STANDALONE_WINDOWS_EXECUTABLE } from '../../../shared/remote-runtime/conidiad-distribution/conidiad-standalone-executable'
import {
  CONIDIAD_STOP_REQUEST_FILENAME,
  CONIDIAD_STOP_REQUESTS_CAPABILITY
} from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-stop-request'
import { CONIDIAD_STDIO_BRIDGE_FUNCTION } from '../lifecycle/conidiad-stdio-bridge-script'
import {
  CONIDIAD_WINDOWS_FENCE_PRELUDE,
  CONIDIAD_WINDOWS_HOST_FENCE_OPS
} from './conidiad-windows-host-fence-ops'
import {
  CONIDIAD_WINDOWS_HOST_STATE_OPS,
  type ConidiadWindowsHostStateOp
} from './conidiad-windows-host-state-ops'
import {
  CONIDIAD_READINESS_FILENAME,
  CONIDIAD_READINESS_MAX_BYTES,
  CONIDIAD_WINDOWS_PROCESS_FILENAME
} from '../install/conidiad-remote-host-support'

export const CONIDIAD_RECORD_ABSENT_MARKER = '__CONIDIAD_RECORD_ABSENT__'
export const CONIDIAD_RECORD_PRESENT_MARKER = '__CONIDIAD_RECORD_PRESENT__'
export const CONIDIAD_BUILD_HASH_MARKER = '__CONIDIAD_BUILD_HASH__'
export const CONIDIAD_WINDOWS_READINESS_MARKER = '__CONIDIAD_READINESS__'
export const CONIDIAD_WINDOWS_RUNTIME_MARKER = '__CONIDIAD_RUNTIME__'
export const CONIDIAD_WINDOWS_ENTRY_MARKER = '__CONIDIAD_ENTRY__'
export const CONIDIAD_WINDOWS_LIVENESS_MANY_MARKER = '__CONIDIAD_LIVENESS__'
export const CONIDIAD_WINDOWS_LOG_TAIL_MARKER = '__CONIDIAD_LOG_TAIL__'
export const CONIDIAD_WINDOWS_RUNTIME_MISSING_EXIT = 78
export const CONIDIAD_WINDOWS_RECORD_UNREADABLE_EXIT = 65

export type ConidiadWindowsHostOp =
  | 'liveness'
  | 'liveness-many'
  | 'stop'
  | 'readiness-wait'
  | 'log-tail'
  | 'build-hash'
  | 'record-read'
  | 'record-publish'
  | 'slot-runtime'
  | 'remove-file'
  | 'remove-tree'
  | 'fence-check'
  | 'fence-release'
  | 'fence-exited-owner'
  | 'script-present'
  | 'script-install'
  | 'stdio-bridge'
  | ConidiadWindowsHostStateOp

const text = JSON.stringify
export const CONIDIAD_WINDOWS_HOST_SCRIPT_PRESENT = 'CONIDIAD_HOST_SCRIPT_PRESENT'

export const CONIDIAD_WINDOWS_HOST_SCRIPT = `'use strict'
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

${CONIDIAD_WINDOWS_FENCE_PRELUDE}
const [op, ...args] = fencedArgv(process.argv.slice(2))
const answer = (value) => process.stdout.write(value, () => process.exit(0))
const encoded = (marker, buffer) => answer(marker + ' ' + buffer.toString('base64') + '\\n')

// A missing or unreadable file is "nothing yet", as POSIX \`head ... || true\` reads it.
function readHead(file, cap) {
  let fd
  try { fd = fs.openSync(file, 'r') } catch { return Buffer.alloc(0) }
  try {
    const buffer = Buffer.alloc(cap + 1)
    return buffer.subarray(0, fs.readSync(fd, buffer, 0, cap + 1, 0))
  } catch { return Buffer.alloc(0) } finally { fs.closeSync(fd) }
}

function conidiadRecord(dir) {
  let record
  try { record = JSON.parse(fs.readFileSync(path.join(dir, ${text(CONIDIAD_WINDOWS_PROCESS_FILENAME)}), 'utf8')) } catch { return null }
  return record && Number.isSafeInteger(record.pid) && record.pid > 0 ? record : null
}

// A PID alone is no identity on Windows: it must run AND carry the recorded creation time.
function conidiadState(dir, record) {
  // ESRCH is the only proof of absence; EPERM means some process holds the PID.
  try { process.kill(record.pid, 0) } catch (error) { return error.code === 'ESRCH' ? 'dead' : 'unknown' }
  if (typeof record.creationTimeMs !== 'number') return 'unknown'
  let created
  try { created = require(path.join(dir, ${text(CONIDIAD_WINDOWS_PROCESS_TREE_FILENAME)})).getProcessCreationTime(record.pid) } catch { return 'unknown' }
  if (typeof created !== 'number') return 'unknown'
  return created === record.creationTimeMs ? 'alive' : 'dead'
}

function readiness(dir) {
  const buffer = readHead(path.join(dir, ${text(CONIDIAD_READINESS_FILENAME)}), ${CONIDIAD_READINESS_MAX_BYTES})
  if (buffer.length > ${CONIDIAD_READINESS_MAX_BYTES}) return null
  const line = buffer.toString('utf8').split('\\n').find((candidate) => candidate.trim().startsWith('{'))
  try { return line ? JSON.parse(line) : null } catch { return null }
}

// A launch creates the readiness file first, so a slot with neither it nor a process record
// never launched: like DEAD, that is proven exit (GC may remove it, a wake may start it).
function livenessWord(dir) {
  const launched = [${text(CONIDIAD_WINDOWS_PROCESS_FILENAME)}, ${text(CONIDIAD_READINESS_FILENAME)}]
  if (!launched.some((name) => fs.existsSync(path.join(dir, name)))) {
    return ${text('NEVER_LAUNCHED')}
  }
  const record = conidiadRecord(dir)
  const state = record ? conidiadState(dir, record) : 'unknown'
  return state === 'alive' ? 'LIVE' : state === 'dead' ? 'DEAD' : 'UNKNOWN'
}

const ops = {
  liveness(dir) {
    answer(livenessWord(dir))
  },

  // One process for a whole GC pass: a node.exe per version dir is the burst EDR scores.
  'liveness-many'(...dirs) {
    const states = dirs.map(livenessWord)
    answer(${text(`${CONIDIAD_WINDOWS_LIVENESS_MANY_MARKER} `)} + states.join(',') + '\\n')
  },

  // Never a signal: on Windows that is TerminateProcess, which skips the durable shutdown.
  stop(dir, waitArg, launchedArg) {
    const record = conidiadRecord(dir)
    if (!record) return answer('NO_PID')
    const ready = readiness(dir)
    if (ready && ready.type === 'conidia_server_ready') {
      const health = ready.health || {}
      // The readiness PID must corroborate the launcher's, so a reused PID is never addressed.
      if (health.pid !== record.pid) return answer('UNKNOWN')
      if (health.stopRequests !== ${CONIDIAD_STOP_REQUESTS_CAPABILITY}) return answer('UNSUPPORTED')
    } else if (launchedArg !== '1') {
      return answer('UNKNOWN')
    }
    // A just-launched candidate's listener consumes a request written before it started.
    const first = conidiadState(dir, record)
    if (first === 'dead') return answer('ALREADY_EXITED')
    if (first !== 'alive') return answer('UNKNOWN')
    try { fs.writeFileSync(path.join(dir, ${text(CONIDIAD_STOP_REQUEST_FILENAME)}), '', { mode: 0o600 }) } catch { return answer('SIGNAL_FAILED') }
    process.stdout.write('SIGNALED\\n')
    const end = Date.now() + Number(waitArg) * 1000
    const tick = () => {
      const state = conidiadState(dir, record)
      if (state === 'dead') return answer('STOPPED')
      if (Date.now() >= end) return answer(state === 'alive' ? 'STILL_RUNNING' : 'UNKNOWN')
      setTimeout(tick, 250)
    }
    tick()
  },

  // Settles on a finished line or an oversized file; both are final for the client's parser.
  'readiness-wait'(file, capArg, waitArg) {
    const cap = Number(capArg)
    const end = Date.now() + Number(waitArg) * 1000
    const tick = () => {
      const buffer = readHead(file, cap)
      if (buffer.includes(10) || buffer.length > cap || Date.now() >= end) {
        return encoded(${text(CONIDIAD_WINDOWS_READINESS_MARKER)}, buffer)
      }
      setTimeout(tick, 200)
    }
    tick()
  },

  // The last bytes of a log, as POSIX \`tail -c\` reads them; a missing log is empty.
  'log-tail'(file, capArg) {
    const cap = Number(capArg)
    let fd
    try { fd = fs.openSync(file, 'r') } catch { return encoded(${text(CONIDIAD_WINDOWS_LOG_TAIL_MARKER)}, Buffer.alloc(0)) }
    let buffer = Buffer.alloc(0)
    try {
      const size = fs.fstatSync(fd).size
      const length = Math.min(cap, size)
      buffer = Buffer.alloc(length)
      buffer = buffer.subarray(0, fs.readSync(fd, buffer, 0, length, size - length))
    } catch { buffer = Buffer.alloc(0) } finally { fs.closeSync(fd) }
    encoded(${text(CONIDIAD_WINDOWS_LOG_TAIL_MARKER)}, buffer)
  },

  'build-hash'(file) {
    let targetFile = file
    if (path.basename(file) === ${text(CONIDIAD_LAUNCHER_FILENAME)}) {
      const standalone = path.join(path.dirname(file), ${text(CONIDIAD_STANDALONE_WINDOWS_EXECUTABLE)})
      if (fs.existsSync(standalone)) targetFile = standalone
    }
    const digest = crypto.createHash('sha256').update(fs.readFileSync(targetFile)).digest('hex')
    answer(${text(`${CONIDIAD_BUILD_HASH_MARKER} `)} + digest.slice(0, 16) + '\\n')
  },

  'record-read'(file, maxArg) {
    const max = Number(maxArg)
    let stats
    try { stats = fs.lstatSync(file) } catch (error) {
      if (error.code === 'ENOENT') return answer(${text(`${CONIDIAD_RECORD_ABSENT_MARKER}\n`)})
      process.exit(${CONIDIAD_WINDOWS_RECORD_UNREADABLE_EXIT})
    }
    if (!stats.isFile() || stats.size > max) process.exit(${CONIDIAD_WINDOWS_RECORD_UNREADABLE_EXIT})
    const fd = fs.openSync(file, 'r')
    let buffer = Buffer.alloc(max + 1)
    try { buffer = buffer.subarray(0, fs.readSync(fd, buffer, 0, max + 1, 0)) } finally { fs.closeSync(fd) }
    if (buffer.length > max) process.exit(${CONIDIAD_WINDOWS_RECORD_UNREADABLE_EXIT})
    encoded(${text(CONIDIAD_RECORD_PRESENT_MARKER)}, buffer)
  },

  // Antivirus holding the record open shows up as EPERM/EACCES/EBUSY; retry briefly.
  'record-publish'(staged, file) {
    const fd = fs.openSync(staged, 'r+')
    try { fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
    const delays = [50, 100, 150, 200, 250]
    let attempt = 0
    const publish = () => {
      try { fs.renameSync(staged, file) } catch (error) {
        if (['EPERM', 'EACCES', 'EBUSY'].includes(error.code) && attempt < delays.length) {
          setTimeout(publish, delays[attempt++])
          return
        }
        throw error
      }
      answer('')
    }
    publish()
  },

  // Loading at all proves this content-addressed file is whole.
  'script-present'() {
    answer(${text(CONIDIAD_WINDOWS_HOST_SCRIPT_PRESENT)})
  },

  // Run from its own partial upload: moves itself over the script path. A concurrent writer
  // may already have put identical bytes there, so only a missing result is a failure.
  'script-install'(target) {
    try { fs.renameSync(__filename, target) } catch {}
    fs.rmSync(__filename, { force: true })
    answer(fs.existsSync(target) ? ${text(CONIDIAD_WINDOWS_HOST_SCRIPT_PRESENT)} : '')
  },

  'remove-file'(file) {
    try { fs.unlinkSync(file) } catch (error) { if (error.code !== 'ENOENT') throw error }
    answer('')
  },

  'remove-tree'(target) {
    fs.rmSync(target, { recursive: true, force: true, maxRetries: 5 })
    answer('')
  },

  // The standalone conidiad.exe or node.exe a slot's marker names; with clear-stop-request, also drops a stale request.
  'slot-runtime'(slotDir, mode) {
    const standalone = path.join(slotDir, ${text(CONIDIAD_STANDALONE_WINDOWS_EXECUTABLE)})
    let runtime
    let entry
    let isStandalone = false
    try { isStandalone = fs.statSync(standalone).isFile() } catch {}
    if (isStandalone) {
      runtime = standalone
      entry = ''
    } else {
      let sha
      try { sha = fs.readFileSync(path.join(slotDir, ${text(CONIDIAD_NODE_RUNTIME_MARKER_FILENAME)}), 'utf8').trim() } catch { process.exit(${CONIDIAD_WINDOWS_RUNTIME_MISSING_EXIT}) }
      // The digest becomes a path segment, so only a bare sha256 may reach it.
      if (!/^[0-9a-f]{64}$/.test(sha)) process.exit(${CONIDIAD_WINDOWS_RUNTIME_MISSING_EXIT})
      runtime = path.join(path.dirname(slotDir), ${text(CONIDIAD_RUNTIMES_DIRNAME)}, ${text(CONIDIAD_NODE_RUNTIME_DIR_PREFIX)} + sha, ${text(CONIDIAD_NODE_RUNTIME_WINDOWS_EXECUTABLE)})
      try { if (!fs.statSync(runtime).isFile()) process.exit(${CONIDIAD_WINDOWS_RUNTIME_MISSING_EXIT}) } catch { process.exit(${CONIDIAD_WINDOWS_RUNTIME_MISSING_EXIT}) }
      const server = path.join(slotDir, ${text(CONIDIAD_SERVER_ENTRY_FILENAME)})
      entry = fs.existsSync(server) ? server : path.join(slotDir, ${text(CONIDIAD_LAUNCHER_FILENAME)})
    }
    if (mode === 'clear-stop-request') {
      try { fs.unlinkSync(path.join(slotDir, ${text(CONIDIAD_STOP_REQUEST_FILENAME)})) } catch (error) { if (error.code !== 'ENOENT') process.exit(1) }
    }
    answer([
      [${text(CONIDIAD_WINDOWS_RUNTIME_MARKER)}, Buffer.from(runtime, 'utf8').toString('base64')].join(' '),
      [${text(CONIDIAD_WINDOWS_ENTRY_MARKER)}, Buffer.from(entry, 'utf8').toString('base64')].join(' '),
      ''
    ].join('\\n'))
  },

  // Never exits on its own: it lives as long as the client's exec channel or conidiad's socket.
  'stdio-bridge'(portArg) {
    conidiadStdioBridge(Number(portArg), 'base64')
  }
}

${CONIDIAD_STDIO_BRIDGE_FUNCTION}

${CONIDIAD_WINDOWS_HOST_STATE_OPS}
${CONIDIAD_WINDOWS_HOST_FENCE_OPS}
const run = Object.hasOwn(ops, op) ? ops[op] : null
if (!run) {
  process.stderr.write('unknown conidiad host op: ' + String(op) + '\\n')
  process.exit(64)
}
run(...args)
`

export const CONIDIAD_WINDOWS_HOST_SCRIPT_FILENAME = `conidiad-host-script-${createHash('sha256')
  .update(CONIDIAD_WINDOWS_HOST_SCRIPT)
  .digest('hex')
  .slice(0, 16)}.js`
