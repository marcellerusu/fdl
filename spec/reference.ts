// Makes the reference from the cases: npx tsx spec/reference.ts [--serve]
// It writes the pages to `reference/`, always the same ones for the same cases. With --serve it shows them instead, with comments,
// and with what changed since the last commit, to approve or reject.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { page as engine } from './engine/reference.ts'
import { page as mistakes } from './mistakes/reference.ts'
import { page as patterns } from './patterns/reference.ts'
import { casesIn, changedCode, lastCommit } from './reference/changes.ts'
import { changesPage, reference } from './reference/html.ts'
import { serve } from './reference/serve.ts'
import { page as report } from './report/reference.ts'
import { page as syntax } from './syntax/reference.ts'

const pages = () => [syntax(), patterns(), mistakes(), engine(), report()]

if (process.argv.includes('--serve')) {
  const port = Number(process.env.PORT ?? 4004)
  const now = pages()
  const served = { ...reference(now), 'changes.html': changesPage(now) }
  // git writes to its logs with each commit
  const folders = [new URL('../src/', import.meta.url), new URL('../.git/logs/', import.meta.url)].filter((it) => existsSync(it))
  const compared = { before: lastCommit, now: () => casesIn(now), code: changedCode, file: new URL('./reviews.json', import.meta.url), folders }
  serve(() => served, new URL('./comments.json', import.meta.url), compared).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`))
} else {
  const to = new URL('../reference/', import.meta.url)
  mkdirSync(to, { recursive: true })
  for (const [name, html] of Object.entries(reference(pages()))) writeFileSync(new URL(name, to), html)
}
