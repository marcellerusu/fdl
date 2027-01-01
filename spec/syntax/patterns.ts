import fc from 'fast-check'
import { bind } from './binds.ts'
import { p, syntax, word } from './syntax.ts'
import { chars, id, string, value, whole, yes } from './values.ts'

// ---- literals ---------------------------------------------------------------

// tags and attributes are the page's words: they can have dashes, and be reserved words
const tag = fc.stringMatching(/^[a-z][a-z0-9-]{0,7}$/).filter((name) => name !== 'any')
const attr = fc.oneof(fc.stringMatching(/^[a-z][a-z0-9-]{0,7}$/), fc.constantFrom('for', 'type'))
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

export const attrValue = syntax({ tag, attr, value }, ({ tag, attr, value }) => ({
  in: p`<${tag} ${attr}={${value}} />`,
  out: { kind: 'html_pattern', tag, attrs: [{ name: attr, value: value.out }], children: [] },
}))

// a pattern about values, as after a colon
export const attrPattern = syntax({ tag, attr, name: fc.oneof(word, fc.constantFrom('nat', 'bool', 'text', 'rawstring')) }, ({ tag, attr, name }) => ({
  in: p`<${tag} ${attr}={${name}} />`,
  out: { kind: 'html_pattern', tag, attrs: [{ name: attr, value: { kind: 'id', id: name } }], children: [] },
}))

export const attrCall = syntax({ tag, attr, name: word, max: value }, ({ tag, attr, name, max }) => ({
  in: p`<${tag} ${attr}={${name}(max: ${max})} />`,
  out: { kind: 'html_pattern', tag, attrs: [{ name: attr, value: { kind: 'call', name, args: [{ label: 'max', value: max.out }] } }], children: [] },
}))

export const attrJoined = syntax({ tag, attr, a: value, b: value, c: value }, ({ tag, attr, a, b, c }) => ({
  in: p`<${tag} ${attr}={${a} | ${b} & ${c}} />`,
  out: { kind: 'html_pattern', tag, attrs: [{ name: attr, value: { kind: 'or', parts: [a.out, { kind: 'and', parts: [b.out, c.out] }] } }], children: [] },
}))

export const attrSeveral = syntax({ tag, a: attr, b: attr, c: attr, chars, value }, ({ tag, a, b, c, chars, value }) => ({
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

export const idChild = syntax({ tag, child: id }, ({ tag, child }) => ({
  in: p`<${tag}>{${child}}</${tag}>`,
  out: { kind: 'html_pattern', tag, attrs: [], children: [child.out] },
}))

const literal = fc.oneof(anyTag, tagged, closed, attrPresent, attrString, attrValue, attrPattern, attrCall, attrJoined, attrSeveral, textChild, stringChild, idChild)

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

// ---- calls --------------------------------------------------------------------

export const callEmpty = syntax({ name: word }, ({ name }) => ({
  in: p`${name}()`,
  out: { kind: 'call', name, args: [] },
}))

export const callLabel = syntax({ name: word, label: word, value }, ({ name, label, value }) => ({
  in: p`${name}(${label}: ${value})`,
  out: { kind: 'call', name, args: [{ label, value: value.out }] },
}))

// only a variable with its parameter's name can go without a label: compile.ts checks that
export const callNoLabel = syntax({ name: word, value }, ({ name, value }) => ({
  in: p`${name}(${value})`,
  out: { kind: 'call', name, args: [{ label: null, value: value.out }] },
}))

export const callSeveral = syntax({ name: word, a: value, label: word, b: value, c: value }, ({ name, a, label, b, c }) => ({
  in: p`${name}(${a}, ${label}: ${b}, ${c},)`,
  out: {
    kind: 'call',
    name,
    args: [
      { label: null, value: a.out },
      { label, value: b.out },
      { label: null, value: c.out },
    ],
  },
}))

// any one of these values
export const callOr = syntax({ name: word, label: word, a: value, b: value, c: value }, ({ name, label, a, b, c }) => ({
  in: p`${name}(${label}: ${a} | ${b} | ${c})`,
  out: { kind: 'call', name, args: [{ label, value: { kind: 'or', parts: [a.out, b.out, c.out] } }] },
}))

// a built-in pattern, which narrows what the bind can be
export const callBuiltin = syntax({ name: word, label: word, pattern: fc.constantFrom('nat', 'bool', 'text', 'rawstring') }, ({ name, label, pattern }) => ({
  in: p`${name}(${label}: ${pattern})`,
  out: { kind: 'call', name, args: [{ label, value: { kind: 'id', id: pattern } }] },
}))

// its limits are any values, also computed
export const callLimits = syntax({ name: word, label: word, min: value, max: value }, ({ name, label, min, max }) => ({
  in: p`${name}(${label}: nat(min: ${min}, max: ${max}))`,
  out: {
    kind: 'call',
    name,
    args: [
      {
        label,
        value: {
          kind: 'call',
          name: 'nat',
          args: [
            { label: 'min', value: min.out },
            { label: 'max', value: max.out },
          ],
        },
      },
    ],
  },
}))

export const callOrLimits = syntax({ name: word, label: word, a: value, max: value }, ({ name, label, a, max }) => ({
  in: p`${name}(${label}: ${a} | nat(max: ${max}))`,
  out: { kind: 'call', name, args: [{ label, value: { kind: 'or', parts: [a.out, { kind: 'call', name: 'nat', args: [{ label: 'max', value: max.out }] }] } }] },
}))

export const callAnd = syntax({ name: word, label: word, a: value, max: value }, ({ name, label, a, max }) => ({
  in: p`${name}(${label}: ${a} & nat(max: ${max}))`,
  out: { kind: 'call', name, args: [{ label, value: { kind: 'and', parts: [a.out, { kind: 'call', name: 'nat', args: [{ label: 'max', value: max.out }] }] } }] },
}))

export const callAndOr = syntax({ name: word, label: word, a: value, b: value }, ({ name, label, a, b }) => ({
  in: p`${name}(${label}: (${a} | ${b}) & nat)`,
  out: { kind: 'call', name, args: [{ label, value: { kind: 'and', parts: [{ kind: 'or', parts: [a.out, b.out] }, { kind: 'id', id: 'nat' }] } }] },
}))

export const call = fc.oneof(callEmpty, callLabel, callNoLabel, callSeveral, callOr, callBuiltin, callLimits, callOrLimits, callAnd, callAndOr)
const one = fc.oneof(id, html, call)

// ---- & and | ------------------------------------------------------------------

export const and = syntax({ l: one, r: one }, ({ l, r }) => ({
  in: p`${l} & ${r}`,
  out: { kind: 'and', parts: [l.out, r.out] },
}))

export const or = syntax({ l: one, r: one }, ({ l, r }) => ({
  in: p`${l} | ${r}`,
  out: { kind: 'or', parts: [l.out, r.out] },
}))

const joined = fc.oneof(and, or)

export const andParens = syntax({ l: joined, r: joined }, ({ l, r }) => ({
  in: p`(${l}) & (${r})`,
  out: { kind: 'and', parts: [l.out, r.out] },
}))

export const orParens = syntax({ l: joined, r: joined }, ({ l, r }) => ({
  in: p`(${l}) | (${r})`,
  out: { kind: 'or', parts: [l.out, r.out] },
}))

export const joinedChild = syntax({ tag, child: joined }, ({ tag, child }) => ({
  in: p`<${tag}>{${child}}</${tag}>`,
  out: { kind: 'html_pattern', tag, attrs: [], children: [child.out] },
}))

// one pattern or several joined, with no for: what an action or a within can have
export const alone = fc.oneof(one, joined, andParens, orParens, joinedChild)

// ---- for ----------------------------------------------------------------------

export const forAll = syntax({ result: fc.oneof(html, call), read: call, all: joined }, ({ result, read, all }) => ({
  in: p`${result} for ${read} in all(${all})`,
  out: { kind: 'comp', result: result.out, read: read.out, in: { kind: 'all', pattern: all.out }, where: [] },
}))

// through a snapshot: the parser only sees a name
export const forName = syntax({ result: fc.oneof(html, call), read: call, name: word }, ({ result, read, name }) => ({
  in: p`${result} for ${read} in ${name}`,
  out: { kind: 'comp', result: result.out, read: read.out, in: { kind: 'id', id: name }, where: [] },
}))

export const forParens = syntax({ result: joined, read: call, all: one }, ({ result, read, all }) => ({
  in: p`(${result}) for ${read} in all(${all})`,
  out: { kind: 'comp', result: result.out, read: read.out, in: { kind: 'all', pattern: all.out }, where: [] },
}))

export const forInside = syntax({ result: call, read: call, all: forAll }, ({ result, read, all }) => ({
  in: p`${result} for ${read} in all(${all})`,
  out: { kind: 'comp', result: result.out, read: read.out, in: { kind: 'all', pattern: all.out }, where: [] },
}))

export const pattern = fc.oneof(alone, forAll, forName, forParens, forInside)

// ---- all of a pattern about values ------------------------------------------

const allName = syntax({ name: fc.oneof(word, fc.constantFrom('nat', 'bool')) }, ({ name }) => ({ in: name, out: { kind: 'id', id: name } }))
const allLimits = syntax({ name: fc.oneof(word, fc.constant('nat')), max: value }, ({ name, max }) => ({
  in: p`${name}(max: ${max})`,
  out: { kind: 'call', name, args: [{ label: 'max', value: max.out }] },
}))
const allOr = syntax({ a: whole, b: string, name: word }, ({ a, b, name }) => ({
  in: p`${a} | ${b} | ${name}`,
  out: { kind: 'or', parts: [a.out, b.out, { kind: 'id', id: name }] },
}))
const allAnd = syntax({ a: whole, b: string, max: whole }, ({ a, b, max }) => ({
  in: p`(${a} | ${b}) & nat(max: ${max})`,
  out: { kind: 'and', parts: [{ kind: 'or', parts: [a.out, b.out] }, { kind: 'call', name: 'nat', args: [{ label: 'max', value: max.out }] }] },
}))
/** What goes in `all(...)` to go through values. */
export const allValues = fc.oneof(allName, allLimits, allOr, allAnd)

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

// ---- definitions ------------------------------------------------------------

export const definition = syntax({ name: word, bind, body: pattern }, ({ name, bind, body }) => ({
  in: p`pattern ${name}(${bind}) is ${body}`,
  out: { kind: 'pattern_definition', id: name, binds: [bind.out], where: [], body: body.out },
}))

export const definitionConstant = syntax({ name: word, body: pattern }, ({ name, body }) => ({
  in: p`pattern ${name} is ${body}`,
  out: { kind: 'pattern_definition', id: name, binds: [], where: [], body: body.out },
}))

export const definitionEmpty = syntax({ name: word, body: pattern }, ({ name, body }) => ({
  in: p`pattern ${name}() is ${body}`,
  out: { kind: 'pattern_definition', id: name, binds: [], where: [], body: body.out },
}))

export const definitionSeveral = syntax({ name: word, a: bind, b: bind, body: pattern }, ({ name, a, b, body }) => ({
  in: p`pattern ${name}(${a}, ${b},) is ${body}`,
  out: {
    kind: 'pattern_definition',
    id: name,
    binds: [a.out, b.out],
    where: [],
    body: body.out,
  },
}))

// a pattern about values: what can go after a colon
const number = fc.oneof(whole, string, yes)

export const definitionValue = syntax({ name: word, value: number }, ({ name, value }) => ({
  in: p`pattern ${name} is ${value}`,
  out: { kind: 'pattern_definition', id: name, binds: [], where: [], body: value.out },
}))

export const definitionValues = syntax({ name: word, a: number, b: number, c: number }, ({ name, a, b, c }) => ({
  in: p`pattern ${name} is ${a} | ${b} & ${c}`,
  out: { kind: 'pattern_definition', id: name, binds: [], where: [], body: { kind: 'or', parts: [a.out, { kind: 'and', parts: [b.out, c.out] }] } },
}))

export const definitionBuiltin = syntax({ name: word, pattern: fc.constantFrom('nat', 'bool', 'text', 'rawstring') }, ({ name, pattern }) => ({
  in: p`pattern ${name} is ${pattern}`,
  out: { kind: 'pattern_definition', id: name, binds: [], where: [], body: { kind: 'id', id: pattern } },
}))

export const definitionLimits = syntax({ name: word, max: whole, other: number }, ({ name, max, other }) => ({
  in: p`pattern ${name} is (${other} | nat) & nat(max: ${max})`,
  out: {
    kind: 'pattern_definition',
    id: name,
    binds: [],
    where: [],
    body: {
      kind: 'and',
      parts: [
        { kind: 'or', parts: [other.out, { kind: 'id', id: 'nat' }] },
        { kind: 'call', name: 'nat', args: [{ label: 'max', value: max.out }] },
      ],
    },
  },
}))

// names alone could be either kind: compile.ts finds out
export const definitionNames = syntax({ name: word, a: word, b: word }, ({ name, a, b }) => ({
  in: p`pattern ${name} is ${a} | ${b}`,
  out: {
    kind: 'pattern_definition',
    id: name,
    binds: [],
    where: [],
    body: {
      kind: 'or',
      parts: [
        { kind: 'id', id: a },
        { kind: 'id', id: b },
      ],
    },
  },
}))

// ---- mistakes ---------------------------------------------------------------

export const literalMistakes = {
  '<p>Buy    milk</p>': '1:7: text can only have one space between words: for exact spaces, use a string, {"Buy    milk"}',
  '<p> say  "hi" \\ </p>': String.raw`1:8: text can only have one space between words: for exact spaces, use a string, {"say  \"hi\" \\"}`,
  '<p>Buy\tmilk</p>': '1:7: text can only have one space between words: for exact spaces, use a string, {"Buy\\tmilk"}',
  '<p>Buy\nmilk</p>': '1:7: text can only have one space between words: put it on one line',
  '<p>\n  Buy oat\n  milk\n</p>': '2:10: text can only have one space between words: put it on one line',
  '< />': '1:3: expected a tag name, found "/>"',
  '<p': '1:3: expected an attribute name, found end of file',
  '<p>': '1:1: <p> is never closed',
  '<p>hi': '1:1: <p> is never closed',
  '<p><b>hi</p>': '1:12: expected </b>, found </p>',
  '<p a= />': '1:7: expected "{", found "/>"',
  '<p a=1 />': '1:6: expected "{", found "1"',
  '<p a={_} />': "1:7: `_` isn't a value: to allow any, leave it out",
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
  'cell(': '1:6: expected a value, found end of file',
  'cell(x': '1:7: expected ")", found end of file',
  'cell(x y)': '1:8: expected ")", found "y"',
  'cell(_)': "1:6: `_` isn't a value: to allow any, leave it out",
  'cell(x: _)': "1:9: `_` isn't a value: to allow any, leave it out",
  'cell(x: 1 | _)': "1:13: `_` isn't a value: to allow any, leave it out",
  'cell(,)': '1:6: expected a value, found ","',
  'cell(x:)': '1:8: expected a value, found ")"',
  'cell(x: 1 |)': '1:12: expected a pattern, found ")"',
  'cell(x: nat + 1)': '1:13: expected ")", found "+"',
  'cell(x: 1 &)': '1:12: expected a pattern, found ")"',
  'cell(x: (1 | 2) + 1)': '1:17: expected ")", found "+"',
  'cell(x: 1 + nat)': '1:13: expected a value, found the reserved word `nat`',
  'cell(x: nat(max: 1)': '1:20: expected ")", found end of file',
  'nat(max: 3)': '1:1: expected a pattern, found the reserved word `nat`',
  'cell(1: x)': '1:7: expected ")", found ":"',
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
