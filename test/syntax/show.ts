// Prints samples of a syntax case, to read its AST whole: npx tsx test/syntax/show.ts <case> [how many]

import { inspect } from 'node:util'
import fc from 'fast-check'
import * as patterns from './patterns.ts'
import type { Case } from './syntax.ts'
import * as types from './types.ts'
import * as values from './values.ts'

const { mistakes: _, ...typeCases } = types
const { mistakes: __, literalMistakes: ___, ...patternCases } = patterns
const { mistakes: ____, order: _____, chars: ______, ...valueCases } = values
const cases: Record<string, Case> = { ...typeCases, ...valueCases, ...patternCases }

const [name, count = '1'] = process.argv.slice(2)
if (!Object.hasOwn(cases, name ?? '') || !(Number(count) >= 1)) {
  console.error(`usage: npx tsx test/syntax/show.ts <case> [how many]\ncases: ${Object.keys(cases).join(', ')}`)
  process.exit(1)
}
for (const pair of fc.sample(cases[name], Number(count))) console.log(`${pair.in}\n${inspect(pair.out, { depth: null, colors: process.stdout.isTTY })}\n`)
