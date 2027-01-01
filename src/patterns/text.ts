import fc from 'fast-check'
import { ANY, endless, isEmpty, ValuePattern, type Part, type Span } from './pattern.ts'

// Both match any text, and only generate differently. What they generate is text as a page shows it, or it couldn't be
// found again: no spaces to drop, and empty only if it has to be.

/** At most this much longer than it has to be, unless it's as long as it can be. */
const MORE = 30
/** The longest text made up just because it's the longest that fits. */
const LONG = 1000

// `s`, where each space that a page would drop is a letter, so it keeps its length
const keepingLength = (s: string) => s.replace(/^ | $/g, 'x').replace(/ (?= )/g, 'x')

/** Words, so a failure is easy to read, or `raw`: any characters. */
function made(length: Span, raw: boolean): fc.Arbitrary<string> {
  if (length.lo <= 0 && length.hi === Infinity)
    return raw ?
        // longer than fast-check's default, which rarely finds an app that doesn't escape its HTML
        fc.string({ minLength: 1, size: 'medium' }).map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => s !== '')
      : fc.lorem()
  // as short and as long as it can be, as well as in between: that's where an app is likely to be wrong
  const least = Math.min(Math.max(length.lo, 1), length.hi)
  const between = fc.integer({ min: least, max: Math.min(length.hi, least + MORE) })
  const lengths = length.hi <= LONG ? fc.oneof(fc.constant(least), fc.constant(length.hi), between) : between
  const some =
    raw ?
      lengths.chain((n) => fc.string({ minLength: n, maxLength: n }))
    : fc.tuple(lengths, fc.lorem()).map(([n, words]) => `${words} `.repeat(Math.ceil(n / words.length)).slice(0, n))
  return some.map(keepingLength)
}

/** The texts with a length in `length`, without those in `except`: none, if it's empty. */
export function textPart(length: Span, raw: boolean, except: string[] = []): Part[] {
  if (isEmpty(length) || (length.hi === 0 && except.includes(''))) return []
  return [
    {
      kind: 'text',
      length,
      raw,
      except,
      fits: (text) => text.length >= length.lo && text.length <= length.hi && !except.includes(text),
      some: () => (except.length ? made(length, raw).filter((s) => !except.includes(s)) : made(length, raw)),
      ...(length.hi === 0 ? { size: 1, all: () => [''] } : endless),
    },
  ]
}

export const text = new ValuePattern('text', textPart(ANY, false))
export const rawstring = new ValuePattern('rawstring', textPart(ANY, true))

/** `text(length: ...)`, or a `rawstring`: its length fits `length`, a pattern for a nat. */
export const withLength = (base: ValuePattern, length: ValuePattern) =>
  new ValuePattern(
    length.src && `${base.src}(length: ${length.src})`,
    length.parts.flatMap((p) => textPart(p.kind === 'nat' ? p.span : { lo: Number((p as Part & { kind: 'one' }).text), hi: Number((p as Part & { kind: 'one' }).text) }, base === rawstring)),
  )
