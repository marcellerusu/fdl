import fc from 'fast-check'
import { fine, mistake } from './mistake.ts'

const ITEM = 'pattern item(x: nat) is <i data-x={x} />'

// ---- actions -----------------------------------------------------------------------------

export const unknownKey = mistake({ key: fc.constantFrom('spcae', 'ArrowUp', 'toString', '') }, ({ key }) => ({
  spec: `
    behaviour b() {
      keypress "${key}"
    }
  `,
  message: `unknown key "${key}": the keys are "space", "enter", "escape", "tab", "backspace", "delete", "up", "down", "left" and "right"`,
  at: `keypress "${key}"`,
}))

export const typePattern = mistake({}, () => ({
  spec: `
    pattern field is <input />
    behaviour b() {
      type field <input />
    }
  `,
  message: 'type needs a value, got a pattern',
  at: 'type field <input />',
}))

export const valueAsElement = mistake({ use: fc.constantFrom('click x', 'click <i /> & x', 'click <i /> | x', 'assert some(x)', 'assert none(<p>{x & <i />}</p>)', 'within x {}', 'before := all(x)') }, ({ use }) => ({
  spec: `
    behaviour b(x: nat) {
      ${use}
    }
  `,
  message: 'expected a pattern, got `x`, which is nat',
  at: use,
}))

// ---- where values come from ------------------------------------------------------------------

const FIND = (what: string, params: string) => `${what} needs a \`where some(...)\` whose pattern takes every parameter (${params}) straight into an attribute or text, so the runner can find values on the page`

// one some(...) has to read all that come from the page
export const readByTwo = mistake({}, () => ({
  spec: `
    behaviour b(x: nat, y: nat)
      where some(<i data-x={x} />)
        and some(<i data-y={y} />)
    {}
  `,
  message: FIND('behaviour `b`', 'x, y'),
  at: 'behaviour b(x: nat, y: nat)',
}))

// an invariant has no inputs
export const invariantInput = mistake({ where: fc.constantFrom('', 'where none(<i data-x={x} />)', 'where some(<i data-x={x + 1} />)') }, ({ where }) => ({
  spec: `
    invariant i(x: nat)
      ${where}
    {}
  `,
  message: FIND('invariant `i`', 'x'),
  at: 'invariant i(x: nat)',
}))

// nothing is read back through a comprehension: it asks the page for its elements
export const readByComprehension = mistake({}, () => ({
  spec: `
    ${ITEM}
    invariant i(x: nat)
      where some(item(x) for item(x: a) in all(item))
    {}
  `,
  message: FIND('invariant `i`', 'x'),
  at: 'invariant i(x: nat)',
}))

// ---- an invariant never acts -------------------------------------------------------------------

export const invariantActs = mistake(
  {
    act: fc.constantFrom('click <b />', 'right click <b />', 'hover <b />', 'drag <b /> to <p />', 'type "a" <input />', 'keypress "space"', 'before := all(<b />)', 'other()'),
    block: fc.constantFrom('within <p />', 'for item(x: a) in all(item)', 'for n in all(1 | 2)'),
  },
  ({ act, block }) => ({
    spec: `
    ${ITEM}
    behaviour other() {}
    invariant i() {
      ${block} {
        ${act}
      }
    }
  `,
    message: 'an invariant can only contain `assert`, `for`, `match` and `within`',
    at: act,
  }),
)

export const invariantActsInMatch = mistake({ arms: fc.constantFrom((act: string) => `1 {\n ${act}\n }`, (act: string) => `1 {\n ${act}\n }\n else {}`, (act: string) => `1 {}\n else {\n ${act}\n }`) }, ({ arms }) => ({
  spec: `
    ${ITEM}
    invariant i(x: nat)
      where some(item(x))
    {
      match x {
        ${arms('click <b />')}
      }
    }
  `,
  message: 'an invariant can only contain `assert`, `for`, `match` and `within`',
  at: 'click <b />',
}))

export const fineInvariant = fine({}, () => `
    ${ITEM}
    invariant i(x: nat)
      where some(item(x))
    {
      within <p /> {
        for item(x: a) in all(item) {
          match a {
            1 { assert some(item(x)) }
            else {}
          }
        }
      }
    }
`)

// ---- for ------------------------------------------------------------------------------------------

const FOR = (d: string, list: string) => fc.constantFrom(`for ${d} in all(${list}) {}`, `assert some(for ${d} in all(${list}))`)
const inFor = (line: string) => `
    ${ITEM}
    pattern near(x: nat) is <i data-x={x + 1} />
    pattern either(x: nat, y: nat) is <i data-x={x} data-y={y} /> | <b data-x={x} />
    pattern beside is item(x: x + 1) for item(x) in all(item)
    behaviour b() {
      ${line}
    }
  `
const STRAIGHT = 'read through a pattern that puts each parameter straight into an attribute or text'

export const forName = mistake({ line: FOR('a', 'item') }, ({ line }) => ({
  spec: inFor(line),
  message: 'expected a pattern call after `for`, e.g. for cell(x: x1, y: y1) in ...',
  at: line,
}))

export const forUnknown = mistake({ line: FOR('cell(x)', 'item') }, ({ line }) => ({
  spec: inFor(line),
  message: 'unknown pattern `cell`',
  at: line,
}))

export const forNotNew = mistake({ line: fc.oneof(FOR('item(x: 1)', 'item'), FOR('item(x: nat)', 'item'), FOR('item(x: a | c)', 'item')) }, ({ line }) => ({
  spec: inFor(line),
  message: 'after `for`, each argument is a new name (filter in all(...) instead)',
  at: line,
}))

export const forComputed = mistake({ line: FOR('near(x)', 'item') }, ({ line }) => ({
  spec: inFor(line),
  message: `\`near\` computes with its parameters, so it can't read values back: ${STRAIGHT}`,
  at: line,
}))

export const forComprehension = mistake({ line: FOR('beside', 'item') }, ({ line }) => ({
  spec: inFor(line.replace('beside', 'beside()')),
  message: `\`beside\` is a comprehension: ${STRAIGHT}`,
  at: line.replace('beside', 'beside()'),
}))

export const forNotAlways = mistake({ line: FOR('either(y)', 'either') }, ({ line }) => ({
  spec: inFor(line),
  message: "`either` doesn't read `y` in every alternative, so it can't be read back through it",
  at: line,
}))

export const forValuesPattern = mistake({ line: FOR('item(x)', '1 | 2') }, ({ line }) => ({
  spec: inFor(line),
  message: '`all(...)` has values here, so each takes a name: for n in all(...)',
  at: line,
}))

export const forEndless = mistake({ list: fc.constantFrom('nat', 'nat(min: 3)', 'nat(min: x)', 'nat(max: 10000)', 'text', 'text(length: 2)', '1 | nat(min: x)', 'Even') }, ({ list }) => ({
  spec: `
    pattern Even(half: nat, value) where value == half * 2 is nat
    behaviour b(x: nat) {
      for n in all(${list}) {}
    }
  `,
  message: `can't go through all of \`${list}\`: it has too many values`,
  at: `for n in all(${list}) {}`,
}))

// also when that's only found by trying values
export const forNever = mistake({}, () => ({
  spec: `
    pattern Even(half: nat, value) where value == half * 2 is nat
    behaviour b() {
      for n in all(Even & bool) {}
    }
  `,
  message: '`Even & bool` can never match: nothing fits both',
  at: 'for n in all(Even & bool) {}',
}))

// one side of a `|` can be one that nothing fits
export const fineFor = fine({ list: fc.constantFrom('Even & nat(max: 9)', 'x & Even', '(Even | x) & nat(max: 9)', '1 | "a" & nat(max: 5)', 'Even & nat(max: 9) | "a" & nat(max: 5)', 'nat(max: 9999)', 'nat(max: x + 1)', 'nat(min: 2, max: x)', 'bool', '1 | "many"', 'x | y', '3', 'text(length: 0)') }, ({ list }) => `
    pattern Even(half: nat, value) where value == half * 2 is nat
    pattern either(x: nat, y: nat) is <i data-x={x} data-y={y} /> | <b data-x={x} />
    behaviour b(x: nat, y: nat) {
      for n in all(${list}) where none(<b data-x={n} />) {}
      for either(x: a) in all(either) {}
    }
`)

// ---- a snapshot only goes after `in` ------------------------------------------------------------------

export const snapshotElsewhere = mistake({ use: fc.constantFrom('click before', 'assert some(before)', 'assert len(before) == 1', 'within before {}') }, ({ use }) => ({
  spec: `
    behaviour b() {
      before := all(<i />)
      ${use}
    }
  `,
  message: '`before` is a snapshot: it can only go after `in`, e.g. for cell(x: x1) in before',
  at: use,
}))

export const snapshotAsValue = mistake({}, () => ({
  spec: `
    ${ITEM}
    behaviour b() {
      before := all(item)
      click item(x: before)
    }
  `,
  message: 'item: `x` is a nat, got the snapshot `before`',
  at: 'click item(x: before)',
}))

export const notSnapshot = mistake({ name: fc.constantFrom('item', 'n') }, ({ name }) => ({
  spec: `
    ${ITEM}
    behaviour b(n: nat) {
      for item(x) in ${name} {}
    }
  `,
  message: `\`${name}\` isn't a snapshot: write all(${name}) to go through what matches it now, or make one first with name := all(...)`,
  at: `for item(x) in ${name} {}`,
}))

// ---- match ------------------------------------------------------------------------------------------------

const MATCH = (line: string) => `
    pattern Even(half: nat, value) where value == half * 2 is nat
    behaviour b(x: nat, y: nat, on: bool, few: 1 | 2 | "many", t: text) {
      ${line}
    }
  `

// a value that's listed needs an arm
export const matchMissing = mistake(
  {
    of: fc.constantFrom(
      ['few { 1 {} }', '`few`', '2 or "many"'],
      ['few { nat {} }', '`few`', '"many"'],
      ['few {}', '`few`', '1, 2 or "many"'],
      ['on { true {} }', '`on`', 'false'],
    ),
  },
  ({ of: [match, name, values] }) => ({
    spec: MATCH(`match ${match}`),
    message: `no arm matches ${name} when it's ${values}: add one, or an \`else\``,
    at: `match ${match}`,
  }),
)

export const matchNoArms = mistake({}, () => ({
  spec: MATCH('match x {}'),
  message: 'a match needs at least one arm',
  at: 'match x {}',
}))

export const matchNeverFits = mistake({ of: fc.constantFrom(['x', 'nat', '"a"'], ['few', '1 | 2 | "many"', '3'], ['on', 'bool', 'nat']) }, ({ of: [name, is, arm] }) => ({
  spec: MATCH(`match ${name} { ${arm} {} else {} }`),
  message: `this arm never runs: \`${name}\`, which is ${is}, never fits ${arm}`,
  at: `match ${name} { ${arm} {} else {} }`,
}))

export const matchNeverRuns = mistake({ match: fc.constantFrom('x { nat(max: 9) {} 3 {} else {} }', 'x { 1 {} 2 {} 1 | 2 {} else {} }', 't { nat {} nat(max: 3) {} else {} }', 't { text(length: nat(min: 2)) {} "abc" {} else {} }', 'on { true {} false {} true {} }') }, ({ match }) => ({
  spec: MATCH(`match ${match}`),
  message: 'this arm never runs: the ones before it match everything it does',
  at: `match ${match}`,
}))

export const matchElseNeverRuns = mistake({ of: fc.constantFrom(['x', 'nat {}'], ['few', 'nat {} "many" {}'], ['on', 'true {} false {}']) }, ({ of: [name, arms] }) => ({
  spec: MATCH(`match ${name} { ${arms} else {} }`),
  message: `this \`else\` never runs: the arms before it match everything \`${name}\` can be`,
  at: `match ${name} { ${arms} else {} }`,
}))

// limits aren't a list: they may be all there is. An arm with a name in it may not match what another one does
export const fineMatch = fine({ match: fc.constantFrom('x { nat(max: 9) {} }', 'x { y {} nat(max: y + 1) {} Even {} 3 {} else {} }', 'x { nat(max: 9) {} nat(max: 99) {} nat {} }', 'x { else {} }', 'few { nat {} "many" {} }', 'few { 1 {} else {} }', 'on { true {} false {} }', 't { "a" | "b" {} nat { assert x == 1 } else {} }') }, ({ match }) => MATCH(`match ${match}`))
