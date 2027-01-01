// What the cases of what the command prints are written with.

import fc from 'fast-check'

/** A spec, the page it runs on, and the whole report. */
export type Report = {
  /** in `app.fdl`. Line 1 is the first with something on it */
  spec: string
  /** what's in the `<body>`, in `app.html` */
  page: string
  /** two walks of up to 20 steps from seed 1, unless it says otherwise */
  options?: { walks?: number; steps?: number; seed?: number }
  /** what the files are called, if it isn't `app.fdl` and `app.html` */
  files?: [spec: string, app: string]
  /** as it's printed, without the indentation that all of it has */
  out: string
}
export type Case = fc.Arbitrary<Report>

type Values<Where> = { [K in keyof Where]: Where[K] extends fc.Arbitrary<infer T> ? T : never }

/** A case: `where` says what goes in its holes, `make` writes the spec, the page and the report with them filled in. */
export const reports = <Where extends Record<string, fc.Arbitrary<unknown>>>(where: Where, make: (holes: Values<Where>) => Report): Case =>
  fc.record<Record<string, unknown>>(where).map((holes) => make(holes as Values<Where>))
