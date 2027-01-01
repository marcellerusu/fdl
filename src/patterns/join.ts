import fc from 'fast-check'
import { ValuePattern } from './pattern.ts'

/** One value, which only matches itself. `src`: as it's written, `"a"` or `State.open`. */
export const only = (text: string, src: string) => new ValuePattern(src, (other) => other === text, fc.constant(text), [text])

/** `p | q`: what fits any of them. */
export function or(parts: ValuePattern[]): ValuePattern {
  const all = parts.every((p) => p.all) ? [...new Set(parts.flatMap((p) => p.all!))] : undefined
  return new ValuePattern(parts.map((p) => p.src).join(' | '), (text) => parts.some((p) => p.matches(text)), fc.oneof(...parts.map((p) => p.some)), all)
}

/** What fits both: a value that one pattern reads and gives to another. */
export const and = (p: ValuePattern, q: ValuePattern): ValuePattern =>
  p.src === q.src ? p : new ValuePattern(`(${p.src}) & (${q.src})`, (text) => p.matches(text) && q.matches(text), p.some.filter(q.matches), p.all?.filter(q.matches))
