// The page of what a spec does: each case as one example, with the page it runs on and what happens.

import type { Law } from '../holes.ts'
import { dedent, exampleOf, isLaw, lawOf, marked, type Example } from '../reference/examples.ts'
import { code, escape, pageOf, sides, type Case } from '../reference/html.ts'
import { syntaxOf } from '../syntax/reference.ts'
import * as behaviours from './behaviours.ts'
import * as conditions from './conditions.ts'
import * as elements from './elements.ts'
import * as invariants from './invariants.ts'
import * as laws from './laws.ts'
import type { Run } from './runs.ts'

const files: Record<string, Record<string, Example<Run> | Law<any, any>>> = { elements, conditions, behaviours, invariants, laws }

const outcome = (out: Run['out']) =>
  out === 'passes' ? '<p class="passes">passes</p>'
  : out === 'never' ? '<p class="never">never happens</p>'
  : `<p class="mistake">${escape(out.message)}</p>\n<p class="in">in ${out.in.map(code).join(' › ')}</p>`

const caseOf = (id: string, title: string, x: Example<Run>): Case => {
  const { example, others, holes } = exampleOf(x)
  const { spec, page, out } = example
  return {
    id,
    title,
    body: `${sides({ fdl: marked(spec, typeof out === 'object' ? out.at : null), html: escape(dedent(page)) })}\n${outcome(out)}\n${holes}`,
    uses: [...new Set([example, ...others].flatMap(({ spec }) => syntaxOf(spec)))],
  }
}

export const page = () => pageOf('engine', files, (id, name, x) => [isLaw(x) ? lawOf(id, x) : caseOf(id, name, x)])
