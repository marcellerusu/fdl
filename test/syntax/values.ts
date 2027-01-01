import fc from 'fast-check'
import { p, syntax, word } from './syntax.ts'

// ---- one value --------------------------------------------------------------

// a variable, or a pattern with no parameters: the parser can't tell which
export const id = syntax({ name: word }, ({ name }) => ({
  in: name,
  out: { kind: 'id', id: name },
}))

export const whole = syntax({ n: fc.nat() }, ({ n }) => ({
  in: `${n}`,
  out: { kind: 'num', v: n },
}))

export const decimal = syntax({}, () => ({
  in: '10.25',
  out: { kind: 'num', v: 10.25 },
}))

// what goes between quotes without escaping it
export const chars = fc.stringMatching(/^[^"\\\n]{0,8}$/)

export const string = syntax({ chars }, ({ chars }) => ({
  in: p`"${chars}"`,
  out: { kind: 'str', v: chars },
}))

export const escapes = syntax({}, () => ({
  in: String.raw`"say \"hi\" \\ \n\there"`,
  out: { kind: 'str', v: 'say "hi" \\ \n\there' },
}))

export const yes = syntax({}, () => ({
  in: 'true',
  out: { kind: 'bool', v: true },
}))

export const no = syntax({}, () => ({
  in: 'false',
  out: { kind: 'bool', v: false },
}))

export const enumCase = syntax({ type: word, name: word }, ({ type, name }) => ({
  in: p`${type}.${name}`,
  out: { kind: 'case', type, name },
}))

// its enum is the one that's expected there
export const enumCaseShort = syntax({ name: word }, ({ name }) => ({
  in: p`.${name}`,
  out: { kind: 'case', type: null, name },
}))

const one = fc.oneof(id, whole, decimal, string, escapes, yes, no, enumCase, enumCaseShort)

// ---- several ----------------------------------------------------------------

export const plus = syntax({ l: one, r: one }, ({ l, r }) => ({
  in: p`${l} + ${r}`,
  out: { kind: 'binary', op: '+', l: l.out, r: r.out },
}))

export const minus = syntax({ l: one, r: one }, ({ l, r }) => ({
  in: p`${l} - ${r}`,
  out: { kind: 'binary', op: '-', l: l.out, r: r.out },
}))

export const times = syntax({ l: one, r: one }, ({ l, r }) => ({
  in: p`${l} * ${r}`,
  out: { kind: 'binary', op: '*', l: l.out, r: r.out },
}))

export const negative = syntax({ e: one }, ({ e }) => ({
  in: p`-${e}`,
  out: { kind: 'neg', e: e.out },
}))

export const pair = syntax({ a: one, b: one }, ({ a, b }) => ({
  in: p`(${a}, ${b})`,
  out: { kind: 'tuple', items: [a.out, b.out] },
}))

export const triple = syntax({ a: one, b: one, c: one }, ({ a, b, c }) => ({
  in: p`(${a}, ${b}, ${c},)`,
  out: { kind: 'tuple', items: [a.out, b.out, c.out] },
}))

const several = fc.oneof(plus, minus, times, negative, pair, triple)

// ---- parentheses: they only show in what's inside what ------------------------

export const parens = syntax({ e: several }, ({ e }) => ({
  in: p`((${e}))`,
  out: e.out,
}))

export const parensInside = syntax({ a: several, b: several, c: several }, ({ a, b, c }) => ({
  in: p`(${a}) - (${b}) * -(${c})`,
  out: { kind: 'binary', op: '-', l: a.out, r: { kind: 'binary', op: '*', l: b.out, r: { kind: 'neg', e: c.out } } },
}))

export const value = fc.oneof(one, several, parens, parensInside)

// ---- which goes first ---------------------------------------------------------

const [a, b, c] = ['a', 'b', 'c'].map((id) => ({ kind: 'id', id }))

export const order = {
  '* before +, on the right': { in: 'a + b * c', out: { kind: 'binary', op: '+', l: a, r: { kind: 'binary', op: '*', l: b, r: c } } },
  '* before +, on the left': { in: 'a * b + c', out: { kind: 'binary', op: '+', l: { kind: 'binary', op: '*', l: a, r: b }, r: c } },
  '+ in parentheses before *': { in: '(a + b) * c', out: { kind: 'binary', op: '*', l: { kind: 'binary', op: '+', l: a, r: b }, r: c } },
  '- from the left': { in: 'a - b - c', out: { kind: 'binary', op: '-', l: { kind: 'binary', op: '-', l: a, r: b }, r: c } },
  '- and + from the left': { in: 'a - b + c', out: { kind: 'binary', op: '+', l: { kind: 'binary', op: '-', l: a, r: b }, r: c } },
  '- on the right in parentheses': { in: 'a - (b - c)', out: { kind: 'binary', op: '-', l: a, r: { kind: 'binary', op: '-', l: b, r: c } } },
  '* from the left': { in: 'a * b * c', out: { kind: 'binary', op: '*', l: { kind: 'binary', op: '*', l: a, r: b }, r: c } },
  'negative before *': { in: '-a * b', out: { kind: 'binary', op: '*', l: { kind: 'neg', e: a }, r: b } },
  'negative after an operator': { in: 'a - -b', out: { kind: 'binary', op: '-', l: a, r: { kind: 'neg', e: b } } },
  'no spaces': { in: 'a-b*c', out: { kind: 'binary', op: '-', l: a, r: { kind: 'binary', op: '*', l: b, r: c } } },
}

// ---- mistakes ---------------------------------------------------------------

export const mistakes = {
  '': '1:1: expected a value, found end of file',
  'where': '1:1: expected a value, found the reserved word `where`',
  '_': "1:1: `_` isn't a value: to allow any, leave it out",
  'a + _': "1:5: `_` isn't a value: to allow any, leave it out",
  '(a, _)': "1:5: `_` isn't a value: to allow any, leave it out",
  'a +': '1:4: expected a value, found end of file',
  '+ a': '1:1: expected a value, found "+"',
  'a b': '1:3: expected nothing more, found "b"',
  'a / b': '1:3: expected nothing more, found "/"',
  'a % b': '1:3: unexpected character "%"',
  '1.': '1:2: expected nothing more, found "."',
  '.5': '1:2: expected an enum case, found "5"',
  'State.': '1:7: expected an enum case, found end of file',
  '"open': '1:1: unterminated string',
  '"open\nflagged"': '1:1: unterminated string',
  '"open\\': '1:1: unterminated string',
  '"open\\"': '1:1: unterminated string',
  '"open\\\nflagged"': '1:1: unterminated string',
  '"open \\q"': String.raw`1:7: unknown escape \q: the escapes are \n, \t, \" and \\`,
  '"\\u0041"': String.raw`1:2: unknown escape \u: the escapes are \n, \t, \" and \\`,
  '(a': '1:3: expected ")", found end of file',
  '()': '1:2: expected a value, found ")"',
  '(a,)': '1:1: a tuple has at least two values: (a, b)',
  'a // b': '1:3: there are no comments: whatever matters has to be specified',
}
