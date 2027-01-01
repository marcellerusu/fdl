import fc from 'fast-check'
import { natPart, numberPart } from './nat.ts'
import { ANY, cross, ValuePattern, type Part, type Span } from './pattern.ts'
import { textPart } from './text.ts'

export const one = (text: string): Part => ({ kind: 'one', text, fits: (other) => other === text, some: () => fc.constant(text), size: 1, all: () => [text] })

/** One value, which only matches itself. `src`: as it's written, `"a"` or `State.open`. */
export const only = (text: string, src: string) => new ValuePattern(src, [one(text)])

/** `p | q`: what fits any of them. */
export const or = (patterns: ValuePattern[]) => new ValuePattern(patterns.map((p) => p.src).join(' | '), patterns.flatMap((p) => p.parts))

// `part` without `text`: a span of nats is split around it
function exceptPart(part: Part, text: string): Part[] {
  if (!part.fits(text)) return [part]
  if (part.kind === 'one') return []
  if (part.kind === 'text') return textPart(part.length, part.raw, [...part.except, text])
  if (part.kind === 'number') return numberPart(part.length, [...part.except, text])
  const { span, digits } = part
  return [...natPart({ lo: span.lo, hi: Number(text) - 1 }, digits), ...natPart({ lo: Number(text) + 1, hi: span.hi }, digits)]
}
const withoutEach = (parts: Part[], texts: string[]) => texts.reduce((parts, text) => parts.flatMap((part) => exceptPart(part, text)), parts)

// what's left of `a` without what fits `b`. It can be too much, when that isn't spans
function minus(a: Part, b: Part): Part[] {
  if (b.kind === 'one') return exceptPart(a, b.text)
  if (a.kind === 'one') return b.fits(a.text) ? [] : [a]
  const isAll = (span: Span) => span.lo <= 1 && span.hi === Infinity
  if (a.kind === 'nat' && b.kind === 'nat') return isAll(b.digits) ? [...natPart({ lo: a.span.lo, hi: b.span.lo - 1 }, a.digits), ...(b.span.hi === Infinity ? [] : natPart({ lo: b.span.hi + 1, hi: a.span.hi }, a.digits))] : [a]
  if (b.kind === 'nat' || b.except.length || (a.kind === 'text' && b.kind === 'number')) return [a]
  const length = a.kind === 'nat' ? { lo: Math.max(1, a.digits.lo), hi: a.digits.hi } : a.length
  return b.length.lo <= length.lo && b.length.hi >= length.hi ? [] : [a]
}
/** What fits `p`, but not `q`. It can have texts that `q` fits too, when what's left isn't spans and single texts. */
export const without = (p: ValuePattern, q: ValuePattern) => new ValuePattern('', q.parts.reduce((left, b) => left.flatMap((a) => minus(a, b)), p.parts))
/** What fits `p`, but isn't `text`. */
export const except = (p: ValuePattern, text: string) => new ValuePattern('', withoutEach(p.parts, [text]))
/** The nats that fit `part`, which isn't about a number's size. */
export const natsIn = (part: Part & { kind: 'text' | 'number' }) => withoutEach(natPart(ANY, part.length), part.except) as (Part & { kind: 'nat' })[]

// what fits both `a` and `b`: parts again, or none
function meet(a: Part, b: Part): Part[] {
  if (a.kind === 'one') return b.fits(a.text) ? [a] : []
  if (b.kind === 'one') return meet(b, a)
  if (a.kind === 'number') return b.kind === 'nat' ? withoutEach(natPart(b.span, cross(b.digits, a.length)), a.except) : numberPart(cross(a.length, b.length), [...a.except, ...b.except])
  if (b.kind === 'number') return meet(b, a)
  if (a.kind === 'nat') return b.kind === 'nat' ? natPart(cross(a.span, b.span), cross(a.digits, b.digits)) : withoutEach(natPart(a.span, cross(a.digits, b.length)), b.except)
  if (b.kind === 'nat') return meet(b, a)
  return textPart(cross(a.length, b.length), a.raw || b.raw, [...a.except, ...b.except])
}

const inAnd = ({ src }: ValuePattern) => (src.includes(' | ') ? `(${src})` : src)
/** `p & q`: what fits both. */
// (one that no spec wrote has no source)
export function and(p: ValuePattern, q: ValuePattern, src = p.src && q.src && `${inAnd(p)} & ${inAnd(q)}`): ValuePattern {
  return p === q || (p.src && p.src === q.src) ? p : new ValuePattern(src, p.parts.flatMap((a) => q.parts.flatMap((b) => meet(a, b))))
}
/** Whether anything fits both. */
export const overlap = (p: ValuePattern, q: ValuePattern) => and(p, q).parts.length > 0
