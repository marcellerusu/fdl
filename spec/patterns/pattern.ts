// What the cases of what patterns mean are written with.

import fc from 'fast-check'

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

type Values<Where> = { [K in keyof Where]: Where[K] extends fc.Arbitrary<infer T> ? T : never }

/** A case: `where` says what goes in its holes, `make` writes the pattern and its texts with them filled in. */
export const pattern = <Where extends Record<string, fc.Arbitrary<unknown>>>(where: Where, make: (holes: Values<Where>) => Meaning): Case =>
  fc.record<Record<string, unknown>>(where).map((holes) => make(holes as Values<Where>))
