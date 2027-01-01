// What the cases of what a spec does on a page are written with.

import type fc from 'fast-check'
import { made, type Holes, type Values } from '../holes.ts'

/** How it fails: the message, the line of the spec it's on, and what it was in the middle of, outermost first. */
export type Fails = { message: string; at: string; in: string[] }

/** A spec, the page it runs on, and what happens to the last behaviour or invariant in it. Those before it never fail. */
export type Run = {
  /** line 1 is the first with something on it */
  spec: string
  /** what's in the `<body>` */
  page: string
  /** `never`: a behaviour that can't happen, or an invariant that's about nothing on the page */
  out: 'passes' | 'never' | Fails
}
export type Case = fc.Arbitrary<Run>

/** A case: `where` says what goes in its holes, `make` writes the spec, the page and what happens with them filled in. */
export const runs = <Where extends Holes>(where: Where, make: (holes: Values<Where>) => Run) => made(where, make)
