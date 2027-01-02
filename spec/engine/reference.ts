// The page of what a spec does: each case as one example, with the page it runs on and what happens.

import type { Law } from '../holes.ts'
import { anyOf, dedent, exampleOf, isLaw, lawOf, marked, type Example } from '../reference/examples.ts'
import { code, escape, link, pageOf, sides, type Case } from '../reference/html.ts'
import { idOf, syntaxOf } from '../syntax/reference.ts'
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

const shown = ({ spec, page, out }: Run) =>
  `${sides({ fdl: marked(spec, typeof out === 'object' ? out.at : null), html: escape(dedent(page)) })}\n${outcome(out)}`

/** A case about any pattern: what's true of it, and then each kind of pattern, with the page it's on if that depends on it. */
const aboutAny = (x: Example<Run>) => {
  const any = anyOf(x, (name) => `HTML that fits ⟨${name}⟩`)
  if (!any) return null
  const { template, slots } = any
  const holes = (html: string) => html.replace(/⟨[^⟩]+⟩/g, (hole) => `<i>${hole}</i>`)
  const lists = slots.map(({ name, kinds }) => {
    const pages = kinds.some(({ example }) => example.page !== template.page)
    const rows = kinds.map(({ kind, source, example }) => {
      const id = idOf(kind)
      return `<dt>${id ? link(id) : ''}</dt><dd>${code(source)}</dd>${pages ? `<dd>${code(dedent(example.page))}</dd>` : ''}`
    })
    return `<p>for any <i>⟨${escape(name)}⟩</i>, like</p>\n<dl${pages ? ' class="kinds"' : ''}>${rows.join('\n')}</dl>`
  })
  return { body: `${holes(shown(template))}\n${lists.join('\n')}`, specs: slots.flatMap(({ kinds }) => kinds.map(({ example }) => example.spec)) }
}

const caseOf = (id: string, title: string, x: Example<Run>): Case => {
  const any = aboutAny(x)
  if (any) return { id, title, body: any.body, uses: [...new Set(any.specs.flatMap((spec) => syntaxOf(spec)))] }
  const { example, others, holes } = exampleOf(x)
  return {
    id,
    title,
    body: `${shown(example)}\n${holes}`,
    uses: [...new Set([example, ...others].flatMap(({ spec }) => syntaxOf(spec)))],
  }
}

export const page = () => pageOf('engine', files, (id, name, x) => [isLaw(x) ? lawOf(id, x) : caseOf(id, name, x)])
