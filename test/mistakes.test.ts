// Runs the cases in test/mistakes/, the reference for the mistakes that are found in a spec before it runs.

import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import fc from 'fast-check'
import { compile } from '../src/lang/compile.ts'
import * as calls from './mistakes/calls.ts'
import type { Case, Fine, Mistake } from './mistakes/mistake.ts'
import * as names from './mistakes/names.ts'
import * as patterns from './mistakes/patterns.ts'
import * as statements from './mistakes/statements.ts'
import * as values from './mistakes/values.ts'

const check = ({ spec, message, at }: Mistake | Fine) => {
  const src = spec.trim()
  let found: string | null = null
  try {
    compile(src, 'a.fdl')
  } catch (e) {
    found = (e as Error).message
  }
  const line = src.split('\n').findIndex((line) => line.trim() === at) + 1
  assert.equal(found, message === null ? null : `a.fdl:${line}: ${message}\n    ${at}`)
}

// what those in its syntax say is in test/syntax/. They get the file and the line too
test('a mistake in the syntax', () =>
  assert.throws(() => compile('behaviour b() {\n  click\n}', 'a.fdl'), { message: 'a.fdl:3:1: expected a pattern, found "}"\n    }' }))

for (const [about, cases] of Object.entries<Record<string, Case>>({ names, calls, values, patterns, statements }))
  describe(about, () => {
    for (const [name, c] of Object.entries(cases)) test(name, () => fc.assert(fc.property(c, check), { includeErrorInReport: true }))
  })
