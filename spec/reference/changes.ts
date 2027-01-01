// What's different in the cases since the last commit, as they're shown on their pages, and what the user said about it.

import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import type { Case, Page } from './html.ts'

const run = promisify(execFile)
const repo = fileURLToPath(new URL('../../', import.meta.url))

/** What the user said about one version of a case: another version has to be reviewed again. */
export type Reviews = Record<string, { hash: string; is: 'approved' | 'rejected' }>
export type Change = {
  id: string
  title: string
  kind: 'added' | 'changed' | 'removed'
  before: string | null
  after: string | null
  /** of `after`: which version it is */
  hash: string
  review: 'approved' | 'rejected' | null
}

export const casesIn = (pages: Page[]): Case[] => pages.flatMap(({ files }) => files.flatMap(({ sections }) => sections.flatMap(({ cases }) => cases)))

export const hashOf = (body: string | null) => createHash('sha256').update(JSON.stringify(body)).digest('hex').slice(0, 16)

/** In the order of the pages, and then those that are gone. */
export const changesIn = (before: Case[], now: Case[], reviews: Reviews): Change[] => {
  const old = new Map(before.map((it) => [it.id, it]))
  const kept = new Set(now.map(({ id }) => id))
  const change = ({ id, title }: Case, kind: Change['kind'], before: string | null, after: string | null): Change => {
    const hash = hashOf(after)
    return { id, title, kind, before, after, hash, review: Object.hasOwn(reviews, id) && reviews[id].hash === hash ? reviews[id].is : null }
  }
  return [
    ...now.flatMap((it) => {
      const was = old.get(it.id)
      return was?.body === it.body ? [] : [change(it, was ? 'changed' : 'added', was?.body ?? null, it.body)]
    }),
    ...before.filter(({ id }) => !kept.has(id)).map((it) => change(it, 'removed', it.body, null)),
  ]
}

/** The files in `src/` that aren't as in the last commit. */
export const changedCode = async () => {
  const { stdout } = await run('git', ['status', '--porcelain', '--untracked-files=all', '--', 'src'], { cwd: repo })
  return stdout.split('\n').filter(Boolean).map((line) => line.slice(3))
}

/** The cases of the last commit, made by its own code. They're kept in a file by commit, since this starts again with each change. */
export const lastCommit = async (): Promise<Case[]> => {
  const commit = (await run('git', ['rev-parse', 'HEAD'], { cwd: repo })).stdout.trim()
  const kept = join(tmpdir(), `fdl-reference-${commit}.json`)
  if (!existsSync(kept)) {
    const dir = mkdtempSync(join(tmpdir(), 'fdl-before-'))
    try {
      const tar = join(dir, 'before.tar')
      await run('git', ['archive', '--output', tar, commit, 'spec', 'src', 'package.json', 'tsconfig.json'], { cwd: repo })
      await run('tar', ['-xf', tar, '-C', dir])
      symlinkSync(join(repo, 'node_modules'), join(dir, 'node_modules'))
      const folders = readdirSync(join(dir, 'spec'), { withFileTypes: true }).filter((it) => it.isDirectory() && existsSync(join(dir, 'spec', it.name, 'reference.ts')))
      const pages = folders.map(({ name }) => `(await import('./spec/${name}/reference.ts')).page()`)
      writeFileSync(join(dir, 'pages.ts'), `import { writeFileSync } from 'node:fs'\nwriteFileSync('pages.json', JSON.stringify([${pages.join(', ')}]))\n`)
      await run(process.execPath, ['--import', 'tsx', 'pages.ts'], { cwd: dir })
      // in one go, so another one never reads half of it
      writeFileSync(join(dir, 'cases.json'), JSON.stringify(casesIn(JSON.parse(readFileSync(join(dir, 'pages.json'), 'utf8')))))
      renameSync(join(dir, 'cases.json'), kept)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
  return JSON.parse(readFileSync(kept, 'utf8'))
}
