import fc from 'fast-check'
import type { Span } from './nat.ts'
import { nothing, ValuePattern } from './pattern.ts'

// Both match any text, and only generate differently. What they generate is text as a page shows it, or it couldn't be
// found again: not empty, and no spaces to drop.

/** Words, so a failure is easy to read. */
export const text = new ValuePattern('text', () => true, fc.lorem())

/** Any characters. Longer than fast-check's default, which rarely finds an app that doesn't escape its HTML. */
export const rawstring = new ValuePattern(
  'rawstring',
  () => true,
  fc
    .string({ minLength: 1, size: 'medium' })
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s !== ''),
)

/** At most this much longer than it has to be, unless it's as long as it can be. */
const MORE = 30
/** The longest text made up just because it's the longest that fits. */
const LONG = 1000

// `s`, where each space that a page would drop is a letter, so it keeps its length
const keepingLength = (s: string) => s.replace(/^ | $/g, 'x').replace(/ (?= )/g, 'x')

/** `text(length: ...)`, or a `rawstring`: its length is in one of `spans`. `length`: as it's written. */
export function withLength(base: ValuePattern, length: string, spans: Span[]): ValuePattern {
  const src = `${base.src}(length: ${length})`
  const fit = spans.filter(({ lo, hi }) => lo <= hi)
  if (!fit.length) return nothing(src)
  // as short and as long as it can be, as well as in between: that's where an app is likely to be wrong. Empty only if it
  // has to be
  const lengths = fc.oneof(
    ...fit.map(({ lo, hi }) => {
      const least = Math.min(Math.max(lo, 1), hi)
      const between = fc.integer({ min: least, max: Math.min(hi, least + MORE) })
      return hi <= LONG ? fc.oneof(fc.constant(least), fc.constant(hi), between) : between
    }),
  )
  const some =
    base === rawstring ?
      lengths.chain((n) => fc.string({ minLength: n, maxLength: n }))
    : fc.tuple(lengths, fc.lorem()).map(([n, words]) => `${words} `.repeat(Math.ceil(n / words.length)).slice(0, n))
  const onlyEmpty = fit.every(({ hi }) => hi === 0)
  return new ValuePattern(
    src,
    (text) => fit.some(({ lo, hi }) => text.length >= lo && text.length <= hi),
    some.map(keepingLength),
    onlyEmpty ? { size: 1, all: () => [''] } : undefined,
  )
}
