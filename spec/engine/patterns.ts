// Patterns that make sense, made of the syntax cases with other holes, and the HTML that fits them.

import fc from 'fast-check'
import type { Expr, TextNode } from '../../src/lang/parser.ts'
import * as syntax from '../syntax/element_patterns.ts'
import { brackets, or } from '../syntax/joins.ts'
import { later, oneOf } from '../syntax/syntax.ts'
import { builtin } from '../syntax/value_patterns.ts'
import { no, string, whole, yes } from '../syntax/values.ts'

// ---- about values -----------------------------------------------------------------

const one = oneOf(whole, string, yes, no, builtin.where({ name: fc.constantFrom('nat', 'bool') }))
const value = oneOf(one, or.where({ a: one, b: one }), brackets.where({ a: one }))

// ---- about elements ---------------------------------------------------------------

// any of them can be inside another: a browser moves some out, like a <p> in a <p>
const tag = fc.constantFrom('b', 'i', 'div', 'my-cell')
const [a, b, c] = ['data-a', 'data-b', 'data-c'].map((name) => fc.constant(name))

const inside = later(() => element, syntax.tagged.where({ tag }))
const literal = oneOf(
  syntax.tagged.where({ tag }),
  syntax.closed.where({ tag }),
  syntax.attrPresent.where({ tag }),
  syntax.attrString.where({ tag }),
  syntax.attrPattern.where({ tag, pattern: value }),
  syntax.attrSeveral.where({ tag, a, b, c, value }),
  syntax.textChild.where({ tag }),
  syntax.childInBraces.where({ tag, child: inside }),
)

/** An element pattern. Not `<any />`, which matches any page: its `<body>` is an element too. */
export const element = oneOf(literal, syntax.literalChild.where({ tag, child: literal }), or.where({ a: literal, b: literal }))

// ---- HTML ---------------------------------------------------------------------------

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)

/** HTML that fits a pattern, from its AST. `side`: which one of each `|`. */
export const html = (ast: unknown, side: 'left' | 'right'): string => {
  const x = ast as Expr | TextNode
  const its = (x: unknown) => html(x, side)
  if (x.kind === 'num' || x.kind === 'str' || x.kind === 'bool') return escape(String(x.v))
  if (x.kind === 'text_node') return escape(x.text)
  if (x.kind === 'id' && x.id === 'nat') return '7'
  if (x.kind === 'id' && x.id === 'bool') return 'true'
  if (x.kind === 'or') return its(side === 'left' ? x.parts[0] : x.parts.at(-1))
  if (x.kind !== 'html_pattern') throw new Error(`no HTML for ${x.kind} yet`)
  const attrs = x.attrs.map(({ name, value }) => ` ${name}="${value ? its(value) : ''}"`)
  return `<${x.tag}${attrs.join('')}>${x.children.map(its).join('')}</${x.tag}>`
}
