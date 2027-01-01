// What the cases of mistakes in a spec are written with. Those in its syntax are in spec/syntax/.

import type fc from 'fast-check'
import { made, type Holes, type Values } from '../holes.ts'

/** A spec with a mistake: the message, and the line it's on. */
export type Mistake = { spec: string; message: string; at: string }
/** A spec that looks like it has one, and doesn't. */
export type Fine = { spec: string; message: null; at: null }
export type Case = fc.Arbitrary<Mistake | Fine>

/** A case: `where` says what goes in its holes, `make` writes the spec and its mistake with them filled in. */
export const mistake = <Where extends Holes>(where: Where, make: (holes: Values<Where>) => Mistake) => made(where, make)

/** A case without a mistake: only the spec. */
export const fine = <Where extends Holes>(where: Where, make: (holes: Values<Where>) => string) =>
  made(where, (holes): Fine => ({ spec: make(holes), message: null, at: null }))
