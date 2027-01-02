import { condition } from './conditions.ts'
import { check } from './invariant.ts'
import { alone, pattern } from './element_patterns.ts'
import { bind } from './binds.ts'
import { oneOf, p, syntax, word } from './syntax.ts'
import { call } from './value_patterns.ts'
import { escapes, id, string } from './values.ts'

// ---- actions ----------------------------------------------------------------

export const click = syntax({ pattern: alone }, ({ pattern }) => ({
  in: p`click ${pattern}`,
  out: { kind: 'click', pattern: pattern.out },
}))

export const rightClick = syntax({ pattern: alone }, ({ pattern }) => ({
  in: p`right click ${pattern}`,
  out: { kind: 'right_click', pattern: pattern.out },
}))

export const hover = syntax({ pattern: alone }, ({ pattern }) => ({
  in: p`hover ${pattern}`,
  out: { kind: 'hover', pattern: pattern.out },
}))

export const drag = syntax({ from: alone, to: alone }, ({ from, to }) => ({
  in: p`drag ${from} to ${to}`,
  out: { kind: 'drag', from: from.out, to: to.out },
}))

export const typeText = syntax({ text: oneOf(string, escapes, id), pattern: alone }, ({ text, pattern }) => ({
  in: p`type ${text} ${pattern}`,
  out: { kind: 'type', text: text.out, pattern: pattern.out },
}))

// which keys there are is for the compiler
export const keypress = syntax({ key: string }, ({ key }) => ({
  in: p`keypress ${key}`,
  out: { kind: 'keypress', key: key.out },
}))

const action = oneOf(click, rightClick, hover, drag, typeText, keypress)

// ---- snapshots --------------------------------------------------------------

export const snapshot = syntax({ name: word, pattern }, ({ name, pattern }) => ({
  in: p`${name} := all(${pattern})`,
  out: { kind: 'snapshot', id: name, value: { kind: 'all', pattern: pattern.out } },
}))

// ---- one after another --------------------------------------------------------

// calling a behaviour is written as calling a pattern is
const step = oneOf(action, snapshot, call, check)

export const steps = syntax({ pattern: alone, read: call, name: word, a: step, b: step, c: step }, ({ pattern, read, name, a, b, c }) => ({
  in: p`within ${pattern} {
    ${a}
    ${b}
    for ${read} in ${name} {
      ${c}
    }
  }`,
  out: {
    kind: 'within',
    pattern: pattern.out,
    body: [a.out, b.out, { kind: 'for', read: read.out, in: { kind: 'id', id: name }, where: [], body: [c.out] }],
  },
}))

const statement = oneOf(step, steps)

// ---- definitions ------------------------------------------------------------

export const behaviour = syntax({ name: word, body: statement }, ({ name, body }) => ({
  in: p`behaviour ${name}() { ${body} }`,
  out: { kind: 'behaviour_definition', id: name, binds: [], where: [], body: [body.out] },
}))

export const behaviourWhere = syntax(
  { name: word, x: bind, y: bind, a: condition, b: condition, c: statement, d: statement },
  ({ name, x, y, a, b, c, d }) => ({
    in: p`behaviour ${name}(${x}, ${y},)
      where ${a} and ${b}
    {
      ${c}
      ${d}
    }`,
    out: {
      kind: 'behaviour_definition',
      id: name,
      binds: [x.out, y.out],
      where: [a.out, b.out],
      body: [c.out, d.out],
    },
  }),
)

export const behaviourEmpty = syntax({ name: word }, ({ name }) => ({
  in: p`behaviour ${name}() {}`,
  out: { kind: 'behaviour_definition', id: name, binds: [], where: [], body: [] },
}))

// ---- mistakes ---------------------------------------------------------------

const TEXT = 'expected the text to type (a string or a variable), e.g. type "hello" <input />'

export const statementMistakes = {
  'click': '1:6: expected a pattern, found end of file',
  'click 3': '1:7: expected a pattern, found "3"',
  'click "Save"': '1:7: expected a pattern, found "Save"',
  'click a, b': '1:8: expected nothing more, found ","',
  'right a': '1:7: expected "click", found "a"',
  'right click 3': '1:13: expected a pattern, found "3"',
  'hover 3': '1:7: expected a pattern, found "3"',
  'drag a': '1:7: expected "to", found end of file',
  'drag a b': '1:8: expected "to", found "b"',
  'drag a to': '1:10: expected a pattern, found end of file',
  'drag 3 to a': '1:6: expected a pattern, found "3"',
  'drag a to 3': '1:11: expected a pattern, found "3"',
  'type': `1:5: ${TEXT}, found end of file`,
  'type <p />': `1:6: ${TEXT}, found "<"`,
  'type 3 a': `1:6: ${TEXT}, found "3"`,
  'type "hi"': '1:10: expected a pattern, found end of file',
  'type "a" "b"': '1:10: expected a pattern, found "b"',
  'keypress': '1:9: expected a key, e.g. "space", found end of file',
  'keypress enter': '1:10: expected a key, e.g. "space", found "enter"',
  'keypress right': '1:10: expected a key, e.g. "space", found "right"',
  'keypress .enter': '1:10: expected a key, e.g. "space", found "."',
  'keypress "enter" a': '1:18: expected nothing more, found "a"',
  'r := a': '1:6: expected "all", found "a"',
  'r := all()': '1:10: expected a pattern, found ")"',
  'r := all(1)': '1:10: expected a pattern, found "1"',
  'r = all(a)': '1:1: expected a statement, found "r"',
  'all := all(a)': "1:1: `all` is a reserved word: it can't be used as a name",
  'open(': '1:6: unfinished behaviour call: expected a name or ")", found end of file',
  'open(x y)': '1:8: expected "," or ")", found "y"',
  'is()': '1:1: expected a statement, found "is"',
}

export const mistakes = {
  'behaviour': '1:10: expected a behaviour name, found end of file',
  'behaviour all() {}': "1:11: `all` is a reserved word: it can't be used as a name",
  'behaviour b {}': '1:13: expected "(", found "{"',
  'behaviour b()': '1:14: expected "{", found end of file',
  'behaviour b() click a': '1:15: expected "{", found "click"',
  'behaviour b() { click a': '1:24: expected a statement, found end of file',
  'behavior b() {}': '1:1: expected pattern, behaviour or invariant, found "behavior"',
  'enum State { open }': '1:1: expected pattern, behaviour or invariant, found "enum"',
}
