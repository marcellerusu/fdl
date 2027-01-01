import fc from 'fast-check'
import { nothing, ValuePattern } from './pattern.ts'

/** A whole number from 0 up, written the one way it can be: not `3.0` or `007`. */
export const nat = new ValuePattern('nat', (text) => /^(0|[1-9]\d*)$/.test(text), fc.nat().map(String))

/** `nat(min: 1, max: 9)`, both included. With nothing between them it's a mistake, unless they're `computed`: then nothing fits. */
export function natWithin({ min, max }: { min?: number; max?: number }, computed = false): ValuePattern {
  if (min === undefined && max === undefined) return nat
  const src = `nat(${[min !== undefined && `min: ${min}`, max !== undefined && `max: ${max}`].filter(Boolean).join(', ')})`
  if (computed && max !== undefined && max < Math.max(min ?? 0, 0)) return nothing(src)
  if (max !== undefined && max < 0) throw new Error(`\`${src}\` can never match: a nat is 0 or more`)
  if (max !== undefined && min !== undefined && min > max) throw new Error(`\`${src}\` can never match: its \`min\` is more than its \`max\``)
  const lo = Math.max(min ?? 0, 0)
  const hi = max ?? Infinity
  return new ValuePattern(
    src,
    (text) => nat.matches(text) && Number(text) >= lo && Number(text) <= hi,
    fc.integer({ min: lo, max: max ?? lo + 2 ** 31 - 1 }).map(String),
    { size: hi - lo + 1, all: () => Array.from({ length: hi - lo + 1 }, (_, i) => String(lo + i)) },
  )
}
