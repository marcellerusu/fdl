import fc from 'fast-check'
import { condition } from './conditions.ts'
import { allValues, alone, call, pattern } from './patterns.ts'
import { bind } from './binds.ts'
import { p, syntax, word } from './syntax.ts'
import { string, value, whole, yes } from './values.ts'

// ---- statements that only check ---------------------------------------------

export const assert = syntax({ a: condition }, ({ a }) => ({
  in: p`assert ${a}`,
  out: { kind: 'assert', conditions: [a.out] },
}))

export const assertAnd = syntax({ a: condition, b: condition, c: condition }, ({ a, b, c }) => ({
  in: p`assert ${a} and ${b} and ${c}`,
  out: { kind: 'assert', conditions: [a.out, b.out, c.out] },
}))

const asserts = fc.oneof(assert, assertAnd)

export const forEach = syntax({ read: call, all: pattern, a: asserts, b: asserts }, ({ read, all, a, b }) => ({
  in: p`for ${read} in all(${all}) { ${a} ${b} }`,
  out: { kind: 'for', read: read.out, in: { kind: 'all', pattern: all.out }, where: [], body: [a.out, b.out] },
}))

export const forWhere = syntax({ read: call, name: word, a: condition, b: condition, body: asserts }, ({ read, name, a, b, body }) => ({
  in: p`for ${read} in ${name} where ${a} and ${b} { ${body} }`,
  out: { kind: 'for', read: read.out, in: { kind: 'id', id: name }, where: [a.out, b.out], body: [body.out] },
}))

export const forEmpty = syntax({ read: call, name: word }, ({ read, name }) => ({
  in: p`for ${read} in ${name} {}`,
  out: { kind: 'for', read: read.out, in: { kind: 'id', id: name }, where: [], body: [] },
}))

export const forValues = syntax({ n: word, all: allValues, a: condition, body: asserts }, ({ n, all, a, body }) => ({
  in: p`for ${n} in all(${all}) where ${a} { ${body} }`,
  out: { kind: 'for', read: { kind: 'id', id: n }, in: { kind: 'all', pattern: all.out }, where: [a.out], body: [body.out] },
}))

export const within = syntax({ pattern: alone, a: asserts, b: asserts }, ({ pattern, a, b }) => ({
  in: p`within ${pattern} { ${a} ${b} }`,
  out: { kind: 'within', pattern: pattern.out, body: [a.out, b.out] },
}))

export const withinEmpty = syntax({ pattern: alone }, ({ pattern }) => ({
  in: p`within ${pattern} {}`,
  out: { kind: 'within', pattern: pattern.out, body: [] },
}))

// an arm's pattern is what can go after a colon
const one = fc.oneof(whole, string, yes)

export const match = syntax({ name: word, a: one, b: one, body: asserts }, ({ name, a, b, body }) => ({
  in: p`match ${name} { ${a} { ${body} } ${b} {} }`,
  out: {
    kind: 'match',
    value: { kind: 'id', id: name },
    arms: [
      { pattern: a.out, body: [body.out] },
      { pattern: b.out, body: [] },
    ],
    else: null,
  },
}))

export const matchElse = syntax({ name: word, a: one, body: asserts }, ({ name, a, body }) => ({
  in: p`match ${name} { ${a} {} else { ${body} } }`,
  out: { kind: 'match', value: { kind: 'id', id: name }, arms: [{ pattern: a.out, body: [] }], else: [body.out] },
}))

export const matchElseEmpty = syntax({ name: word, a: one }, ({ name, a }) => ({
  in: p`match ${name} { ${a} {} else {} }`,
  out: { kind: 'match', value: { kind: 'id', id: name }, arms: [{ pattern: a.out, body: [] }], else: [] },
}))

export const matchPatterns = syntax({ name: word, own: word, called: word, max: value, a: one, b: one }, ({ name, own, called, max, a, b }) => ({
  in: p`match ${name} {
    ${own} {}
    nat {}
    nat(max: ${max}) {}
    ${called}(n: ${max}) {}
    ${a} | ${b} {}
    (${a} | nat) & text {}
  }`,
  out: {
    kind: 'match',
    value: { kind: 'id', id: name },
    arms: [
      { pattern: { kind: 'id', id: own }, body: [] },
      { pattern: { kind: 'id', id: 'nat' }, body: [] },
      { pattern: { kind: 'call', name: 'nat', args: [{ label: 'max', value: max.out }] }, body: [] },
      { pattern: { kind: 'call', name: called, args: [{ label: 'n', value: max.out }] }, body: [] },
      { pattern: { kind: 'or', parts: [a.out, b.out] }, body: [] },
      { pattern: { kind: 'and', parts: [{ kind: 'or', parts: [a.out, { kind: 'id', id: 'nat' }] }, { kind: 'id', id: 'text' }] }, body: [] },
    ],
    else: null,
  },
}))

export const matchEmpty = syntax({ name: word }, ({ name }) => ({
  in: p`match ${name} {}`,
  out: { kind: 'match', value: { kind: 'id', id: name }, arms: [], else: null },
}))

const blocks = fc.oneof(forEach, forWhere, forEmpty, forValues, within, withinEmpty, match, matchElse, matchElseEmpty, matchPatterns, matchEmpty)

// a for right after an assert is the next statement
export const nested = syntax({ name: word, arm: one, pattern: alone, a: asserts, b: blocks, c: blocks }, ({ name, arm, pattern, a, b, c }) => ({
  in: p`match ${name} {
    ${arm} {
      within ${pattern} {
        ${a}
        ${b}
      }
      ${c}
    }
  }`,
  out: {
    kind: 'match',
    value: { kind: 'id', id: name },
    arms: [{ pattern: arm.out, body: [{ kind: 'within', pattern: pattern.out, body: [a.out, b.out] }, c.out] }],
    else: null,
  },
}))

export const check = fc.oneof(asserts, blocks, nested)

// ---- definitions ------------------------------------------------------------

export const invariant = syntax({ name: word, body: check }, ({ name, body }) => ({
  in: p`invariant ${name}() { ${body} }`,
  out: { kind: 'invariant_definition', id: name, binds: [], where: [], body: [body.out] },
}))

export const invariantWhere = syntax(
  { name: word, x: bind, y: bind, a: condition, b: condition, c: check, d: check },
  ({ name, x, y, a, b, c, d }) => ({
    in: p`invariant ${name}(${x}, ${y},)
      where ${a} and ${b}
    {
      ${c}
      ${d}
    }`,
    out: {
      kind: 'invariant_definition',
      id: name,
      binds: [x.out, y.out],
      where: [a.out, b.out],
      body: [c.out, d.out],
    },
  }),
)

export const invariantEmpty = syntax({ name: word }, ({ name }) => ({
  in: p`invariant ${name}() {}`,
  out: { kind: 'invariant_definition', id: name, binds: [], where: [], body: [] },
}))

// ---- mistakes ---------------------------------------------------------------

const CONDITION = 'expected some(...), none(...), len(...) == ..., a comparison (a == b, a != b) or a pattern about a value (nat(value: a))'

export const statementMistakes = {
  '': '1:1: expected a statement, found end of file',
  'x': '1:1: expected a statement, found "x"',
  'some(p)': '1:1: expected a statement, found "some"',
  '{}': '1:1: expected a statement, found "{"',
  'assert': `1:7: ${CONDITION}, found end of file`,
  'assert x': `1:8: ${CONDITION}, found "x"`,
  'assert x == 1 and': `1:18: ${CONDITION}, found end of file`,
  'assert x == 1, y == 1': '1:14: expected nothing more, found ","',
  'for': '1:4: expected a value, found end of file',
  'for in p {}': '1:5: expected a value, found the reserved word `in`',
  'for c() {}': '1:9: expected "in", found "{"',
  'for c() in p': '1:13: expected "{", found end of file',
  'for c() in p where {}': `1:20: ${CONDITION}, found "{"`,
  'for c() in p { assert x == 1': '1:29: expected a statement, found end of file',
  'within {}': '1:8: expected a pattern, found "{"',
  'within 3 {}': '1:8: expected a pattern, found "3"',
  'within p': '1:9: expected "{", found end of file',
  'match {}': '1:7: expected the name of a value, found "{"',
  'match State.open {}': '1:12: expected "{", found "."',
  'match x { {} }': '1:11: expected a pattern or `else`, found "{"',
  'match x { <b /> {} }': '1:11: expected a pattern or `else`, found "<"',
  'match x { 1 | {} }': '1:15: expected a pattern, found "{"',
  'match x { 1, 2 {} }': '1:12: expected "{", found ","',
  'match x { else {} 1 {} }': '1:19: `else` goes last: nothing after it can run',
  'match x { else {} else {} }': '1:19: `else` goes last: nothing after it can run',
  'match x { else }': '1:16: expected "{", found "}"',
  'match x { _ {} }': '1:11: for anything else, use `else`',
  'match x { .open {} }': '1:11: expected a pattern or `else`, found "."',
  'match x { "open" }': '1:18: expected "{", found "}"',
  'match x { "open" {}': '1:20: expected a pattern or `else`, found end of file',
  'else {}': '1:1: expected a statement, found "else"',
}

export const mistakes = {
  'invariant': '1:10: expected an invariant name, found end of file',
  'invariant all() {}': "1:11: `all` is a reserved word: it can't be used as a name",
  'invariant else() {}': "1:11: `else` is a reserved word: it can't be used as a name",
  'invariant i {}': '1:13: expected "(", found "{"',
  'invariant i(x) {}': '1:14: expected ":", found ")"',
  'invariant i()': '1:14: expected "{", found end of file',
  'invariant i() where {}': `1:21: ${CONDITION}, found "{"`,
  'invariant i() assert x == 1': '1:15: expected "{", found "assert"',
  'invariant i() { assert x == 1': '1:30: expected a statement, found end of file',
  'invariant i() {}}': '1:17: expected nothing more, found "}"',
  'invariants i() {}': '1:1: expected pattern, behaviour or invariant, found "invariants"',
}
