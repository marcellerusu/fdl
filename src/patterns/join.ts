import fc from 'fast-check'
import { natPart, numberPart } from './nat.ts'
import { cross, ValuePattern, type Part } from './pattern.ts'
import { textPart } from './text.ts'

export const one = (text: string): Part => ({ kind: 'one', text, fits: (other) => other === text, some: () => fc.constant(text), size: 1, all: () => [text] })

/** One value, which only matches itself. `src`: as it's written, `"a"` or `State.open`. */
export const only = (text: string, src: string) => new ValuePattern(src, [one(text)])

/** `p | q`: what fits any of them. */
export const or = (patterns: ValuePattern[]) => new ValuePattern(patterns.map((p) => p.src).join(' | '), patterns.flatMap((p) => p.parts))

// what fits both `a` and `b`: a part again, or none
function meet(a: Part, b: Part): Part[] {
  if (a.kind === 'one') return b.fits(a.text) ? [a] : []
  if (b.kind === 'one') return meet(b, a)
  if (a.kind === 'number') return b.kind === 'nat' ? natPart(b.span, cross(b.digits, a.length)) : numberPart(cross(a.length, b.length))
  if (b.kind === 'number') return meet(b, a)
  if (a.kind === 'nat') return b.kind === 'nat' ? natPart(cross(a.span, b.span), cross(a.digits, b.digits)) : natPart(a.span, cross(a.digits, b.length))
  if (b.kind === 'nat') return meet(b, a)
  return textPart(cross(a.length, b.length), a.raw || b.raw)
}

const inAnd = ({ src }: ValuePattern) => (src.includes(' | ') ? `(${src})` : src)
/** `p & q`: what fits both. */
// (one that no spec wrote has no source)
export function and(p: ValuePattern, q: ValuePattern, src = p.src && q.src && `${inAnd(p)} & ${inAnd(q)}`): ValuePattern {
  return p === q || (p.src && p.src === q.src) ? p : new ValuePattern(src, p.parts.flatMap((a) => q.parts.flatMap((b) => meet(a, b))))
}
/** Whether anything fits both. */
export const overlap = (p: ValuePattern, q: ValuePattern) => and(p, q).parts.length > 0
