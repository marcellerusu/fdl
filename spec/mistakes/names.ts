import fc from 'fast-check'
import { fine, mistake } from './mistake.ts'

const ITEM = 'pattern item(x: nat) is <i data-x={x} />'

// ---- a name that nothing made --------------------------------------------------------

export const unknown = mistake({ use: fc.constantFrom('click item(x: y)', 'assert y == 1', 'assert none(item(x: y + 1))', 'type y <input />', 'for item(x: a) in y {}', 'match y { 1 {} else {} }', 'assert none(for item(x: a) in all(item) where a == y)', 'for n in all(1 | 2) { click item(x: y) }', 'for item(x: a) in all(item) { click item(x: y) }', 'within <p /> { click item(x: y) }') }, ({ use }) => ({
  spec: `
    ${ITEM}
    behaviour b() {
      ${use}
    }
  `,
  message: 'unknown name `y`',
  at: use,
}))

// it doesn't mean "anything": what can be anything is left out, and what's left in a `match` is its `else`
export const unknownUnderscore = mistake({ use: fc.constantFrom('click item(x: _)', 'assert y == _', 'assert none(<i data-x={_} />)') }, ({ use }) => ({
  spec: `
    ${ITEM}
    behaviour b(y: 1 | 2) {
      ${use}
    }
  `,
  message: 'unknown name `_`',
  at: use,
}))

// each part of a `where` is checked, also when the ones before it don't hold
export const unknownInWhere = mistake({ of: fc.constantFrom('behaviour b(x: nat)', 'invariant b(x: nat)'), part: fc.constantFrom('x == y', 'none(item(x: y))', 'len(item(x: y)) == 1') }, ({ of, part }) => ({
  spec: `
    ${ITEM}
    ${of}
      where some(item(x))
        and ${part}
    {}
  `,
  message: 'unknown name `y`',
  at: `and ${part}`,
}))

export const unknownInLimit = mistake({}, () => ({
  spec: `
    behaviour b(x: nat(max: top)) {}
  `,
  message: 'unknown name `top`',
  at: 'behaviour b(x: nat(max: top)) {}',
}))

export const unknownAfterColon = mistake({ pattern: fc.constantFrom('num', 'num(max: 3)', '1 | num', 'nat & num') }, ({ pattern }) => ({
  spec: `
    behaviour b(x: ${pattern}) {}
  `,
  message: 'unknown pattern `num` (expected nat, bool, text, rawstring or one of your own)',
  at: `behaviour b(x: ${pattern}) {}`,
}))

export const unknownPattern = mistake({}, () => ({
  spec: `
    behaviour b() {
      click cell(x: 1)
    }
  `,
  message: 'unknown pattern `cell`',
  at: 'click cell(x: 1)',
}))

export const unknownBehaviour = mistake({}, () => ({
  spec: `
    behaviour b() {
      open(x: 1)
    }
  `,
  message: 'unknown behaviour `open`',
  at: 'open(x: 1)',
}))

// a name ends with the block it was made in
export const afterBlock = mistake({ made: fc.constantFrom('for item(x: a) in all(item) {}', 'assert some(for item(x: a) in all(item))') }, ({ made }) => ({
  spec: `
    ${ITEM}
    behaviour b() {
      ${made}
      click item(x: a)
    }
  `,
  message: 'unknown name `a`',
  at: 'click item(x: a)',
}))

export const snapshotAfterBlock = mistake({}, () => ({
  spec: `
    ${ITEM}
    behaviour b() {
      within <p /> {
        before := all(item)
      }
      for item(x) in before {}
    }
  `,
  message: 'unknown name `before`',
  at: 'for item(x) in before {}',
}))

export const snapshotBeforeMade = mistake({}, () => ({
  spec: `
    ${ITEM}
    behaviour b() {
      for item(x) in before {}
      before := all(item)
    }
  `,
  message: 'unknown name `before`',
  at: 'for item(x) in before {}',
}))

// ---- a name that's taken ----------------------------------------------------------------

export const definedTwice = mistake({ second: fc.constantFrom('pattern item is <b />', 'pattern item is nat', 'behaviour item() {}', 'invariant item() {}') }, ({ second }) => ({
  spec: `
    ${ITEM}
    ${second}
  `,
  message: '`item` is already defined',
  at: second,
}))

export const parameterTwice = mistake({ of: fc.constantFrom('pattern p(n: nat, n: nat) is <b data-n={n} />', 'pattern P(n: nat, n: nat) is nat(max: n)', 'behaviour b(n: nat, n: nat) {}') }, ({ of }) => ({
  spec: of,
  message: 'parameter `n` is declared twice',
  at: of,
}))

export const madeTwice = mistake({ again: fc.constantFrom('for item(x) in all(item) {}', 'for x in all(1 | 2) {}', 'x := all(item)', 'assert some(for item(x) in all(item))', 'assert some(for x in all(1 | 2))') }, ({ again }) => ({
  spec: `
    ${ITEM}
    behaviour b(x: nat)
      where some(item(x))
    {
      ${again}
    }
  `,
  message: "`x` is already defined: reusing a name isn't allowed, choose a new one",
  at: again,
}))

// once its block has ended, it can be made again
export const madeAgain = fine({}, () => `
    ${ITEM}
    behaviour b() {
      for item(x) in all(item) {}
      for item(x) in all(item) {}
      assert some(for item(x) in all(item)) and none(for item(x) in all(item))
    }
`)

// wherever the pattern is defined
export const namedAsPattern = mistake({ name: fc.constantFrom('flag', 'Digit'), of: fc.constantFrom((n: string) => `behaviour b(${n}: nat) {}`, (n: string) => `pattern p(${n}: nat) is <p data-n={${n}} />`, (n: string) => `pattern P(${n}: nat) is nat(max: ${n})`, (n: string) => `behaviour b() { ${n} := all(<p />) }`, (n: string) => `behaviour b() { for item(x: ${n}) in all(item) {} }`, (n: string) => `behaviour b() { for ${n} in all(1 | 2) {} }`) }, ({ name, of }) => ({
  spec: `
    ${ITEM}
    ${of(name)}
    pattern flag is <b />
    pattern Digit is nat(max: 9)
  `,
  message: `\`${name}\` is a pattern, so a variable can't have its name`,
  at: of(name),
}))

// tags and attributes are the page's words
export const pageWords = fine({}, () => `
    pattern flag is <flag flag="1" />
    behaviour b(x: nat) {
      assert none(<flag x={x} where />)
      click flag
    }
`)

// ---- `value` is the thing a pattern matches --------------------------------------------------

export const valueTwice = mistake({}, () => ({
  spec: `
    pattern P(value, value) is nat
  `,
  message: 'parameter `value` is declared twice',
  at: 'pattern P(value, value) is nat',
}))

// which is the element here, and there's nothing to say about that
export const valueOfElement = mistake({}, () => ({
  spec: `
    pattern key(digit: nat, value) is <b data-key={digit} />
  `,
  message: "`value` is the element here, so it can't be listed",
  at: 'pattern key(digit: nat, value) is <b data-key={digit} />',
}))

export const valueOfElementInWhere = mistake({}, () => ({
  spec: `
    pattern key(digit: nat)
      where value == 3
      is <b data-key={digit} />
  `,
  message: "`value` is the element here, and a pattern's `where` is only about values",
  at: 'where value == 3',
}))

// a behaviour doesn't match anything, so there it's a name like any other
export const valueOfBehaviour = fine({}, () => `
    behaviour b(value: nat) {
      assert value == 3
    }
`)
