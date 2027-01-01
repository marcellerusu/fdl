// How a case of what a spec does is run, in a real browser.

import assert from 'node:assert/strict'
import type { openRunner } from '../../src/browser.ts'
import type { Run } from './runs.ts'

export type Runner = Awaited<ReturnType<typeof openRunner>>

/** Runs a case from a fresh page a few times, one step each, so what's picked at random differs. */
export const check = async (runner: Runner, { spec, page, out }: Run, seed: number) => {
  const { results } = await runner.run(spec.trim(), 'a.fdl', `<!doctype html><body>${page}</body>`, { walks: 6, steps: 1, seed, shrink: false })
  const last = [...spec.matchAll(/\b(?:behaviour|invariant) (\w+)/g)].at(-1)![1]
  const its = results.filter((r) => r.decl === last)
  const passed = its.some((r) => r.passed > 0)
  const failures = its.flatMap((r) => r.failures).map((f) => ({ message: f.message, at: f.where.code, in: f.steps.map((s) => s.text) }))

  if (typeof out === 'object') {
    assert.ok(failures.length, `${last} should fail, and it ${passed ? 'passes' : 'never happens'}`)
    for (const failure of failures) assert.deepEqual(failure, out)
  } else {
    assert.deepEqual(results.flatMap((r) => r.failures.map((f) => `${r.name}: ${f.message}`)), [])
    assert.equal(passed ? 'passes' : 'never', out)
  }
}
