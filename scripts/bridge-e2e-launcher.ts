#!/usr/bin/env bun
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'

function controlRootFromArgv(argv: string[]): string {
  if (argv.length !== 2 || argv[0] !== '--control-root' || !isAbsolute(argv[1]!)) {
    throw new Error('invalid-launch')
  }
  return realpathSync(argv[1]!)
}

function boundNodeRuntime(controlRoot: string): string {
  const manifestPath = join(controlRoot, 'control', 'mobile-node-runtime.json')
  if (lstatSync(manifestPath).isSymbolicLink() || !statSync(manifestPath).isFile() || (statSync(manifestPath).mode & 0o077) !== 0) {
    throw new Error('invalid-node-runtime')
  }
  const raw = JSON.parse(readFileSync(manifestPath, 'utf8')) as unknown
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).sort().join(',') !== 'nodePath,nodeSha256,v') {
    throw new Error('invalid-node-runtime')
  }
  const manifest = raw as { v?: unknown; nodePath?: unknown; nodeSha256?: unknown }
  if (manifest.v !== 1 || typeof manifest.nodePath !== 'string' || !isAbsolute(manifest.nodePath) ||
      typeof manifest.nodeSha256 !== 'string' || !/^[0-9a-f]{64}$/u.test(manifest.nodeSha256)) {
    throw new Error('invalid-node-runtime')
  }
  const nodePath = realpathSync(manifest.nodePath)
  if (!statSync(nodePath).isFile()) throw new Error('invalid-node-runtime')
  const actualSha256 = createHash('sha256').update(readFileSync(nodePath)).digest('hex')
  if (actualSha256 !== manifest.nodeSha256) throw new Error('invalid-node-runtime')
  return nodePath
}

let controlRoot: string
let nodePath: string
try {
  controlRoot = controlRootFromArgv(process.argv.slice(2))
  nodePath = boundNodeRuntime(controlRoot)
} catch {
  process.stderr.write('{"event":"launcher-rejected","code":"INVALID_NODE_RUNTIME"}\n')
  process.exit(2)
}

const repositoryRoot = resolve(import.meta.dir, '..')
const child = spawnSync(
  nodePath,
  ['--import', 'tsx', join(repositoryRoot, 'scripts', 'bridge-e2e.ts'), ...process.argv.slice(2)],
  { cwd: join(repositoryRoot, 'packages', 'client-core'), stdio: 'inherit' },
)
process.exitCode = child.status ?? 2
