import type { Arg } from './parser.ts'

/** A mistake in a call's arguments, at `line`. */
export class ArgsError extends Error {
  constructor(message: string, readonly line: number) {
    super(message)
  }
}

/** Matches the arguments of a call to `what` with its `params`, by name: each has a label, or is a name that's the same as its parameter's. */
export function matchArgs(what: string, params: string[], args: Arg[]): Map<string, Arg> {
  const sig = `${what}(${params.join(', ')})`
  const given = new Map<string, Arg>()
  for (const a of args) {
    const punned = a.label === null && a.value.kind === 'id' ? a.value.id : undefined
    if (a.label === null && a.value.kind === 'any') throw new ArgsError(`${sig}: leave out \`_\`. Arguments have no positions, and a parameter with no argument is any value`, a.line)
    const name = a.label ?? punned
    if (name === undefined) throw new ArgsError(`${sig}: this argument needs a label, the parameter it's for, e.g. ${params[0] ?? 'x'}: ...`, a.line)
    if (!params.includes(name)) throw new ArgsError(punned ? `\`${name}\` isn't a parameter of ${sig}: label it, e.g. ${params[0] ?? 'x'}: ${name}` : `${sig} has no parameter \`${name}\``, a.line)
    if (given.has(name)) throw new ArgsError(`${sig}: \`${name}\` is given twice`, a.line)
    given.set(name, a)
  }
  return given
}
