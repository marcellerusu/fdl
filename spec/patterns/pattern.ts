// What the cases of what patterns mean are written with.

import type fc from 'fast-check'
import { made, type Holes, type Values } from '../holes.ts'

/** A pattern about values, and examples of the texts that fit it. */
export type Meaning = {
  /** the patterns that `src` uses by name, as a spec defines them */
  define?: string
  /** the pattern, as it's written after a colon */
  src: string
  /** the values of the names it uses */
  given?: Record<string, number | string>
  matches: string[]
  doesNotMatch: string[]
}
export type Case = fc.Arbitrary<Meaning>

/** A case: `where` says what goes in its holes, `make` writes the pattern and its texts with them filled in. */
export const pattern = <Where extends Holes>(where: Where, make: (holes: Values<Where>) => Meaning) => made(where, make)
