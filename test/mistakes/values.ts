import fc from 'fast-check'
import { fine, mistake } from './mistake.ts'

// ---- a value that its parameter never has ------------------------------------------------------

const P = `
    pattern Digit is nat(min: 1, max: 9)
    pattern State is "init" | "open"
    pattern p(n: nat, few: 1 | 2, digit: Digit, state: State, on: bool) is
      <i data-n={n} data-few={few} data-digit={digit} data-state={state} data-on={on} />
`

export const doesNotFit = mistake(
  {
    arg: fc.constantFrom<[name: string, is: string, got: string]>(
      ['n', 'a nat', '"a"'],
      ['n', 'a nat', '"01"'],
      ['n', 'a nat', '-1'],
      ['n', 'a nat', '1.5'],
      ['n', 'a nat', 'bool'],
      ['few', '1 | 2', '3'],
      ['few', '1 | 2', '3 | 4'],
      ['few', '1 | 2', 'nat(min: 3)'],
      ['digit', 'a Digit', '10'],
      ['digit', 'a Digit', 'State'],
      ['state', 'a State', '"opne"'],
      ['on', 'a bool', '1'],
    ),
  },
  ({ arg: [name, is, got] }) => ({
    spec: `
    ${P}
    behaviour b() {
      assert none(p(${name}: ${got}))
    }
  `,
    message: `p: \`${name}\` is ${is}, got ${got}`,
    at: `assert none(p(${name}: ${got}))`,
  }),
)

// also as one of several
export const oneDoesNotFit = mistake({}, () => ({
  spec: `
    ${P}
    behaviour b() {
      assert none(p(state: "init" | "opne"))
    }
  `,
  message: 'p: `state` is a State, got "opne"',
  at: 'assert none(p(state: "init" | "opne"))',
}))

export const variableDoesNotFit = mistake({}, () => ({
  spec: `
    ${P}
    behaviour b(x: 3 | 4) {
      assert none(p(few: x))
    }
  `,
  message: 'p: `few` is 1 | 2, got `x`, which is 3 | 4',
  at: 'assert none(p(few: x))',
}))

export const behaviourDoesNotFit = mistake({}, () => ({
  spec: `
    behaviour open(n: 1 | 2) {}
    behaviour b() {
      open(n: 3)
    }
  `,
  message: 'open: `n` is 1 | 2, got 3',
  at: 'open(n: 3)',
}))

const MOST = `
    pattern AtMost(n: nat) is nat(max: n)
    pattern num(n: AtMost(n: 9)) is <i data-n={n} />
`

// a pattern about values is called like any other
export const patternArgument = mistake({ of: fc.constantFrom(['num(n: 10)', 'num: `n` is AtMost(n: 9), got 10'], ['num(n: AtMost(n: t))', 'AtMost: `n` is a nat, got `t`, which is text'], ['num(n: AtMost(n: "a"))', 'AtMost: `n` is a nat, got "a"']) }, ({ of: [use, message] }) => ({
  spec: `
    ${MOST}
    behaviour b(t: text) {
      assert none(${use})
    }
  `,
  message,
  at: `assert none(${use})`,
}))

export const finePatternArgument = fine({ arg: fc.constantFrom('AtMost(n: x)', 'AtMost(n: x - 1) & nat(min: 2)', 'x | AtMost(n: 3)', 'AtMost', 'AtMost(n: nat(max: 3))', 'x & nat(max: 3)', 'x & 3', '(x | 1) & nat(min: 1)') }, ({ arg }) => `
    ${MOST}
    behaviour b(x: nat) {
      assert none(num(n: ${arg}))
    }
`)

// it can fit, or nothing says it can't
export const fineFits = fine({}, () => `
    ${P}
    behaviour b(x: nat, t: text, d: Digit, s: State) {
      assert none(p(state: s, n: "1"))
      assert none(p(n: "1", on: "true", few: 2 | 1))
      assert none(p(n: t, few: t, digit: t, state: t, on: t))
      assert none(p(few: x, digit: x - 1, n: d))
      assert none(p(digit: nat(max: 1), few: nat(max: x)))
      assert none(p(n: text))
    }
`)

export const fineRead = fine({}, () => `
    ${P}
    behaviour b(n: nat, s: State)
      where some(p(n, state: s))
        and (n, s) != (3, "open")
    {
      click p(n, state: s)
    }
`)

// ---- a pattern that nothing fits -----------------------------------------------------------------

export const never = mistake(
  {
    pattern: fc.constantFrom(['1 & 2', 'nothing fits both'], ['nat & bool', 'nothing fits both'], ['nat(min: 5, max: 3)', 'its `min` is more than its `max`']),
    of: fc.constantFrom((p: string) => `behaviour b(x: ${p}) {}`, (p: string) => `behaviour b() { assert none(<i data-x={${p}} />) }`, (p: string) => `behaviour b() { for n in all(${p}) {} }`, (p: string) => `behaviour b(x: text) { match x { ${p} {} else {} } }`),
  },
  ({ pattern: [pattern, why], of }) => ({
    spec: of(pattern),
    message: `\`${pattern}\` can never match: ${why}`,
    at: of(pattern),
  }),
)

// also when a pattern is given it
export const neverGiven = mistake({ arg: fc.constantFrom('1 & 2', 'nat & bool', 'AtMost(n: 2) & nat(min: 3)') }, ({ arg }) => ({
  spec: `
    ${MOST}
    behaviour b() {
      assert none(num(n: ${arg}))
    }
  `,
  message: `\`${arg}\` can never match: nothing fits both`,
  at: `assert none(num(n: ${arg}))`,
}))

// ---- limits -----------------------------------------------------------------------------------------

// found where it's defined, also if nothing uses it
const DEFINED = fc.constantFrom((params: string) => `behaviour b(${params}) {}`, (params: string) => `pattern p(${params}) is <i data-n={n} data-t={t} />`)

export const noSuchLimit = mistake({}, () => ({
  spec: `
    behaviour b(n: nat(size: 3)) {}
  `,
  message: '`nat` has no `size`: it has `min` and `max`',
  at: 'behaviour b(n: nat(size: 3)) {}',
}))

export const limitNotWhole = mistake({ of: fc.constantFrom(['nat', 'max'], ['nat', 'min'], ['text', 'length']), def: DEFINED }, ({ of: [name, limit], def }) => ({
  spec: `
    ${def(`n: ${name}(${limit}: t), t: text`)}
  `,
  message: `\`${name}\`: \`${limit}\` is a whole number, got \`t\`, which is text`,
  at: def(`n: ${name}(${limit}: t), t: text`),
}))

export const limitNotNumber = mistake({ def: DEFINED }, ({ def }) => ({
  spec: `
    ${def('n: nat(max: t - 1), t: text')}
  `,
  message: 'arithmetic needs numbers, got `t`, which is text',
  at: def('n: nat(max: t - 1), t: text'),
}))

export const ownLimit = mistake({ of: fc.constantFrom('nat(max: n)', 'nat(min: n + 1)', 'text(length: n)') }, ({ of }) => ({
  spec: `
    behaviour b(n: ${of}) {}
  `,
  message: "`n` can't be its own limit",
  at: `behaviour b(n: ${of}) {}`,
}))

// they'd be made up after each other
export const eachOthersLimit = mistake({}, () => ({
  spec: `
    behaviour b(x: nat(max: y), y: nat(max: x)) {}
  `,
  message: "`x` and `y` are each other's limits, so neither can be made up first",
  at: 'behaviour b(x: nat(max: y), y: nat(max: x)) {}',
}))

export const eachOthersLimits = mistake({}, () => ({
  spec: `
    behaviour b(x: nat(max: y), y: nat(max: z), z: nat(max: x)) {}
  `,
  message: "`x`, `y` and `z` are each other's limits, so none of them can be made up first",
  at: 'behaviour b(x: nat(max: y), y: nat(max: z), z: nat(max: x)) {}',
}))

// the `half` that a value has can't be made up before it
export const limitUnknown = mistake({}, () => ({
  spec: `
    pattern Even(half: nat, value)
      where value == half * 2
      is nat
    behaviour b(x: Even) {}
  `,
  message: "what fits Even can't be worked out for every `half`: give it a value, Even(half: ...)",
  at: 'behaviour b(x: Even) {}',
}))

// on an element, both are read
export const fineLimits = fine({}, () => `
    pattern same(x: nat(max: y), y: nat(max: x)) is <i data-x={x} data-y={y} />
    pattern before(x: nat(min: 1, max: y - 1), y: nat) is <i data-x={x} data-y={y} />
    pattern Digit is nat(max: 9)
    behaviour c(x: nat(max: d), d: Digit) {}
    behaviour d(x: nat(max: both - 1) & nat(min: 2), both: nat & text) {}
    behaviour b(x: nat(max: y), y: nat) {
      assert none(same) and none(before(x))
    }
`)

// ---- what's about values, and what matches elements -----------------------------------------------------

const BOTH = `
    pattern Digit is nat(max: 9)
    pattern flag is <b />
    pattern key(digit: Digit) is <kbd>{digit}</kbd>
`

export const elementAfterColon = mistake({ of: fc.constantFrom(['flag', 'flag'], ['key', 'key(...)'], ['1 | key', 'key(...)']) }, ({ of: [pattern, use] }) => ({
  spec: `
    ${BOTH}
    behaviour b(x: ${pattern}) {}
  `,
  message: `\`${use.replace('(...)', '')}\` matches elements, and \`x\` is a value. To ask if there is one on the page, use \`where some(${use})\``,
  at: `behaviour b(x: ${pattern}) {}`,
}))

export const elementAsValue = mistake({ use: fc.constantFrom('assert none(<i x={flag} />)', 'assert none(<i x={flag()} />)', 'match x { flag {} else {} }', 'match x { flag() {} else {} }') }, ({ use }) => ({
  spec: `
    ${BOTH}
    behaviour b(x: nat) {
      ${use}
    }
  `,
  message: '`flag` matches elements, and `x` is a value',
  at: use,
}))

export const valueAsElement = mistake({ use: fc.constantFrom('click Digit', 'assert some(Digit)', 'assert len(Digit()) == 1', 'assert some(<p>{Digit}</p>)', 'assert some(flag & Digit)', 'within Digit {}', 'before := all(Digit)') }, ({ use }) => ({
  spec: `
    ${BOTH}
    behaviour b() {
      ${use}
    }
  `,
  message: '`Digit` is about values, and this needs a pattern that matches elements',
  at: use,
}))

export const oneOfEach = mistake({ body: fc.constantFrom('flag | Digit', 'Digit & key()', '<b /> | Digit') }, ({ body }) => ({
  spec: `
    ${BOTH}
    pattern both is ${body}
  `,
  message: '`|` and `&` join patterns about values, or patterns that match elements, not one of each',
  at: `pattern both is ${body}`,
}))

// ---- comparing -------------------------------------------------------------------------------------------

const ASK = (cond: string) => `
    ${BOTH}
    pattern State is "init" | "open"
    pattern AtMost(n: nat) is nat(max: n)
    pattern Start(k: nat) is nat(min: 10 * k, max: 10 * k + 1)
    behaviour b(n: nat, on: bool, t: text, few: 1 | 2, many: nat | "99+", state: State, digit: Digit) {
      assert ${cond}
    }
  `

export const neverSame = mistake(
  {
    of: fc.constantFrom<[cond: string, l: string, r: string]>(
      ['n == on', '`n`, which is nat,', '`on`, which is bool'],
      ['n != "a"', '`n`, which is nat,', '"a"'],
      ['"yes" == on', '"yes"', '`on`, which is bool'],
      ['few == 3', '`few`, which is 1 | 2,', '3'],
      ['digit == 10', '`digit`, which is Digit,', '10'],
      ['many == "100+"', '`many`, which is nat | "99+",', '"100+"'],
      ['state == "opne"', '`state`, which is State,', '"opne"'],
      ['n + 1 == on', 'a number', '`on`, which is bool'],
      ['(t, n) == (n, "a")', '`n`, which is nat,', '"a"'],
    ),
  },
  ({ of: [cond, l, r] }) => ({
    spec: ASK(cond),
    message: `these are never the same: ${l} and ${r}`,
    at: `assert ${cond}`,
  }),
)

// they can be, or they're written out, or it's always true, which may be what's meant
export const fineCompare = fine({ cond: fc.constantFrom('n == "1"', 't == 1', 't == n', 't == on', 'few == n', 'many == "99+"', 'n - 1 == 0 - 1', '1 == 2', 'few != 3', 'many != "100+"', '(n, t) == (t, n)', 'len(flag) == n', 'len(flag) == (n + 1)', 'digit + 1 == n', '(digit, state) == (9, "open")') }, ({ cond }) => ASK(cond))

export const compareMistakes = mistake(
  {
    of: fc.constantFrom(
      ['n == Digit', 'only values can be compared, got a pattern'],
      ['n == AtMost(n: 3)', 'only values can be compared, got a pattern'],
      ['flag == flag', 'only values can be compared, got a pattern'],
      ['(n, t) == n', "can't compare a tuple with a single value"],
      ['(n, t) == Digit', "can't compare a tuple with a single value"],
      ['(n, t) == (n, t, 1)', "can't compare tuples of different lengths: 2 and 3"],
      ['none(key(digit: (n, t)))', 'a tuple can only be compared: (a, b) == (c, d)'],
      ['len(flag) == true', 'len(...) can only be compared to a number or another len(...), got true'],
    ),
  },
  ({ of: [cond, message] }) => ({ spec: ASK(cond), message, at: `assert ${cond}` }),
)

export const notNumber = mistake(
  { of: fc.constantFrom(['on + 1 == 2', '`on`, which is bool'], ['digit + on == 2', '`on`, which is bool'], ['state + 1 == 2', '`state`, which is State'], ['"a" + 1 == 2', '"a"'], ['n + Digit == 3', 'a pattern']) },
  ({ of: [cond, got] }) => ({ spec: ASK(cond), message: `arithmetic needs numbers, got ${got}`, at: `assert ${cond}` }),
)

// some of its values are
export const fineNumber = fine({ cond: fc.constantFrom('t + 1 == 2', 'many + 1 == 2', '"7" + 1 == 8', 'n + t == 2') }, ({ cond }) => ASK(cond))

// ---- whether a value fits a pattern ------------------------------------------------------------------------

export const fitsMistakes = mistake(
  {
    of: fc.constantFrom(
      ['Digit()', '`Digit` is about a value, so say which: Digit(value: ...)'],
      ['nat(max: 3)', '`nat` is about a value, so say which: nat(value: ...)'],
      ['Digit(value: 1 | 2)', 'Digit: `value` is one value here, not a pattern'],
      ['Digit(value: nat)', 'Digit: `value` is one value here, not a pattern'],
      ['Digit(n: 1, value: n)', 'Digit() has no parameter `n`'],
      ['nat(value: "a")', 'this can never be true: "a" never fits nat'],
      ['nat(value: on)', 'this can never be true: `on`, which is bool, never fits nat'],
      ['nat(min: 5, value: few)', 'this can never be true: `few`, which is 1 | 2, never fits nat(min: 5)'],
      ['flag()', '`flag` matches elements. To ask if there is one on the page, use `some(flag(...))`'],
    ),
  },
  ({ of: [cond, message] }) => ({ spec: ASK(cond), message, at: `assert ${cond}` }),
)

// (what's left out can be worked out from the value)
export const fineAsked = fine({ cond: fc.constantFrom('nat(value: t)', 'Digit(value: n)', 'Digit(value: n + 1)', 'nat(value: few)', 'text(length: 3, value: t)', 'AtMost(n, value: n + 1)', 'AtMost(value: 3)', 'Start(value: n)') }, ({ cond }) => ASK(cond))

// after a colon, it's what's before it
export const valueGiven = mistake({ name: fc.constantFrom('nat', 'Digit') }, ({ name }) => ({
  spec: `
    ${BOTH}
    behaviour b(x: ${name}(value: 3)) {}
  `,
  message: `${name}: \`value\` is what's before the colon, so it can't be given`,
  at: `behaviour b(x: ${name}(value: 3)) {}`,
}))
