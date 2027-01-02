// The page of the syntax: each case as a template, with links from its holes to what goes in them.

import { inspect } from 'node:util'
import fc from 'fast-check'
import { parse, parseAs } from '../../src/lang/parser.ts'
import type { Holes } from '../holes.ts'
import { holesOf, isLaw, lawOf, like, valuesOf } from '../reference/examples.ts'
import { code, escape, link, namesIn, pageOf, type Case } from '../reference/html.ts'
import * as behaviour from './behaviour.ts'
import * as binds from './binds.ts'
import * as conditions from './conditions.ts'
import * as invariant from './invariant.ts'
import * as joins from './joins.ts'
import * as laws from './laws.ts'
import * as loops from './loops.ts'
import * as element_patterns from './element_patterns.ts'
import * as pattern_definitions from './pattern_definitions.ts'
import * as syntax from './syntax.ts'
import { Later, type Pair } from './syntax.ts'
import * as value_patterns from './value_patterns.ts'
import * as values from './values.ts'

type Any = fc.Arbitrary<unknown>
type Template = Any & { holes: Record<string, Any>; make: (holes: Record<string, unknown>) => Pair }
type Choice = Any & { of: Any[] }
const isTemplate = (x: Any): x is Template => 'make' in x
/** What's in a hole, if it's defined further down. */
const itself = (x: Any): Any => (x instanceof Later ? x.of() : x)
const isChoice = (x: Any): x is Choice => 'of' in x

// each after those it uses
const files: Record<string, Record<string, unknown>> = { syntax, values, joins, loops, value_patterns, binds, element_patterns, conditions, pattern_definitions, invariant, behaviour, laws }

// what can be linked to, in the order of the source
const ids = new Map<unknown, string>()
for (const [file, exports] of Object.entries(files))
  for (const name of namesIn(new URL(`./${file}.ts`, import.meta.url)).flatMap(({ names }) => names)) if (exports[name] instanceof fc.Arbitrary) ids.set(exports[name], `syntax/${file}/${name}`)

/** The id of a case, or of the one it was made from. */
export const idOf = (x: unknown): string | undefined => ids.get(x) ?? (typeof x === 'object' && x !== null && 'from' in x ? idOf(x.from) : undefined)

// ---- a case --------------------------------------------------------------------

/** A hole filled in with its own name, which works as source, as an AST and as text. */
const hole = (name: string, of: Any) => {
  const text = `⟨${name}⟩`
  return { of, in: text, out: { of, [inspect.custom]: () => text }, toString: () => text, [inspect.custom]: () => text }
}
const filled = ({ holes, make }: Template) => make(Object.fromEntries(Object.entries(holes).map(([name, of]) => [name, hole(name, itself(of))])))

const ast = (out: unknown) => `<pre class="ast">${escape(inspect(out, { depth: null, breakLength: 100 }))}</pre>`

/** What goes in a hole: a link, if it has a name. */
const what = (of: Any): string => {
  const x = itself(of)
  if (x === syntax.unknown) return link(ids.get(x)!, 'anything')
  const id = idOf(x)
  if (id) return ids.has(x) ? link(id) : `${link(id)} of ${[...new Set(Object.values((x as { given?: Holes }).given!).map(what))].join(', ')}`
  if (isChoice(x)) return x.of.map(what).join(' | ')
  if (isTemplate(x)) return code(String(filled(x).in))
  return like(x)
}

const template = (x: Template) => {
  const { in: src, out } = filled(x)
  const source = escape(String(src)).replace(/⟨(\w+)⟩/g, (text, name) => {
    const id = idOf(itself(x.holes[name]))
    return id && itself(x.holes[name]) !== syntax.unknown ? link(id, text) : `<i>${text}</i>`
  })
  return `<pre>${source}</pre>\n${holesOf(x.holes, (name) => `⟨${name}⟩`, what)}${ast(out)}`
}

// ---- what a file exports ---------------------------------------------------------

/** The cases in an export: one, or one for each thing in a list of mistakes or of what goes first. */
const cases = (id: string, title: string, x: unknown): Case[] => {
  if (isLaw(x)) return [lawOf(id, x)]
  if (x instanceof fc.Arbitrary) {
    const body = x === syntax.unknown ? '<p>anything: what uses the case says what</p>' : isTemplate(x) ? template(x) : isChoice(x) ? `<p>${x.of.map(what).join(' | ')}</p>` : `<p>${like(x)}</p>`
    return [{ id, title, body }]
  }
  if (Array.isArray(x)) return [{ id, title, body: `<p>${x.map(code).join(' ')}</p>` }]
  if (typeof x !== 'object' || x === null) return []
  // what goes in the holes of several
  if (Object.values(x).every((it) => it instanceof fc.Arbitrary)) return [{ id, title, body: holesOf(x as Holes, (name) => `⟨${name}⟩`, what) }]
  return Object.entries(x as Record<string, string | Pair>).map(([key, it]) =>
    typeof it === 'string'
      ? { id: `${id}/${key}`, title: key || '(nothing)', body: `<p class="mistake">${escape(it)}</p>` }
      : { id: `${id}/${key}`, title: key, body: `<pre>${escape(it.in)}</pre>\n${ast(it.out)}` },
  )
}

export const page = () => pageOf('syntax', files, cases)

// ---- which syntax a spec uses ------------------------------------------------------

type Node = Record<string, unknown>
const isNode = (x: unknown): x is Node => typeof x === 'object' && x !== null && !Array.isArray(x)
const isHole = (x: unknown): x is { of: Any } => isNode(x) && inspect.custom in x

/** The kinds of node that can go in a hole, or null if it's for a name or the like. */
const kinds = (x: Any, outside: Any[] = []): Set<unknown> | null => {
  const of = itself(x)
  if (outside.includes(of)) return null // it can have itself inside, which adds nothing
  const inside = [...outside, of]
  if (isChoice(of)) {
    const all = of.of.map((it) => kinds(it, inside)).filter((it) => it !== null)
    return all.length ? new Set(all.flatMap((it) => [...it])) : null
  }
  if (!isTemplate(of)) return null
  const { out } = filled(of)
  if (Array.isArray(out)) return null
  return isHole(out) ? kinds(out.of, inside) : new Set([(out as Node).kind])
}

// one of a few words, like `nat`, only has those
const words = (of: Any) => {
  const all = ids.has(of) ? null : valuesOf(of)
  return all?.few ? new Set(all.values) : null
}

const known = new Map<Any, { kinds: Set<unknown> | null; words: Set<unknown> | null }>()
const holds = ({ of }: { of: Any }, x: unknown) => {
  if (!known.has(of)) known.set(of, { kinds: kinds(of), words: kinds(of) ? null : words(of) })
  const { kinds: its, words: only } = known.get(of)!
  if (of === syntax.word) return !syntax.RESERVED.includes(x as string)
  return its ? isNode(x) && its.has(x.kind) : (only?.has(x) ?? true)
}

const shapes = [...ids].flatMap(([x, id]) => {
  const out = isTemplate(x as Any) ? filled(x as Template).out : null
  return isNode(out) && !isHole(out) ? [{ id, out }] : []
})

/** The same but for what's in the holes. */
const exact = (shape: unknown, x: unknown): boolean =>
  isHole(shape) ? holds(shape, x)
  : Array.isArray(shape) ? Array.isArray(x) && x.length === shape.length && shape.every((it, i) => exact(it, x[i]))
  : isNode(shape) ? isNode(x) && Object.keys(shape).every((key) => exact(shape[key], x[key]))
  : shape === x

/** How much a shape says, outside its holes. */
const size = (shape: unknown): number => (isHole(shape) ? 0 : 1 + (typeof shape === 'object' && shape !== null ? Object.values(shape).reduce<number>((sum, it) => sum + size(it), 0) : 0))

const average = (all: number[]) => all.reduce((sum, it) => sum + it, 0) / all.length

/** How much of a shape is in `x`, up to 1. A list that's empty in only one of them counts against it, and more if it's `x`. */
const near = (shape: unknown, x: unknown): number =>
  exact(shape, x) ? 1
  : Array.isArray(shape) && Array.isArray(x) ?
    shape.length && !x.length ? -1
    : !shape.length && x.length ? -0.5
    : shape.length && shape.length === x.length ? average(shape.map((it, i) => near(it, x[i]))) / 2
    : shape.length > 1 && x.length > 1 ? 0.25
    : 0.1
  : isNode(shape) && !isHole(shape) && isNode(x) && shape.kind === x.kind ? average(Object.keys(shape).map((key) => near(shape[key], x[key]))) / 2
  : 0

/** How well a shape of its kind describes a node. The same is best, and then the one that says the most. */
const likeness = (shape: Node, node: Node) => (exact(shape, node) ? 1000 + size(shape) : near(shape, node))

const sameKind = (shape: Node, node: Node) => shape.kind === node.kind && shape.op === node.op && Object.keys(shape).every((key) => key in node)

/** The ids of the cases for the syntax in a spec, or in a piece of one, in order: for each node, the one that's most like it. */
export const syntaxOf = (src: string, what?: Parameters<typeof parseAs>[0]): string[] => {
  const found = new Set<string>()
  const visit = (x: unknown, isAll = false) => {
    if (Array.isArray(x)) return x.forEach((it) => visit(it))
    if (!isNode(x)) return
    // a name or a literal is in everything, so it only counts when there's nothing else
    if (isAll || Object.values(x).some((field) => typeof field === 'object' && field !== null)) {
      const same = shapes.filter(({ out }) => sameKind(out, x)).map(({ id, out }) => ({ id, score: likeness(out, x) }))
      const most = Math.max(...same.map(({ score }) => score))
      if (same.length) found.add(same.find(({ score }) => score === most)!.id)
    }
    Object.values(x).forEach((it) => visit(it))
  }
  visit(what ? parseAs(what, src) : parse(src), true)
  return [...found]
}
