// What the cases of what the command prints are written with.

import type fc from 'fast-check'
import { made, type Holes, type Values } from '../holes.ts'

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

/** A case: `where` says what goes in its holes, `make` writes the spec, the page and the report with them filled in. */
export const reports = <Where extends Holes>(where: Where, make: (holes: Values<Where>) => Report) => made(where, make)
