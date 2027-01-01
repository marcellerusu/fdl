import fc from 'fast-check'
import { ANY, cross, endless, isEmpty, ValuePattern, type Part, type Span } from './pattern.ts'

/** The number that `text` is, if it's written as fdl writes one: `7`, `-1` or `1.5`, not `7.0` or `07`. */
export function numberIn(text: string): number | undefined {
  const n = Number(text)
  return /^-?\d+(\.\d+)?$/.test(text) && String(n) === text ? n : undefined
}

// the nats with a number of digits in `digits`: with 2, 10 to 99
const withDigits = ({ lo, hi }: Span): Span => ({ lo: lo <= 1 ? 0 : 10 ** (lo - 1), hi: hi < 1 ? -1 : 10 ** hi - 1 })

const isNat = (text: string) => /^(0|[1-9]\d*)$/.test(text)
const within = (n: number, { lo, hi }: Span) => n >= lo && n <= hi

// over this, a number is rounded. So digits are counted too, in `fits`
const SAFE = Number.MAX_SAFE_INTEGER

/** The whole numbers in `span`, from 0 up, with a number of digits in `digits`: none, if there are none. */
export function natPart(span: Span, digits = ANY): Part[] {
  const { lo, hi } = cross(cross(span, ANY), withDigits(digits))
  if (isEmpty({ lo, hi })) return []
  return [
    {
      kind: 'nat',
      span: { lo, hi },
      digits,
      // (every value read from a page comes through here, so a plain `nat` only checks how it's written)
      fits: lo === 0 && hi === Infinity ? isNat : (text) => isNat(text) && within(Number(text), { lo, hi }) && within(text.length, digits),
      some: () => lo > SAFE ? fc.constant(digits.lo > 1 ? '1'.padEnd(digits.lo, '0') : String(BigInt(lo))) : fc.integer({ min: lo, max: Math.min(hi === Infinity ? lo + 2 ** 31 - 1 : hi, SAFE) }).map(String),
      size: hi - lo + 1,
      all: hi === Infinity ? endless.all : () => Array.from({ length: hi - lo + 1 }, (_, i) => String(lo + i)),
    },
  ]
}

/** A whole number from 0 up, written the one way it can be: not `3.0` or `007`. */
export const nat = new ValuePattern('nat', natPart({ lo: 0, hi: Infinity }))

/** Any number, also below 0 or with a decimal point: what a calculation gives. A spec can't write it. */
export const numberPart = (length: Span, except: string[] = []): Part[] =>
  length.hi < 1 || isEmpty(length) ? [] : [{ kind: 'number', length, except, fits: (text) => numberIn(text) !== undefined && text.length >= length.lo && text.length <= length.hi && !except.includes(text), some: () => natPart(ANY, length)[0].some(), ...endless }]
export const number = new ValuePattern('a number', numberPart(ANY))

/** `nat(min: 1, max: 9)`, both included. With nothing between them it's a mistake, unless they're `computed`: then nothing fits. `source`: as the
 * spec writes it, for that mistake. */
export function natWithin({ min, max }: { min?: number; max?: number }, computed = false, source?: string): ValuePattern {
  if (min === undefined && max === undefined) return nat
  const src = `nat(${[min !== undefined && `min: ${min}`, max !== undefined && `max: ${max}`].filter(Boolean).join(', ')})`
  const parts = natPart({ lo: min ?? 0, hi: max ?? Infinity })
  if (!parts.length && !computed)
    throw new Error(`\`${source ?? src}\` can never match: ${max! < 0 ? 'a nat is 0 or more' : 'its `min` is more than its `max`'}`)
  return new ValuePattern(src, parts)
}
