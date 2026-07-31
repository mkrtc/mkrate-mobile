import { createHash } from 'node:crypto'
import { afterAll, describe, expect, test } from 'bun:test'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'

const roots: string[] = []
const repositoryRoot = resolve(import.meta.dir, '../../..')

function secureRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'bridge-mobile-launcher-'))
  chmodSync(root, 0o700)
  for (const area of ['secrets', 'state', 'control', 'logs', 'evidence']) {
    mkdirSync(join(root, area), { mode: 0o700 })
  }
  roots.push(root)
  return root
}

function secureFile(path: string, content: string): void {
  writeFileSync(path, content, { mode: 0o600 })
  chmodSync(path, 0o600)
}

function nodeRuntimeManifest(): { v: 1; nodePath: string; nodeSha256: string } {
  const discovered = Bun.which('node')
  if (!discovered) throw new Error('Node executable unavailable')
  const nodePath = realpathSync(discovered)
  return { v: 1, nodePath, nodeSha256: createHash('sha256').update(readFileSync(nodePath)).digest('hex') }
}

function writeNodeRuntimeManifest(controlRoot: string): void {
  secureFile(join(controlRoot, 'control', 'mobile-node-runtime.json'), `${JSON.stringify(nodeRuntimeManifest())}\n`)
}

function runMobileLauncher(controlRoot: string, env: Record<string, string | undefined> = process.env) {
  return Bun.spawnSync([
    process.execPath,
    'run',
    'bridge:e2e',
    '--',
    '--control-root',
    controlRoot,
  ], {
    cwd: repositoryRoot,
    stdin: Buffer.from(''),
    stdout: 'pipe',
    stderr: 'pipe',
    env: { ...env, CRAFT_DEBUG: 'false' },
  })
}

afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

describe('Mobile Bridge E2E exact Node launcher', () => {
  test('rejects absent, malformed, mismatched, symlinked, insecure, and non-file manifests without stdout', () => {
    const cases: Array<(controlRoot: string) => void> = [
      () => {},
      controlRoot => secureFile(join(controlRoot, 'control', 'mobile-node-runtime.json'), '{"v":1,"unknown":true}\n'),
      controlRoot => secureFile(join(controlRoot, 'control', 'mobile-node-runtime.json'), `${JSON.stringify({ ...nodeRuntimeManifest(), nodeSha256: '0'.repeat(64) })}\n`),
      controlRoot => secureFile(join(controlRoot, 'control', 'mobile-node-runtime.json'), `${JSON.stringify({ ...nodeRuntimeManifest(), nodePath: join(controlRoot, 'missing-node') })}\n`),
      controlRoot => {
        const target = join(controlRoot, 'control', 'node-target.json')
        secureFile(target, `${JSON.stringify(nodeRuntimeManifest())}\n`)
        symlinkSync(target, join(controlRoot, 'control', 'mobile-node-runtime.json'))
      },
      controlRoot => {
        writeNodeRuntimeManifest(controlRoot)
        chmodSync(join(controlRoot, 'control', 'mobile-node-runtime.json'), 0o644)
      },
      controlRoot => mkdirSync(join(controlRoot, 'control', 'mobile-node-runtime.json'), { mode: 0o700 }),
    ]
    for (const arrange of cases) {
      const controlRoot = secureRoot()
      arrange(controlRoot)
      const run = runMobileLauncher(controlRoot)
      expect(run.exitCode).not.toBe(0)
      expect(run.stdout.toString()).toBe('')
      expect(run.stderr.toString().endsWith('{"event":"launcher-rejected","code":"INVALID_NODE_RUNTIME"}\n')).toBe(true)
    }
  })

  test('executes the manifest-bound absolute Node and ignores a PATH shadow', () => {
    const controlRoot = secureRoot()
    writeNodeRuntimeManifest(controlRoot)
    const shadowDirectory = join(controlRoot, 'state', 'shadow-bin')
    mkdirSync(shadowDirectory, { mode: 0o700 })
    const shadowMarker = join(controlRoot, 'state', 'shadow-node-ran')
    const shadowNode = join(shadowDirectory, process.platform === 'win32' ? 'node.cmd' : 'node')
    if (process.platform === 'win32') {
      secureFile(shadowNode, `@echo shadow>${shadowMarker}\r\n@exit /b 99\r\n`)
    } else {
      secureFile(shadowNode, `#!/bin/sh\nprintf shadow > '${shadowMarker}'\nexit 99\n`)
      chmodSync(shadowNode, 0o700)
    }

    const run = runMobileLauncher(controlRoot, {
      ...process.env,
      PATH: `${shadowDirectory}${delimiter}${process.env.PATH ?? ''}`,
    })
    expect(run.exitCode).toBe(0)
    expect(run.stdout.toString()).toBe('')
    expect(run.stderr.toString()).not.toContain('INVALID_NODE_RUNTIME')
    expect(existsSync(shadowMarker)).toBe(false)
  })
})
