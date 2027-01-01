import fc from 'fast-check'
import { fine, mistake } from './mistake.ts'

const ITEM = 'pattern item(x: nat) is <i data-x={x} />'

// ---- one element: found when something uses the pattern ----------------------------------------

const USE = 'behaviour b() { assert none(p) }'

export const attributeTwice = mistake({}, () => ({
  spec: `
    pattern p is <i data-x="1" data-x="2" />
    ${USE}
  `,
  message: 'attribute `data-x` is written twice',
  at: 'pattern p is <i data-x="1" data-x="2" />',
}))

export const textEmpty = mistake({}, () => ({
  spec: `
    pattern p is <i>{""}</i>
    ${USE}
  `,
  message: "text in a literal can't be empty",
  at: 'pattern p is <i>{""}</i>',
}))

export const textMixed = mistake({ inside: fc.constantFrom('{n} left', 'left: {n}', '{n}{m}') }, ({ inside }) => ({
  spec: `
    pattern p(n: nat, m: nat) is <i>${inside}</i>
    ${USE}
  `,
  message: "a variable is the whole text of <i>, so it can't be mixed with other text",
  at: `pattern p(n: nat, m: nat) is <i>${inside}</i>`,
}))

// ---- that can't be both --------------------------------------------------------------------

export const twoTags = mistake({ pattern: fc.constantFrom('<b /> & <i />', '(<b /> | <b data-x />) & <i />') }, ({ pattern }) => ({
  spec: `
    behaviour b() {
      assert none(${pattern})
    }
  `,
  message: "this can never match: one element can't be both <b> and <i>",
  at: `assert none(${pattern})`,
}))

export const twoValues = mistake(
  {
    of: fc.constantFrom(
      ['<i data-x="1" /> & <i data-x="2" />', '1', '2'],
      ['item(x: 1) & item(x: 2)', '1', '2'],
      ['item & <i data-x="a" />', 'nat', '"a"'],
      ['<i data-x={nat(max: 3)} /> & <i data-x={5 | 6} />', 'nat(max: 3)', '5 | 6'],
    ),
  },
  ({ of: [pattern, a, b] }) => ({
    spec: `
    ${ITEM}
    behaviour b() {
      assert none(${pattern})
    }
  `,
    message: `this can never match: \`data-x\` can't be both ${a} and ${b}`,
    at: `assert none(${pattern})`,
  }),
)

// a part that can't match is left out, and values that aren't known yet may be the same
export const fineBoth = fine({}, () => `
    ${ITEM}
    pattern few(n: nat(max: top), top: nat) is <i data-x={n} data-top={top} />
    behaviour b(x: nat, y: nat) {
      assert none((<b /> | <i />) & <i />)
      assert none(<i /> & <any /> & <i />)
      assert none(item(x) & item(x: y))
      assert none(item(x) & item(x: nat(max: 3)))
      assert none(few(top: x) & item(x: 5))
      assert none(<i data-x={nat(max: x)} /> & item(x: 5))
    }
`)

// ---- p for d in all(q): it asks the page ----------------------------------------------------------

const BESIDE = `
    ${ITEM}
    pattern beside is item(x: x + 1) for item(x) in all(item)
`

export const comprehensionElsewhere = mistake({ use: fc.constantFrom('click beside', 'within beside {}', 'assert some(<p>{beside}</p>)') }, ({ use }) => ({
  spec: `
    ${BESIDE}
    behaviour b() {
      ${use}
    }
  `,
  message: 'a comprehension (p for ...) asks the page, so it can only go in some(...), none(...), len(...) or all(...)',
  at: use,
}))

export const twoComprehensions = mistake({}, () => ({
  spec: `
    ${BESIDE}
    behaviour b() {
      assert some(beside & beside)
    }
  `,
  message: '& can only join a comprehension with patterns, not with another comprehension',
  at: 'assert some(beside & beside)',
}))

export const comprehensionOfValues = mistake({}, () => ({
  spec: `
    ${ITEM}
    behaviour b() {
      assert some(item(x: n) for n in all(1 | 2))
    }
  `,
  message: "a `for` over values can't go after a pattern: give it the values, e.g. cell(x: Digit)",
  at: 'assert some(item(x: n) for n in all(1 | 2))',
}))

export const fineComprehension = fine({}, () => `
    ${BESIDE}
    behaviour b() {
      assert some(beside) and len(beside | item) == 3 and none(beside & item(x: 3))
      before := all(beside)
      for item(x) in all(beside) {}
    }
`)

// ---- one that calls itself ---------------------------------------------------------------------------

const ALONE = '`p` can only call itself as the whole result of a comprehension: p(...) for d in all(...)'
const FOREVER = (bind: string, read: string) => `\`p\` calls itself with \`${bind}\` being something else than a name its for reads (${read}) or its own \`${bind}\`: then the calls could go on forever`

export const callsItself = mistake(
  {
    of: fc.constantFrom(
      ['p(x)', ALONE],
      ['(p(x: a) & item) for item(x: a) in all(item)', ALONE],
      ['item(x: a) for item(x: a) in all(p(x))', ALONE],
      ['item(x: a) for item(x: a) in all(item) where some(p(x: a))', ALONE],
      ['p(x: a + 1) for item(x: a) in all(item)', FOREVER('x', 'a')],
      ['item & p(x: a) for item(x: a) in all(item)', "the comprehension that calls `p` can't be joined with &: narrow what goes in its all(...) instead"],
    ),
  },
  ({ of: [body, message] }) => ({
    spec: `
    ${ITEM}
    pattern p(x: nat) is item(x) | ${body}
  `,
    message,
    at: `pattern p(x: nat) is item(x) | ${body}`,
  }),
)

export const callsItselfSwapped = mistake({}, () => ({
  spec: `
    ${ITEM}
    pattern p(x: nat, y: nat) is item(x) | p(x: y, y: a) for item(x: a) in all(item)
  `,
  message: FOREVER('x', 'a'),
  at: 'pattern p(x: nat, y: nat) is item(x) | p(x: y, y: a) for item(x: a) in all(item)',
}))

export const callsItselfLeavingOut = mistake({}, () => ({
  spec: `
    ${ITEM}
    pattern p(x: nat, y: nat) is item(x) | p(x: a) for item(x: a) in all(item)
  `,
  message: 'p(x, y) needs a value for `y`',
  at: 'pattern p(x: nat, y: nat) is item(x) | p(x: a) for item(x: a) in all(item)',
}))

export const callsItselfThroughAnother = mistake({}, () => ({
  spec: `
    ${ITEM}
    pattern p(x: nat) is q(x)
    pattern q(x: nat) is item(x) | p(x)
  `,
  message: '`p` calls itself through `q`: a pattern can only call itself directly',
  at: 'pattern p(x: nat) is q(x)',
}))

export const fineCallsItself = fine({}, () => `
    ${ITEM}
    pattern p(x: nat, y: nat) is
      item(x)
        | p(x: a, y)
            for item(x: a) in all(item(x: nat(max: y)))
    behaviour b() {
      assert some(p(x: 1, y: 2))
    }
`)

// ---- `where`: only about its values ---------------------------------------------------------------------

export const whereAsksPage = mistake({ of: fc.constantFrom('pattern p(x: nat) where flag() is <i data-x={x} />', 'pattern P(value) where flag(value) is nat') }, ({ of }) => ({
  spec: `
    pattern flag is <b />
    ${of}
  `,
  message: "`flag` matches elements, and a pattern's `where` is only about values",
  at: of,
}))

// found where it's defined, also if nothing uses it
export const whereMistakes = mistake(
  { of: fc.constantFrom(['x == z', 'unknown name `z`'], ['x == "a"', 'these are never the same: `x`, which is nat, and "a"'], ['nat(value: "a")', 'this can never be true: "a" never fits nat']) },
  ({ of: [cond, message] }) => ({
    spec: `
    pattern p(x: nat)
      where ${cond}
      is <i data-x={x} />
  `,
    message,
    at: `where ${cond}`,
  }),
)

export const fineWhere = fine({ cond: fc.constantFrom('x == y', 'x != 3', '(x, y) != (1, 2)', 'x == y + 1 and t != "a"', 'nat(value: t)', 'nat(max: 3, value: x + y)') }, ({ cond }) => `
    pattern p(x: nat, y: nat, t: text)
      where ${cond}
      is <i data-x={x} data-y={y} data-t={t} />
    behaviour b() {
      assert none(p) and none(p(x: 1, y: 2, t: "3"))
    }
`)
