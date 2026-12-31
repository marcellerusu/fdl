import fc from 'fast-check'
import { p, syntax, word } from './syntax.ts'
import { type } from './types.ts'

// ---- patterns ---------------------------------------------------------------

// a variable, or a pattern with no parameters: the parser can't tell which
export const id = syntax({ name: word }, ({ name }) => ({
  in: name,
  out: { kind: 'id', id: name },
}))

// ---- literals ---------------------------------------------------------------

// tags and attributes are the page's words: they can have dashes, and be reserved words
const tag = fc.stringMatching(/^[a-z][a-z0-9-]{0,7}$/).filter((name) => name !== 'any')
const attr = fc.oneof(fc.stringMatching(/^[a-z][a-z0-9-]{0,7}$/), fc.constantFrom('for', 'type'))
// what goes between quotes without escaping it
const chars = fc.stringMatching(/^[^"\\\n]{0,8}$/)
const words = fc.array(fc.stringMatching(/^[^\s<{]{1,6}$/), { minLength: 1, maxLength: 3 }).map((words) => words.join(' '))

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

// only has to be there, whatever its value
export const attrPresent = syntax({ tag, attr }, ({ tag, attr }) => ({
  in: p`<${tag} ${attr} />`,
  out: { kind: 'html_pattern', tag, attrs: [{ name: attr, value: null }], children: [] },
}))

export const attrString = syntax({ tag, attr, chars }, ({ tag, attr, chars }) => ({
  in: p`<${tag} ${attr}="${chars}" />`,
  out: { kind: 'html_pattern', tag, attrs: [{ name: attr, value: { kind: 'str', v: chars } }], children: [] },
}))

export const attrValue = syntax({ tag, attr, value: id }, ({ tag, attr, value }) => ({
  in: p`<${tag} ${attr}={${value}} />`,
  out: { kind: 'html_pattern', tag, attrs: [{ name: attr, value: value.out }], children: [] },
}))

export const attrSeveral = syntax({ tag, a: attr, b: attr, c: attr, chars, value: id }, ({ tag, a, b, c, chars, value }) => ({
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

export const stringChild = syntax({ tag, chars }, ({ tag, chars }) => ({
  in: p`<${tag}>{"${chars}"}</${tag}>`,
  out: { kind: 'html_pattern', tag, attrs: [], children: [{ kind: 'str', v: chars }] },
}))

export const stringEscapes = syntax({}, () => ({
  in: String.raw`<p>{"say \"hi\" \\ there"}</p>`,
  out: { kind: 'html_pattern', tag: 'p', attrs: [], children: [{ kind: 'str', v: String.raw`say "hi" \ there` }] },
}))

export const idChild = syntax({ tag, child: id }, ({ tag, child }) => ({
  in: p`<${tag}>{${child}}</${tag}>`,
  out: { kind: 'html_pattern', tag, attrs: [], children: [child.out] },
}))

const literal = fc.oneof(anyTag, tagged, closed, attrPresent, attrString, attrValue, attrSeveral, textChild, stringChild, stringEscapes, idChild)

export const literalChild = syntax({ tag, child: literal }, ({ tag, child }) => ({
  in: p`<${tag}>${child}</${tag}>`,
  out: { kind: 'html_pattern', tag, attrs: [], children: [child.out] },
}))

// braces around a literal change nothing
export const literalInBraces = syntax({ tag, child: literal }, ({ tag, child }) => ({
  in: p`<${tag}>{${child}}</${tag}>`,
  out: { kind: 'html_pattern', tag, attrs: [], children: [child.out] },
}))

export const severalChildren = syntax({ tag, a: words, b: literal, c: words, d: id, chars }, ({ tag, a, b, c, d, chars }) => ({
  in: p`<${tag}>${a}${b}${c}{${d}}{"${chars}"}</${tag}>`,
  out: {
    kind: 'html_pattern',
    tag,
    attrs: [],
    children: [{ kind: 'text_node', text: a }, b.out, { kind: 'text_node', text: c }, d.out, { kind: 'str', v: chars }],
  },
}))

// whitespace around text is layout, and alone it isn't text
export const layout = syntax({ tag, a: words, b: literal, c: words, d: id }, ({ tag, a, b, c, d }) => ({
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

export const html = fc.oneof(literal, literalChild, literalInBraces, severalChildren, layout)

// ---- definitions ------------------------------------------------------------

export const definition = syntax({ name: word, arg: word, type, body: html }, ({ name, arg, type, body }) => ({
  in: p`pattern ${name}(${arg}: ${type}) is ${body}`,
  out: { kind: 'pattern_definition', id: name, binds: [{ id: arg, type: type.out }], body: body.out },
}))

// ---- mistakes ---------------------------------------------------------------

export const literalMistakes = {
  '<p>Buy    milk</p>': '1:7: text can only have one space between words: for exact spaces, use a string, {"Buy    milk"}',
  '<p> say  "hi" \\ </p>': String.raw`1:8: text can only have one space between words: for exact spaces, use a string, {"say  \"hi\" \\"}`,
  '<p>Buy\tmilk</p>': '1:7: text can only have one space between words: for exact spaces, use a string, {"Buy\tmilk"}',
  '<p>Buy\nmilk</p>': '1:7: text can only have one space between words: put it on one line',
  '<p>\n  Buy oat\n  milk\n</p>': '2:10: text can only have one space between words: put it on one line',
  '< />': '1:3: expected a tag name, found "/>"',
  '<p': '1:3: expected an attribute name, found end of file',
  '<p>': '1:1: <p> is never closed',
  '<p>hi': '1:1: <p> is never closed',
  '<p><b>hi</p>': '1:12: expected </b>, found </p>',
  '<p a= />': '1:7: expected "{", found "/>"',
  '<p a=1 />': '1:6: expected "{", found "1"',
  '<p a={} />': '1:7: expected a value, found "}"',
  '<p "a" />': '1:4: expected an attribute name, found "a"',
  '<p>{}</p>': '1:5: expected a value, found "}"',
  '<p>{3}</p>': '1:5: expected a pattern, a string or a variable in {...}, found "3"',
  '<p>{"hi}</p>': '1:5: unterminated string',
  '<p />hi': '1:6: expected nothing more, found "hi"',
}

export const mistakes = {
  'pattern (name: text) is <any>{name}</any>': '1:9: expected a pattern name, found "("',
  'pattern is(name: text) is <any>{name}</any>': "1:9: `is` is a reserved word: it can't be used as a name",
  'pattern user(name) is <any>{name}</any>': '1:18: expected ":", found ")"',
  'pattern user(name: ) is <any>{name}</any>': '1:20: expected a type, found ")"',
  'pattern user(name: text) <any>{name}</any>': '1:26: expected "is", found "<"',
  'pattern user(name: text) is': '1:28: expected a value, found end of file',
  'pattern user(name: text) is <any>{name}': '1:29: <any> is never closed',
  'pattern user(name: text) is <any>{name}</b>': '1:43: expected </any>, found </b>',
}
