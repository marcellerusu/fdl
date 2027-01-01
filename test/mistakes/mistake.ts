// What the cases of mistakes in a spec are written with. Those in its syntax are in test/syntax/.

import fc from 'fast-check'

/** A spec with a mistake: the message, and the line it's on. */
export type Mistake = { spec: string; message: string; at: string }
/** A spec that looks like it has one, and doesn't. */
export type Fine = { spec: string; message: null; at: null }
export type Case = fc.Arbitrary<Mistake | Fine>

type Values<Where> = { [K in keyof Where]: Where[K] extends fc.Arbitrary<infer T> ? T : never }
type Holes = Record<string, fc.Arbitrary<unknown>>

/** A case: `where` says what goes in its holes, `make` writes the spec and its mistake with them filled in. */
export const mistake = <Where extends Holes>(where: Where, make: (holes: Values<Where>) => Mistake): Case =>
  fc.record<Record<string, unknown>>(where).map((holes) => make(holes as Values<Where>))

/** A case without a mistake: only the spec. */
export const fine = <Where extends Holes>(where: Where, make: (holes: Values<Where>) => string): Case =>
  fc.record<Record<string, unknown>>(where).map((holes) => ({ spec: make(holes as Values<Where>), message: null, at: null }))
