// Prints samples of a syntax case, to read its AST whole: npx tsx spec/syntax/show.ts <case> [how many]. Some are in
// two files: value_patterns/and

import { inspect } from 'node:util'
import fc from 'fast-check'
import * as behaviour from './behaviour.ts'
import * as binds from './binds.ts'
import * as conditions from './conditions.ts'
import * as invariant from './invariant.ts'
import * as element_patterns from './element_patterns.ts'
import * as pattern_definitions from './pattern_definitions.ts'
import type { Case } from './syntax.ts'
import * as value_patterns from './value_patterns.ts'
import * as values from './values.ts'

// the other exports are mistakes and the like
const isCase = (entry: [string, unknown]): entry is [string, Case] => entry[1] instanceof fc.Arbitrary
const files: Record<string, Record<string, unknown>> = { values, value_patterns, binds, element_patterns, conditions, pattern_definitions, invariant, behaviour }
const cases = Object.entries(files).flatMap(([file, exports]) =>
  Object.entries(exports).filter(isCase).filter(([name]) => name !== 'chars').map(([name, c]) => ({ name, id: `${file}/${name}`, c })),
)

const [asked, count = '1'] = process.argv.slice(2)
const found = cases.filter(({ name, id }) => asked === name || asked === id)
if (found.length !== 1 || !(Number(count) >= 1)) {
  console.error(`usage: npx tsx spec/syntax/show.ts <case> [how many]\ncases: ${(found.length ? found : cases).map(({ id }) => id).join(', ')}`)
  process.exit(1)
}
for (const pair of fc.sample(found[0].c, Number(count))) console.log(`${pair.in}\n${inspect(pair.out, { depth: null, colors: process.stdout.isTTY })}\n`)
