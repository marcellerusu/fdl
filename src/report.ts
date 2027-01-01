// What the command prints once the walks are done.

import type { FailureReport, Result, Options } from './run.ts'

export const DEFAULT = { walks: 20, steps: 20 }

/** How the command was called: the files as they were given, and its options. */
export type Called = { spec: string; app: string } & Pick<Options, 'walks' | 'steps' | 'seed'>

/** An argument as a shell needs it. */
export const arg = (a: string) => (/^[\w./:@%+=-]+$/.test(a) ? a : `'${a.replaceAll("'", `'\\''`)}'`)

/** The report, and whether everything passed. `taken`: the steps of all walks. */
export function report({ results, steps: taken }: { results: Result[]; steps: number }, { spec, app, walks, steps, seed }: Called): { text: string; ok: boolean } {
  const out: string[] = []

  /** The command that runs one walk again: with its seed, it does and shrinks the same */
  function rerun(seed: number) {
    const extra = steps === DEFAULT.steps ? [] : ['--steps', String(steps)]
    return ['npx tsx src/cli.ts', arg(spec), arg(app), '--seed', String(seed), '--walks', '1', ...extra].join(' ')
  }

  /** One line for each declaration: the worst of its results, when its listed inputs gave it several, and how often it held or got to its end, so a rare one stands out. */
  function list(title: string, kind: Result['kind']) {
    const marks = new Map<string, Mark[]>()
    for (const r of results) if (r.kind === kind) marks.set(r.decl, [...(marks.get(r.decl) ?? []), mark(r)])
    if (!marks.size) return
    out.push(title)
    const times = new Map<string, number>()
    for (const r of results) if (r.kind === kind) times.set(r.decl, (times.get(r.decl) ?? 0) + r.passed)
    for (const [name, all] of marks) out.push(`  ${(['✗', '?'] as const).find((m) => all.includes(m)) ?? '✓'} ${name} ×${times.get(name)}`)
    out.push('')
  }
  list('invariants', 'invariant')
  list('behaviours', 'behaviour')

  // the same failure usually happens in many walks and behaviours: the one with the fewest steps, then the fewest calls inside its last, is enough
  const failures = new Map<string, FailureReport>()
  const shorter = (a: FailureReport, b: FailureReport) => a.walk.calls.length - b.walk.calls.length || a.steps.length - b.steps.length
  for (const f of results.flatMap((r) => r.failures)) {
    const key = `${f.where.line} ${f.message}`
    const shown = failures.get(key)
    if (!shown || shorter(f, shown) < 0) failures.set(key, f)
  }
  if (failures.size) {
    out.push('failed')
    for (const f of failures.values()) {
      out.push(`  ${f.message}`, `    at ${f.where.file}:${f.where.line}: ${f.where.code}`)
      for (const s of f.steps) out.push(`    in ${s.text}`)
      for (const e of f.errors) out.push(`    page error: ${e}`)
      if (f.readsHover) out.push(`    note: the app's script looked for \`:hover\`, which the runner can't set. It has to use mouse or pointer events`)
      const { calls, from } = f.walk
      if (calls.length) {
        const shrunk = calls.length < from ? `, shrunk from ${from}` : ''
        out.push(`    after ${calls.length} ${calls.length === 1 ? 'step' : 'steps'}${shrunk}. The last one fails:`)
        for (const c of calls) out.push(`      ${c}`)
      }
      out.push(`    rerun: ${rerun(f.walk.seed)}`)
    }
    out.push('')
  }

  const unchecked = results.filter((r) => mark(r) === '?')
  if (unchecked.length) out.push('never checked', ...unchecked.map((r) => `  ? ${r.name}`), '')

  out.push(`${walks} ${walks === 1 ? 'walk' : 'walks'}, ${taken} ${taken === 1 ? 'step' : 'steps'}, seed ${seed}`)
  return { text: out.join('\n'), ok: results.every((r) => mark(r) === '✓') }
}

type Mark = '✓' | '✗' | '?'
const mark = (r: Result): Mark => (r.failures.length ? '✗' : r.passed ? '✓' : '?')
