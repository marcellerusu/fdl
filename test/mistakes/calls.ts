import fc from 'fast-check'
import { fine, mistake } from './mistake.ts'

const CELL = 'pattern cell(x: nat, y: nat) is <i data-x={x} data-y={y} />'

// ---- each argument says which parameter it's for ------------------------------------------

export const noSuchParameter = mistake({}, () => ({
  spec: `
    ${CELL}
    behaviour b() {
      click cell(z: 1)
    }
  `,
  message: 'cell(x, y) has no parameter `z`',
  at: 'click cell(z: 1)',
}))

export const noSuchName = mistake({}, () => ({
  spec: `
    ${CELL}
    behaviour b(a: nat) {
      click cell(a)
    }
  `,
  message: "`a` isn't a parameter of cell(x, y): label it, e.g. x: a",
  at: 'click cell(a)',
}))

export const needsLabel = mistake({ arg: fc.constantFrom('1', '"a"', '1 + 1', 'x | y') }, ({ arg }) => ({
  spec: `
    ${CELL}
    behaviour b(x: nat, y: nat) {
      click cell(${arg})
    }
  `,
  message: "cell(x, y): this argument needs a label, the parameter it's for, e.g. x: ...",
  at: `click cell(${arg})`,
}))

export const givenTwice = mistake({ args: fc.constantFrom('x, x: 1', 'x: 1, x: 2') }, ({ args }) => ({
  spec: `
    ${CELL}
    behaviour b(x: nat) {
      click cell(${args})
    }
  `,
  message: 'cell(x, y): `x` is given twice',
  at: `click cell(${args})`,
}))

// in any order, and one that takes nothing is the same with and without brackets
export const fineCalls = fine({}, () => `
    ${CELL}
    pattern flag is <b />
    pattern Digit is nat(max: 9)
    behaviour b(y: nat) {
      click cell(y, x: 1)
      click cell
      drag flag to flag()
      assert none(cell(x: Digit)) and none(cell(x: Digit()))
    }
`)

// ---- calling a behaviour: it needs a value for each ------------------------------------------

const OPEN = `
    behaviour open(x: nat, y: nat) {}
`

export const behaviourNeedsAll = mistake({}, () => ({
  spec: `
    ${OPEN}
    behaviour b() {
      open(x: 1)
    }
  `,
  message: 'open(x, y) needs a value for `y`',
  at: 'open(x: 1)',
}))

export const behaviourWithPattern = mistake({ arg: fc.constantFrom('nat', 'nat(max: 3)', '1 & nat') }, ({ arg }) => ({
  spec: `
    ${OPEN}
    behaviour b() {
      open(x: 1, y: ${arg})
    }
  `,
  message: 'a behaviour argument is one value, not a pattern',
  at: `open(x: 1, y: ${arg})`,
}))

export const behaviourWithSeveral = mistake({}, () => ({
  spec: `
    ${OPEN}
    behaviour b() {
      open(x: 1, y: 1 | 2)
    }
  `,
  message: 'a behaviour argument is one value, not several (a | b)',
  at: 'open(x: 1, y: 1 | 2)',
}))

// ---- each is used where it goes ---------------------------------------------------------------

export const patternAsStatement = mistake({}, () => ({
  spec: `
    ${CELL}
    behaviour b() {
      cell(x: 1)
    }
  `,
  message: '`cell` is a pattern: use it in click, some(...) or none(...)',
  at: 'cell(x: 1)',
}))

export const invariantAsStatement = mistake({}, () => ({
  spec: `
    invariant fine() {}
    behaviour b() {
      fine()
    }
  `,
  message: "`fine` is an invariant: it's checked after every action, not called",
  at: 'fine()',
}))

export const behaviourAsPattern = mistake({}, () => ({
  spec: `
    ${OPEN}
    behaviour b() {
      click open(x: 1, y: 2)
    }
  `,
  message: '`open` is a behaviour, not a pattern',
  at: 'click open(x: 1, y: 2)',
}))

export const elementGiven = mistake({}, () => ({
  spec: `
    ${CELL}
    behaviour b() {
      click cell(value: 1)
    }
  `,
  message: 'cell: `value` is the element, which only the page can give',
  at: 'click cell(value: 1)',
}))

// ---- what's left out has some value, which has to be one that can be worked out ------------------

export const leftOutTwo = mistake({}, () => ({
  spec: `
    pattern sum(a: nat, b: nat) is <i data-n={a + b} />
    behaviour b() {
      assert some(sum)
    }
  `,
  message: "`a` and `b` can't both be worked out from `a + b`: give one a value, sum(a: ...)",
  at: 'assert some(sum)',
}))

export const leftOutSquared = mistake({}, () => ({
  spec: `
    pattern square(a: nat) is <i data-n={a * a} />
    behaviour b() {
      assert some(square)
    }
  `,
  message: "`a` can't be worked out from `a * a`: give it a value, square(a: ...)",
  at: 'assert some(square)',
}))

export const leftOutDiffers = mistake({}, () => ({
  spec: `
    pattern other(x: nat, than: nat)
      where x != than
      is <i data-x={x} />
    behaviour b() {
      assert some(other)
    }
  `,
  message: "`than` can't be worked out from `x != than`: give it a value, other(than: ...)",
  at: 'assert some(other)',
}))

const FEW = 'pattern few(n: nat(max: top), top: nat) is <i data-n={n} />'

export const leftOutInLimit = mistake({}, () => ({
  spec: `
    ${FEW}
    pattern p(a: nat) is few(n: nat(max: a))
    behaviour b() {
      assert some(p)
    }
  `,
  message: "`a` can't be worked out from a limit in a call: give it a value, p(a: ...)",
  at: 'pattern p(a: nat) is few(n: nat(max: a))',
}))

export const leftOutUnseen = mistake({}, () => ({
  spec: `
    ${FEW}
    pattern p(a: nat) is few(top: a) & few(top: a)
    behaviour b() {
      assert some(p)
    }
  `,
  message: 'nothing says what `a` is, and several patterns need it: give it a value, p(a: ...)',
  at: 'assert some(p)',
}))

export const leftOutThroughComprehension = mistake({}, () => ({
  spec: `
    ${CELL}
    pattern p(a: nat(max: m), m: nat) is
      <i data-a={a} data-m={m} /> for cell(x) in all(cell)
    behaviour b() {
      assert some(p)
    }
  `,
  message: "`p` is a comprehension, so `m` can't be read back through it to check a limit: give a value",
  at: 'assert some(p)',
}))

// the names in a limit, or in a `where`
export const leftOutInOwnLimit = mistake({}, () => ({
  spec: `
    pattern p(n: nat(max: a + b), a: nat, b: nat) is <i data-n={n} />
    behaviour b() {
      assert some(p)
    }
  `,
  message: "`a` and `b` can't both be worked out from `a + b`: give one a value, p(a: ...)",
  at: 'assert some(p)',
}))

// one is enough, and so is having it on the element by itself
export const fineLeftOut = fine({}, () => `
    pattern sum(a: nat, b: nat) is <i data-n={a + b} />
    pattern shown(a: nat, b: nat) is <i data-a={a} data-n={a + b} data-s={a * a} />
    ${FEW}
    behaviour b() {
      assert some(sum(a: 1))
      assert some(shown)
      assert some(few) and some(few(n: 3)) and some(few(top: 3))
    }
`)

// a comprehension is given what its limits need
export const fineComprehensionLimit = fine({}, () => `
    ${CELL}
    pattern p(a: nat(max: m), m: nat) is
      <i data-a={a} data-m={m} /> for cell(x) in all(cell)
    behaviour b(m: nat) {
      assert none(p(m: 3)) and none(p(m))
    }
`)
