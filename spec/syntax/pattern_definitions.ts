import { bind } from './binds.ts'
import { condition, different, equal, matches, matchesBuiltin } from './conditions.ts'
import { html, pattern } from './element_patterns.ts'
import { oneOf, p, syntax, word } from './syntax.ts'
import { call, valuePattern } from './value_patterns.ts'

// ---- what it's made of ----------------------------------------------------------

// `value` is listed to be mentioned, and has no pattern of its own: that's what goes after `is`
export const listedValue = syntax({}, () => ({
  in: 'value',
  out: { id: 'value', pattern: null },
}))

const listed = oneOf(bind, listedValue)

// of either kind. Names alone could be both: compile.ts finds out
const body = oneOf(pattern, valuePattern)

// ---- definitions ------------------------------------------------------------

export const definition = syntax({ name: word, bind: listed, body }, ({ name, bind, body }) => ({
  in: p`pattern ${name}(${bind}) is ${body}`,
  out: { kind: 'pattern_definition', id: name, binds: [bind.out], where: [], body: body.out },
}))

export const definitionConstant = syntax({ name: word, body }, ({ name, body }) => ({
  in: p`pattern ${name} is ${body}`,
  out: { kind: 'pattern_definition', id: name, binds: [], where: [], body: body.out },
}))

export const definitionEmpty = syntax({ name: word, body }, ({ name, body }) => ({
  in: p`pattern ${name}() is ${body}`,
  out: { kind: 'pattern_definition', id: name, binds: [], where: [], body: body.out },
}))

export const definitionSeveral = syntax({ name: word, a: listed, b: listed, body }, ({ name, a, b, body }) => ({
  in: p`pattern ${name}(${a}, ${b},) is ${body}`,
  out: {
    kind: 'pattern_definition',
    id: name,
    binds: [a.out, b.out],
    where: [],
    body: body.out,
  },
}))

// ---- where ------------------------------------------------------------------

// only about its binds: a pattern is about one element, so nothing here asks about the page
const aboutBinds = oneOf(equal, different, matches, matchesBuiltin)

export const patternWhere = syntax({ name: word, bind: listed, cond: aboutBinds, body }, ({ name, bind, cond, body }) => ({
  in: p`pattern ${name}(${bind}) where ${cond} is ${body}`,
  out: { kind: 'pattern_definition', id: name, binds: [bind.out], where: [cond.out], body: body.out },
}))

export const patternWhereSeveral = syntax({ name: word, a: listed, b: listed, c: aboutBinds, d: aboutBinds, body }, ({ name, a, b, c, d, body }) => ({
  in: p`pattern ${name}(${a}, ${b})
      where ${c} and ${d}
      is ${body}`,
  out: { kind: 'pattern_definition', id: name, binds: [a.out, b.out], where: [c.out, d.out], body: body.out },
}))

// a comprehension has a `where` of its own
export const patternWhereTwice = syntax({ name: word, mine: aboutBinds, result: html, read: call, list: word, its: condition }, ({ name, mine, result, read, list, its }) => ({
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

export const mistakes = {
  'pattern (name: text) is <any>{name}</any>': '1:9: expected a pattern name, found "("',
  'pattern is(name: text) is <any>{name}</any>': "1:9: `is` is a reserved word: it can't be used as a name",
  'pattern user(name) is <any>{name}</any>': '1:18: expected ":", found ")"',
  'pattern user(name: ) is <any>{name}</any>': '1:20: expected a pattern, found ")"',
  'pattern user(name: text) <any>{name}</any>': '1:26: expected "is", found "<"',
  'pattern user(name: text) is': '1:28: expected a pattern, found end of file',
  'pattern user(name: text) is <any>{name}': '1:29: <any> is never closed',
  'pattern Age is |': '1:16: expected a pattern, found "|"',
  'pattern Age is 1 |': '1:19: expected a pattern, found end of file',
  'pattern Age is 1 2': '1:18: expected nothing more, found "2"',
  'pattern Age is 1 + 1': '1:18: expected nothing more, found "+"',
  'pattern Age is nat(max: )': '1:25: expected a value, found ")"',
  'pattern Age is <b /> | 1': '1:24: `|` and `&` join patterns about values, or patterns that match elements, not one of each',
  'pattern Age is 1 | <b />': '1:20: `|` and `&` join patterns about values, or patterns that match elements, not one of each',
  'pattern Age is (1 | 2) & <b />': '1:26: `|` and `&` join patterns about values, or patterns that match elements, not one of each',
  'pattern user(name: text) is <any>{name}</b>': '1:43: expected </any>, found </b>',
}

const ONE_ELEMENT = "a pattern is about one element, so its `where` can't ask about the page"

export const whereMistakes = {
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
