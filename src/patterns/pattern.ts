import fc from 'fast-check'

/** A pattern about values: which texts fit it. Every value is text, as it is on a page. */
export class ValuePattern {
  constructor(
    /** as a spec writes it: `nat`, `1 | 2` */
    readonly src: string,
    readonly matches: (text: string) => boolean,
    /** texts that fit, to pick from at random */
    readonly some: fc.Arbitrary<string>,
    /** every text that fits, if there's an end to them */
    readonly all?: string[],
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
