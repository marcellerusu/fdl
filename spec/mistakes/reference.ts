// The page of the mistakes in a spec: each case as one example, with the message, and what changes with other values.

import { changes, exampleOf, marked, type Example } from '../reference/examples.ts'
import { escape, pageOf, sides, type Case } from '../reference/html.ts'
import { syntaxOf } from '../syntax/reference.ts'
import * as calls from './calls.ts'
import type { Fine, Mistake } from './mistake.ts'
import * as names from './names.ts'
import * as patterns from './patterns.ts'
import * as statements from './statements.ts'
import * as values from './values.ts'

const files: Record<string, Record<string, Example<Mistake | Fine>>> = { names, calls, values, patterns, statements }

const caseOf = (id: string, title: string, x: Example<Mistake | Fine>): Case => {
  const { example, others, rest } = exampleOf(x)
  const { spec, message, at } = example
  const said = message === null ? '<p class="passes">no mistake</p>' : `<p class="mistake">${escape(message)}</p>`
  const textOf = ({ spec, message }: Mistake | Fine) => ({ text: spec, says: message })
  return {
    id,
    title,
    body: `${sides({ fdl: marked(spec, at) })}\n${said}\n${changes(textOf(example), others.map(textOf))}
${rest}`,
    uses: [...new Set([example, ...others].flatMap(({ spec }) => syntaxOf(spec)))],
  }
}

export const page = () => pageOf('mistakes', files, (...args) => [caseOf(...args)])
