// One readable example of a case whose holes are worked with (`n + 1`), so they can't be shown as holes.

import fc from 'fast-check'
import type { Holes, Law } from '../holes.ts'
import { code, escape, sides, type Case } from './html.ts'

/** A case, whatever its holes are. */
export type Example<Out> = { where: Record<string, fc.Arbitrary<unknown>>; make: (holes: any) => Out }

/** A few of what goes in a hole, always the same ones: its `examples`, if what the tests try isn't easy to read. */
export const like = (x: fc.Arbitrary<unknown>) => {
  const examples = new Set(fc.sample('examples' in x ? (x.examples as typeof x) : x, { seed: 1, numRuns: 30 }).map(String).filter((text) => text !== ''))
  return `like ${[...examples].slice(0, 4).map(code).join(' ')}`
}

/** What a hole can have: all of it, if it's only a few. Always in the same order. */
export const valuesOf = (x: fc.Arbitrary<unknown>, seed = 1) => {
  const values = [...new Set(fc.sample(x, { seed, numRuns: 1000 }))]
  const few = values.length <= 20
  return { values: few && values.every((value) => typeof value === 'number') ? values.sort((a, b) => a - b) : values, few }
}

// one that's easy to follow: 0 and 1 hide what's calculated, and made-up texts are mostly punctuation
const readable = ({ values, few }: ReturnType<typeof valuesOf>) =>
  values.find((value) => (typeof value === 'number' ? value > 1 && value < 100 : !few && typeof value === 'string' && /^\w[a-z]+$/.test(value))) ?? values[0]

/** A value. Texts are in quotes if something in them wouldn't show. */
export const show = (value: unknown) => code(typeof value === 'string' && (value === '' || value !== value.trim() || /[\n\t]| {2}/.test(value)) ? JSON.stringify(value) : String(value))

type Hole = ReturnType<typeof valuesOf> & { name: string; value: unknown }

const row = ({ name, value, values, few }: Hole) => {
  const others = values.filter((it) => it !== value)
  return `<dt>${name} = ${show(value)}</dt><dd>${few ? `or ${others.map(show).join(' ')}` : `or any other, like ${others.slice(0, 3).map(show).join(' ')}`}</dd>`
}
const list = (holes: Hole[]) => (holes.length ? `<dl>${holes.map(row).join('\n')}</dl>` : '')

// numbers are all alike, so they aren't worth an example each
const isListed = ({ few, value }: Hole) => few && typeof value !== 'number'

/** An example, and `others` with each other value of the holes that only have a few. `holes` says what else could be in it, and `rest` only what `others` doesn't. */
export const exampleOf = <Out>({ where, make }: Example<Out>) => {
  const holes = Object.entries(where)
    .map(([name, x], i) => ({ name, ...valuesOf(x, i + 1) }))
    .map((hole) => ({ ...hole, value: readable(hole) }))
  const chosen = Object.fromEntries(holes.map(({ name, value }) => [name, value]))
  return {
    example: make(chosen),
    others: holes.filter(isListed).flatMap(({ name, values }) => values.map((value) => make({ ...chosen, [name]: value }))),
    holes: list(holes),
    rest: list(holes.filter((hole) => !isListed(hole))),
  }
}

/** Text from a template in the source, without the indentation and the empty lines around it. */
export const dedent = (text: string) => {
  const lines = text.replace(/^(\s*\n)+|\s+$/g, '').split('\n')
  const indents = lines.filter((line) => line.trim()).map((line) => line.length - line.trimStart().length)
  return lines.map((line) => line.slice(Math.min(...indents))).join('\n')
}

/** A spec, with the line that it's about marked. */
export const marked = (spec: string, at: string | null) =>
  dedent(spec)
    .split('\n')
    .map((line) => (line.trim() === at ? `<mark>${escape(line)}</mark>` : escape(line)))
    .join('\n')

/** What's different in the same example with other values: the lines that changed, and what's said about it if that did too. */
export const changes = (example: { text: string; says?: string | null }, others: { text: string; says?: string | null }[]) => {
  const same = new Set(dedent(example.text).split('\n'))
  const rows = others.flatMap(({ text, says }) => {
    const lines = dedent(text).split('\n').filter((line) => !same.has(line))
    return lines.length ? [`<li>or ${code(lines.map((line) => line.trim()).join('\n'))}${says && says !== example.says ? `<p class="mistake">${escape(says)}</p>` : ''}</li>`] : []
  })
  return rows.length ? `<ul class="changes">${[...new Set(rows)].join('\n')}</ul>` : ''
}

/** What goes in each hole. Those with the same are on one line. */
export const holesOf = (where: Holes, nameOf: (name: string) => string, what: (x: fc.Arbitrary<unknown>) => string) => {
  const rows = [...new Set(Object.values(where))].map((x) => {
    const names = Object.keys(where).filter((name) => where[name] === x)
    return `<dt>${names.map(nameOf).join(' ')}</dt><dd>${what(x)}</dd>`
  })
  return rows.length ? `<dl>${rows.join('\n')}</dl>\n` : ''
}

/** What a law says, what it's about, and what it's tried with. */
export const lawOf = (id: string, { says, where, example }: Law<any, any>): Case => ({
  id,
  title: says,
  body: `${example ? sides(Object.fromEntries(Object.entries(example).map(([name, text]) => [name, escape(dedent(text))]))) : ''}<p>for any</p>\n${holesOf(where, (name) => name, like)}`,
})

export const isLaw = (x: unknown): x is Law<any, any> => typeof x === 'object' && x !== null && 'says' in x
