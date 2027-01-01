// The page of what patterns about values mean: each case as one example, with texts that fit it and texts that don't.

import type { Law } from '../holes.ts'
import { exampleOf, isLaw, lawOf, show, type Example } from '../reference/examples.ts'
import { code, escape, pageOf, sides, type Case } from '../reference/html.ts'
import { syntaxOf } from '../syntax/reference.ts'
import * as both from './both.ts'
import * as calls from './calls.ts'
import * as laws from './laws.ts'
import * as named from './named.ts'
import type { Meaning } from './pattern.ts'
import * as primitives from './primitives.ts'
import * as values from './values.ts'
import * as where from './where.ts'

/** By what was written, or a list with the definitions that it uses. */
type Mistakes = Record<string, string> | [define: string, src: string, message: string][]
type Export = Example<Meaning> | Mistakes | Law<any, any>
const files: Record<string, Record<string, Export>> = { primitives, values, both, named, calls, where, laws }
const isExample = (x: Export): x is Example<Meaning> => 'make' in x && typeof x.make === 'function'

/** Definitions on a line each: in a case, they can be on the same one. */
const lines = (define: string) => define.trim().split(/\s+(?=pattern )/)

const uses = ({ define = '', src }: Pick<Meaning, 'define' | 'src'>) => [...syntaxOf(define), ...syntaxOf(`x: ${src}`, 'bind')]
const texts = (all: string[]) => [...new Set(all)].map(show).join('\n') || '<i>nothing</i>'

const caseOf = (id: string, title: string, x: Example<Meaning>): Case => {
  const { example, others, holes } = exampleOf(x)
  const { define = '', src, given = {}, matches, doesNotMatch } = example
  const names = Object.entries(given).map(([name, value]) => code(`${name} = ${value}`))
  return {
    id,
    title,
    body: `${sides({ fdl: escape([...lines(define), src].filter(Boolean).join('\n')) })}
${names.length ? `<p class="in">with ${names.join(' ')}</p>\n` : ''}${sides({ 'fits': texts(matches), "doesn't fit": texts(doesNotMatch) })}
${holes}`,
    uses: [...new Set([example, ...others].flatMap(uses))],
  }
}

const mistakesOf = (id: string, mistakes: Mistakes): Case[] =>
  (Array.isArray(mistakes) ? mistakes : Object.entries(mistakes).map(([src, message]) => ['', src, message])).map(([define, src, message]) => ({
    id: `${id}/${define && `${define}: `}${src}`,
    title: [...lines(define), src].filter(Boolean).join('\n'),
    body: `<p class="mistake">${escape(message)}</p>`,
  }))

export const page = () => pageOf('patterns', files, (id, name, x) => (isLaw(x) ? [lawOf(id, x)] : isExample(x) ? [caseOf(id, name, x)] : mistakesOf(id, x)))
