// Cases with holes, as in every folder of `spec/`, and laws, which hold whatever is in them.

import fc from 'fast-check'

export type Holes = Record<string, fc.Arbitrary<unknown>>
export type Values<Where> = { [K in keyof Where]: Where[K] extends fc.Arbitrary<infer T> ? T : never }
/** A case. Its parts are kept for the reference, which fills in the holes its own way. */
export type Made<Where, Out> = fc.Arbitrary<Out> & { where: Where; make: (holes: Values<Where>) => Out }

/** `where` says what goes in the holes, and `make` writes the case with them filled in. */
export const made = <Where extends Holes, Out>(where: Where, make: (holes: Values<Where>) => Out): Made<Where, Out> =>
  Object.assign(fc.record<Record<string, unknown>>(where).map((holes) => make(holes as Values<Where>)), { where, make })

export type Law<Where extends Holes = Holes, On = void> = {
  says: string
  where: Where
  /** Fails if it doesn't hold. `on` is what the test runs it on, if it needs something */
  holds: (holes: Values<Where>, on: On) => void | Promise<void>
  /** how many times it's tried */
  runs: number
  /** what it's about, to show in the reference */
  example?: Record<string, string>
}

/** What `says` is true of any values of `where`. */
export const law = <Where extends Holes, On = void>(says: string, where: Where, holds: Law<Where, On>['holds'], { runs, example }: Pick<Law, 'runs' | 'example'>): Law<Where, On> => ({ says, where, holds, runs, example })

/** Tries a law, and fails with the values that it doesn't hold for. */
export const tryLaw = <On>({ where, holds, runs }: Law<any, On>, on: On) =>
  fc.assert(fc.asyncProperty(fc.record(where as Holes), async (holes) => holds(holes, on)), { numRuns: runs, includeErrorInReport: true })
