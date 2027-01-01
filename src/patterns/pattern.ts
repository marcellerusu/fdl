import fc from 'fast-check'

/** Every text that fits a pattern, when there's an end to them. `size`: at most how many, without making them. */
type Every = { size: number; all: () => string[] }
const ENDLESS: Every = {
  size: Infinity,
  all: () => {
    throw new Error('there is no end to them')
  },
}

/** A pattern about values: which texts fit it. Every value is text, as it is on a page. */
export class ValuePattern {
  constructor(
    /** as a spec writes it: `nat`, `1 | 2` */
    readonly src: string,
    readonly matches: (text: string) => boolean,
    /** texts that fit, to pick from at random */
    readonly some: fc.Arbitrary<string>,
    readonly every: Every = ENDLESS,
  ) {}

  /** A text that fits: the same one for the same seed. */
  generate(seed: number): string {
    return fc.sample(this.some, { seed, numRuns: 1 })[0]
  }

  /** Its source says all there is to it, so that's what goes in a cache's key. */
  toJSON() {
    return this.src
  }
}

/** What nothing fits, so there's nothing to generate. */
export const nothing = (src: string) =>
  new ValuePattern(
    src,
    () => false,
    fc.constant('').map(() => {
      throw new Error(`nothing fits ${src}`)
    }),
    { size: 0, all: () => [] },
  )
