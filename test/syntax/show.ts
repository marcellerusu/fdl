// Prints samples of a syntax case, to read its AST whole: npx tsx test/syntax/show.ts <case> [how many]

import { inspect } from 'node:util'
import fc from 'fast-check'
import * as behaviour from './behaviour.ts'
import * as binds from './binds.ts'
import * as conditions from './conditions.ts'
import * as invariant from './invariant.ts'
import * as patterns from './patterns.ts'
import type { Case } from './syntax.ts'
import * as types from './types.ts'
import * as values from './values.ts'

// the other exports are mistakes and the like
const isCase = (entry: [string, unknown]): entry is [string, Case] => entry[1] instanceof fc.Arbitrary
const exports: Record<string, unknown> = { ...types, ...binds, ...values, ...patterns, ...conditions, ...invariant, ...behaviour }
const cases = Object.fromEntries(Object.entries(exports).filter(isCase).filter(([name]) => name !== 'chars'))

const [name, count = '1'] = process.argv.slice(2)
if (!Object.hasOwn(cases, name ?? '') || !(Number(count) >= 1)) {
  console.error(`usage: npx tsx test/syntax/show.ts <case> [how many]\ncases: ${Object.keys(cases).join(', ')}`)
  process.exit(1)
}
for (const pair of fc.sample(cases[name], Number(count))) console.log(`${pair.in}\n${inspect(pair.out, { depth: null, colors: process.stdout.isTTY })}\n`)
