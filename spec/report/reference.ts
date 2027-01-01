// The page of what the command prints: each case as one example, with the spec, the page, and the whole report.

import { arg } from '../../src/report.ts'
import { changes, dedent, exampleOf, marked, type Example } from '../reference/examples.ts'
import { escape, pageOf, sides, type Case } from '../reference/html.ts'
import { syntaxOf } from '../syntax/reference.ts'
import * as failures from './failures.ts'
import type { Report } from './reports.ts'
import * as results from './results.ts'

const files: Record<string, Record<string, Example<Report>>> = { results, failures }

/** The command that prints it. */
const command = ({ options: { walks = 2, steps, seed = 1 } = {}, files = ['app.fdl', 'app.html'] }: Report) =>
  ['npx tsx src/cli.ts', ...files.map(arg), `--walks ${walks}`, ...(steps ? [`--steps ${steps}`] : []), `--seed ${seed}`].join(' ')

const caseOf = (id: string, title: string, x: Example<Report>): Case => {
  const { example, others, rest } = exampleOf(x)
  const textOf = (report: Report) => ({ text: [report.spec, report.page, command(report), report.out].map(dedent).join('\n') })
  const [spec, app] = example.files ?? ['app.fdl', 'app.html']
  return {
    id,
    title,
    body: `${sides({ [spec]: marked(example.spec, null), [app]: escape(dedent(example.page)) })}
${sides({ [command(example)]: escape(dedent(example.out)) })}
${changes(textOf(example), others.map(textOf))}
${rest}`,
    uses: [...new Set([example, ...others].flatMap(({ spec }) => syntaxOf(spec)))],
  }
}

export const page = () => pageOf('report', files, (...args) => [caseOf(...args)])
