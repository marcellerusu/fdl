import fc from 'fast-check'
import { bind } from './binds.ts'
import { allValues, call, html, pattern } from './patterns.ts'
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

// ---- a pattern about values ---------------------------------------------------

// any call: compile.ts finds out what it's about, and if it has a value
export const matches = syntax({ name: word, n: value, value }, ({ name, n, value }) => ({
  in: p`${name}(n: ${n}, value: ${value})`,
  out: {
    kind: 'call',
    name,
    args: [
      { label: 'n', value: n.out },
      { label: 'value', value: value.out },
    ],
  },
}))

export const matchesBuiltin = syntax({ name: fc.constantFrom('nat', 'bool', 'text', 'rawstring'), value }, ({ name, value }) => ({
  in: p`${name}(value: ${value})`,
  out: { kind: 'call', name, args: [{ label: 'value', value: value.out }] },
}))

const one = fc.oneof(equal, different, some, none, len, lens, matches, matchesBuiltin)

// ---- for --------------------------------------------------------------------

// no pattern before it: the elements themselves. It has no block, which a `for` statement does
export const someFor = syntax({ read: call, all: pattern }, ({ read, all }) => ({
  in: p`some(for ${read} in all(${all}))`,
  out: { kind: 'some', pattern: { kind: 'for', read: read.out, in: { kind: 'all', pattern: all.out }, where: [], body: null } },
}))

export const noneFor = syntax({ read: call, name: word, where: one }, ({ read, name, where }) => ({
  in: p`none(for ${read} in ${name} where ${where})`,
  out: { kind: 'none', pattern: { kind: 'for', read: read.out, in: { kind: 'id', id: name }, where: [where.out], body: null } },
}))

export const lenFor = syntax({ read: call, name: word, a: one, b: one, c: one, n: id }, ({ read, name, a, b, c, n }) => ({
  in: p`len(for ${read} in ${name} where ${a} and ${b} and ${c}) == ${n}`,
  out: {
    kind: 'compare',
    op: '==',
    l: { kind: 'len', pattern: { kind: 'for', read: read.out, in: { kind: 'id', id: name }, where: [a.out, b.out, c.out], body: null } },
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

// through values, which take a name
export const someValues = syntax({ n: word, all: allValues, a: one, b: one }, ({ n, all, a, b }) => ({
  in: p`some(for ${n} in all(${all}) where ${a} and ${b})`,
  out: { kind: 'some', pattern: { kind: 'for', read: { kind: 'id', id: n }, in: { kind: 'all', pattern: all.out }, where: [a.out, b.out], body: null } },
}))

export const lenValues = syntax({ n: word, all: allValues, r: id }, ({ n, all, r }) => ({
  in: p`len(for ${n} in all(${all})) == ${r}`,
  out: {
    kind: 'compare',
    op: '==',
    l: { kind: 'len', pattern: { kind: 'for', read: { kind: 'id', id: n }, in: { kind: 'all', pattern: all.out }, where: [], body: null } },
    r: r.out,
  },
}))

export const condition = fc.oneof(one, someFor, noneFor, lenFor, someWhere, someValues, lenValues)

// ---- a pattern's ------------------------------------------------------------

// only about its binds: a pattern is about one element, so nothing here asks about the page
const aboutBinds = fc.oneof(equal, different, matches, matchesBuiltin)

export const patternWhere = syntax({ name: word, bind, cond: aboutBinds, body: pattern }, ({ name, bind, cond, body }) => ({
  in: p`pattern ${name}(${bind}) where ${cond} is ${body}`,
  out: { kind: 'pattern_definition', id: name, binds: [bind.out], where: [cond.out], body: body.out },
}))

export const patternWhereSeveral = syntax({ name: word, a: bind, b: bind, c: aboutBinds, d: aboutBinds, body: pattern }, ({ name, a, b, c, d, body }) => ({
  in: p`pattern ${name}(${a}, ${b})
      where ${c} and ${d}
      is ${body}`,
  out: { kind: 'pattern_definition', id: name, binds: [a.out, b.out], where: [c.out, d.out], body: body.out },
}))

export const patternWhereTuple = syntax({ name: word, a: value, b: value, c: value, d: value, body: pattern }, ({ name, a, b, c, d, body }) => ({
  in: p`pattern ${name} where (${a}, ${b}) != (${c}, ${d}) is ${body}`,
  out: {
    kind: 'pattern_definition',
    id: name,
    binds: [],
    where: [{ kind: 'compare', op: '!=', l: { kind: 'tuple', items: [a.out, b.out] }, r: { kind: 'tuple', items: [c.out, d.out] } }],
    body: body.out,
  },
}))

// `value` is listed to be mentioned, and has no pattern of its own: that's what goes after `is`
export const patternWhereValue = syntax({ name: word, bind, r: value, max: value }, ({ name, bind, r, max }) => ({
  in: p`pattern ${name}(${bind}, value) where value == ${r} is nat(max: ${max})`,
  out: {
    kind: 'pattern_definition',
    id: name,
    binds: [bind.out, { id: 'value', pattern: null }],
    where: [{ kind: 'compare', op: '==', l: { kind: 'id', id: 'value' }, r: r.out }],
    body: { kind: 'call', name: 'nat', args: [{ label: 'max', value: max.out }] },
  },
}))

export const patternValueFirst = syntax({ name: word, bind }, ({ name, bind }) => ({
  in: p`pattern ${name}(value, ${bind},) is text`,
  out: { kind: 'pattern_definition', id: name, binds: [{ id: 'value', pattern: null }, bind.out], where: [], body: { kind: 'id', id: 'text' } },
}))

// a comprehension has a `where` of its own
export const patternWhereTwice = syntax({ name: word, mine: aboutBinds, result: html, read: call, list: word, its: one }, ({ name, mine, result, read, list, its }) => ({
  in: p`pattern ${name} where ${mine} is ${result} for ${read} in ${list} where ${its}`,
  out: {
    kind: 'pattern_definition',
    id: name,
    binds: [],
    where: [mine.out],
    body: { kind: 'comp', result: result.out, read: read.out, in: { kind: 'id', id: list }, where: [its.out] },
  },
}))

// ---- mistakes ---------------------------------------------------------------

const ONE_ELEMENT = "a pattern is about one element, so its `where` can't ask about the page"

export const patternWhereMistakes = {
  'pattern p(x: nat) where is <b />': '1:25: expected a comparison (a == b, a != b) or a pattern about a value (nat(value: a)), found "is"',
  'pattern p(x: nat) where x is <b />': '1:25: expected a comparison (a == b, a != b) or a pattern about a value (nat(value: a)), found "x"',
  'pattern p(x: nat) where x == 1 and is <b />': '1:36: expected a comparison (a == b, a != b) or a pattern about a value (nat(value: a)), found "is"',
  'pattern p(x: nat) where x == 1 <b />': '1:32: expected "is", found "<"',
  'pattern p(x: nat) where some(<b />) is <b />': `1:25: ${ONE_ELEMENT}`,
  'pattern p(x: nat) where x == 1 and none(<b />) is <b />': `1:36: ${ONE_ELEMENT}`,
  'pattern p(x: nat) where len(<b />) == x is <b />': `1:25: ${ONE_ELEMENT}`,
  'pattern p(value: nat) is nat': "1:16: `value` is what the pattern matches: what it fits goes after `is`",
  'pattern p(x) is nat': '1:12: expected ":", found ")"',
  'behaviour b(value) {}': '1:18: expected ":", found ")"',
  'invariant i(value) {}': '1:18: expected ":", found ")"',
  'pattern p(x: nat) is <b /> where x == 1': "1:28: a pattern's `where` goes before its `is`",
  'pattern p(x: nat) is nat where x == 1': "1:26: a pattern's `where` goes before its `is`",
}


const EXPECTED = 'expected some(...), none(...), len(...) == ..., a comparison (a == b, a != b) or a pattern about a value (nat(value: a))'

export const mistakes = {
  '': `1:1: ${EXPECTED}, found end of file`,
  'x': `1:1: ${EXPECTED}, found "x"`,
  'true': `1:1: ${EXPECTED}, found "true"`,
  'nat': `1:1: ${EXPECTED}, found "nat"`,
  'nat(value: x) | nat(value: y)': '1:15: expected nothing more, found "|"',
  'nat(value: )': '1:12: expected a value, found ")"',
  '<p />': `1:1: ${EXPECTED}, found "<"`,
  'not some(p)': `1:1: ${EXPECTED}, found "not"`,
  'x = y': `1:1: ${EXPECTED}, found "x"`,
  'x < y': `1:1: ${EXPECTED}, found "x"`,
  'x == _': "1:6: `_` isn't a value: to allow any, leave it out",
  'some(for c(a: _) in p)': "1:15: `_` isn't a value: to allow any, leave it out",
  'x ==': '1:5: expected a value, found end of file',
  'x == y == z': '1:8: expected nothing more, found "=="',
  'x == len(p)': '1:6: expected a value, found the reserved word `len`',
  'some p': '1:6: expected "(", found "p"',
  'some()': '1:6: expected a pattern, found ")"',
  'some(1)': '1:6: expected a pattern, found "1"',
  'some(p': '1:7: expected ")", found end of file',
  'some(p, q)': '1:7: expected ")", found ","',
  'some(p) == 1': '1:9: expected nothing more, found "=="',
  'len(p)': '1:7: expected "==", found end of file',
  'len(p) != 1': '1:8: expected "==", found "!="',
  'len(1) == 1': '1:5: expected a pattern, found "1"',
  'len == 1': `1:1: ${EXPECTED}, found "len"`,
  'some(for)': '1:9: expected a value, found ")"',
  'some(for n in all())': '1:19: expected a pattern, found ")"',
  'some(for n in all(1 |))': '1:22: expected a pattern, found ")"',
  'some(for n in all(1, 2))': '1:20: expected ")", found ","',
  'some(for n in all(1 | <b />))': '1:23: `|` and `&` join patterns about values, or patterns that match elements, not one of each',
  'some(all(1 | 2))': '1:6: expected a pattern, found the reserved word `all`',
  'some(1 | 2)': '1:6: expected a pattern before |',
  'some(for c() in p where)': `1:24: ${EXPECTED}, found ")"`,
  'some(for c() in p where x == 1 and)': `1:35: ${EXPECTED}, found ")"`,
  'some(for c() in p where x == 1, y == 1)': '1:31: expected ")", found ","',
}
