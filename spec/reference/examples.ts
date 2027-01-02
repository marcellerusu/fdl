// One readable example of a case whose holes are worked with (`n + 1`), so they can't be shown as holes.

import fc from 'fast-check'
import type { Holes, Law } from '../holes.ts'
import { Later } from '../syntax/syntax.ts'
import { code, escape, sides, type Case } from './html.ts'

/** A case, whatever its holes are. */
export type Example<Out> = { holes: Record<string, fc.Arbitrary<unknown>>; make: (holes: any) => Out }

type Any = fc.Arbitrary<unknown>
/** The same, but easy to read: with the `examples` of what's in it, however deep. */
const easy = (x: Any): Any =>
  'examples' in x ? (x.examples as Any)
  : x instanceof Later ? easy(x.last)
  : 'of' in x ? fc.oneof(...(x.of as Any[]).map(easy))
  : 'make' in x ? fc.record(Object.fromEntries(Object.entries((x as Any & Example<unknown>).holes).map(([name, of]) => [name, easy(of)]))).map((x as Any & Example<unknown>).make)
  : x

// syntax is its source
const isSyntax = (value: unknown): value is { in: string } => typeof value === 'object' && value !== null && 'in' in value
const textOf = (value: unknown) => (isSyntax(value) ? value.in : String(value))

/** A few of what goes in a hole, always the same ones: its `examples`, if what the tests try isn't easy to read. */
export const like = (x: fc.Arbitrary<unknown>) => {
  const examples = new Set(fc.sample('examples' in x ? (x.examples as typeof x) : x, { seed: 1, numRuns: 30 }).map(String).filter((text) => text !== ''))
  return `like ${[...examples].slice(0, 4).map(code).join(' ')}`
}

/** What a hole can have: all of it, if it's only a few. Always in the same order. */
export const valuesOf = (x: fc.Arbitrary<unknown>, seed = 1) => {
  const values = [...new Map(fc.sample(x, { seed, numRuns: 1000 }).map((value) => [isSyntax(value) ? value.in : value, value])).values()]
  const few = values.length <= 20
  return { values: few && values.every((value) => typeof value === 'number') ? values.sort((a, b) => a - b) : values, few }
}

// one that's easy to follow: 0 and 1 hide what's calculated, and made-up texts are mostly punctuation
const readable = ({ values, few }: ReturnType<typeof valuesOf>) =>
  values.find((value) => (isSyntax(value) ? value.in.length > 20 && value.in.length < 50 : typeof value === 'number' ? value > 1 && value < 100 : !few && typeof value === 'string' && /^\w[a-z]+$/.test(value))) ?? values[0]

/** A value. Texts are in quotes if something in them wouldn't show. */
export const show = (value: unknown) => code(typeof value === 'string' && (value === '' || value !== value.trim() || /[\n\t]| {2}/.test(value)) ? JSON.stringify(value) : textOf(value))

type Hole = ReturnType<typeof valuesOf> & { name: string; value: unknown }

const row = ({ name, value, values, few }: Hole) => {
  const others = values.filter((it) => it !== value)
  return `<dt>${name} = ${show(value)}</dt><dd>${few ? `or ${others.map(show).join(' ')}` : `or any other, like ${others.slice(0, 3).map(show).join(' ')}`}</dd>`
}
const list = (holes: Hole[]) => (holes.length ? `<dl>${holes.map(row).join('\n')}</dl>` : '')

// numbers are all alike, so they aren't worth an example each
const isListed = ({ few, value }: Hole) => few && typeof value !== 'number'

/** An example, and `others` with each other value of the holes that only have a few. `holes` says what else could be in it, and `rest` only what `others` doesn't. */
export const exampleOf = <Out>({ holes: of, make }: Example<Out>) => {
  const holes = Object.entries(of)
    .map(([name, x], i) => ({ name, ...valuesOf(easy(x), i + 1) }))
    .map((hole) => ({ ...hole, value: readable(hole) }))
  const chosen = Object.fromEntries(holes.map(({ name, value }) => [name, value]))
  return {
    example: make(chosen),
    others: holes.filter(isListed).flatMap(({ name, values }) => values.map((value) => make({ ...chosen, [name]: value }))),
    holes: list(holes),
    rest: list(holes.filter((hole) => !isListed(hole))),
  }
}

// ---- a case about any syntax: it has a hole, and not only an example ----------------------

type Syntax = { in: string; out: unknown }
type Slot = { name: string; of: Any }
const hasHoles = (x: Any): x is Any & Example<unknown> => 'make' in x
const isChoice = (x: Any): x is Any & { of: Any[] } => 'of' in x && Array.isArray(x.of)

const firstOf = (x: Any) => readable(valuesOf(easy(x)))
const isAnySyntax = (x: Any) => isSyntax(firstOf(x))

/** The holes that any syntax goes in, also those of the syntax in a hole. */
const slotsOf = (holes: Holes): Slot[] =>
  Object.entries(holes).flatMap(([name, x]) => (!isAnySyntax(x) ? [] : hasHoles(x) ? slotsOf(x.holes) : [{ name, of: x }]))

const fill = <Out>({ holes, make }: Example<Out>, slots: Record<string, unknown>): Out =>
  make(Object.fromEntries(Object.entries(holes).map(([name, x]) => [name, !isAnySyntax(x) ? valuesOf(x).values[0] : hasHoles(x) ? fill(x, slots) : slots[name]])))

/** What can be in a hole, each on its own. */
const kindsOf = (x: Any): Any[] => (isChoice(x) ? x.of.flatMap(kindsOf) : [x])

/**
 * A case with its holes left as they are, and an example of each kind of syntax that goes in them. Nothing, if it has no hole
 * for any syntax. In its AST, a hole is a text, which says `standsFor`.
 */
export const anyOf = <Out>(x: Example<Out>, standsFor: (name: string) => string) => {
  const slots = slotsOf(x.holes)
  if (!slots.length) return null
  const first = Object.fromEntries(slots.map(({ name, of }) => [name, firstOf(of)]))
  return {
    template: fill(x, Object.fromEntries(slots.map(({ name }) => [name, { in: `⟨${name}⟩`, out: { kind: 'str', v: standsFor(name) } }]))),
    slots: slots.map(({ name, of }) => ({
      name,
      kinds: kindsOf(of).map((kind) => {
        const syntax = firstOf(kind) as Syntax
        return { kind, source: syntax.in, example: fill(x, { ...first, [name]: syntax }) }
      }),
    })),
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
