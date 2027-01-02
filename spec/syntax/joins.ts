import { oneOf, p, syntax, unknown } from './syntax.ts'

// How anything is joined with `|` and `&`. What it is goes in the holes: a pattern about values, or one that matches elements.

// ---- | and & ------------------------------------------------------------------

export const or = syntax({ a: unknown, b: unknown }, ({ a, b }) => ({
  in: p`${a} | ${b}`,
  out: { kind: 'or', parts: [a.out, b.out] },
}))

export const and = syntax({ a: unknown, b: unknown }, ({ a, b }) => ({
  in: p`${a} & ${b}`,
  out: { kind: 'and', parts: [a.out, b.out] },
}))

export const orSeveral = syntax({ a: unknown, b: unknown, c: unknown }, ({ a, b, c }) => ({
  in: p`${a} | ${b} | ${c}`,
  out: { kind: 'or', parts: [a.out, b.out, c.out] },
}))

export const andSeveral = syntax({ a: unknown, b: unknown, c: unknown }, ({ a, b, c }) => ({
  in: p`${a} & ${b} & ${c}`,
  out: { kind: 'and', parts: [a.out, b.out, c.out] },
}))

// ---- which goes first: & ---------------------------------------------------------

export const andThenOr = syntax({ a: unknown, b: unknown, c: unknown }, ({ a, b, c }) => ({
  in: p`${a} & ${b} | ${c}`,
  out: { kind: 'or', parts: [{ kind: 'and', parts: [a.out, b.out] }, c.out] },
}))

export const orThenAnd = syntax({ a: unknown, b: unknown, c: unknown }, ({ a, b, c }) => ({
  in: p`${a} | ${b} & ${c}`,
  out: { kind: 'or', parts: [a.out, { kind: 'and', parts: [b.out, c.out] }] },
}))

// ---- brackets ------------------------------------------------------------------

// they only show in what's inside what
export const brackets = syntax({ a: unknown }, ({ a }) => ({
  in: p`(${a})`,
  out: a.out,
}))

export const orInBrackets = syntax({ a: unknown, b: unknown, c: unknown }, ({ a, b, c }) => ({
  in: p`(${a} | ${b}) & ${c}`,
  out: { kind: 'and', parts: [{ kind: 'or', parts: [a.out, b.out] }, c.out] },
}))

// what's in them stays apart, also when it's joined in the same way
export const orApart = syntax({ a: unknown, b: unknown, c: unknown }, ({ a, b, c }) => ({
  in: p`(${a} | ${b}) | ${c}`,
  out: { kind: 'or', parts: [{ kind: 'or', parts: [a.out, b.out] }, c.out] },
}))

export const andApart = syntax({ a: unknown, b: unknown, c: unknown }, ({ a, b, c }) => ({
  in: p`${a} & (${b} & ${c})`,
  out: { kind: 'and', parts: [a.out, { kind: 'and', parts: [b.out, c.out] }] },
}))

// ---- any of them ------------------------------------------------------------------

export const joined = oneOf(or, and, orSeveral, andSeveral, andThenOr, orThenAnd, orInBrackets, orApart, andApart)
