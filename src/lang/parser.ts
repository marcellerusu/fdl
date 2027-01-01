// Parser for fdl (see SPEC.md). Produces a plain AST; all
// checking of names, labels and types happens in compile.ts.

import { lex, FdlSyntaxError, type Token } from './lexer.ts'

export type Pos = { line: number }

export type Expr = Pos &
  (
    | { kind: 'num'; v: number }
    | { kind: 'str'; v: string }
    | { kind: 'bool'; v: boolean }
    | { kind: 'id'; id: string } // a variable, or a pattern with no parameters: compile.ts finds out which
    | { kind: 'case'; type: string | null; name: string } // State.open, or .open with null
    | { kind: 'binary'; op: '+' | '-' | '*'; l: Expr; r: Expr }
    | { kind: 'neg'; e: Expr }
    | { kind: 'range'; lo: Expr; hi: Expr; inclusive: boolean } // lo..hi or lo..=hi
    | { kind: 'call'; name: string; args: Arg[] }
    | HtmlPattern
    | { kind: 'and'; parts: Expr[] } // p & q
    | { kind: 'or'; parts: Expr[] } // p | q, or as a pattern's argument a | b: the pattern with each value in turn
    | { kind: 'comp'; result: Expr; read: Expr; in: Source; where: Cond[] } // result for read in all(p) where cond
    | { kind: 'tuple'; items: Expr[] } // (a, b): only compared
  )

export type Arg = Pos & { label: string | null; value: Expr } // cell(x: 1), or cell(x) with null

/** What a `for` goes through: `all(p)`, or the name of a snapshot made earlier with `name := all(p)`. */
export type Source = All | (Pos & { kind: 'id'; id: string })
export type All = Pos & { kind: 'all'; pattern: Expr }

export type HtmlPattern = Pos & {
  kind: 'html_pattern'
  tag: string | null // null: <any>
  attrs: (Pos & { name: string; value: Expr | null })[] // null: the attribute only has to be there
  children: (Expr | TextNode)[] // an Expr here is a pattern, a string or a name
}

/** Text written as it is: `<b>text</b>`. One space between words, and none at the ends. */
export type TextNode = Pos & { kind: 'text_node'; text: string }

/** The built-in patterns about values. They're reserved, but where a pattern goes they're names like any other. */
/** What a pattern is about: nothing, if names alone don't say. */
export type About = 'values' | 'elements' | undefined
export function aboutOf(e: Expr, named: (name: string) => About = () => undefined): About {
  if (e.kind === 'or' || e.kind === 'and') return e.parts.map((part) => aboutOf(part, named)).find((about) => about)
  if (e.kind === 'id' || e.kind === 'call') {
    const name = e.kind === 'id' ? e.id : e.name
    return BUILTINS.includes(name) ? 'values' : named(name)
  }
  return e.kind === 'html_pattern' || e.kind === 'comp' ? 'elements' : 'values'
}
export const ONE_OF_EACH = '`|` and `&` join patterns about values, or patterns that match elements, not one of each'

const BUILTINS = ['nat', 'bool', 'text', 'rawstring']

/**
 * A bind in a definition, and the pattern its value matches: `age: nat`, `age: 1 | 2`.
 * `range`: it was `lo..hi` or `lo..=hi`, a `nat` the runner tries each value of. Kept inclusive.
 */
export type Bind = Pos & { id: string; pattern: Expr; range?: { lo: number; hi: number } }

/** `value` among the binds of a pattern, to mention it in its `where`. What it fits goes after `is`. */
export type ListedValue = Pos & { id: 'value'; pattern: null }

/**
 * What `some`, `none` and `len` look at: a pattern, `for d in all(p) where cond` (the elements of `p` whose values
 * pass), or `for n in lo..=hi where cond` (the numbers that pass).
 */
export type Matches =
  | Expr
  | (Pos & { kind: 'for'; read: Expr; in: Source; where: Cond[] })
  | (Pos & { kind: 'forRange'; name: string; range: Expr; where: Cond[] })

export type Len = Pos & { kind: 'len'; pattern: Matches }

export type Cond = Pos &
  (
    | { kind: 'some' | 'none'; pattern: Matches }
    // between values, or how many elements match: with a `len` on the left (never only on the right), `op` is ==
    | { kind: 'compare'; op: '==' | '!='; l: Expr | Len; r: Expr | Len }
    // a pattern about values, with the value: `nat(value: x)`
    | { kind: 'call'; name: string; args: Arg[] }
  )

export type Stmt = Pos &
  (
    | { kind: 'click' | 'right_click' | 'hover'; pattern: Expr }
    | { kind: 'drag'; from: Expr; to: Expr }
    | { kind: 'type'; text: Expr; pattern: Expr } // text: a string literal, or a name
    | { kind: 'keypress'; key: string }
    | { kind: 'assert'; conditions: Cond[] }
    | { kind: 'for'; read: Expr; in: Source; where: Cond[]; body: Stmt[] } // for read in all(p), or in a snapshot
    | { kind: 'snapshot'; id: string; value: All } // id := all(p): the elements as they are now
    | { kind: 'within'; pattern: Expr; body: Stmt[] }
    | { kind: 'call'; name: string; args: Arg[] }
    // `else`: null when there isn't one
    | { kind: 'match'; value: Pos & { kind: 'id'; id: string }; arms: (Pos & { pattern: Expr; body: Stmt[] })[]; else: Stmt[] | null }
  )

export type Decl = Pos &
  (
    | { kind: 'enum_definition'; id: string; cases: string[] }
    // `where` is about the binds: it can't ask about the page
    | { kind: 'pattern_definition'; id: string; binds: (Bind | ListedValue)[]; where: Cond[]; body: Expr }
    | { kind: 'behaviour_definition' | 'invariant_definition'; id: string; binds: Bind[]; where: Cond[]; body: Stmt[] }
  )

// Words with a meaning in the language, so nothing can be named after them. Tags and
// attributes can: they're the page's words, and can't be confused with these.
export const KEYWORDS = new Set(
  ('enum pattern behaviour invariant is where and click right hover drag type keypress assert for match else within in all some none len ' +
    'true false nat bool text rawstring _').split(' '),
)

/** A whole spec. */
export function parse(src: string): Decl[] {
  const { definition, atEnd } = parser(src)
  const out: Decl[] = []
  while (!atEnd()) out.push(definition())
  return out
}

/** One piece of syntax and nothing after it, for the tests to look at it on its own. */
export function parseAs(what: 'bind' | 'value' | 'pattern' | 'condition' | 'statement' | 'definition', src: string): Bind | Expr | Cond | Stmt | Decl {
  const p = parser(src)
  const out = p[what]()
  p.end()
  return out
}

function parser(src: string) {
  const toks = lex(src)
  let i = 0
  const peek = (n = 0) => toks[i + n]
  const err = (msg: string, t: Token = peek()): never => {
    throw new FdlSyntaxError(msg, t.line, t.col)
  }
  const parened = new WeakSet<Expr>() // written in parentheses, for range()
  const show = (t: Token) => (t.t === 'eof' ? 'end of file' : JSON.stringify(String(t.v)))
  const is = (v: string, n = 0) => {
    const t = peek(n)
    return (t.t === 'punct' || t.t === 'ident') && t.v === v
  }
  const eat = (v: string) => {
    if (!is(v)) err(`expected ${JSON.stringify(v)}, found ${show(peek())}`)
    return toks[i++]
  }
  const maybe = (v: string) => (is(v) ? toks[i++] : undefined)
  const ident = (what = 'a name') => {
    const t = peek()
    if (t.t !== 'ident') err(`expected ${what}, found ${show(t)}`)
    i++
    return t.v as string
  }
  // a name the spec makes up
  const newName = (what: string) => {
    const t = peek()
    const name = ident(what)
    if (KEYWORDS.has(name)) err(`\`${name}\` is a reserved word: it can't be used as a name`, t)
    return name
  }
  // a, b, c (with optional trailing comma) up to `close`
  const list = <T>(close: string, item: () => T): T[] => {
    const out: T[] = []
    while (!is(close)) {
      out.push(item())
      if (!maybe(',')) break
    }
    eat(close)
    return out
  }

  function decl(): Decl {
    const t = peek()
    const line = t.line
    if (maybe('enum')) {
      const name = newName('an enum name')
      eat('{')
      if (is('}')) err(`expected an enum case, found ${show(peek())}`)
      return { kind: 'enum_definition', id: name, cases: list('}', () => newName('an enum case')), line }
    }
    if (maybe('pattern')) {
      const name = newName('a pattern name')
      const ps = maybe('(') ? list(')', () => listedValue() ?? bind()) : []
      const where = maybe('where') ? conds(bindCond) : []
      eat('is')
      const body = definitionBody()
      if (is('where')) err("a pattern's `where` goes before its `is`")
      return { kind: 'pattern_definition', id: name, binds: ps, where, body, line }
    }
    if (is('behaviour') || is('invariant')) {
      const kind = toks[i++].v === 'behaviour' ? 'behaviour_definition' : 'invariant_definition'
      const name = newName(kind === 'behaviour_definition' ? 'a behaviour name' : 'an invariant name')
      eat('(')
      const ps = list(')', bind)
      const where = maybe('where') ? conds() : []
      return { kind, id: name, binds: ps, where, body: block(), line }
    }
    return err(`expected enum, pattern, behaviour or invariant, found ${show(t)}`)
  }

  function listedValue(): ListedValue | undefined {
    const { line } = peek()
    if (!is('value')) return undefined
    i++
    if (is(':')) err('`value` is what the pattern matches: what it fits goes after `is`')
    return { id: 'value', pattern: null, line }
  }

  function bind(): Bind {
    const line = peek().line
    const id = newName('a bind name')
    eat(':')
    if (peek().t === 'num' && (is('..', 1) || is('..=', 1))) return { id, pattern: { kind: 'id', id: 'nat', line }, range: bindRange(), line }
    return { id, pattern: valuePattern(bindPart), line }
  }

  // a pattern about values: `|` binds loosest, then `&`
  function valuePattern(part: () => Expr): Expr {
    return joined('|', 'or', () => joined('&', 'and', part))
  }
  function joined(sign: '|' | '&', kind: 'or' | 'and', part: () => Expr): Expr {
    const first = part()
    if (!is(sign)) return first
    const parts = [first]
    while (maybe(sign)) parts.push(part())
    return { kind, parts, line: first.line }
  }

  // a pattern about values, or one that matches elements. Names alone could be either: compile.ts finds out
  function definitionBody(): Expr {
    return bodyOf('|', 'or', (after) => bodyOf('&', 'and', bodyPart, after))
  }
  function bodyOf(sign: '|' | '&', kind: 'or' | 'and', part: (after?: About) => Expr, before?: About): Expr {
    const first = part(before)
    if (!is(sign)) return first
    const parts = [first]
    let about = aboutOf(first)
    while (maybe(sign)) {
      const t = peek()
      const next = part(about)
      const other = aboutOf(next)
      if (about && other && about !== other) err(ONE_OF_EACH, t)
      about ??= other
      parts.push(next)
    }
    return { kind, parts, line: first.line }
  }
  function bodyPart(after?: About): Expr {
    const t = peek()
    if (is('(')) {
      const start = i++
      const inside = definitionBody()
      if (aboutOf(inside) === 'values') return eat(')'), inside
      i = start // a `for` can go after it
    }
    const isValue = t.t === 'num' || t.t === 'str' || is('true') || is('false') || (t.t === 'ident' && (BUILTINS.includes(t.v) || is('.', 1)))
    const isOther = is('<') || is('(') || (t.t === 'ident' && !KEYWORDS.has(t.v))
    return isValue || (after === 'values' && !isOther) ? bindPart() : patternOnly(range)
  }

  // the same in an arm of a `match`, where the value says which enum `.open` is from
  function armPart(): Expr {
    if (is('.')) return primary()
    if (!maybe('(')) return bindPart()
    const e = valuePattern(armPart)
    eat(')')
    return e
  }

  // a value, or a pattern by its name: `nat`, `nat(max: 18)`
  function bindPart(): Expr {
    const t = peek()
    if (maybe('(')) {
      const e = valuePattern(bindPart)
      eat(')')
      return e
    }
    const isName = t.t === 'ident' && (!KEYWORDS.has(t.v) || BUILTINS.includes(t.v))
    if (isName && !is('.', 1)) return byName()
    if (isName || t.t === 'num' || t.t === 'str' || is('true') || is('false')) return primary()
    return err(`expected a pattern, found ${t.t === 'ident' ? `the reserved word \`${t.v}\`` : show(t)}`)
  }

  // `nat`, or `nat(max: 18)`
  function byName(): Expr {
    const t = toks[i++]
    const name = t.v as string
    return maybe('(') ? { kind: 'call', name, args: list(')', arg), line: t.line } : { kind: 'id', id: name, line: t.line }
  }

  function bindRange() {
    const bound = () => {
      const t = peek()
      if (t.t !== 'num') err(`expected a number, found ${show(t)}`)
      i++
      return t.v as number
    }
    const lo = bound()
    const inclusive = toks[i++].v === '..='
    const hi = bound()
    return { lo, hi: inclusive ? hi : hi - 1 }
  }

  function conds(one = () => cond()): Cond[] {
    const out = [one()]
    while (maybe('and')) out.push(one())
    return out
  }

  // what a pattern's `where` can say
  const ABOUT_VALUES = 'a comparison (a == b, a != b) or a pattern about a value (nat(value: a))'
  function bindCond(): Cond {
    if (is('some') || is('none') || is('len')) err("a pattern is about one element, so its `where` can't ask about the page")
    return cond(`expected ${ABOUT_VALUES}`)
  }

  function cond(expected = `expected some(...), none(...), len(...) == ..., ${ABOUT_VALUES}`): Cond {
    const t = peek()
    const l = len()
    if (l) {
      eat('==')
      return { kind: 'compare', op: '==', l, r: len() ?? compared(), line: t.line }
    }
    if (!is('some') && !is('none')) {
      if (t.t === 'ident' && BUILTINS.includes(t.v) && is('(', 1)) return byName() as Cond & { kind: 'call' }
      if (!startsValue(t)) err(`${expected}, found ${show(t)}`)
      const l = compared()
      const op = maybe('==') ?? maybe('!=')
      if (!op && l.kind === 'call') return l
      if (!op) err(`${expected}, found ${show(t)}`, t)
      return { kind: 'compare', op: op!.v as '==' | '!=', l, r: compared(), line: t.line }
    }
    i++
    eat('(')
    const pattern = matches()
    eat(')')
    return { kind: t.v as 'some' | 'none', pattern, line: t.line }
  }

  // a pattern, `for d in all(p) where cond` or `for n in lo..=hi where cond`, with no body: the elements of `p`, or the
  // numbers, that pass
  function matches(): Matches {
    const line = peek().line
    if (!maybe('for')) return patternOnly(expr)
    if (overRange()) {
      const name = newName('a name')
      eat('in')
      const t = peek()
      const r = range()
      if (r.kind !== 'range') err(`expected all(...) or a range after \`in\`, e.g. for n in 1..=9`, t)
      return { kind: 'forRange', name, range: r, where: maybe('where') ? conds() : [], line }
    }
    return { kind: 'for', ...forHead(), line }
  }

  // after `for`: `n in lo..=hi`, not `d in all(p)`
  const overRange = () => peek().t === 'ident' && is('in', 1) && !is('all', 2)

  // `d in all(p) where cond`, after `for`
  function forHead() {
    if (overRange()) err(`a for over a range only goes in a condition: some(for ...), none(for ...) or len(for ...)`)
    const read = expr()
    eat('in')
    return { read, in: source(), where: maybe('where') ? conds() : [] }
  }

  function all(): All {
    const { line } = eat('all')
    eat('(')
    const pattern = patternOnly(expr)
    eat(')')
    return { kind: 'all', pattern, line }
  }

  function source(): Source {
    const t = peek()
    if (is('all')) return all()
    const isName = t.t === 'ident' && !KEYWORDS.has(t.v)
    if (!isName || is('(', 1))
      err(`expected all(...) or the name of a snapshot, found ${show(t)}${isName ? `: did you mean all(${t.v}(...))?` : ''}`)
    i++
    return { kind: 'id', id: t.v as string, line: t.line }
  }

  const startsValue = (t: Token) =>
    t.t === 'num' || t.t === 'str' ||
    (t.t === 'punct' && ['.', '(', '-'].includes(t.v)) ||
    (t.t === 'ident' && (!KEYWORDS.has(t.v) || ['true', 'false', '_'].includes(t.v)))

  function len(): Len | undefined {
    if (!(is('len') && is('(', 1))) return
    const { line } = peek()
    i += 2
    const pattern = matches()
    eat(')')
    return { kind: 'len', pattern, line }
  }

  function block(): Stmt[] {
    eat('{')
    const out: Stmt[] = []
    while (!is('}')) out.push(stmt())
    eat('}')
    return out
  }

  function stmt(): Stmt {
    const t = peek()
    const line = t.line
    // an action's target can't be a comprehension, so a `for` after it is the next statement
    if (maybe('click')) return { kind: 'click', pattern: target(), line }
    if (maybe('right')) {
      eat('click')
      return { kind: 'right_click', pattern: target(), line }
    }
    if (maybe('hover')) return { kind: 'hover', pattern: target(), line }
    if (maybe('drag')) {
      const from = target()
      eat('to') // only means something here, so it isn't reserved
      return { kind: 'drag', from, to: target(), line }
    }
    if (maybe('type')) {
      const text = peek()
      if (text.t !== 'str' && (text.t !== 'ident' || KEYWORDS.has(text.v)))
        err(`expected the text to type (a string or a variable), e.g. type "hello" <input />, found ${show(text)}`)
      return { kind: 'type', text: typedText(), pattern: target(), line }
    }
    if (maybe('keypress')) {
      if (!is('.')) err(`expected a key, e.g. .space, found ${show(peek())}`)
      i++
      return { kind: 'keypress', key: ident('a key'), line }
    }
    if (maybe('assert')) return { kind: 'assert', conditions: conds(), line }
    if (maybe('for')) return { kind: 'for', ...forHead(), body: block(), line }
    if (maybe('within')) return { kind: 'within', pattern: target(), body: block(), line }
    if (maybe('match')) {
      const { line: at } = peek()
      const value = { kind: 'id' as const, id: newName('the name of a value'), line: at }
      const arms: (Stmt & { kind: 'match' })['arms'] = []
      let other: Stmt[] | null = null
      eat('{')
      while (!maybe('}')) {
        const t = peek()
        if (other) err('`else` goes last: nothing after it can run')
        if (maybe('else')) {
          other = block()
          continue
        }
        if (is('_')) err('for anything else, use `else`')
        if (t.t === 'eof' || (t.t === 'punct' && !is('(') && !is('.'))) err(`expected a pattern or \`else\`, found ${show(t)}`)
        arms.push({ pattern: valuePattern(armPart), body: block(), line: t.line })
      }
      return { kind: 'match', value, arms, else: other, line }
    }
    if (t.t === 'ident' && is(':=', 1)) {
      const name = newName('a name')
      i++
      return { kind: 'snapshot', id: name, value: all(), line }
    }
    if (t.t === 'ident' && !KEYWORDS.has(t.v) && is('(', 1)) {
      i += 2
      return { kind: 'call', name: t.v as string, args: list(')', arg), line }
    }
    return err(`expected a statement, found ${show(t)}`)
  }

  // a string or a name. Not `primary`: in `type x (p & q)`, `x (` isn't a call
  function typedText(): Expr {
    const t = toks[i++]
    return t.t === 'str' ? { kind: 'str', v: t.v, line: t.line } : { kind: 'id', id: t.v as string, line: t.line }
  }

  function arg(): Arg {
    const line = peek().line
    if (peek().t === 'ident' && is(':', 1)) {
      const label = ident()
      i++
      return { label, value: argValue(), line }
    }
    return { label: null, value: argValue(), line }
  }

  // what an action acts on and what's compared can't be a comprehension, so a `for` after `click cell(x, y)` or
  // `assert x == y` is the next statement
  let comps = true
  function beforeFor(parse: () => Expr): Expr {
    const was = comps
    comps = false
    try {
      return parse()
    } finally {
      comps = was
    }
  }
  const target = () => beforeFor(() => patternOnly(expr))
  const compared = () => beforeFor(sum)

  // `result for d in all(p) where cond`: the `for` takes the one pattern right before it, so it binds tighter than & and |
  function comprehension(result: Expr, start: Token): Expr {
    if (!comps || !is('for')) return result
    if (result.kind === 'id') err(`\`${result.id}\` is the same for every element, so it doesn't need a for`, start)
    const line = peek().line
    i++
    return { kind: 'comp', result, ...forHead(), line }
  }

  // a parameter only holds values, so here `|` and `&` are between those: `state: .init | .closed`
  function argValue(): Expr {
    return valuePattern(argPart)
  }

  // A built-in pattern narrows it, `x: nat(max: 9)`, and is a whole part: it's not in an expression
  function argPart(): Expr {
    if (peek().t === 'ident' && BUILTINS.includes(peek().v as string)) return byName()
    return (is('(') && bracketed()) || range()
  }

  // `(1 | 2)`: a pattern in brackets. Nothing, if what's in them is an expression or a tuple, `(x + 1) * 2`: that's `range`'s
  function bracketed(): Expr | undefined {
    const start = i++
    try {
      const e = argValue()
      const isPattern = e.kind === 'or' || e.kind === 'and' || (e.kind === 'id' && BUILTINS.includes(e.id)) || (e.kind === 'call' && BUILTINS.includes(e.name))
      if (isPattern && maybe(')')) return e
    } catch (e) {
      if (!(e instanceof FdlSyntaxError)) throw e
    }
    i = start
  }

  // `|` binds loosest, then `&`. Both sides have to be patterns.
  function expr(): Expr {
    const start = i
    const first = both()
    if (!is('|')) return first
    if (!isPatternLike(first)) err(`expected a pattern before |`, toks[start])
    const parts = [first]
    while (maybe('|')) parts.push(patternOnly(both))
    return { kind: 'or', parts, line: first.line }
  }

  function both(): Expr {
    const start = i
    const first = range()
    if (!is('&')) return first
    if (!isPatternLike(first)) err(`expected a pattern before &`, toks[start])
    const parts = [first]
    while (maybe('&')) parts.push(patternOnly(range))
    return { kind: 'and', parts, line: first.line }
  }

  // a name may still turn out not to be a pattern: compile.ts checks that
  const isPatternLike = (e: Expr) => e.kind === 'html_pattern' || e.kind === 'call' || e.kind === 'id' || e.kind === 'and' || e.kind === 'or' || e.kind === 'comp'
  function patternOnly(parse: () => Expr): Expr {
    const t = peek()
    const e = parse()
    if (!isPatternLike(e)) err(`expected a pattern, found ${show(t)}`, t)
    return e
  }

  // doesn't chain. Each end is a number, a name or in parentheses: `a * 3..a * 3 + 3` would
  // parse, but you have to know `..` binds looser than arithmetic to read it.
  function range(): Expr {
    const start = peek()
    const lo = sum()
    const op = maybe('..=') ?? maybe('..')
    if (!op) return lo
    bound(lo, start)
    const end = peek()
    const hi = sum()
    bound(hi, end)
    return { kind: 'range', lo, hi, inclusive: op.v === '..=', line: lo.line }
  }
  function bound(e: Expr, t: Token) {
    if (e.kind === 'binary' && !parened.has(e)) err(`put a range's end in parentheses unless it's a number or a name, e.g. (x - 1)..=(x + 1)`, t)
  }

  function sum(): Expr {
    let l = product()
    while (is('+') || is('-')) {
      const op = toks[i++].v as '+' | '-'
      l = { kind: 'binary', op, l, r: product(), line: l.line }
    }
    return l
  }

  function product(): Expr {
    let l = unary()
    while (maybe('*')) l = { kind: 'binary', op: '*', l, r: unary(), line: l.line }
    return l
  }

  function unary(): Expr {
    const line = peek().line
    if (maybe('-')) return { kind: 'neg', e: unary(), line }
    return primary()
  }

  function primary(): Expr {
    const t = peek()
    const line = t.line
    if (t.t === 'num') return i++, { kind: 'num', v: t.v, line }
    if (t.t === 'str') return i++, { kind: 'str', v: t.v, line }
    if (is('<')) return comprehension(html(), t)
    if (maybe('(')) {
      const e = expr()
      if (!maybe(',')) return eat(')'), parened.add(e), isPatternLike(e) ? comprehension(e, t) : e
      const items = [e, ...list(')', expr)]
      if (items.length < 2) err(`a tuple has at least two values: (a, b)`, t)
      return { kind: 'tuple', items, line }
    }
    if (maybe('.')) return { kind: 'case', type: null, name: ident('an enum case'), line }
    if (t.t === 'ident') {
      i++
      const name = t.v as string
      if (name === '_') err("`_` isn't a value: to allow any, leave it out", t)
      if (name === 'true' || name === 'false') return { kind: 'bool', v: name === 'true', line }
      if (KEYWORDS.has(name)) err(`expected a value, found the reserved word \`${name}\``, t)
      if (maybe('(')) return comprehension({ kind: 'call', name, args: list(')', arg), line }, t)
      if (maybe('.')) return { kind: 'case', type: name, name: ident('an enum case'), line }
      return comprehension({ kind: 'id', id: name, line }, t)
    }
    return err(`expected a value, found ${show(t)}`)
  }

  function html(): HtmlPattern {
    const start = eat('<')
    const tag = ident('a tag name')
    const attrs: HtmlPattern['attrs'] = []
    while (!is('/>') && !is('>')) {
      const line = peek().line
      const name = ident('an attribute name')
      let value: Expr | null = null
      if (maybe('=')) {
        if (peek().t === 'str') value = { kind: 'str', v: toks[i++].v as string, line }
        else {
          eat('{')
          value = argValue() // a value, so `{1 | 2}` gets the same message as anywhere else a value can't be several
          eat('}')
        }
      }
      attrs.push({ name, value, line })
    }
    const children: HtmlPattern['children'] = []
    if (maybe('>')) {
      while (!is('</')) {
        if (peek().t === 'eof') err(`<${tag}> is never closed`, start)
        children.push(child())
      }
      eat('</')
      const close = ident('a closing tag')
      if (close !== tag) err(`expected </${tag}>, found </${close}>`)
      eat('>')
    } else eat('/>')
    return { kind: 'html_pattern', tag: tag === 'any' ? null : tag, attrs, children, line: start.line }
  }

  // the spaces around text are layout. Between words, more than one space isn't: someone who writes it may mean it
  function textNode(t: Token & { t: 'text' }): TextNode {
    const text = t.v.trimEnd()
    const gap = /\s{2,}|[^\S ]/.exec(text)
    if (gap) {
      const instead = gap[0].includes('\n') ? 'put it on one line' : `for exact spaces, use a string, {"${text.replace(/["\\]/g, '\\$&').replace(/\t/g, '\\t')}"}`
      err(`text can only have one space between words: ${instead}`, { ...t, col: t.col + gap.index })
    }
    return { kind: 'text_node', text, line: t.line }
  }

  // a literal, text, or `{...}` around a pattern, a string or a variable
  function child(): Expr | TextNode {
    const t = peek()
    const line = t.line
    if (t.t === 'text') return i++, textNode(t)
    if (is('<')) return html()
    eat('{')
    const inner = peek()
    const e = expr()
    if (e.kind !== 'str' && !isPatternLike(e)) err(`expected a pattern, a string or a variable in {...}, found ${show(inner)}`, inner)
    eat('}')
    return e
  }

  const atEnd = () => peek().t === 'eof'
  return {
    bind,
    value: expr,
    pattern: () => patternOnly(expr),
    condition: cond,
    statement: stmt,
    definition: decl,
    atEnd,
    end: () => {
      if (!atEnd()) err(`expected nothing more, found ${show(peek())}`)
    },
  }
}
