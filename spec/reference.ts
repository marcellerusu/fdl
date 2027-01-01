// Makes the reference from the cases: npx tsx spec/reference.ts [--serve]
// It writes the pages to `reference/`, always the same ones for the same cases. With --serve it shows them instead, with comments.

import { mkdirSync, writeFileSync } from 'node:fs'
import { page as engine } from './engine/reference.ts'
import { page as mistakes } from './mistakes/reference.ts'
import { page as patterns } from './patterns/reference.ts'
import { reference } from './reference/html.ts'
import { serve } from './reference/serve.ts'
import { page as report } from './report/reference.ts'
import { page as syntax } from './syntax/reference.ts'

const build = () => reference([syntax(), patterns(), mistakes(), engine(), report()])

if (process.argv.includes('--serve')) {
  const port = Number(process.env.PORT ?? 4004)
  serve(build, new URL('./comments.json', import.meta.url)).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`))
} else {
  const to = new URL('../reference/', import.meta.url)
  mkdirSync(to, { recursive: true })
  for (const [name, html] of Object.entries(build())) writeFileSync(new URL(name, to), html)
}
