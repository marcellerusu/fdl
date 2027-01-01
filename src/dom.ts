// Reads the page: which elements match a pattern, and with which values.

import type { Values } from './commands.ts'
import { isWhole, readsOf, type Limits, type Pattern, type PNode, type Value } from './pattern.ts'
import { numberIn } from './patterns/index.ts'

const TYPED = ['text', 'search', 'url', 'tel', 'email', 'password', 'number', 'date', 'month', 'week', 'time', 'datetime-local']

// what's in a field that can be typed into, or undefined for any other element
// (not `instanceof`: the app is in an iframe, which has its own classes)
function typed(el: Element): string | undefined {
  const { localName, type, value } = el as HTMLInputElement
  return localName === 'textarea' || (localName === 'input' && TYPED.includes(type)) ? value : undefined
}

/** The elements inside `root` (the page, or an element) matching `p`: each once, whichever alternatives it matches. */
export const elements = (root: ParentNode, p: Pattern): Element[] =>
  [...new Set(p.flatMap((node) => candidates(root, node).filter((el) => match(el, node, {}).length)))]

/** For each element inside `root` matching `p`, every way its values can be read, through any alternative. */
export function readings(root: ParentNode, p: Pattern): Values[][] {
  const ways = new Map<Element, Values[]>()
  for (const node of p)
    for (const el of candidates(root, node)) {
      const found = match(el, node, {})
      if (found.length) ways.set(el, [...(ways.get(el) ?? []), ...found])
    }
  return [...ways.values()]
}

/** The distinct values `p`'s variables have inside `root`: those every alternative reads. */
export function findAll(root: ParentNode, p: Pattern): Values[] {
  const names = readsOf(p)
  const found = p.flatMap((node) => candidates(root, node).flatMap((el) => match(el, node, {})))
    .map((values) => Object.fromEntries(names.map((name) => [name, values[name]])))
  return [...new Map(found.map((values) => [JSON.stringify(values), values])).values()]
}

/** Every way `el` itself (not what's inside it) matches `p`, through any alternative. */
export const waysOf = (el: Element, p: Pattern): Values[] => p.flatMap((node) => (el.matches(selector(node)) ? match(el, node, {}) : []))

/** `findAll` for a list of elements, each matched itself: the distinct values every alternative reads. */
export function findAllIn(els: Element[], p: Pattern): Values[] {
  const names = readsOf(p)
  const found = els.flatMap((el) => waysOf(el, p)).map((values) => Object.fromEntries(names.map((name) => [name, values[name]])))
  return [...new Map(found.map((values) => [JSON.stringify(values), values])).values()]
}

// what `candidates` works out from a pattern, once for each: the compiler keeps the patterns it makes, so the same
// ones come back again and again
const shapes = new WeakMap<PNode, { shape: string; exact: [string, string][]; id: string; wanted: string }>()
function shapeOf(node: PNode) {
  let s = shapes.get(node)
  if (!s) {
    const shape = selector(node)
    const exact = node.attrs.filter((a): a is [string, string] => typeof a[1] === 'string')
    const id = `${shape} ${JSON.stringify(exact.map(([name]) => name))}`
    shapes.set(node, (s = { shape, exact, id, wanted: JSON.stringify(exact.map(([, v]) => v)) }))
  }
  return s
}

// The first pass. CSS finds the tags and which attributes are there, because it's fast. The exact values
// are looked up in an index of what CSS found, by those values: one
// search of the page answers every `cell(x, y)`, whatever `x` and `y` are, until the page changes.
function candidates(root: ParentNode, node: PNode): Element[] {
  const { shape, exact, id, wanted } = shapeOf(node)
  if (!exact.length) return [...root.querySelectorAll(shape)]
  const indexes = indexesIn(root)
  let index = indexes.get(id)
  if (!index) {
    index = new Map()
    for (const el of root.querySelectorAll(shape)) {
      const k = JSON.stringify(exact.map(([name]) => el.getAttribute(name)))
      const same = index.get(k)
      if (same) same.push(el)
      else index.set(k, [el])
    }
    indexes.set(id, index)
  }
  return index.get(wanted) ?? []
}

function selector({ tags, attrs }: PNode): string {
  const tag = tags.map((tag) => `:is(${CSS.escape(tag)})`) // two different ones match nothing
  const attr = attrs.map(([name]) => `[${CSS.escape(name)}]`)
  return [...tag, ...attr].join('') || '*'
}

/** For each page: what's indexed in it, for each root, and what tells when the page changes. */
const pages = new WeakMap<Document, { changes: MutationObserver; roots: Map<ParentNode, Map<string, Map<string, Element[]>>> }>()

/** The indexes in `root`, as the page is now. Any change to the page forgets them all: it's checked each time, because nothing waits for the observer. */
function indexesIn(root: ParentNode): Map<string, Map<string, Element[]>> {
  const doc = (root as Node).ownerDocument ?? (root as Document)
  let page = pages.get(doc)
  if (!page) {
    const changes = new doc.defaultView!.MutationObserver(() => {})
    changes.observe(doc, { subtree: true, childList: true, attributes: true, characterData: true })
    pages.set(doc, (page = { changes, roots: new Map() }))
  }
  if (page.changes.takeRecords().length) page.roots.clear()
  let indexes = page.roots.get(root)
  if (!indexes) page.roots.set(root, (indexes = new Map()))
  return indexes
}

/** Every way an element found by `selector(node)` matches `node`, as values added to `known`. */
function match(el: Element, node: PNode, known: Values): Values[] {
  const values = { ...known }
  for (const [name, value] of node.attrs) if (!fits(el.getAttribute(name)!, value, values)) return []
  // each piece of its text that a variable can be is another way to read it
  const pieces = node.texts.length ? piecesOf(el) : []
  const read = node.texts.reduce<Values[]>((ways, text) => ways.flatMap((way) => readText(pieces, isWhole(text) ? text.$text : text, way)), [values])
  // a child can be any descendant, and each one that matches is another way
  const ways = node.children.reduce<Values[]>(
    (ways, child) => ways.flatMap((way) => candidates(el, child).flatMap((inner) => match(inner, child, way))),
    read,
  )
  return node.limits ? ways.filter((way) => node.limits!.every((limits) => within(el, limits, way))) : ways
}

// whether `el`, read as `way`, can be within `limits`
function within(el: Element, { node, own, settle, again }: Limits, way: Values): boolean {
  // a call to the same pattern further out has its own values for the same names
  const known = Object.fromEntries(Object.entries(way).filter(([name]) => !own.includes(name)))
  return match(el, node, known).some((way) => {
    const values = settle(way)
    return values !== undefined && (!again || match(el, node, values as Values).length > 0)
  })
}

// the text that's `el`'s own, not that of what's inside it. What's between two elements is one piece, however many nodes it
// is, and isn't text if it's only spaces. In a field it's what's in it, which can be empty
function piecesOf(el: Element): string[] {
  const field = typed(el)
  if (field !== undefined) return [field]
  const out = ['']
  for (const n of el.childNodes)
    if (n.nodeType === Node.TEXT_NODE) out[out.length - 1] += n.textContent!
    else if (n.nodeType === Node.ELEMENT_NODE) out.push('')
  return [...new Set(out.filter((piece) => piece.trim() !== ''))]
}

// every way one of `pieces` is what `value` says, as values added to `known`. Without a variable to read, there's only one
function readText(pieces: string[], value: Value, known: Values): Values[] {
  const ways = pieces.flatMap((piece) => {
    const values = { ...known }
    return fits(piece, value, values) ? [values] : []
  })
  return typeof value === 'object' && '$var' in value ? ways : ways.slice(0, 1)
}

// whether `actual`, from the page, is what `value` says. A variable gets its value here
function fits(actual: string, value: Value, values: Values): boolean {
  if (typeof value === 'string') return value === actual
  if ('$present' in value) return true
  if ('$any' in value) return value.pattern.matches(actual)
  if (!value.pattern.matches(actual)) return false
  return (values[value.$var] ??= actual) === actual
}
