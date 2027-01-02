// Cases with holes, as in every folder of `spec/`, and laws, which hold whatever is in them.

import fc from 'fast-check'

export type Holes = Record<string, fc.Arbitrary<unknown>>
export type Values<Where> = { [K in keyof Where]: Where[K] extends fc.Arbitrary<infer T> ? T : never }
/** What can go in a hole instead: another of the same, and any syntax where there's syntax. */
export type Other<T> = fc.Arbitrary<T extends { in: string; out: unknown } ? { in: string; out: unknown } : T>
/** A case. Its parts are kept, so the holes can be filled in another way: by `where`, or by the reference. */
export type Made<Where, Out> = fc.Arbitrary<Out> & {
  holes: Where
  make: (holes: Values<Where>) => Out
  /** The case it was made from by `where`, and what that put in its holes */
  from?: Made<Where, Out>
  given?: Partial<Holes>
  /** The same case, with something else in some of its holes: `or.where({ l: whole })` */
  where: (others: { [K in keyof Where]?: Other<Values<Where>[K]> }) => Made<Where, Out>
}

/** `holes` says what goes in them, and `make` writes the case with them filled in. */
export const made = <Where extends Holes, Out>(holes: Where, make: (holes: Values<Where>) => Out): Made<Where, Out> => {
  const it: Made<Where, Out> = Object.assign(fc.record<Record<string, unknown>>(holes).map((holes) => make(holes as Values<Where>)), {
    holes,
    make,
    where: (others: Partial<Holes>) => Object.assign(made({ ...holes, ...others } as Where, make), { from: it, given: others }),
  })
  return it
}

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
