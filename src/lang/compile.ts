// Compiles fdl (see SPEC.md) into the runtime's data: patterns
// (PNode), conditions and commands, wrapped as behaviours and invariants.
//
// Every behaviour is also built once at compile time with stand-in values
// (a "dry run", which also enters every `for` body), so mistakes in names,
// labels, types and expressions are reported before anything runs.

import { display, isVar, isWhole, limitsOf, readsOf, varsOf, withAny, type Any, type Kind, type Pattern, type PNode, type Range, type Text, type Value, type Var } from '../pattern.ts'
import { isKey, isQuery, KEYS, Snapshot, type Behaviour, type DeclaredPattern, type Query, type Values, type Generated, type Invariant, type Command, type Cond, type Matches, type Where } from '../commands.ts'
import { and, arithmetic, build, builtins, definitionOf, Definitions, isMany, nameOf, limitsIn, ruleOf, without, withoutLimits, isBuiltin, isNamed, isPattern, namedBy, joinedSrc, namesUsed, natWithin, neverMatches, noteUses, number as NUMBER, numberIn, only, or, overlap, usesNames, valueIn, ValuePattern, withoutValue, valueAsked, type Around, type Definition } from '../patterns/index.ts'
import { FdlSyntaxError } from './lexer.ts'
import { Endless, equalTo, varsOfCalc, writtenCalc, type Calc, type Rule } from '../patterns/rules.ts'
import { ArgsError, matchArgs } from './args.ts'
import { equals, settle, unsettled, varsOfFacts, type Fact, type Unsettled } from './open.ts'
import { aboutOf, ONE_OF_EACH, parse, type About, type Arg, type Bind, type Cond as CondAst, type Decl, type Expr, type HtmlPattern, type Matches as MatchesAst, type Source, type Stmt } from './parser.ts'

export class FdlError extends Error {
  constructor(message: string, readonly line: number) {
    super(message)
  }
}

/** A value that can't be used as it is: -1 as a `nat`, or "abc" in arithmetic. It's only known while a spec runs, and fails the run. */
class Invalid extends FdlError {}

class EnumVal {
  // `unknown`: in the dry run, it stands for any of its enum's cases
  constructor(readonly type: string, readonly name: string, readonly unknown = false) {}
  toString() {
    return this.name
  }
}
type PatVal = { pattern: Pattern | Query }
/** The name of a pattern about values, somewhere that isn't an argument. */
class NamedVal {
  constructor(readonly name: string) {}
}
/** Every value is text, as on the page (an enum's too, until they go: see PATTERNS.md). */
type Val = string | EnumVal | StandIn | Var | Any | Range | PatVal | NamedVal | Snapshot

/** In the dry run, a value that isn't known yet: a bind's, or a calculated number (`name` is null). */
class StandIn {
  readonly text: string
  constructor(
    readonly name: string | null,
    readonly pattern: ValuePattern,
    /** the built-in pattern all of its values fit, or `NUMBER`: `nat` for `1 | 2` */
    readonly sort: ValuePattern,
  ) {
    this.text = pattern.parts.length && pattern.size <= FEW ? pattern.all()[0] : sort === builtins.get('nat') ? '0' : ''
  }
  get nat() {
    return this.sort === builtins.get('nat')
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const isAny = (v: unknown): v is Any => isObj(v) && '$any' in v
// a bind that a call left out, once it has a name to be found by: `cell.x`
const isOpen = (v: unknown): v is Var & { open: true } => isVar(v) && !!v.open
const bindsIn = (c: CondAst, d: PatternDecl) => d.binds.map((p) => p.id).filter((n) => namesOf(c).includes(n))
const calcOf = (v: Var): Calc => v.calc ?? { var: v.$var, fits: v.pattern }
const bindOf = (name: string) => nameOf(name).bind
const TEXT = builtins.get('text')!
const isPat = (v: unknown): v is PatVal => isObj(v) && 'pattern' in v && !isVar(v) && !isAny(v)
const isRange = (v: unknown): v is Range => isObj(v) && '$range' in v

/** What a bind can hold: its pattern, and what's known from it. */
type Holds = {
  kind: Kind
  pattern: ValuePattern
  cases?: string[]
  /** the enum its values are cases of */
  enum?: string
  /** it has values of several kinds, `nat | "none"`. `kind` is text then */
  mixed?: boolean
  /** the kinds of its values: how each one is written */
  kinds: Set<Kind>
  /** it isn't just the name of a pattern, so a value of the right kind may still not fit */
  narrow?: boolean
  /** the other binds its limits are, or are computed from: `total` for `nat(max: total)`. `pattern` is without those limits */
  limits: string[]
}
/** Up to this many values, an input has each of them as a candidate. With more, it gets one at random (see PATTERNS.md, "Still open"). */
const FEW = 100
/** A value as the page has it. */
const textOf = (v: Val): string => (v instanceof EnumVal ? v.name : v instanceof StandIn ? v.text : (v as string))
/** Whether `e` is written out, with no names: `3`, `"a"`, `0 - 1`. */
const isWritten = (e: Expr): boolean => e.kind === 'num' || e.kind === 'str' || e.kind === 'bool' || ((e.kind === 'neg' || e.kind === 'binary') && !usesNames(e))
const listOf = (names: string[]) => names.map((n) => `\`${n}\``).join(', ').replace(/, ([^,]*)$/, ' and $1')

const NOTHING: PNode = { tags: [], attrs: [], texts: [], children: [] }
// one element that matches both: all their constraints are kept
const merge = (a: PNode, b: PNode): PNode =>
  ({
    tags: [...new Set([...a.tags, ...b.tags])],
    attrs: [...a.attrs, ...b.attrs],
    texts: [...a.texts, ...b.texts],
    children: [...a.children, ...b.children],
    ...((a.limits || b.limits) && { limits: [...(a.limits ?? []), ...(b.limits ?? [])] }),
  })
// a value that's known, as a spec writes it
const onlyText = (v: string) => only(v, numberIn(v) === undefined && !builtins.get('bool')!.matches(v) ? JSON.stringify(v) : v)
// an attribute of `node` that's there twice, when nothing fits both
function clashIn({ attrs }: PNode): { name: string; a: ValuePattern; b: ValuePattern } | undefined {
  const can = (v: Value) => (typeof v === 'string' ? onlyText(v) : isVar(v) || isAny(v) ? v.pattern : undefined)
  for (const [i, [name, v]] of attrs.entries())
    for (const [other, w] of attrs.slice(i + 1)) {
      const a = can(v), b = can(w)
      if (name === other && a && b && !overlap(a, b)) return { name, a, b }
    }
}
// every way of choosing one alternative from each of `parts`, joined onto `start` one after another
const product = (start: PNode, parts: Pattern[], join: (a: PNode, b: PNode) => PNode): Pattern =>
  parts.reduce<Pattern>((ways, alts) => ways.flatMap((way) => alts.map((alt) => join(way, alt))), [start])

// the names a piece of syntax uses, found once for each piece
const namesIn = new WeakMap<object, string[]>()
function namesOf(ast: object): string[] {
  let found = namesIn.get(ast)
  if (!found) {
    const all = new Set<string>()
    const walk = (x: unknown) => {
      if (Array.isArray(x)) x.forEach(walk)
      else if (isObj(x)) {
        if (x.kind === 'id') all.add(x.id as string)
        Object.values(x).forEach(walk)
      }
    }
    walk(ast)
    namesIn.set(ast, (found = [...all]))
  }
  return found
}
const ids = new WeakMap<object, number>()
let lastId = 0
const idOf = (ast: object) => ids.get(ast) ?? (ids.set(ast, ++lastId), lastId)
// what a piece of syntax compiles to depends only on it and the values of the names it uses
const keyOf = (ast: object, vars: Map<string, Val>) => `${idOf(ast)} ${JSON.stringify(namesOf(ast).map((n) => vars.get(n) ?? null))}`

type EnumDecl = Decl & { kind: 'enum_definition' }
type PatternDecl = Definition
type BehaviourDecl = Decl & { kind: 'behaviour_definition' | 'invariant_definition' }

/**
 * What a spec declares, by name: the runner runs the behaviours and checks the invariants as it goes. The patterns are
 * there for the debugger to list.
 */
// `any`, not `Behaviour | Invariant | DeclaredPattern`: which one a name is depends on the spec's text
export type Module = Record<string, any>

/** Compiles a spec's text into a module, as the runner expects. */
export function compile(src: string, file = '<spec>'): Module {
  const lines = src.split('\n')
  try {
    return new Compiler(parse(src), file, lines).run()
  } catch (e) {
    if (e instanceof FdlError || e instanceof ArgsError) throw new Error(`${file}:${e.line}: ${e.message}\n    ${lines[e.line - 1]?.trim() ?? ''}`)
    if (e instanceof FdlSyntaxError) throw new Error(`${file}:${e.message}\n    ${lines[e.line - 1]?.trim() ?? ''}`)
    throw e
  }
}

// the names in scope, and their values
type Scope = Map<string, Val>

class Compiler {
  enums = new Map<string, EnumDecl>()
  /** those that match elements */
  patterns = new Map<string, PatternDecl>()
  /** those about values */
  values = new Map<string, PatternDecl>()
  decls = new Map<string, BehaviourDecl>()
  behaviours = new Map<string, Behaviour>()
  invariants = new Map<string, Invariant>()
  dry = false
  // the patterns that call themselves, and those being built by the dry run
  recursive = new Set<string>()
  expanding = new Set<string>()
  // what each piece of syntax compiled to, by its key
  compiledPatterns = new Map<string, Pattern | Query>()
  compiledConds = new Map<string, Cond>()

  constructor(
    readonly ast: Decl[],
    readonly file: string,
    readonly lines: string[],
  ) {}

  where = (line: number): Where => ({ file: this.file, line, code: this.lines[line - 1]?.trim() ?? '' })

  // what the report calls a block: the line it starts on
  label = (where: Where) => where.code.replace(/\s*\{$/, '')

  run(): Module {
    for (const d of this.ast) {
      if (this.enums.has(d.id) || this.patterns.has(d.id) || this.decls.has(d.id))
        throw new FdlError(`\`${d.id}\` is already defined`, d.line)
      if (d.kind === 'enum_definition') {
        if (new Set(d.cases).size !== d.cases.length) throw new FdlError(`enum \`${d.id}\` repeats a case`, d.line)
        this.enums.set(d.id, d)
      } else if (d.kind === 'pattern_definition') {
        const listed = d.binds.filter((b) => b.pattern === null)
        if (listed.length > 1) throw new FdlError(`parameter \`value\` is declared twice`, listed[1].line)
        this.patterns.set(d.id, definitionOf(d))
      }
      else this.decls.set(d.id, d)
    }
    this.sortPatterns()
    for (const d of [...this.patterns.values(), ...this.values.values(), ...this.decls.values()]) {
      const seen = new Set<string>()
      for (const p of d.binds) {
        if (seen.has(p.id)) throw new FdlError(`parameter \`${p.id}\` is declared twice`, p.line)
        if (p.range && !('kind' in d))
          throw new FdlError(`\`${p.id}\`: a pattern's parameter can't be a range. Narrow it where it's used, e.g. p & <any data-x={1..=9} />`, p.line)
        this.notTaken(p.id, p.line)
        seen.add(p.id)
        this.holds(p)
      }
      for (const p of d.binds) this.checkLimits(p, d.binds)
    }
    for (const d of [...this.patterns.values(), ...this.values.values()]) this.checkMentions(d)
    for (const name of this.values.keys()) this.definitions.check(name)
    this.checkRecursion()
    for (const d of this.decls.values())
      if (d.kind === 'invariant_definition') this.invariants.set(d.id, this.invariant(d))
      else this.behaviours.set(d.id, this.behaviour(d))
    this.dry = true
    for (const d of this.patterns.values()) this.checkWhere(d)
    for (const d of this.decls.values()) {
      const standIns = this.standIns(d.binds)
      const decl: Behaviour | Invariant = this.behaviours.get(d.id) ?? this.invariants.get(d.id)!
      if (decl.kind === 'behaviour') Array.from(decl.guard(standIns)) // every condition: checking would stop at one that fails
      decl.build(standIns)
    }
    this.dry = false
    const patterns = [...this.patterns.values()].map((d): [string, DeclaredPattern] => [d.id, this.declaredPattern(d)])
    return Object.fromEntries([...this.behaviours, ...this.invariants, ...patterns])
  }

  // ---- patterns about values --------------------------------------------------

  // finds out which patterns are about values, from what they're defined as
  sortPatterns() {
    const looking = new Set<string>()
    const about = (name: string): About => {
      const d = this.patterns.get(name)
      if (!d) return this.enums.has(name) ? 'values' : undefined
      if (looking.has(name)) return undefined
      looking.add(name)
      const found = aboutOf(d.body, (n) => (d.binds.some((p) => p.id === n) ? 'values' : about(n)))
      looking.delete(name)
      return found
    }
    const check = (e: Expr) => {
      if (e.kind !== 'or' && e.kind !== 'and') return
      e.parts.forEach(check)
      const abouts = new Set(e.parts.map((part) => aboutOf(part, about)).filter((a) => a))
      if (abouts.size > 1) throw new FdlError(ONE_OF_EACH, e.line)
    }
    const values = [...this.patterns.values()].filter((d) => about(d.id) === 'values')
    for (const d of this.patterns.values()) check(d.body)
    for (const d of values) {
      this.values.set(d.id, d)
      this.patterns.delete(d.id)
    }
    noteUses(this.ast, this.values)
  }

  notTaken(variable: string, line: number) {
    if (this.values.has(variable) || this.patterns.has(variable)) throw new FdlError(`\`${variable}\` is a pattern, so a variable can't have its name`, line)
  }

  definitions = new Definitions(this.values, this.around(() => undefined), (e, line) => (e instanceof FdlError ? e : new FdlError(e.message, line)))

  // ---- recursion ------------------------------------------------------------

  // A pattern can call itself only as the whole result of a comprehension, each argument a name its `for` reads or its
  // own parameter unchanged: then every call has values from the page, so there are only so many, and each is expanded
  // once. It can't reach itself through another pattern.
  checkRecursion() {
    // the patterns a piece of syntax calls: by name with (...), or a constant by its name
    const calls = (ast: object) => {
      const found = new Set<string>()
      const walk = (x: unknown) => {
        if (Array.isArray(x)) x.forEach(walk)
        else if (isObj(x)) {
          if (x.kind === 'call' && this.patterns.has(x.name as string)) found.add(x.name as string)
          if (x.kind === 'id' && this.patterns.get(x.id as string)?.binds.length === 0) found.add(x.id as string)
          Object.values(x).forEach(walk)
        }
      }
      walk(ast)
      return found
    }
    const graph = new Map([...this.patterns.values()].map((d) => [d.id, calls(d.body)]))
    for (const d of this.patterns.values()) {
      // through others: a path back to `d` that starts with another pattern
      const seen = new Set<string>()
      const reaches = (from: string, path: string[]): string[] | undefined => {
        for (const next of graph.get(from) ?? []) {
          if (next === d.id) return path
          if (next === from || seen.has(next)) continue
          seen.add(next)
          const found = reaches(next, [...path, next])
          if (found) return found
        }
      }
      for (const first of graph.get(d.id) ?? []) {
        if (first === d.id) continue
        const path = seen.has(first) ? undefined : (seen.add(first), reaches(first, [first]))
        if (path) throw new FdlError(`\`${d.id}\` calls itself through ${path.map((n) => `\`${n}\``).join(', then ')}: a pattern can only call itself directly`, d.line)
      }
      if (graph.get(d.id)?.has(d.id)) {
        this.recursive.add(d.id)
        this.selfCalls(d)
      }
    }
  }

  // each call `d` makes to itself: the whole result of a comprehension, not under &, with names for arguments
  selfCalls(d: PatternDecl) {
    const walk = (x: unknown, parent: Record<string, unknown> | undefined, underAnd: boolean) => {
      if (Array.isArray(x)) return x.forEach((y) => walk(y, parent, underAnd))
      if (!isObj(x)) return
      if ((x.kind === 'call' && x.name === d.id) || (x.kind === 'id' && x.id === d.id)) {
        const comp = parent?.kind === 'comp' && parent.result === x ? (parent as Expr & { kind: 'comp' }) : undefined
        if (!comp) throw new FdlError(`\`${d.id}\` can only call itself as the whole result of a comprehension: ${d.id}(...) for d in all(...)`, x.line as number)
        if (underAnd) throw new FdlError(`the comprehension that calls \`${d.id}\` can't be joined with &: narrow what goes in its all(...) instead`, x.line as number)
        const read = comp.read.kind === 'call' ? comp.read.args.flatMap((a) => (a.value.kind === 'id' ? [a.value.id] : [])) : []
        const args = x.kind === 'call' ? (x.args as Arg[]) : []
        for (const { p, a } of this.args(d.id, d.binds, args, x.line as number, true)) {
          const v = a.value
          if (v.kind !== 'id' || !(read.includes(v.id) || v.id === p.id))
            throw new FdlError(`\`${d.id}\` calls itself with \`${p.id}\` being something else than a name its for reads (${read.join(', ') || 'none'}) or its own \`${p.id}\`: then the calls could go on forever`, a.line)
        }
      }
      for (const v of Object.values(x)) walk(v, x.kind ? x : parent, underAnd || x.kind === 'and')
    }
    walk(d.body, undefined, false)
  }

  // ---- types ----------------------------------------------------------------

  held = new WeakMap<Bind, Holds>()

  holds(p: Bind): Holds {
    let found = this.held.get(p)
    if (!found) this.held.set(p, (found = this.holdsOf(p)))
    return found
  }

  holdsOf(p: Bind): Holds {
    if (p.range) {
      const { lo, hi } = p.range
      if (!Number.isInteger(lo) || !Number.isInteger(hi)) throw new FdlError(`\`${p.id}\`: a range type's bounds are whole numbers`, p.line)
      if (lo > hi) throw new FdlError(`\`${p.id}\`: the range is empty, so it has no values`, p.line)
      return { kind: 'nat', pattern: natWithin({ min: lo, max: hi }), narrow: true, limits: [], kinds: new Set(['nat']) }
    }
    // what each part is kept as: a builtin, a value, or an enum or one of its cases
    const enums = new Set<string>()
    const kindsOf = (e: Expr, binds: Bind[] = []): Set<Kind> => {
      if (e.kind === 'or') return new Set(e.parts.flatMap((part) => [...kindsOf(part, binds)]))
      // every nat and bool is a text, so `nat & text` is a nat
      if (e.kind === 'and') return e.parts.map((part) => kindsOf(part, binds)).reduce((a, b) => {
        const both = [...a, ...b].filter((k) => k !== 'text' && (a.has(k) || a.has('text')) && (b.has(k) || b.has('text')))
        return new Set<Kind>([...both, ...(a.has('text') && b.has('text') ? ['text' as const] : [])])
      })
      if (isNamed(e)) {
        const d = this.values.get(namedBy(e)!)!
        return kindsOf(d.body, d.binds)
      }
      const bind = e.kind === 'id' ? binds.find((b) => b.id === e.id) : undefined
      if (bind) return kindsOf(bind.pattern)
      const name = e.kind === 'id' ? e.id : e.kind === 'call' ? e.name : e.kind === 'case' ? e.type! : undefined
      if (name !== undefined && !builtins.has(name)) enums.add(name)
      return new Set<Kind>([
        e.kind === 'num' ? 'nat'
        : e.kind === 'str' || name === 'rawstring' ? 'text'
        : e.kind === 'bool' ? 'bool'
        : builtins.has(name!) ? (name as Kind)
        : 'enum',
      ])
    }
    const kinds = kindsOf(p.pattern)
    const limits = [...new Set(limitsIn(p.pattern).flatMap(namesUsed))]
    const pattern = this.withoutLimits(p, limits, kinds)
    const narrow = limits.length > 0 || ((p.pattern.kind !== 'id' || isNamed(p.pattern)) && !builtins.has(pattern.src))
    if (kinds.size > 1 || enums.size > 1) return { kind: 'text', pattern, mixed: true, narrow, limits, kinds }
    const [kind] = kinds
    return kind === 'enum' ? { kind, pattern, cases: pattern.all(), enum: [...enums][0], narrow, limits, kinds } : { kind, pattern, narrow, limits, kinds }
  }

  // the pattern of `p`, before its limits are known. When it takes them to work out what fits, it's any value of its kind
  withoutLimits(p: Bind, limits: string[], kinds: Set<Kind>): ValuePattern {
    return this.at(p.line, () => {
      try {
        return build(withoutLimits(p.pattern), this.around((e) => this.limit(e, new Map()), p.id))
      } catch (e) {
        if (e instanceof Endless && limits.length) return builtins.get(kinds.size === 1 ? [...kinds][0] : 'text')!
        throw e
      }
    })
  }

  // what a pattern about values needs from around it. `value`: the value of a limit. `name`: the bind or the attribute it's for, if it is for one
  around(value: Around['value'], name?: string): Around {
    const named = (e: Expr) => {
      const other = this.patterns.get(e.kind === 'id' ? e.id : e.kind === 'call' ? e.name : '')
      if (other) throw new FdlError(`\`${other.id}\` matches elements, and ${name ? `\`${name}\`` : 'this'} is a value. To ask if there is one on the page, use \`where some(${other.id}${other.binds.length ? '(...)' : ''})\``, e.line)
      if (e.kind === 'case') return only((this.expr(e, new Map()) as EnumVal).name, `${e.type}.${e.name}`)
      const en = e.kind === 'id' ? this.enums.get(e.id) : undefined
      if (!en) throw new FdlError(`unknown pattern \`${e.kind === 'id' ? e.id : e.kind === 'call' ? e.name : e.kind}\` (expected nat, bool, text, rawstring, an enum or one of your own)`, e.line)
      return new ValuePattern(en.id, or(en.cases.map((c) => only(c, c))).parts)
    }
    return { named, value, definitions: this.definitions, describe: (v) => (typeof v === 'number' ? String(v) : this.describe(v as Val)) }
  }

  // limits that are other binds of the same definition: each is a nat, and not the bind itself
  checkLimits(p: Bind, binds: Bind[]) {
    const { limits } = this.holds(p)
    for (const n of limits) {
      if (n === p.id) throw new FdlError(`\`${n}\` can't be its own limit`, p.line)
      if (!binds.some((b) => b.id === n)) throw new FdlError(`unknown name \`${n}\``, p.line)
    }
    const vars = new Map(binds.map((b) => [b.id, this.standIn(b)]))
    if (limits.length) this.built(p.pattern, p.line, this.around((e) => this.limit(e, vars)))
  }

  // the mistakes in a pattern's `where`, also when nothing uses it. What's in it are binds of the same definition
  checkWhere(d: PatternDecl) {
    const vars = new Map(Object.entries(this.standIns(d.binds)).map(([id, v]) => [id, this.fromPage(d.binds.find((p) => p.id === id)!, v)]))
    for (const c of d.where) this.condOf(c, vars)
  }

  // a `where` is only about values, and `value` is only one in a pattern about values
  checkMentions(d: PatternDecl) {
    const isElement = this.patterns.has(d.id)
    for (const c of d.where) {
      if (c.kind === 'call' && this.patterns.has(c.name)) throw new FdlError(`\`${c.name}\` matches elements, and a pattern's \`where\` is only about values`, c.line)
      if (isElement && namesOf(c).includes('value')) throw new FdlError(`\`value\` is the element here, and a pattern's \`where\` is only about values`, c.line)
    }
    if (isElement && d.listsValue) throw new FdlError(`\`value\` is the element here, so it can't be listed`, d.line)
  }

  // the value of a limit: a number, or something else, which is a mistake. What it's computed from has to be a nat
  limit(e: Expr, vars: Scope): unknown {
    const v = this.expr(e, vars)
    if (isOpen(v)) {
      const name = varsOfCalc(calcOf(v))[0]
      throw new FdlError(`\`${bindOf(name)}\` can't be worked out from a limit in a call: ${this.giveIt([name])}`, e.line)
    }
    if (isVar(v)) throw new FdlError(`a value read from the page can't be used in an expression: it can't be read back through a limit`, e.line)
    for (const n of e.kind === 'id' ? [] : namesUsed(e)) {
      const used = vars.get(n)
      if (used instanceof StandIn && !used.nat) throw new FdlError(`arithmetic needs numbers, got ${this.describe(used)}`, e.line)
    }
    if (v instanceof StandIn) return v.nat || v.name === null ? 0 : v
    return e.kind !== 'bool' && typeof v === 'string' ? (numberIn(v) ?? v) : v
  }

  // the whole pattern of `p`, once the values of its limits are known
  withLimits = new WeakMap<Bind, Map<string, ValuePattern>>()
  within(p: Bind, vars: Scope): ValuePattern {
    const { limits, pattern } = this.holds(p)
    if (!limits.length) return pattern
    const build = () => this.built(p.pattern, p.line, this.around((e) => this.limit(e, vars)))
    if (this.dry) return build() // stand-ins aren't the values they look like
    let made = this.withLimits.get(p)
    if (!made) this.withLimits.set(p, (made = new Map()))
    const key = limits.map((n) => textOf(vars.get(n)!)).join(' ')
    let whole = made.get(key)
    if (!whole) made.set(key, (whole = build()))
    return whole
  }

  // a pattern about values, with what's wrong with it as a mistake at `line`
  built = (e: Expr, line: number, around: Around): ValuePattern => this.at(line, () => build(e, around))
  at<T>(line: number, make: () => T): T {
    try {
      return make()
    } catch (e) {
      throw e instanceof FdlError || e instanceof ArgsError ? e : new FdlError((e as Error).message, line)
    }
  }

  // a pattern in a call, `x: nat(max: 9)` or `x: Digit`
  given(e: Expr, vars: Scope): ValuePattern {
    return this.built(e, e.line, {
      ...this.around((e) => this.limit(e, vars)),
      definitions: this.definitions,
    })
  }

  // `e` as an argument, as it's written
  srcOf(e: Expr, vars: Scope, p: Bind): string {
    if (e.kind === 'or' || e.kind === 'and') return joinedSrc(e, e.parts.map((part) => this.srcOf(part, vars, p)))
    return isPattern(e) ? this.given(e, vars).src : this.said(e, this.expr(e, vars, p))
  }

  // the values that `a & b` can have, of those that `a` and `b` can have: one for each pair that fits
  meet(a: Val, b: Val, line: number): Val[] {
    if (isAny(a) && isAny(b)) return [{ ...a, pattern: and(a.pattern, b.pattern) }].filter((v) => v.pattern.parts.length)
    if (isAny(a)) return this.meet(b, a, line)
    if (isVar(a)) {
      if (isVar(b) && a.$var !== b.$var) throw new FdlError(`a value read from the page can't be joined with another one: neither can be read back`, line)
      return [{ ...a, pattern: and(a.pattern, isVar(b) || isAny(b) ? b.pattern : only(textOf(b), textOf(b))) }]
    }
    if (isVar(b)) return this.meet(b, a, line)
    for (const v of [a, b]) if (typeof v === 'object' && !(v instanceof EnumVal || v instanceof StandIn || isAny(v))) throw new FdlError(`& in an argument joins values, got ${this.describe(v)}`, line)
    return (isAny(b) ? b.pattern.matches(textOf(a)) : textOf(a) === textOf(b)) ? [a] : []
  }

  // what `e`, an argument for `p`, can be: several values with `|`, and any value of a pattern
  options(e: Expr, p: Bind, vars: Scope): { v: Val; e: Expr }[] {
    if (e.kind === 'or') return e.parts.flatMap((part) => this.options(part, p, vars))
    if (e.kind === 'and') {
      const found = e.parts.map((part) => this.options(part, p, vars).map(({ v }) => v)).reduce((as, bs) => as.flatMap((a) => bs.flatMap((b) => this.meet(a, b, e.line))))
      // stand-ins don't say which values there'll be
      if (!found.length && this.dry && usesNames(e)) return [{ v: this.enumOf(p) ? new EnumVal(this.enumOf(p)!.id, this.holds(p).cases![0], true) : this.standIn(p), e }]
      return found.map((v) => ({ v, e }))
    }
    if (!isPattern(e)) return [{ v: this.expr(e, vars, p), e }]
    const pattern = this.given(e, vars)
    // one that lists its values is the same as writing them here
    if (isNamed(e) && !this.enumOf(p) && pattern.parts.every((part) => part.kind === 'one')) return pattern.all().map((v) => ({ v, e }))
    return [{ v: { $any: 'text', pattern }, e }]
  }

  // the values that argument `e` gives `p`: those that fit its pattern. None is a mistake if that's clear from what's written
  argument(e: Expr, p: Bind, vars: Scope, what: string): Val[] {
    const written = !usesNames(e)
    const options = this.options(e, p, vars)
    if (written && !options.length) throw new FdlError(neverMatches(e, this.srcOf(e, vars, p)), e.line)
    const given = options.map((o) => this.give(o.v, p, o.e, what))
    if (written && !given.some((g) => g.fits)) throw this.wrong(p, what, this.srcOf(e, vars, p), e.line)
    return given.filter((g) => g.fits || this.dry).map((g) => g.v)
  }

  wrong = (p: Bind, what: string, got: string, line: number) =>
    new FdlError(`${what}: \`${p.id}\` is ${(p.pattern.kind === 'id' && !p.range) || builtins.has(this.holds(p).pattern.src) ? 'a ' : ''}${this.holds(p).pattern.src}, got ${got}`, line)

  // `p`, to be read from the page
  toRead(p: Bind): Var {
    const { kind, pattern, enum: en } = this.holds(p)
    return { $var: p.id, kind, pattern, ...(en && { enum: en }) }
  }

  // the enum a parameter's values are cases of, if they are
  enumOf = (p: Bind): EnumDecl | undefined => this.enums.get(this.holds(p).enum ?? '')

  standIn(p: Bind): StandIn {
    const { kind, mixed, pattern } = this.holds(p)
    return new StandIn(p.id, pattern, builtins.get(mixed ? 'text' : kind)!)
  }

  standIns(params: Bind[]): Record<string, unknown> {
    return Object.fromEntries(params.map((p) => [p.id, this.enumOf(p) ? this.holds(p).cases![0] : this.standIn(p)]))
  }

  // a value read from the page (or given by the runner) as the parameter's type
  fromPage(p: Bind, v: unknown): Val {
    const e = this.enumOf(p)
    return e ? new EnumVal(e.id, v as string, this.dry) : (v as Val)
  }

  describe(v: Val): string {
    if (v instanceof EnumVal) return `${v.type}.${v.name}`
    if (v instanceof StandIn) return v.name === null ? v.pattern.src : `\`${v.name}\`, which is ${v.pattern.src}`
    if (isOpen(v)) return `\`${writtenCalc(calcOf(v), bindOf)}\`, which is ${v.pattern.src}`
    if (isVar(v)) return `a value read from the page`
    if (isAny(v)) return '_'
    if (isPat(v)) return 'a pattern'
    if (v instanceof NamedVal) return 'a pattern'
    if (v instanceof Snapshot) return `the snapshot \`${v.name}\``
    if (isRange(v)) return 'a range'
    return numberIn(v) === undefined ? JSON.stringify(v) : v
  }

  // `v`, the value of `e`: what's written out is described as it's written
  said = (e: Expr, v: Val): string => (e.kind === 'bool' ? String(e.v) : e.kind === 'str' ? JSON.stringify(e.v) : this.describe(v))

  // a value of `p`, as the spec writes it: `7` and `"7"` are the same, so it's the way its pattern is written
  shown(p: Bind, v: unknown): string {
    const { kinds } = this.holds(p)
    if (this.enumOf(p)) return this.describe(this.fromPage(p, v))
    const text = v as string
    return (kinds.has('nat') && numberIn(text) !== undefined) || (kinds.has('bool') && ['true', 'false'].includes(text)) ? text : JSON.stringify(text)
  }

  // a call with values read from the page (or given by the runner), each as the spec writes it: `f(kind: Filter.todo, desc: "a")`.
  // `labels`: what to call each parameter, when it isn't its name
  written(name: string, params: Bind[], c: Record<string, unknown>, labels = params.map((p) => p.id)): string {
    return `${name}(${params.map((p, i) => `${labels[i]}: ${this.shown(p, c[p.id])}`).join(', ')})`
  }

  // `v`, the value of `e`, given to `p`: the value `p` has then, and whether it fits its pattern. One that clearly never
  // could is a mistake
  give(v: Val, p: Bind, e: Expr, what: string): { v: Val; fits: boolean } {
    const { kind, pattern, enum: en, mixed } = this.holds(p)
    const bad = () => this.wrong(p, what, this.said(e, v), e.line)
    if (isAny(v)) {
      // another kind of value is a mistake, and limits that leave nothing just don't match
      if (isBuiltin(e) && (en || !overlap(builtins.get(e.kind === 'id' ? e.id : (e as Expr & { kind: 'call' }).name)!, pattern))) throw this.wrong(p, what, v.pattern.src, e.line)
      const both = { $any: kind, pattern: and(v.pattern, pattern) }
      return { v: both, fits: both.pattern.parts.length > 0 }
    }
    // it's read from the page later, and has to fit both patterns then
    if (isOpen(v)) {
      const both = { ...v, pattern: and(v.pattern, pattern) }
      return { v: both, fits: both.pattern.parts.length > 0 }
    }
    if (isVar(v)) {
      if (!mixed && (v.enum !== en || !overlap(v.pattern, pattern))) throw bad()
      return { v: { ...v, pattern: and(v.pattern, pattern) }, fits: true }
    }
    if (v instanceof EnumVal) {
      if (!mixed && v.type !== en) throw bad()
      return { v: mixed ? v.name : v, fits: pattern.matches(v.name) }
    }
    if (typeof v === 'object' && !(v instanceof StandIn)) throw bad()
    if (en) throw bad()
    if (v instanceof StandIn) {
      if (!overlap(v.pattern, pattern)) throw bad()
      return { v: this.standIn(p), fits: true }
    }
    if (isWritten(e) && (kind === 'nat' || kind === 'bool') && !builtins.get(kind)!.matches(v)) throw bad()
    return { v, fits: pattern.matches(v) }
  }

  // ---- expressions ----------------------------------------------------------

  // `expected`: the parameter this value is for, so `.open` knows its enum
  expr(e: Expr, vars: Map<string, Val>, expected?: Bind): Val {
    switch (e.kind) {
      case 'num':
      case 'bool':
        return String(e.v)
      case 'str':
        return e.v
      case 'any':
        if (!expected) throw new FdlError(`\`_\` can only be a pattern argument`, e.line)
        return { $any: this.holds(expected).kind, pattern: this.holds(expected).pattern }
      case 'id': {
        const v = vars.get(e.id)
        if (v !== undefined) return v
        if (isNamed(e)) return new NamedVal(e.id)
        const p = this.patterns.get(e.id)
        if (p) return { pattern: p.binds.length ? this.call(e.id, [], vars, e.line) : this.found(p.body, new Map()) }
        throw new FdlError(`unknown name \`${e.id}\``, e.line)
      }
      case 'case': {
        const type = e.type ?? (expected && this.enumOf(expected)?.id)
        if (!type) throw new FdlError(`\`.${e.name}\` needs a known enum type here: write the enum's name, e.g. State.${e.name}`, e.line)
        const en = this.enums.get(type)
        if (!en) throw new FdlError(`unknown enum \`${type}\``, e.line)
        if (!en.cases.includes(e.name)) throw new FdlError(`\`${type}\` has no case \`${e.name}\` (cases: ${en.cases.join(', ')})`, e.line)
        return new EnumVal(type, e.name)
      }
      case 'neg':
      case 'binary': {
        if (namesUsed(e).some((n) => isOpen(vars.get(n)))) {
          const calc = this.calc(e, vars)
          return { $var: writtenCalc(calc), kind: 'nat', pattern: NUMBER, open: true, calc }
        }
        let known = true
        const n = arithmetic(e, (x) => {
          const v = this.expr(x, vars)
          if (v instanceof StandIn) known = false
          return this.number(v, x, 'arithmetic')
        })
        return known ? String(n) : new StandIn(null, NUMBER, NUMBER)
      }
      case 'range':
        return { $range: { lo: this.number(this.expr(e.lo, vars), e.lo, 'a range'), hi: this.number(this.expr(e.hi, vars), e.hi, 'a range'), inclusive: e.inclusive } }
      case 'call':
        if (isNamed(e)) return new NamedVal(e.name)
        return { pattern: this.call(e.name, e.args, vars, e.line) }
      case 'html_pattern':
        return { pattern: this.html(e, vars) }
      case 'and':
        return { pattern: this.and(e.parts, vars, e.line) }
      case 'or':
        return { pattern: this.union(e.parts.map((p) => this.found(p, vars))) }
      case 'comp':
        return { pattern: this.comprehension(e, vars) }
      case 'tuple':
        throw new FdlError(`a tuple can only be compared: (a, b) == (c, d)`, e.line)
    }
  }

  // what `e` is calculated from, when some of it is open. `isLimit`: a value read from the page can be in it too
  calc(e: Expr, vars: Scope, isLimit = false): Calc {
    if (e.kind === 'neg') return { op: '-', l: 0, r: this.calc(e.e, vars, isLimit) }
    if (e.kind === 'binary') return { op: e.op, l: this.calc(e.l, vars, isLimit), r: this.calc(e.r, vars, isLimit) }
    const v = this.expr(e, vars)
    if (!isVar(v) || !(isLimit || v.open)) return this.number(v, e, 'arithmetic')
    if (!overlap(v.pattern, NUMBER)) throw new FdlError(`arithmetic needs numbers, got ${this.describe(v)}`, e.line)
    return calcOf(v)
  }

  // `v`, the value of `e`, as a number: an operand of arithmetic, or an end of a range
  number(v: Val, e: Expr, what: string): number {
    if (isVar(v)) throw new FdlError(`a value read from the page can't be used in an expression: it can't be read back through ${what}`, e.line)
    if (v instanceof StandIn && overlap(v.pattern, NUMBER)) return numberIn(v.text) ?? 0
    const n = typeof v === 'string' && e.kind !== 'bool' ? numberIn(v) : undefined
    if (n !== undefined) return n
    const message = `${what} needs numbers, got ${this.said(e, v)}`
    // another value could be one
    throw typeof v === 'string' && !isWritten(e) ? new Invalid(message, e.line) : new FdlError(message, e.line)
  }

  // a pattern, which is about each element alone: what an action acts on, and what's inside a literal
  pattern(e: Expr, vars: Map<string, Val>): Pattern {
    const p = this.found(e, vars)
    if (isQuery(p)) throw new FdlError(`a comprehension (p for ...) asks the page, so it can only go in some(...), none(...), len(...) or all(...)`, e.line)
    return p
  }

  // a pattern, or a query (a comprehension, or something made with one): what conditions and all(...) look at
  found(e: Expr, vars: Map<string, Val>): Pattern | Query {
    return this.cached(this.compiledPatterns, e, vars, () => {
      // patterns aren't values, so a variable with the same name is something else
      if (e.kind === 'id' && vars.get(e.id) instanceof Snapshot)
        throw new FdlError(`\`${e.id}\` is a snapshot: it can only go after \`in\`, e.g. for cell(x: x1) in ${e.id}`, e.line)
      const constant = e.kind === 'id' ? this.patterns.get(e.id) : undefined
      if (constant && !constant.binds.length) return this.found(constant.body, new Map())
      const v = this.expr(e, vars)
      if (v instanceof NamedVal) throw new FdlError(`\`${v.name}\` is about values, and this needs a pattern that matches elements`, e.line)
      if (!isPat(v)) throw new FdlError(`expected a pattern, got ${this.describe(v)}`, e.line)
      return v.pattern
    })
  }

  // what `build` makes of `ast`, built once for each set of values of the names it uses: none of it depends on the
  // page, and a run compiles the same pieces with the same values over and over. (The dry run builds everything, to check it.)
  cached<T>(cache: Map<string, T>, ast: object, vars: Map<string, Val>, build: () => T): T {
    // a snapshot is made afresh each time a behaviour runs, so what uses one is built afresh too
    if (this.dry || namesOf(ast).some((name) => vars.get(name) instanceof Snapshot)) return build()
    const key = keyOf(ast, vars)
    let built = cache.get(key)
    if (built === undefined) cache.set(key, (built = build()))
    return built
  }

  // matches arguments to parameters by name. Each one is labelled, or is a variable with its parameter's name. There
  // are no positions: a parameter with no argument is `_`, any value, unless `all` says every one needs a value
  args(what: string, params: Bind[], args: Arg[], line: number, all = false): { p: Bind; a: Arg }[] {
    const given = matchArgs(what, params.map((p) => p.id), args)
    return params.map((p) => {
      const a = given.get(p.id)
      if (a) return { p, a }
      if (all) throw new FdlError(`${what}(${params.map((p) => p.id).join(', ')}) needs a value for \`${p.id}\``, line)
      return { p, a: { label: p.id, value: { kind: 'any', line }, line } }
    })
  }

  call(name: string, args: Arg[], vars: Map<string, Val>, line: number): Pattern | Query {
    const d = this.patterns.get(name)
    if (this.values.has(name)) throw new FdlError(`\`${name}\` is about values, and this needs a pattern that matches elements`, line)
    if (!d) throw new FdlError(this.decls.has(name) ? `\`${name}\` is ${this.decls.get(name)!.kind === 'invariant_definition' ? 'an invariant' : 'a behaviour'}, not a pattern` : `unknown pattern \`${name}\``, line)
    if (args.some((a) => a.label === 'value')) throw new FdlError(`${name}: \`value\` is the element, which only the page can give`, line)
    // `state: .init | .closed` is the pattern with each value in turn, as its alternatives: with several, every combination
    let ways = [new Map<string, Val>()]
    for (const { p, a } of this.args(name, d.binds, args, line)) {
      if (a.value.kind === 'or' && a.value.parts.some((part) => part.kind === 'any')) throw new FdlError(`\`_\` is already any value, so it can't be one of several`, a.value.line)
      const values = this.argument(a.value, p, vars, name)
      ways = ways.flatMap((inner) => values.map((v) => new Map(inner).set(p.id, v)))
    }
    const body = (inner: Scope) => this.bodyOf(d, inner, line)
    if (!this.recursive.has(name)) return this.union(ways.map(body))
    // a pattern that calls itself: each call is tagged with its arguments, so the runner expands each one once. The dry
    // run builds every comprehension's result, so there a call inside its own body is left empty, or it would never end
    if (this.dry && this.expanding.has(name)) return { pattern: [], comps: [], parts: [] }
    this.expanding.add(name)
    try {
      return this.union(ways.map((inner) => {
        const q = body(inner)
        return isQuery(q) ? { ...q, call: `${name} ${JSON.stringify([...inner])}` } : q
      }))
    } finally {
      this.expanding.delete(name)
    }
  }

  // the body of `d` with its binds' values, each within its limits
  bodyOf(d: PatternDecl, vars: Scope, line: number): Pattern | Query {
    let inner = vars
    const later: Bind[] = [] // those with a limit that's only known once an element is read
    for (const p of d.binds) {
      const { limits } = this.holds(p)
      if (!limits.length) continue
      if (!limits.every((n) => typeof inner.get(n) === 'string' || inner.get(n) instanceof StandIn)) {
        later.push(p)
        continue
      }
      const v = inner.get(p.id)!
      const whole = this.within(p, inner)
      if (limits.some((n) => inner.get(n) instanceof StandIn)) continue // (that was only to check it)
      if (isVar(v) || isAny(v)) inner = new Map(inner).set(p.id, { ...v, pattern: and(whole, v.pattern) })
      else if (!this.dry && !whole.matches(textOf(v))) return []
    }

    // the same for each part of its `where`
    const laterWhere: CondAst[] = []
    for (const c of d.where) {
      if (!bindsIn(c, d).every((n) => !isVar(inner.get(n)) && !isAny(inner.get(n)))) laterWhere.push(c)
      else if (!this.dry && !(this.condOf(c, inner) as Cond & { kind: 'known' }).ok) return []
    }
    const inWhere = new Set(laterWhere.flatMap((c) => bindsIn(c, d)))

    // what's left out, and has to have the same value somewhere else: it's read too, under a name only this pattern has
    const open = d.binds.map((p) => p.id).filter((n) => isAny(inner.get(n)) && (inWhere.has(n) || this.uses(d, n) > 1 || later.some((p) => p.id === n || this.holds(p).limits.includes(n))))
    const handed = d.binds.filter((p) => isOpen(inner.get(p.id)))
    if (!later.length && !laterWhere.length && !open.length && !handed.length) return this.found(d.body, inner)
    inner = new Map(inner)
    for (const p of d.binds.filter((p) => open.includes(p.id))) {
      const v = inner.get(p.id) as Any
      const en = this.holds(p).enum
      inner.set(p.id, { $var: `${d.id}.${p.id}`, kind: v.$any, pattern: v.pattern, open: true, ...(en && { enum: en }) })
    }
    const body = this.found(d.body, inner)
    if (isQuery(body)) {
      if (!later.length && !laterWhere.length && !open.length) return body
      throw new FdlError(`\`${d.id}\` is a comprehension, so ${listOf([...new Set([...open.filter((n) => this.uses(d, n) > 1), ...later.flatMap((p) => this.holds(p).limits), ...inWhere])])} can't be read back through it${later.length ? ' to check a limit' : laterWhere.length ? ' to check its `where`' : ''}: give a value`, line)
    }
    const own = new Set(open.map((n) => `${d.id}.${n}`))
    return body.map((node) => this.checked(node, d, inner, later, laterWhere, own, line))
  }

  // `node`, an alternative of `d`'s body, with what has to be checked once it's read. `own`: the names `d` gave to what's
  // left out. Others that are open come from a pattern further out, which finds out if they can be settled
  checked(node: PNode, d: PatternDecl, vars: Scope, later: Bind[], where: CondAst[], own: Set<string>, line: number): PNode {
    const all = varsOf(node)
    const reads = new Set(all.map((v) => v.$var))
    const value = (v: Val): string | Calc => (!isVar(v) ? textOf(v) : reads.has(v.$var) ? { var: v.$var, fits: v.pattern } : calcOf(v))
    const calcs = new Map(all.filter((v) => v.calc && varsOfCalc(v.calc).some((n) => own.has(n))).map((v) => [v.$var, v]))
    const facts: Fact[] = [...calcs.values()].map((v) => equals(v.$var, v.pattern, v.calc!))
    const mustRead = (names: string[], why: string) => {
      for (const n of names) {
        const v = vars.get(n)
        if (isVar(v) && !v.open && !reads.has(v.$var))
          throw new FdlError(`a value read from the page can't be \`${n}\` in ${d.id}(...), which needs it to check ${why} but doesn't read it itself`, line)
      }
    }
    for (const c of where) {
      mustRead(bindsIn(c, d), 'its `where`')
      facts.push(...this.factsOf(c, vars, value))
    }
    for (const p of later) {
      mustRead([p.id, ...this.holds(p).limits], 'a limit')
      facts.push({ value: value(vars.get(p.id)!), rule: this.rule(p.pattern, p.line, vars, p.id) })
    }
    // what a bind has to be still counts when it's given an open value and isn't on the element
    for (const p of d.binds) {
      const v = vars.get(p.id)
      if (isOpen(v) && !own.has(v.$var) && !reads.has(v.$var) && this.holds(p).narrow) facts.push({ value: value(v), rule: { kind: 'pattern', pattern: v.pattern } })
    }

    const inside = limitsOf(node)
    const isMine = (n: string) => own.has(n)
    const again = inside.some((l) => varsOfFacts(l.facts).some(isMine))
    const names = [...own, ...calcs.keys()]
    const repeats = all.filter((v) => own.has(v.$var)).length > [...own].filter((n) => reads.has(n)).length
    if (!facts.length && !again && !repeats) return own.size ? withAny(node, names) : node

    const known = (n: string) => reads.has(n) || !own.has(n)
    let bad = unsettled(facts, known)
    if (bad) throw this.cantSettle(bad, line)
    // one that isn't read, and that patterns inside need too: only one place can say what it is
    for (const n of own) {
      if (reads.has(n) || [...calcs.values()].some((v) => varsOfCalc(v.calc!).includes(n))) continue
      const places = inside.filter((l) => varsOfFacts(l.facts).includes(n))
      if (!places.length) continue
      if (places.length + Number(varsOfFacts(facts).includes(n)) > 1) throw new FdlError(`nothing says what \`${bindOf(n)}\` is, and several patterns need it: ${this.giveIt([n])}`, line)
      bad = unsettled(places[0].facts, (m) => m !== n && !places[0].own.includes(m))
      if (bad?.names.includes(n)) throw this.cantSettle(bad, line)
    }
    const check = { node, own: names, facts, settle: (values: Record<string, unknown>) => settle(facts, values), again }
    return { ...withAny(node, names), limits: [check] }
  }

  giveIt = (names: string[]) => `give ${names.length > 1 ? 'one' : 'it'} a value, ${nameOf(names[0]).pattern}(${bindOf(names[0])}: ...)`
  cantSettle({ names, calc, is, than }: Unsettled, line: number) {
    const from = [calc, ...(is ? [than!] : [])].map((v) => (typeof v === 'string' ? JSON.stringify(v) : writtenCalc(v, bindOf))).join(` ${is} `)
    return new FdlError(`${listOf(names.map(bindOf))} can't ${names.length === 1 ? '' : names.length === 2 ? 'both ' : 'all '}be worked out from \`${from}\`: ${this.giveIt(names)}`, line)
  }

  // what `c`, in a pattern's `where`, says about values that aren't all known. `value`: what's known of one that's just a bind
  factsOf(c: CondAst, vars: Scope, value: (v: Val) => string | Calc): Fact[] {
    const { line } = c
    const isCalculated = (e: Expr) => e.kind === 'binary' || e.kind === 'neg'
    const side = (e: Expr, v?: Val) => (isCalculated(e) ? this.calc(e, vars, true) : value(v ?? this.expr(e, vars)))
    // (a calculation that has to fit something is worked backwards, which is what `where` is for)
    const fact = (v: string | Calc, rule: Rule): Fact => (typeof v === 'string' || (typeof v === 'object' && 'var' in v) ? { value: v, rule } : { value: '', rule: { kind: 'where', value: v, rule } })
    if (c.kind === 'call') return [fact(side(valueIn(c)!), this.rule(withoutValue(c), line, vars))]
    if (c.kind !== 'compare' || c.l.kind === 'len' || c.r.kind === 'len') throw new Error("the parser keeps what's about the page out of a pattern's `where`")
    const [ls, rs] = [c.l, c.r].map((e) => (e.kind === 'tuple' ? e.items : [e as Expr]))
    const pairs = ls.map((l, i) => {
      const [lv, rv] = isCalculated(l) || isCalculated(rs[i]) ? [] : this.sides(l, rs[i], vars, line)
      return [side(l, lv), side(rs[i], rv)]
    })
    if (c.op === '!=') return [{ value: '', rule: { kind: 'or', rules: pairs.map(([l, r]) => ({ kind: 'differ', l, r })) } }]
    return pairs.map(([l, r]) => (typeof l === 'object' && 'op' in l ? fact(r, equalTo(l)) : fact(l, equalTo(r))))
  }

  // what `e`, a pattern about values, asks of a value, when its limits aren't all known
  rule(e: Expr, line: number, vars: Scope, name?: string): Rule {
    const value = (e: Expr): unknown => {
      if (e.kind === 'neg' || e.kind === 'binary') return this.calc(e, vars, true)
      const v = this.expr(e, vars)
      return isVar(v) ? calcOf(v) : this.limit(e, vars)
    }
    return this.at(line, () => ruleOf(e, this.around(value, name)))
  }

  // how many times `d`'s body uses its bind `name` at once: a `|` only has one side. In a calculation, or a limit in a call,
  // it's never just whatever is there
  used = new WeakMap<PatternDecl, Map<string, number>>()
  uses(d: PatternDecl, name: string): number {
    let found = this.used.get(d)
    if (!found) this.used.set(d, (found = new Map()))
    const count = (x: unknown): number => {
      if (Array.isArray(x)) return x.reduce((n, y) => n + count(y), 0)
      if (!isObj(x)) return 0
      if (x.kind === 'id') return Number(x.id === name)
      if (x.kind === 'or') return Math.max(...(x.parts as Expr[]).map(count))
      const n = Object.values(x).reduce<number>((n, y) => n + count(y), 0)
      return n && (x.kind === 'binary' || x.kind === 'neg' || (x.kind === 'call' && isPattern(x as Expr))) ? Infinity : n
    }
    if (!found.has(name)) found.set(name, count(d.body))
    return found.get(name)!
  }

  // p | q: a pattern's alternatives, and a query's comprehensions, together. A query that's narrowed, or a call to a
  // pattern that calls itself, stays whole
  union(parts: (Pattern | Query)[]): Pattern | Query {
    if (!parts.some(isQuery)) return (parts as Pattern[]).flat()
    const queries = parts.filter(isQuery)
    const plain = queries.filter((q) => !q.only && !q.call)
    return {
      pattern: [...parts.filter((p): p is Pattern => !isQuery(p)).flat(), ...plain.flatMap((q) => q.pattern)],
      comps: plain.flatMap((q) => q.comps),
      parts: [...plain.flatMap((q) => q.parts), ...queries.filter((q) => q.only || q.call)],
    }
  }

  // q & p: the elements of `q` that also match `p`. A pattern gets the constraints of both, and a combination with two
  // tags is left out; a query's elements are found first, then the ones that don't match `p` are left out
  narrow(q: Pattern | Query, p: Pattern): Pattern | Query {
    if (!isQuery(q)) return product(NOTHING, [q, p], merge).filter((n) => n.tags.length <= 1)
    return { pattern: [], comps: [], parts: [q], only: p }
  }

  // `result for d in all(list) where cond`, built for each element's values when it's asked
  comprehension(e: Expr & { kind: 'comp' }, vars: Scope): Query {
    const list = this.source(e.in, vars)
    const { read, node, binders, bind } = this.reading(e.read, list, vars)
    const where = (b: Record<string, unknown>) => e.where.map((c) => this.cond(c, bind(b)))
    const result = (b: Record<string, unknown>) => this.found(e.result, bind(b))
    if (this.dry) {
      where(this.standIns(binders))
      result(this.standIns(binders))
    }
    return { pattern: [], comps: [{ list, read, node, where, result, at: this.where(e.line) }], parts: [] }
  }

  // one element that matches every part: all their constraints are kept. With alternatives, (p | q) & r is p & r | q & r,
  // and a combination with two tags is left out: it's an error only if that leaves nothing
  // A comprehension can be one of the parts: the rest narrow what it gives
  and(parts: Expr[], vars: Map<string, Val>, line: number): Pattern | Query {
    const found = parts.map((p) => this.found(p, vars))
    const queries = found.filter(isQuery)
    if (queries.length > 1) throw new FdlError(`& can only join a comprehension with patterns, not with another comprehension`, line)
    const ways = product(NOTHING, found.filter((p): p is Pattern => !isQuery(p)), merge)
    if (!ways.length) return [] // one of them was given a value that doesn't fit
    const possible = ways.filter((n) => n.tags.length <= 1)
    const { tags } = ways[0]
    if (!possible.length) throw new FdlError(`this can never match: one element can't be both ${tags.map((t) => `<${t}>`).join(' and ')}`, line)
    // (during a run, values that differ just don't match)
    const clashes = this.dry ? possible.map(clashIn) : []
    if (clashes.length && clashes.every(Boolean)) {
      const { name, a, b } = clashes[0]!
      throw new FdlError(`this can never match: \`${name}\` can't be both ${a.src} and ${b.src}`, line)
    }
    return queries.length ? this.narrow(queries[0], possible) : possible
  }

  // a child with alternatives makes an alternative of the whole literal for each
  html(el: HtmlPattern, vars: Map<string, Val>): Pattern {
    const attrs = new Map<string, { v: Value; rules: Rule[] }[]>()
    for (const a of el.attrs) {
      if (attrs.has(a.name)) throw new FdlError(`attribute \`${a.name}\` is written twice`, a.line)
      attrs.set(a.name, a.value ? this.attrOptions(a.value, a.name, vars).map(({ v, rules }) => ({ v: this.attr(v, a.value!.line), rules })) : [{ v: { $present: true }, rules: [] }])
    }
    const texts: PNode['texts'] = []
    const children: Pattern[] = []
    for (const c of el.children)
      if (c.kind === 'text_node') texts.push(c.text)
      else if (c.kind === 'str') {
        if (!c.v) throw new FdlError(`text in a literal can't be empty`, c.line)
        texts.push({ $exact: c.v })
      } else if (c.kind === 'id' && vars.has(c.id)) texts.push({ $text: this.attr(vars.get(c.id)!, c.line) as Text['$text'] })
      else children.push(this.pattern(c, vars))
    if (texts.length > 1 && texts.some(isWhole))
      throw new FdlError(`a variable is the whole text of <${el.tag ?? 'any'}>, so it can't be mixed with other text`, el.line)
    // several values for an attribute make an alternative of the whole literal for each, too
    const ways = [...attrs].reduce<[string, { v: Value; rules: Rule[] }][][]>((ways, [name, options]) => ways.flatMap((way) => options.map((o): typeof way => [...way, [name, o]])), [[]])
    return ways.flatMap((way) => product(this.ruled({ tags: el.tag === null ? [] : [el.tag], attrs: way.map(([name, { v }]) => [name, v]), texts, children: [] }, way.map(([, o]) => o.rules)), children, (n, child) => ({ ...n, children: [...n.children, child] })))
  }

  // `node`, with the rules that the value of each of its attributes has to follow, checked once it's read
  ruled(node: PNode, rules: Rule[][]): PNode {
    if (!rules.some((of) => of.length)) return node
    const own: string[] = []
    const facts: Fact[] = []
    const attrs = node.attrs.map(([name, v], i): [string, Value] => {
      if (!rules[i].length) return [name, v]
      let read = v
      if (isAny(v)) {
        read = { $var: `attribute ${++this.reads}.${name}`, kind: v.$any, pattern: v.pattern }
        own.push(read.$var)
      }
      facts.push(...rules[i].map((rule) => ({ value: isVar(read) ? calcOf(read) : (read as string), rule })))
      return [name, read]
    })
    const whole = { ...node, attrs }
    return { ...withAny(whole, own), limits: [{ node: whole, own, facts, settle: (values) => settle(facts, values), again: false }] }
  }
  reads = 0

  // what an attribute can be: a value, or several of them, and any value of a pattern. `rules`: what else is asked of it, when that
  // depends on something that isn't known yet
  attrOptions(e: Expr, name: string, vars: Scope): { v: Val; rules: Rule[] }[] {
    const line = e.line
    const all = (pattern: ValuePattern, rules: Rule[] = []) => [{ v: { $any: 'text' as const, pattern }, rules }]
    const elements = (e.kind === 'id' || e.kind === 'call') && this.patterns.has(e.kind === 'id' ? e.id : e.name)
    if (elements) throw new FdlError(`\`${e.kind === 'id' ? e.id : e.name}\` matches elements, and \`${name}\` is a value`, line)
    if (isMany(e) && !usesNames(e)) {
      const pattern = this.whole(e, line, name)
      if (pattern) return all(pattern)
    }
    if (e.kind === 'or') return e.parts.flatMap((part) => this.attrOptions(part, name, vars))
    if (e.kind === 'and') {
      const found = e.parts.map((part) => this.attrOptions(part, name, vars)).reduce((as, bs) => as.flatMap((a) => bs.flatMap((b) => this.meet(a.v, b.v, line).map((v) => ({ v, rules: [...a.rules, ...b.rules] })))))
      return !found.length && this.dry ? all(TEXT) : found
    }
    if (!isPattern(e)) return [{ v: this.possible(this.expr(e, vars)), rules: [] }]
    const isOpenIn = namesUsed(e).some((n) => isOpen(vars.get(n)))
    const pattern = isOpenIn ? undefined : this.whole(e, line, name, vars)
    if (!pattern) return all(TEXT, [this.rule(e, line, vars, name)])
    // (limits that aren't known yet could be anything)
    return all(this.dry && usesNames(e) ? (this.whole(withoutLimits(e), line, name) ?? TEXT) : pattern)
  }

  // in the dry run, a value that isn't known yet is any of those it could be
  possible(v: Val): Val {
    if (v instanceof StandIn) return { $any: 'text', pattern: v.pattern }
    return v instanceof EnumVal && v.unknown ? { $any: 'enum', pattern: or(this.enums.get(v.type)!.cases.map((c) => only(c, c))) } : v
  }

  attr(v: Val, line: number): Value {
    if (typeof v === 'string' || v instanceof EnumVal || v instanceof StandIn) return textOf(v)
    if (isVar(v) || isAny(v) || isRange(v)) return v
    throw new FdlError(`an attribute value can't be ${this.describe(v)}`, line)
  }

  // ---- patterns, for the debugger -------------------------------------------

  // `d` as the debugger's patterns tab lists it: which parameters are read off the page, and which are inputs
  declaredPattern(d: PatternDecl): DeclaredPattern {
    // `d` called with each parameter by its own name: what it is depends only on their values
    const call: Expr = { kind: 'call', name: d.id, args: d.binds.map((p) => ({ label: p.id, value: { kind: 'id', id: p.id, line: d.line }, line: d.line })), line: d.line }
    // those in `read` with no value in `values` as variables, the others with their `values`
    const scope = (read: Bind[], values: Record<string, unknown>): Scope =>
      new Map(d.binds.map((p) => [p.id, read.includes(p) && !(p.id in values) ? this.toRead(p) : this.fromPage(p, values[p.id])]))
    // `p` is read off the page if, with only `p` left to read, `d` is a pattern (not a query) that reads it in every
    // alternative. The others' stand-ins don't change that: arithmetic on them gives a number, whatever it is
    const standIns = this.standIns(d.binds)
    const readable = (p: Bind) => {
      try {
        const { [p.id]: _, ...others } = standIns
        const n = this.found(call, scope([p], others))
        return !isQuery(n) && readsOf(n).includes(p.id)
      } catch (e) {
        if (e instanceof FdlError) return false // e.g. a value read from the page can't go through arithmetic
        throw e
      }
    }
    this.dry = true // a stand-in may not fit its pattern
    const read = d.binds.filter(readable)
    this.dry = false
    return {
      kind: 'pattern',
      name: d.id,
      params: d.binds.map((p) => {
        const { kind, cases } = this.holds(p)
        return { name: p.id, kind: read.includes(p) ? 'page' : kind, ...(cases && { cases }) }
      }),
      describe: (name, v) => this.shown(d.binds.find((p) => p.id === name)!, v),
      apply: (values: Values) => this.found(call, scope(read, values)),
    }
  }

  // ---- behaviours -----------------------------------------------------------

  // where a declaration's parameters come from, and its scope once they have values
  candidates(d: BehaviourDecl) {
    // each `some(...)` in `where`, and the parameters its pattern reads
    const asVars = new Map<string, Val>(d.binds.map((p) => [p.id, this.toRead(p)]))
    // (not a `some(for ...)`: its names are its own)
    const somes: { cond: CondAst; pattern: Expr; node: Pattern; read: Set<string> }[] = []
    for (const c of d.where) {
      if (c.kind !== 'some' || c.pattern.kind === 'for' || c.pattern.kind === 'forRange') continue
      let n: Pattern | Query
      try {
        n = this.found(c.pattern, asVars)
      } catch (e) {
        if (e instanceof FdlError && e.message.startsWith('a value read from the page')) continue
        throw e
      }
      if (isQuery(n)) continue // it asks the page for its elements, so values aren't read back through it
      // (with alternatives, only what every one of them reads)
      somes.push({ cond: c, pattern: c.pattern, node: n, read: new Set(readsOf(n)) })
    }
    // one that none of them reads is an input: the runner tries each case of an enum, and
    // generates a value of any other type. (an invariant is about the page, so it has no inputs)
    const inputs = d.kind === 'invariant_definition' ? [] : d.binds.filter((p) => !somes.some((s) => s.read.has(p.id)))
    const fromPage = d.binds.filter((p) => !inputs.includes(p))
    // the first one that reads every other parameter lists the candidates
    const found = somes.find((s) => fromPage.every((p) => s.read.has(p.id)))
    if (fromPage.length && !found)
      throw new FdlError(
        `${d.kind === 'behaviour_definition' ? 'behaviour' : 'invariant'} \`${d.id}\` needs a \`where some(...)\` whose pattern takes every parameter (${fromPage.map((p) => p.id).join(', ')}) straight into an attribute or text, so the runner can find values on the page`,
        d.line,
      )

    const scope = (c: Record<string, unknown>): Scope => new Map(d.binds.map((p) => [p.id, this.fromPage(p, c[p.id])]))
    const cases = inputs.filter((p) => this.enumOf(p)).reduce<Record<string, string>[]>(
      (all, p) => all.flatMap((c) => this.holds(p).cases!.map((name) => ({ ...c, [p.id]: name }))),
      [{}],
    )
    const others = inputs.filter((p) => !this.enumOf(p))
    // few enough values for all of them to be candidates: `1 | 2`, `nat(max: 9)`
    const listed = (p: Bind) => p.range || (this.holds(p).narrow && !this.holds(p).limits.length && this.holds(p).pattern.size <= FEW)
    const enumerated = others.filter(listed).map((p) => ({ name: p.id, values: this.holds(p).pattern.all() }))
    const generated = this.inOrder(others.filter((p) => !listed(p))).map((p): Generated => {
      const { kind, pattern, limits } = this.holds(p)
      return { name: p.id, kind, pattern, ...(limits.length && { within: (known: Values) => this.within(p, new Map(limits.map((n) => [n, known[n] as Val]))) }) }
    })
    const node: Pattern = found?.node ?? [NOTHING]
    return { source: found?.cond, read: found?.pattern, node, scope, cases, generated, enumerated }
  }

  // `inputs`, each after those that are its limits: they're made up first
  inOrder(inputs: Bind[]): Bind[] {
    const out: Bind[] = []
    const visit = (p: Bind, path: Bind[]) => {
      if (out.includes(p)) return
      if (path.includes(p)) {
        const loop = path.slice(path.indexOf(p))
        throw new FdlError(`${listOf(loop.map((q) => q.id))} are each other's limits, so ${loop.length === 2 ? 'neither' : 'none of them'} can be made up first`, loop[0].line)
      }
      for (const q of inputs) if (this.holds(p).limits.includes(q.id)) visit(q, [...path, p])
      out.push(p)
    }
    for (const p of inputs) visit(p, [])
    return out
  }

  // fails for a value that doesn't fit its bind: a caller's can be any text, and limits depend on the other values
  *fitting(binds: Bind[], s: Scope, unknown?: ReadonlySet<string>): Generator<Cond> {
    const known = binds.filter((p) => !unknown?.has(p.id))
    const misfit = (pattern: ValuePattern, p: Bind) => !pattern.matches(textOf(s.get(p.id)!))
    if (known.some((p) => misfit(this.holds(p).pattern, p))) yield { kind: 'known', ok: false }
    for (const p of known) {
      const { limits } = this.holds(p)
      if (limits.length && !limits.some((n) => unknown?.has(n)) && misfit(this.within(p, s), p)) yield { kind: 'known', ok: false }
    }
  }

  behaviour(d: BehaviourDecl): Behaviour {
    const { source, read, node, scope, cases, generated, enumerated } = this.candidates(d)
    return {
      kind: 'behaviour',
      name: d.id,
      params: d.binds.map((p) => p.id),
      show: (c) => this.written(d.id, d.binds, c),
      describe: (name, v) => this.shown(d.binds.find((p) => p.id === name)!, v),
      node,
      cases,
      generated,
      enumerated,
      apply: (c) => (read ? this.pattern(read, scope(c)) : node),
      guard: (c, unknown) => this.guard(d, source, scope(c), unknown),
      build: (c) => this.block(d.body, scope(c)),
    }
  }

  // built as it's checked: most candidates fail an early condition, and building one is most of the cost of checking it
  // `unknown`: parameters with no value yet. A part of `where` that reads one is left out
  *guard(d: BehaviourDecl, source: CondAst | undefined, s: Scope, unknown?: ReadonlySet<string>): Generator<Cond> {
    yield* this.fitting(d.binds, s, unknown)
    for (const w of d.where) if (w !== source && !namesOf(w).some((name) => unknown?.has(name))) yield this.cond(w, s)
  }

  invariant(d: BehaviourDecl): Invariant {
    this.onlyChecks(d.body)
    const { source, node, scope } = this.candidates(d)
    return {
      kind: 'invariant',
      name: d.id,
      node,
      show: (c) => this.written(d.id, d.binds, c),
      build: (c) => {
        const s = scope(c)
        return { guard: [...this.fitting(d.binds, s), ...d.where.filter((w) => w !== source).map((w) => this.cond(w, s))], body: this.block(d.body, s) }
      },
    }
  }

  // an invariant only looks at the page
  onlyChecks(stmts: Stmt[]) {
    for (const st of stmts)
      if (st.kind === 'for' || st.kind === 'within') this.onlyChecks(st.body)
      else if (st.kind === 'match') for (const body of [...st.arms.map((arm) => arm.body), st.else ?? []]) this.onlyChecks(body)
      else if (st.kind !== 'assert') throw new FdlError(`an invariant can only contain \`assert\`, \`for\`, \`match\` and \`within\``, st.line)
  }

  // a number that isn't a `nat` fails the run, but only if what it's used in is reached
  invalid(e: unknown): Cond {
    if (!(e instanceof Invalid)) throw e
    return { kind: 'invalid', message: e.message, where: this.where(e.line) }
  }

  cond(c: CondAst, vars: Scope): Cond {
    return this.cached(this.compiledConds, c, vars, () => {
      try {
        return this.condOf(c, vars)
      } catch (e) {
        return this.invalid(e)
      }
    })
  }

  // the commands `f` builds
  commands(where: Where, f: () => Command[]): Command[] {
    try {
      return f()
    } catch (e) {
      return [{ kind: 'assert', cond: this.invalid(e), message: 'assert failed', where }]
    }
  }

  condOf(c: CondAst, vars: Scope): Cond {
    if (c.kind === 'call') return { kind: 'known', ok: this.fits(c, vars) }
    if (c.kind !== 'compare') return { kind: c.kind, node: this.matches(c.pattern, vars) }
    if (c.l.kind !== 'len') {
      if (c.r.kind === 'len') throw new Error('the parser only has a `len` on the right when there is one on the left')
      return { kind: 'known', ok: this.equal(c.l, c.r, vars, c.line, c.op) === (c.op === '==') }
    }
    const l = this.matches(c.l.pattern, vars)
    if (c.r.kind === 'len') return { kind: 'count', l, r: this.matches(c.r.pattern, vars) }
    const r = this.expr(c.r, vars)
    if (r instanceof StandIn ? !overlap(r.pattern, NUMBER) : isWritten(c.r) && (c.r.kind === 'bool' || numberIn(textOf(r)) === undefined) || typeof r !== 'string')
      throw new FdlError(`len(...) can only be compared to a number or another len(...), got ${this.said(c.r, r)}`, c.line)
    return { kind: 'count', l, r: this.number(r, c.r, 'len(...)') }
  }

  // everything that fits `e`, or undefined when that has no end of gaps. `name`: what it's for
  whole(e: Expr, line: number, name?: string, vars: Scope = new Map()): ValuePattern | undefined {
    return this.at(line, () => {
      try {
        return build(e, this.around((e) => this.limit(e, vars), name))
      } catch (e) {
        if (e instanceof Endless) return undefined
        throw e
      }
    })
  }

  // `nat(max: 3, value: x)`: whether the value fits. What's left out has some value, and with one to check, any can be worked out
  fits(c: CondAst & { kind: 'call' }, vars: Scope): boolean {
    const { name, line } = c
    if (this.patterns.has(name)) throw new FdlError(`\`${name}\` matches elements. To ask if there is one on the page, use \`some(${name}(...))\``, line)
    if (!isPattern(c)) return !this.call(name, c.args, vars, line) // (it isn't a pattern at all, and that says so)
    const e = this.at(line, () => valueAsked(c))
    const v = this.expr(e, vars)
    if (typeof v === 'object' && !(v instanceof EnumVal || v instanceof StandIn)) throw new FdlError(`${name}: \`value\` is one value here, not ${this.describe(v)}`, line)
    const rest = withoutValue(c)
    const rule = this.at(line, () => ruleOf(rest, this.around((e) => this.limit(e, vars))))
    const facts: Fact[] = [{ value: textOf(v), rule }]
    const bad = unsettled(facts, () => false)
    if (bad) throw this.cantSettle(bad, line)
    const ok = settle(facts, {}) !== undefined
    // when it's clear from what's written that it never could
    if (usesNames(rest) || !(v instanceof StandIn || isWritten(e))) return ok
    const pattern = this.whole(rest, line)
    if (!pattern || (v instanceof StandIn ? overlap(v.pattern, pattern) : ok)) return ok
    throw new FdlError(`this can never be true: ${this.said(e, v)}${v instanceof StandIn && v.name !== null ? ',' : ''} never fits ${pattern.src}`, line)
  }

  // a pattern, or `for d in all(p) where cond`: the elements of `p` whose values, read through `d`, pass
  matches(m: MatchesAst, vars: Scope): Matches {
    if (m.kind === 'forRange') return this.numbers(m, vars)
    if (m.kind !== 'for') return this.found(m, vars)
    const list = this.source(m.in, vars)
    const { read, node, binders, bind } = this.reading(m.read, list, vars)
    const where = (b: Record<string, unknown>) => m.where.map((c) => this.cond(c, bind(b)))
    if (this.dry) where(this.standIns(binders))
    return { list, read, node, where, at: this.where(m.line) }
  }

  // `for n in lo..=hi where cond`: the bounds are known by the time a condition is built, so it's one list of
  // conditions for each number
  numbers(m: MatchesAst & { kind: 'forRange' }, vars: Scope): Matches {
    this.notTaken(m.name, m.line)
    if (vars.has(m.name)) throw new FdlError(`\`${m.name}\` is already defined: reusing a name isn't allowed, choose a new one`, m.line)
    const r = this.expr(m.range, vars) as Range
    const lo = r.$range.lo
    const hi = r.$range.inclusive ? r.$range.hi : r.$range.hi - 1
    if (!Number.isInteger(lo) || !Number.isInteger(r.$range.hi)) throw new FdlError(`a range to loop over has whole numbers at its ends`, m.line)
    if (lo < 0 && !this.dry) throw new Invalid(`\`${m.name}\` is a nat, got ${lo}`, m.line)
    const each: Cond[][] = []
    for (let n = Math.max(lo, 0); n <= hi; n++) each.push(m.where.map((c) => this.cond(c, new Map(vars).set(m.name, this.dry ? new StandIn(m.name, builtins.get('nat')!, builtins.get('nat')!) : String(n)))))
    return { each }
  }

  // the two sides of a comparison. `.open` gets its enum from the other one
  sides(le: Expr, re: Expr, vars: Scope, line: number): [Val, Val] {
    const shorthand = (e: Expr) => e.kind === 'case' && !e.type
    const side = (e: Expr, other?: Val) => {
      const type = other instanceof EnumVal ? other.type : isVar(other) ? other.enum : undefined
      return this.expr(e, vars, type ? { id: '', pattern: { kind: 'id', id: type, line }, line } : undefined)
    }
    if (shorthand(le) && !shorthand(re)) {
      const r = side(re)
      return [side(le, r), r]
    }
    const l = side(le)
    return [l, side(re, l)]
  }

  // values are known by the time a condition is built, so comparing them doesn't need the page
  equal(le: Expr, re: Expr, vars: Scope, line: number, op: '==' | '!='): boolean {
    // (a, b) == (c, d): every position is equal. Each one is compared, so its types are checked
    if (le.kind === 'tuple' || re.kind === 'tuple') {
      if (le.kind !== 'tuple' || re.kind !== 'tuple') throw new FdlError(`can't compare a tuple with a single value`, line)
      if (le.items.length !== re.items.length) throw new FdlError(`can't compare tuples of different lengths: ${le.items.length} and ${re.items.length}`, line)
      return le.items.map((l, i) => this.equal(l, re.items[i], vars, line, op)).every(Boolean)
    }
    const [l, r] = this.sides(le, re, vars, line)
    for (const v of [l, r])
      if (typeof v === 'object' && !(v instanceof EnumVal || v instanceof StandIn)) throw new FdlError(`only values can be compared, got ${this.describe(v)}`, line)
    if (l instanceof EnumVal || r instanceof EnumVal) {
      const type = (v: Val) => (v instanceof EnumVal ? v.type : 'text')
      if (type(l) !== type(r)) throw new FdlError(`can't compare different types: ${type(l)} and ${type(r)}`, line)
    }
    // a value that isn't known yet, and another that it can't be. `n == 3` is always false if n is 1 | 2, which can't be
    // what was meant. `n != 3` is always true then, and may well be: that's only a mistake for another kind of value
    const of = (v: StandIn) => (op === '==' ? v.pattern : v.sort)
    const never = l instanceof StandIn ? (r instanceof StandIn ? !overlap(of(l), of(r)) : isWritten(re) && !of(l).matches(textOf(r)))
      : r instanceof StandIn && isWritten(le) && !of(r).matches(textOf(l))
    if (never) throw new FdlError(`these are never the same: ${this.said(le, l)}${l instanceof StandIn && l.name !== null ? ',' : ''} and ${this.said(re, r)}`, line)
    return textOf(l) === textOf(r)
  }

  // `when`s nested inside each other, one per condition
  guarded(conds: CondAst[], vars: Map<string, Val>, body: Command[]): Command[] {
    return conds.reduceRight<Command[]>((inner, c) => [{ kind: 'when', cond: this.cond(c, vars), body: inner, where: this.where(c.line) }], body)
  }

  // `name := all(p)` makes a name for the rest of the block
  block(stmts: Stmt[], s: Scope): Command[] {
    const out: Command[] = []
    let scope = s
    for (const st of stmts) {
      const where = this.where(st.line)
      if (st.kind !== 'snapshot') {
        out.push(...this.commands(where, () => this.stmt(st, scope)))
        continue
      }
      this.notTaken(st.id, st.line)
      if (scope.has(st.id)) throw new FdlError(`\`${st.id}\` is already defined: reusing a name isn't allowed, choose a new one`, st.line)
      const into = new Snapshot(st.id)
      out.push(...this.commands(where, () => [{ kind: 'remember', node: this.found(st.value.pattern, scope), into, where }]))
      scope = new Map(scope).set(st.id, into)
    }
    return out
  }

  // what a `for` goes through: the elements of all(p) on the page, or a snapshot's
  source(src: Source, s: Scope): Pattern | Query | Snapshot {
    if (src.kind === 'all') return this.found(src.pattern, s)
    const v = s.get(src.id)
    if (v instanceof Snapshot) return v
    throw new FdlError(v === undefined && !this.patterns.has(src.id)
      ? `unknown name \`${src.id}\``
      : `\`${src.id}\` isn't a snapshot: write all(${src.id}) to go through what matches it now, or make one first with name := all(...)`, src.line)
  }

  stmt(st: Stmt, s: Scope): Command[] {
    const where = this.where(st.line)
    switch (st.kind) {
      case 'click':
      case 'right_click':
      case 'hover':
        return [{ kind: 'press', name: st.kind === 'right_click' ? 'right click' : st.kind, node: this.pattern(st.pattern, s), where }]
      case 'drag':
        return [{ kind: 'drag', node: this.pattern(st.from, s), to: this.pattern(st.to, s), where }]
      case 'type': {
        const text = this.expr(st.text, s)
        if (typeof text === 'object' && !(text instanceof EnumVal || text instanceof StandIn)) throw new FdlError(`type needs a value, got ${this.describe(text)}`, st.line)
        return [{ kind: 'type', text: textOf(text), node: this.pattern(st.pattern, s), where }]
      }
      case 'keypress':
        if (!isKey(st.key)) throw new FdlError(`unknown key \`.${st.key}\`: the keys are ${Object.keys(KEYS).map((k) => `.${k}`).join(', ')}`, st.line)
        return [{ kind: 'keypress', key: st.key, where }]
      case 'assert':
        return st.conditions.map((c) => ({ kind: 'assert', cond: this.cond(c, s), message: 'assert failed', where }))
      case 'call': {
        const d = this.decls.get(st.name)
        if (d?.kind === 'invariant_definition') throw new FdlError(`\`${st.name}\` is an invariant: it's checked after every action, not called`, st.line)
        const b = this.behaviours.get(st.name)
        if (!d || !b) throw new FdlError(this.patterns.has(st.name) ? `\`${st.name}\` is a pattern: use it in click, some(...) or none(...)` : `unknown behaviour \`${st.name}\``, st.line)
        const c: Record<string, unknown> = {}
        for (const { p, a } of this.args(st.name, d.binds, st.args, st.line, true)) {
          if (a.value.kind === 'any') throw new FdlError(`a behaviour argument can't be _: pass a value`, a.line)
          if (isPattern(a.value) || a.value.kind === 'and') throw new FdlError(`a behaviour argument is one value, not a pattern`, a.line)
          if (a.value.kind === 'or') throw new FdlError(`a behaviour argument is one value, not several (a | b)`, a.line)
          const { v, fits } = this.give(this.expr(a.value, s, p), p, a.value, st.name)
          if (!fits && !usesNames(a.value)) throw this.wrong(p, st.name, this.srcOf(a.value, s, p), a.line)
          c[p.id] = v instanceof EnumVal ? v.name : v
        }
        return [{ kind: 'call', behaviour: b, c, where }]
      }
      case 'match':
        return this.match(st, s)
      case 'within':
        return [{ kind: 'within', node: this.pattern(st.pattern, s), body: this.block(st.body, s), where, label: this.label(where) }]
      case 'for':
        return this.forIn(st, s, where)
      case 'snapshot':
        throw new Error('`block` makes snapshots')
    }
  }

  // The value is known by the time a body is built, so only the block of the first arm that matches becomes commands.
  // The dry run builds all of them, to check them.
  match(st: Stmt & { kind: 'match' }, s: Scope): Command[] {
    const v = this.expr(st.value, s)
    if (typeof v === 'object' && !(v instanceof EnumVal || v instanceof StandIn)) throw new FdlError(`match needs a value, \`${st.value.id}\` is ${this.describe(v)}`, st.line)
    const type = v instanceof EnumVal ? v.type : undefined
    const options = (arm: { pattern: Expr }) => this.attrOptions(this.ofType(arm.pattern, type), st.value.id, s)
    if (this.dry) {
      this.checkArms(st, v, options)
      return [...st.arms.map((arm) => arm.body), st.else ?? []].map((body) => this.block(body, s))[0]
    }
    const text = textOf(v)
    const fits = ({ v, rules }: { v: Val; rules: Rule[] }) => (isAny(v) ? v.pattern.matches(text) : textOf(v as string) === text) && rules.every((rule) => settle([{ value: text, rule }], {}))
    const body = st.arms.find((arm) => options(arm).some(fits))?.body ?? st.else
    if (body) return this.block(body, s)
    return [{ kind: 'assert', cond: { kind: 'known', ok: false }, message: `no arm matches \`${st.value.id}\`, which is ${v instanceof EnumVal ? `.${v.name}` : onlyText(text).src}`, where: this.where(st.line) }]
  }

  // an arm's pattern, where `.open` is a case of `type`
  ofType(e: Expr, type: string | undefined): Expr {
    if (type === undefined) return e
    if (e.kind === 'or' || e.kind === 'and') return { ...e, parts: e.parts.map((part) => this.ofType(part, type)) }
    return e.kind === 'case' && !e.type ? { ...e, type } : e
  }

  // arms that can never run, and values that have none. Only what's sure: a pattern with names in it could match anything it says
  checkArms(st: Stmt & { kind: 'match' }, v: Val, options: (arm: { pattern: Expr }) => { v: Val; rules: Rule[] }[]) {
    const name = `\`${st.value.id}\``
    const can = (v: Val) => (isAny(v) ? v.pattern : onlyText(textOf(v as string)))
    const of = v instanceof EnumVal ? { pattern: or(this.enums.get(v.type)!.cases.map((c) => only(c, `.${c}`))) } : { pattern: can(this.possible(v)) }
    // the arms so far that surely match all they say, and what of `p` they leave
    const before: ValuePattern[] = []
    const left = (p: ValuePattern) => before.reduce((left, b) => (left.size <= FEW ? or(left.all().filter((text) => !b.matches(text)).map(onlyText)) : without(left, b)), p)
    const all: ValuePattern[] = []
    for (const arm of st.arms) {
      const found = options(arm)
      const pattern = or(found.map((o) => can(o.v)))
      if (!overlap(of.pattern, pattern)) throw new FdlError(`this arm never runs: ${name}, which is ${v instanceof EnumVal ? v.type : of.pattern.src}, never fits ${pattern.src}`, arm.line)
      if (!left(and(of.pattern, pattern)).parts.length) throw new FdlError('this arm never runs: the ones before it match everything it does', arm.line)
      if (!usesNames(arm.pattern) && !found.some((o) => o.rules.length)) before.push(pattern)
      all.push(pattern)
    }
    if (st.else) {
      if (!left(of.pattern).parts.length) throw new FdlError(`this \`else\` never runs: the arms before it match everything ${name} can be`, st.else[0]?.line ?? st.line)
      return
    }
    const missing = of.pattern.parts.every((part) => part.kind === 'one') ? of.pattern.all().filter((text) => !all.some((p) => p.matches(text))) : []
    const said = missing.map((text) => (v instanceof EnumVal ? `.${text}` : onlyText(text).src))
    if (said.length) throw new FdlError(`no arm matches ${name} when it's ${said.join(', ').replace(/, ([^,]*)$/, ' or $1')}: add one, or an \`else\``, st.line)
    if (!st.arms.length) throw new FdlError('a match needs at least one arm', st.line)
  }

  // `for d in all(p) where cond { ... }`: the body runs for each element, with the values read through `d`
  forIn(st: Stmt & { kind: 'for' }, s: Scope, where: Where): Command[] {
    const list = this.source(st.in, s)
    const { read, node, binders, labels, bind } = this.reading(st.read, list, s)
    const fits: Command = { kind: 'assert', cond: { kind: 'fits', node: list, read }, message: `an element in ${list instanceof Snapshot ? list.name : 'all(...)'} doesn't fit ${display(read)}`, where }
    const body = (b: Record<string, unknown>): Command[] => {
      const inner = bind(b)
      return this.guarded(st.where, inner, this.block(st.body, inner))
    }
    if (this.dry) body(this.standIns(binders))
    // its line, with the values in place of the new names: `for item(checked: true, hidden: false) in all(item())`
    const name = st.read.kind === 'call' ? st.read.name : ''
    const show = (b: Record<string, unknown>) => this.label(where).replace(/^for\s+[^)]*\)/, `for ${this.written(name, binders, b, labels)}`)
    return [fits, { kind: 'forAll', node, from: Array.isArray(list) ? undefined : list, body, where, show }]
  }

  // `d` in `for d in all(p)`, a pattern call with only new names and _: what it reads, `p` and `d` together as one
  // element, the new names, and a copy of the scope with them filled in
  reading(r: Expr, list: Pattern | Snapshot | Query, s: Scope) {
    if (r.kind !== 'call') throw new FdlError(`expected a pattern call after \`for\`, e.g. for cell(x: x1, y: y1, _, _) in ...`, r.line)
    const d = this.patterns.get(r.name)
    if (!d) throw new FdlError(`unknown pattern \`${r.name}\``, r.line)
    const binders: Bind[] = []
    const labels: string[] = [] // the parameter each one reads
    const args = this.args(r.name, d.binds, r.args, r.line).map(({ p, a }) => {
      if (a.value.kind === 'any') return a
      if (a.value.kind === 'id') this.notTaken(a.value.id, a.line)
      if (a.value.kind !== 'id' || isPattern(a.value))
        throw new FdlError(`after \`for\`, each argument is a new name or _ (filter in all(...) instead)`, a.line)
      const name = a.value.id
      if (s.has(name) || binders.some((b) => b.id === name))
        throw new FdlError(`\`${name}\` is already defined: reusing a name isn't allowed, choose a new one`, a.line)
      binders.push({ ...p, id: name })
      labels.push(p.id)
      return a
    })
    const asVars = new Map<string, Val>(binders.map((b) => [b.id, this.toRead(b)]))
    let read: Pattern
    try {
      const found = this.call(r.name, args, asVars, r.line)
      if (isQuery(found)) throw new FdlError(`\`${r.name}\` is a comprehension: read through a pattern that puts each parameter straight into an attribute or text`, r.line)
      read = found
    } catch (e) {
      if (e instanceof FdlError && e.message.startsWith('a value read from the page'))
        throw new FdlError(`\`${r.name}\` computes with its parameters, so it can't read values back: read through a pattern that puts each parameter straight into an attribute or text`, r.line)
      throw e
    }
    const unread = binders.find((b) => !readsOf(read).includes(b.id))
    if (unread) throw new FdlError(`\`${r.name}\` doesn't read \`${unread.id}\` in every alternative, so it can't be read back through it`, r.line)
    // from a snapshot or a query, each element is read as it is: it's one of the elements, so only `read` is left to match
    const node = Array.isArray(list) ? product(NOTHING, [list, read], merge) : read
    const bind = (b: Record<string, unknown>): Scope => {
      const vars = new Map(s)
      for (const p of binders) vars.set(p.id, this.fromPage(p, b[p.id]))
      return vars
    }
    return { read, node, binders, labels, bind }
  }
}
