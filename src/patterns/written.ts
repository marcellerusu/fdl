import type { Expr } from '../lang/parser.ts'

/** A pattern about values, or a value, as the spec writes it. */
export function written(e: Expr): string {
  const inside = (part: Expr, brackets: Expr['kind'][]) => (brackets.includes(part.kind) ? `(${written(part)})` : written(part))
  switch (e.kind) {
    case 'id':
      return e.id
    case 'num':
    case 'bool':
      return String(e.v)
    case 'str':
      return JSON.stringify(e.v)
    case 'neg':
      return `-${inside(e.e, ['binary', 'neg'])}`
    case 'binary':
      return `${inside(e.l, e.op === '*' ? ['binary'] : [])} ${e.op} ${inside(e.r, ['binary'])}`
    case 'or':
      return e.parts.map(written).join(' | ')
    case 'and':
      return e.parts.map((part) => inside(part, ['or'])).join(' & ')
    case 'call':
      return `${e.name}(${e.args.map((a) => (a.label === null ? '' : `${a.label}: `) + written(a.value)).join(', ')})`
    default:
      throw new Error(`${e.kind} isn't about values`)
  }
}
