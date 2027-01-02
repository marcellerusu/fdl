import { oneOf, p, syntax, unknown } from './syntax.ts'

// How each kind of `for` is written. What it finds and goes through is in the holes: elements, or values.

// ---- what it goes through --------------------------------------------------------

// or a name, which is an `id`: a snapshot
export const all = syntax({ pattern: unknown }, ({ pattern }) => ({
  in: p`all(${pattern})`,
  out: { kind: 'all', pattern: pattern.out },
}))

// ---- which of them --------------------------------------------------------------

export const whereNone = syntax({}, () => ({
  in: '',
  out: [],
}))

export const whereOne = syntax({ a: unknown }, ({ a }) => ({
  in: p`where ${a}`,
  out: [a.out],
}))

export const whereSeveral = syntax({ a: unknown, b: unknown, c: unknown }, ({ a, b, c }) => ({
  in: p`where ${a} and ${b} and ${c}`,
  out: [a.out, b.out, c.out],
}))

export const where = oneOf(whereNone, whereOne, whereSeveral)

// ---- for --------------------------------------------------------------------

// a pattern for each
export const comprehension = syntax({ result: unknown, read: unknown, from: unknown, where: unknown }, ({ result, read, from, where }) => ({
  in: p`${result} for ${read} in ${from} ${where}`,
  out: { kind: 'comp', result: result.out, read: read.out, in: from.out, where: where.out },
}))

// no pattern before it and no block: what it finds, as it is
export const forAlone = syntax({ read: unknown, from: unknown, where: unknown }, ({ read, from, where }) => ({
  in: p`for ${read} in ${from} ${where}`,
  out: { kind: 'for', read: read.out, in: from.out, where: where.out, body: null },
}))

// a statement
export const forEach = syntax({ read: unknown, from: unknown, where: unknown, a: unknown, b: unknown }, ({ read, from, where, a, b }) => ({
  in: p`for ${read} in ${from} ${where} { ${a} ${b} }`,
  out: { kind: 'for', read: read.out, in: from.out, where: where.out, body: [a.out, b.out] },
}))

export const forEmpty = syntax({ read: unknown, from: unknown, where: unknown }, ({ read, from, where }) => ({
  in: p`for ${read} in ${from} ${where} {}`,
  out: { kind: 'for', read: read.out, in: from.out, where: where.out, body: [] },
}))
