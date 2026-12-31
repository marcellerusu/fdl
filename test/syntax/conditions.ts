import fc from 'fast-check'
import { call, html, pattern } from './patterns.ts'
import { p, syntax, word } from './syntax.ts'
import { id, value } from './values.ts'

// ---- values -----------------------------------------------------------------

export const equal = syntax({ l: value, r: value }, ({ l, r }) => ({
  in: p`${l} == ${r}`,
  out: { kind: 'compare', op: '==', l: l.out, r: r.out },
}))

export const different = syntax({ l: value, r: value }, ({ l, r }) => ({
  in: p`${l} != ${r}`,
  out: { kind: 'compare', op: '!=', l: l.out, r: r.out },
}))

// ---- the page ---------------------------------------------------------------

export const some = syntax({ pattern }, ({ pattern }) => ({
  in: p`some(${pattern})`,
  out: { kind: 'some', pattern: pattern.out },
}))

export const none = syntax({ pattern }, ({ pattern }) => ({
  in: p`none(${pattern})`,
  out: { kind: 'none', pattern: pattern.out },
}))

export const len = syntax({ pattern, n: value }, ({ pattern, n }) => ({
  in: p`len(${pattern}) == ${n}`,
  out: { kind: 'compare', op: '==', l: { kind: 'len', pattern: pattern.out }, r: n.out },
}))

export const lens = syntax({ l: pattern, r: pattern }, ({ l, r }) => ({
  in: p`len(${l}) == len(${r})`,
  out: { kind: 'compare', op: '==', l: { kind: 'len', pattern: l.out }, r: { kind: 'len', pattern: r.out } },
}))

const one = fc.oneof(equal, different, some, none, len, lens)

// ---- for --------------------------------------------------------------------

// no pattern before it: the elements themselves
export const someFor = syntax({ read: call, all: pattern }, ({ read, all }) => ({
  in: p`some(for ${read} in all(${all}))`,
  out: { kind: 'some', pattern: { kind: 'for', read: read.out, in: { kind: 'all', pattern: all.out }, where: [] } },
}))

export const noneFor = syntax({ read: call, name: word, where: one }, ({ read, name, where }) => ({
  in: p`none(for ${read} in ${name} where ${where})`,
  out: { kind: 'none', pattern: { kind: 'for', read: read.out, in: { kind: 'id', id: name }, where: [where.out] } },
}))

export const lenFor = syntax({ read: call, name: word, a: one, b: one, c: one, n: id }, ({ read, name, a, b, c, n }) => ({
  in: p`len(for ${read} in ${name} where ${a} and ${b} and ${c}) == ${n}`,
  out: {
    kind: 'compare',
    op: '==',
    l: { kind: 'len', pattern: { kind: 'for', read: read.out, in: { kind: 'id', id: name }, where: [a.out, b.out, c.out] } },
    r: n.out,
  },
}))

// a comprehension with a where
export const someWhere = syntax({ result: fc.oneof(html, call), read: call, all: pattern, a: one, b: one }, ({ result, read, all, a, b }) => ({
  in: p`some(${result} for ${read} in all(${all}) where ${a} and ${b})`,
  out: {
    kind: 'some',
    pattern: { kind: 'comp', result: result.out, read: read.out, in: { kind: 'all', pattern: all.out }, where: [a.out, b.out] },
  },
}))

export const condition = fc.oneof(one, someFor, noneFor, lenFor, someWhere)

// ---- mistakes ---------------------------------------------------------------

const EXPECTED = 'expected some(...), none(...), len(...) == ... or a comparison (a == b, a != b)'

export const mistakes = {
  '': `1:1: ${EXPECTED}, found end of file`,
  'x': `1:1: ${EXPECTED}, found "x"`,
  'true': `1:1: ${EXPECTED}, found "true"`,
  'cell()': `1:1: ${EXPECTED}, found "cell"`,
  '<p />': `1:1: ${EXPECTED}, found "<"`,
  'not some(p)': `1:1: ${EXPECTED}, found "not"`,
  'x = y': `1:1: ${EXPECTED}, found "x"`,
  'x < y': `1:1: ${EXPECTED}, found "x"`,
  'x ==': '1:5: expected a value, found end of file',
  'x == y == z': '1:8: expected nothing more, found "=="',
  'x == len(p)': '1:6: expected a value, found the reserved word `len`',
  'some p': '1:6: expected "(", found "p"',
  'some()': '1:6: expected a value, found ")"',
  'some(1)': '1:6: expected a pattern, found "1"',
  'some(p': '1:7: expected ")", found end of file',
  'some(p, q)': '1:7: expected ")", found ","',
  'some(p) == 1': '1:9: expected nothing more, found "=="',
  'len(p)': '1:7: expected "==", found end of file',
  'len(p) != 1': '1:8: expected "==", found "!="',
  'len(1) == 1': '1:5: expected a pattern, found "1"',
  'len == 1': `1:1: ${EXPECTED}, found "len"`,
  'some(for)': '1:9: expected a value, found ")"',
  'some(for c() in p where)': `1:24: ${EXPECTED}, found ")"`,
  'some(for c() in p where x == 1 and)': `1:35: ${EXPECTED}, found ")"`,
  'some(for c() in p where x == 1, y == 1)': '1:31: expected ")", found ","',
}
