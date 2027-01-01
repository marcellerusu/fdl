import fc from 'fast-check'

/** The numbers from `lo` to `hi`, both included: none if `lo` is more. */
export type Span = { lo: number; hi: number }
export const isEmpty = ({ lo, hi }: Span) => lo > hi
/** The numbers in both. */
export const cross = (a: Span, b: Span): Span => ({ lo: Math.max(a.lo, b.lo), hi: Math.min(a.hi, b.hi) })

/** From 0 up. */
export const ANY: Span = { lo: 0, hi: Infinity }

/** One of what a pattern comes down to, once every `&` in it is worked out: what fits the pattern fits one of its parts. */
export type Part = {
  fits(text: string): boolean
  /** texts that fit, to pick from at random. Made when it's needed: patterns are joined far more often than generated from */
  some(): fc.Arbitrary<string>
  /** how many texts fit, and all of them, if there's an end to them */
  size: number
  all(): string[]
} & (
  | { kind: 'one'; text: string }
  | { kind: 'nat'; span: Span; digits: Span }
  // `except`: these don't fit
  | { kind: 'text'; length: Span; raw: boolean; except: string[] }
  | { kind: 'number'; length: Span; except: string[] }
)

export const endless = {
  size: Infinity,
  all: (): string[] => {
    throw new Error('there is no end to them')
  },
}

/** A pattern about values: which texts fit it. Every value is text, as it is on a page. */
export class ValuePattern {
  constructor(
    /** as a spec writes it: `nat`, `1 | 2` */
    readonly src: string,
    /** none, if nothing fits it */
    readonly parts: Part[],
    /** texts that fit, when they're not just from any of its parts */
    private readonly some?: fc.Arbitrary<string>,
  ) {}

  matches(text: string): boolean {
    return this.parts.some((part) => part.fits(text))
  }

  /** A text that fits: the same one for the same seed. */
  generate(seed: number): string {
    if (!this.parts.length) throw new Error(`nothing fits ${this.src}`)
    const some = this.some ?? (this.parts.length === 1 ? this.parts[0].some() : fc.oneof(...this.parts.map((p) => p.some())))
    return fc.sample(some, { seed, numRuns: 1 })[0]
  }

  /** At most how many texts fit, and all of them, if there's an end to them. */
  get size(): number {
    return this.parts.reduce((sum, p) => sum + p.size, 0)
  }
  all(): string[] {
    return [...new Set(this.parts.flatMap((p) => p.all()))]
  }

  /** Its source says all there is to it, so that's what goes in a cache's key. */
  toJSON() {
    return this.src
  }
}
