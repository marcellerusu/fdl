// Runs the cases in spec/report/, the reference for what the command prints, and the command itself.

import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import fc from 'fast-check'
import { openRunner } from '../src/browser.ts'
import { report } from '../src/report.ts'
import * as failures from './report/failures.ts'
import type { Case, Report } from './report/reports.ts'
import * as results from './report/results.ts'

let runner: Awaited<ReturnType<typeof openRunner>>
before(async () => void (runner = await openRunner()))
after(() => runner.close())

const html = (page: string) => `<!doctype html><body>${page}</body>`

/** `text` from its first line to its last, without the indentation that every line has. */
const dedent = (text: string) => {
  const lines = text.split('\n').filter((line) => line.trim())
  const all = Math.min(...lines.map((line) => line.search(/\S/)))
  return text.split('\n').map((line) => line.slice(all)).join('\n').trim()
}

const check = async ({ spec, page, options, files: [file, app] = ['app.fdl', 'app.html'], out }: Report) => {
  const all = { walks: 2, steps: 20, seed: 1, ...options }
  const ran = await runner.run(spec.trim(), file, html(page), all)
  assert.equal(report(ran, { spec: file, app, ...all }).text, dedent(out))
}

for (const [about, cases] of Object.entries<Record<string, Case>>({ results, failures }))
  describe(about, () => {
    for (const [name, c] of Object.entries(cases)) test(name, () => fc.assert(fc.asyncProperty(c, check), { numRuns: 20, includeErrorInReport: true }))
  })

// ---- the command: what it's given, and its exit code ---------------------------------------

const PAGE = '<p>x</p>'
const PASSES = 'behaviour b() { assert some(<p />) }'
const FAILS = 'behaviour b(s: text) { type s <input /> assert none(<p />) }'

/** Runs `npx tsx src/cli.ts` with the two files and `args`. */
const command = (spec: string, args: string[]) => {
  const dir = mkdtempSync(join(tmpdir(), 'fdl-'))
  writeFileSync(join(dir, 'app.fdl'), spec)
  writeFileSync(join(dir, 'app.html'), html(`${PAGE}<input>`))
  return shell('npx', ['tsx', 'src/cli.ts', join(dir, 'app.fdl'), join(dir, 'app.html'), ...args])
}
const shell = (name: string, args: string[]) =>
  new Promise<{ code: number; out: string; err: string }>((resolve) => execFile(name, args, (e, out, err) => resolve({ code: e ? Number(e.code) : 0, out, err })))

describe('the command', { concurrency: 4 }, () => {
  test('0: everything passed', async () => {
    assert.deepEqual(await command(PASSES, ['--walks', '3', '--steps', '4', '--seed', '5']), { code: 0, out: 'behaviours\n  ✓ b ×12\n\n3 walks, 12 steps, seed 5\n', err: '' })
  })

  test('20 walks of 20 steps, from a new seed each time', async () => {
    const [a, b] = await Promise.all([command(PASSES, []), command(PASSES, [])])
    assert.match(a.out, /×400\n\n20 walks, 400 steps, seed \d+\n$/)
    assert.notEqual(a.out, b.out)
  })

  test('1: something failed, and `rerun` gives the same failure', async () => {
    const all = await command(FAILS, ['--walks', '3', '--seed', '5'])
    const again = await shell('sh', ['-c', all.out.match(/rerun: (.*)/)![1]])
    const failure = (out: string) => out.slice(out.indexOf('failed'), out.lastIndexOf('\n\n'))
    assert.deepEqual([all.code, again.code], [1, 1])
    assert.equal(failure(again.out), failure(all.out))
  })

  test('1: something was never checked', async () => {
    const { code, out } = await command('behaviour b() where none(<p />) {}', ['--walks', '1', '--seed', '5'])
    assert.deepEqual([code, out], [1, 'behaviours\n  ? b ×0\n\nnever checked\n  ? b\n\n1 walk, 0 steps, seed 5\n'])
  })

  test('2: a mistake in the spec', async () => {
    const { code, out, err } = await command('behaviour b() { click nope() }', [])
    assert.deepEqual([code, out], [2, ''])
    assert.match(err, /app\.fdl:1: unknown pattern `nope`\n {4}behaviour b\(\) \{ click nope\(\) \}\n$/)
  })

  test('0: seed 0 is one too', async () => {
    assert.match((await command(PASSES, ['--walks', '1', '--seed', '0'])).out, /1 walk, 20 steps, seed 0\n$/)
  })

  test('2: a file is missing', async () => {
    for (const files of [[], ['app.fdl']]) {
      const { code, err } = await shell('npx', ['tsx', 'src/cli.ts', ...files])
      assert.equal(code, 2)
      assert.match(err, /^usage: /)
    }
  })

  for (const args of [['--runs', '3'], ['--walks', '0'], ['--steps', '0'], ['--steps', 'many'], ['--seed', '-1'], ['--seed', '1.5']])
    test(`2: ${args.join(' ')}`, async () => {
      const { code, out, err } = await command(PASSES, args)
      assert.deepEqual([code, out], [2, ''])
      assert.match(err, /usage: tsx src\/cli\.ts <app\.fdl> <app\.html> \[--walks N\] \[--steps N\] \[--seed N\] \[--debug\]\n$/)
    })
})
