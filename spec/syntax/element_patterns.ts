import fc from 'fast-check'
import { later, oneOf, p, syntax, word, type Case } from './syntax.ts'
import { argument, call } from './value_patterns.ts'
import { chars, escapes, id, string } from './values.ts'

// any of these, inside another
const inner = later(() => alone, id)
const innerPattern = later(() => pattern, id)

// ---- literals ---------------------------------------------------------------

// tags and attributes are the page's words: they can have dashes, and be reserved words
const tag = Object.assign(fc.stringMatching(/^[a-z][a-z0-9-]{0,7}$/).filter((name) => name !== 'any'), { examples: fc.constantFrom('p', 'button', 'my-cell') })
const attr = Object.assign(fc.oneof(fc.stringMatching(/^[a-z][a-z0-9-]{0,7}$/), fc.constantFrom('for', 'type')), { examples: fc.constantFrom('class', 'data-x', 'for') })
const words = Object.assign(fc.array(fc.stringMatching(/^[^\s<{]{1,6}$/), { minLength: 1, maxLength: 3 }).map((words) => words.join(' ')), { examples: fc.lorem({ maxCount: 3 }) })

export const anyTag = syntax({}, () => ({
  in: '<any />',
  out: { kind: 'html_pattern', tag: null, attrs: [], children: [] },
}))

export const tagged = syntax({ tag }, ({ tag }) => ({
  in: p`<${tag} />`,
  out: { kind: 'html_pattern', tag, attrs: [], children: [] },
}))

export const closed = syntax({ tag }, ({ tag }) => ({
  in: p`<${tag}></${tag}>`,
  out: { kind: 'html_pattern', tag, attrs: [], children: [] },
}))

const innerHtml = later(() => html, anyTag)

// only has to be there, whatever its value
export const attrPresent = syntax({ tag, attr }, ({ tag, attr }) => ({
  in: p`<${tag} ${attr} />`,
  out: { kind: 'html_pattern', tag, attrs: [{ name: attr, value: null }], children: [] },
}))

export const attrString = syntax({ tag, attr, chars }, ({ tag, attr, chars }) => ({
  in: p`<${tag} ${attr}="${chars}" />`,
  out: { kind: 'html_pattern', tag, attrs: [{ name: attr, value: { kind: 'str', v: chars } }], children: [] },
}))

// a pattern about values, or a value: what an argument of a call is
export const attrPattern = syntax({ tag, attr, pattern: argument }, ({ tag, attr, pattern }) => ({
  in: p`<${tag} ${attr}={${pattern}} />`,
  out: { kind: 'html_pattern', tag, attrs: [{ name: attr, value: pattern.out }], children: [] },
}))

export const attrSeveral = syntax({ tag, a: attr, b: attr, c: attr, chars, value: argument }, ({ tag, a, b, c, chars, value }) => ({
  in: p`<${tag} ${a} ${b}="${chars}" ${c}={${value}}></${tag}>`,
  out: {
    kind: 'html_pattern',
    tag,
    attrs: [
      { name: a, value: null },
      { name: b, value: { kind: 'str', v: chars } },
      { name: c, value: value.out },
    ],
    children: [],
  },
}))

export const textChild = syntax({ tag, words }, ({ tag, words }) => ({
  in: p`<${tag}>${words}</${tag}>`,
  out: { kind: 'html_pattern', tag, attrs: [], children: [{ kind: 'text_node', text: words }] },
}))

export const literalChild = syntax({ tag, child: innerHtml }, ({ tag, child }) => ({
  in: p`<${tag}>${child}</${tag}>`,
  out: { kind: 'html_pattern', tag, attrs: [], children: [child.out] },
}))

// braces around a literal change nothing
export const childInBraces = syntax({ tag, child: oneOf(string, escapes, inner) }, ({ tag, child }) => ({
  in: p`<${tag}>{${child}}</${tag}>`,
  out: { kind: 'html_pattern', tag, attrs: [], children: [child.out] },
}))

export const severalChildren = syntax({ tag, a: words, b: innerHtml, c: words, d: id, chars }, ({ tag, a, b, c, d, chars }) => ({
  in: p`<${tag}>${a}${b}${c}{${d}}{"${chars}"}</${tag}>`,
  out: {
    kind: 'html_pattern',
    tag,
    attrs: [],
    children: [{ kind: 'text_node', text: a }, b.out, { kind: 'text_node', text: c }, d.out, { kind: 'str', v: chars }],
  },
}))

// whitespace around text is layout, and alone it isn't text
export const layout = syntax({ tag, a: words, b: innerHtml, c: words, d: id }, ({ tag, a, b, c, d }) => ({
  in: p`<${tag}>
    ${a}
    ${b}

    ${c} {${d}}
  </${tag}>`,
  out: {
    kind: 'html_pattern',
    tag,
    attrs: [],
    children: [{ kind: 'text_node', text: a }, b.out, { kind: 'text_node', text: c }, d.out],
  },
}))

// between words too: several spaces, or a line break, are one space. In a string they're kept
export const textLayout = syntax({ tag, a: words, b: words, space: Object.assign(fc.constantFrom('  ', '\n  ', '\t', ' \n\n '), { examples: fc.constant('    ') }) }, ({ tag, a, b, space }) => ({
  in: p`<${tag}>${space}${a}${space}${b}${space}</${tag}>`,
  out: { kind: 'html_pattern', tag, attrs: [], children: [{ kind: 'text_node', text: `${a} ${b}` }] },
}))

export const html: Case = oneOf(anyTag, tagged, closed, attrPresent, attrString, attrPattern, attrSeveral, textChild, literalChild, childInBraces, severalChildren, layout, textLayout)

// ---- & and | ------------------------------------------------------------------

// parentheses only show in what's inside what
export const parens = syntax({ pattern: inner }, ({ pattern }) => ({
  in: p`(${pattern})`,
  out: pattern.out,
}))

const one = oneOf(id, html, call, parens)

export const and = syntax({ l: one, r: one }, ({ l, r }) => ({
  in: p`${l} & ${r}`,
  out: { kind: 'and', parts: [l.out, r.out] },
}))

export const or = syntax({ l: one, r: one }, ({ l, r }) => ({
  in: p`${l} | ${r}`,
  out: { kind: 'or', parts: [l.out, r.out] },
}))

const joined = oneOf(and, or)

// one pattern or several joined, with no for: what an action or a within can have
export const alone: Case = oneOf(one, joined)

// ---- for ----------------------------------------------------------------------

export const forAll = syntax({ result: oneOf(html, call), read: call, all: innerPattern }, ({ result, read, all }) => ({
  in: p`${result} for ${read} in all(${all})`,
  out: { kind: 'comp', result: result.out, read: read.out, in: { kind: 'all', pattern: all.out }, where: [] },
}))

// through a snapshot: the parser only sees a name
export const forName = syntax({ result: oneOf(html, call), read: call, name: word }, ({ result, read, name }) => ({
  in: p`${result} for ${read} in ${name}`,
  out: { kind: 'comp', result: result.out, read: read.out, in: { kind: 'id', id: name }, where: [] },
}))

export const forParens = syntax({ result: joined, read: call, all: innerPattern }, ({ result, read, all }) => ({
  in: p`(${result}) for ${read} in all(${all})`,
  out: { kind: 'comp', result: result.out, read: read.out, in: { kind: 'all', pattern: all.out }, where: [] },
}))

const comprehension = oneOf(forAll, forName, forParens)

export const forChild = syntax({ tag, child: comprehension }, ({ tag, child }) => ({
  in: p`<${tag}>{${child}}</${tag}>`,
  out: { kind: 'html_pattern', tag, attrs: [], children: [child.out] },
}))

export const pattern: Case = oneOf(alone, comprehension, forChild)

// ---- which goes first -----------------------------------------------------------

const [a, b, c] = ['a', 'b', 'c'].map((id) => ({ kind: 'id', id }))

const paragraph = { kind: 'html_pattern', tag: 'p', attrs: [], children: [] }
const callB = { kind: 'call', name: 'b', args: [] }

export const order = {
  'one & for several': { in: 'a & b & c', out: { kind: 'and', parts: [a, b, c] } },
  'one | for several': { in: 'a | b | c', out: { kind: 'or', parts: [a, b, c] } },
  '& before |, on the left': { in: 'a & b | c', out: { kind: 'or', parts: [{ kind: 'and', parts: [a, b] }, c] } },
  '& before |, on the right': { in: 'a | b & c', out: { kind: 'or', parts: [a, { kind: 'and', parts: [b, c] }] } },
  '| in parentheses before &': { in: '(a | b) & c', out: { kind: 'and', parts: [{ kind: 'or', parts: [a, b] }, c] } },
  '& in parentheses stays apart': { in: 'a & (b & c)', out: { kind: 'and', parts: [a, { kind: 'and', parts: [b, c] }] } },
  '| in parentheses stays apart': { in: '(a | b) | c', out: { kind: 'or', parts: [{ kind: 'or', parts: [a, b] }, c] } },
  'for before &': {
    in: 'a & <p /> for b() in all(c)',
    out: { kind: 'and', parts: [a, { kind: 'comp', result: paragraph, read: callB, in: { kind: 'all', pattern: c }, where: [] }] },
  },
  'for before |': {
    in: '<p /> for b() in c | a',
    out: { kind: 'or', parts: [{ kind: 'comp', result: paragraph, read: callB, in: c, where: [] }, a] },
  },
}

// ---- mistakes ---------------------------------------------------------------

export const literalMistakes = {
  '< />': '1:3: expected a tag name, found "/>"',
  '<p': '1:3: expected an attribute name, found end of file',
  '<p>': '1:1: <p> is never closed',
  '<p>hi': '1:1: <p> is never closed',
  '<p><b>hi</p>': '1:12: expected </b>, found </p>',
  '<p a= />': '1:7: expected "{", found "/>"',
  '<p a=1 />': '1:6: expected "{", found "1"',
  '<p a={1..=3} />': '1:8: expected "}", found "."',
  '<p a={} />': '1:7: expected a value, found "}"',
  '<p "a" />': '1:4: expected an attribute name, found "a"',
  '<p>{}</p>': '1:5: expected a value, found "}"',
  '<p>{3}</p>': '1:5: expected a pattern, a string or a variable in {...}, found "3"',
  '<p>{"hi}</p>': '1:5: unterminated string',
  '<p />hi': '1:6: expected nothing more, found "hi"',
}

export const joinMistakes = {
  '1': '1:1: expected a pattern, found "1"',
  '"hi"': '1:1: expected a pattern, found "hi"',
  '.open': '1:1: expected a pattern, found "."',
  'a &': '1:4: expected a pattern, found end of file',
  'a |': '1:4: expected a pattern, found end of file',
  '& a': '1:1: expected a pattern, found "&"',
  'a & | b': '1:5: expected a pattern, found "|"',
  '1 & a': '1:1: expected a pattern before &',
  '1 | a': '1:1: expected a pattern before |',
  'a & 1': '1:5: expected a pattern, found "1"',
  'a | 1': '1:5: expected a pattern, found "1"',
  '(a & b': '1:7: expected ")", found end of file',
  'cell(': '1:6: unfinished pattern call: expected a name or ")", found end of file',
  'cell(x': '1:7: expected "," or ")", found end of file',
  'cell(x y)': '1:8: expected "," or ")", found "y"',
  'cell(,)': '1:6: unfinished pattern call: expected a name or ")", found ","',
  'cell(x:)': '1:8: expected a value, found ")"',
  'cell(x: 1 |)': '1:12: expected a pattern, found ")"',
  'cell(x: nat + 1)': '1:13: expected "," or ")", found "+"',
  'cell(x: 1 &)': '1:12: expected a pattern, found ")"',
  'cell(x: (1 | 2) + 1)': '1:17: expected "," or ")", found "+"',
  'cell(x: 1 + nat)': '1:13: expected a value, found the reserved word `nat`',
  'cell(x: nat(max: 1)': '1:20: expected "," or ")", found end of file',
  'nat(max: 3)': '1:1: expected a pattern, found the reserved word `nat`',
  'cell(1: x)': '1:7: expected "," or ")", found ":"',
  'flag for b() in c': "1:1: `flag` is the same for every element, so it doesn't need a for",
  '(flag) for b() in c': "1:1: `flag` is the same for every element, so it doesn't need a for",
  '((flag)) for b() in c': "1:1: `flag` is the same for every element, so it doesn't need a for",
  'a & flag for b() in c': "1:5: `flag` is the same for every element, so it doesn't need a for",
  '<p>{flag for b() in c}</p>': "1:5: `flag` is the same for every element, so it doesn't need a for",
  '<p /> for': '1:10: expected a value, found end of file',
  '<p /> for b()': '1:14: expected "in", found end of file',
  '<p /> for b() in': '1:17: expected all(...) or the name of a snapshot, found end of file',
  '<p /> for b() in b()': '1:18: expected all(...) or the name of a snapshot, found "b": did you mean all(b(...))?',
  '<p /> for b() in <p />': '1:18: expected all(...) or the name of a snapshot, found "<"',
  '<p /> for b() in all b()': '1:22: expected "(", found "b"',
  '<p /> for b() in all()': '1:22: expected a pattern, found ")"',
  '<p /> for b() in all(b()': '1:25: expected ")", found end of file',
  '<p /> for b() in c for b() in c': '1:20: expected nothing more, found "for"',
  'is(x)': '1:1: expected a pattern, found the reserved word `is`',
}
