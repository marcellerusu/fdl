import fc from 'fast-check'
import { ValuePattern } from './pattern.ts'

/** One value, which only matches itself. `src`: as it's written, `"a"` or `State.open`. */
export const only = (text: string, src: string) => new ValuePattern(src, (other) => other === text, fc.constant(text), { size: 1, all: () => [text] })

/** `p | q`: what fits any of them. */
export function or(parts: ValuePattern[]): ValuePattern {
  const fit = parts.filter((p) => p.every.size) // computed limits can leave nothing
  const some = fit.length ? fit : parts
  return new ValuePattern(parts.map((p) => p.src).join(' | '), (text) => parts.some((p) => p.matches(text)), fc.oneof(...some.map((p) => p.some)), {
    size: parts.reduce((sum, p) => sum + p.every.size, 0),
    all: () => [...new Set(parts.flatMap((p) => p.every.all()))],
  })
}

/** What fits both: a value that one pattern reads and gives to another. */
export function and(p: ValuePattern, q: ValuePattern): ValuePattern {
  if (p.src === q.src) return p
  const [few, other] = p.every.size <= q.every.size ? [p, q] : [q, p]
  return new ValuePattern(`(${p.src}) & (${q.src})`, (text) => p.matches(text) && q.matches(text), few.some.filter(other.matches), {
    size: few.every.size,
    all: () => few.every.all().filter(other.matches),
  })
}
