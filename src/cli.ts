// usage: tsx src/cli.ts <app.fdl> <app.html> [--walks N] [--steps N] [--seed N] [--debug]

import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { openDebugger, openRunner } from './browser.ts'
import { compile } from './lang/compile.ts'
import { DEFAULT, report } from './report.ts'

const USAGE = 'usage: tsx src/cli.ts <app.fdl> <app.html> [--walks N] [--steps N] [--seed N] [--debug]'
let args
try {
  args = parseArgs({
    allowPositionals: true,
    options: { walks: { type: 'string', default: String(DEFAULT.walks) }, steps: { type: 'string', default: String(DEFAULT.steps) }, seed: { type: 'string' }, debug: { type: 'boolean' } },
  })
} catch (e) {
  console.error(`${(e as Error).message}\n${USAGE}`)
  process.exit(2)
}
const { values, positionals } = args
const [spec, app] = positionals
const walks = Number(values.walks)
const steps = Number(values.steps)
// a new one each time, unless it's given to run some walks again
const seed = values.seed === undefined ? Math.floor(Math.random() * 2 ** 31) : Number(values.seed)
if (!spec || !app || !(walks > 0) || !(steps > 0) || !(Number.isInteger(seed) && seed >= 0)) {
  console.error(USAGE)
  process.exit(2)
}
const src = readFileSync(spec, 'utf8')
const html = readFileSync(app, 'utf8')
try {
  compile(src, spec) // the browser does it again: this is to report mistakes in the spec
} catch (e) {
  console.error((e as Error).message)
  process.exit(2)
}

// the walk with this seed, as `rerun` runs it, in a browser to step through. It ignores `--walks`
if (values.debug) {
  console.log(`debugging the walk with seed ${seed}. Close the window to stop`)
  await openDebugger(src, spec, html, seed, steps)
  process.exit(0)
}

const runner = await openRunner()
const ran = await runner.run(src, spec, html, { walks, steps, seed })
await runner.close()
const { text, ok } = report(ran, { spec, app, walks, steps, seed })
console.log(text)
process.exit(ok ? 0 : 1)
