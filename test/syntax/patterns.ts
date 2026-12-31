import { p, syntax, word } from './syntax.ts'
import { type } from './types.ts'

// ---- patterns ---------------------------------------------------------------

// a variable, or a pattern with no parameters: the parser can't tell which
export const id = syntax({ name: word }, ({ name }) => ({
  in: name,
  out: { kind: 'id', id: name },
}))

export const html = syntax({ child: id }, ({ child }) => ({
  in: p`<any>{${child}}</any>`,
  out: { kind: 'html_pattern', tag: null, attrs: [], children: [child.out] },
}))

// ---- definitions ------------------------------------------------------------

export const definition = syntax({ name: word, arg: word, type, body: html }, ({ name, arg, type, body }) => ({
  in: p`pattern ${name}(${arg}: ${type}) is ${body}`,
  out: { kind: 'pattern_definition', id: name, binds: [{ id: arg, type: type.out }], body: body.out },
}))

// ---- mistakes ---------------------------------------------------------------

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
