import fc from 'fast-check'
import { runs } from './runs.ts'

const ITEM = 'pattern item(x: nat) is <i data-x={x} />'

// ---- how many elements match ---------------------------------------------------------

export const some = runs({ n: fc.integer({ min: 1, max: 4 }) }, ({ n }) => ({
  spec: `
    behaviour b() {
      assert some(<i />)
    }
  `,
  page: '<i></i>'.repeat(n),
  out: 'passes',
}))

export const someFails = runs({}, () => ({
  spec: `
    behaviour b() {
      assert some(<i />)
    }
  `,
  page: '<b></b>',
  out: { message: 'assert failed', at: 'assert some(<i />)', in: ['b()'] },
}))

export const none = runs({}, () => ({
  spec: `
    behaviour b() {
      assert none(<i />)
    }
  `,
  page: '<b></b>',
  out: 'passes',
}))

export const noneFails = runs({ n: fc.integer({ min: 1, max: 4 }) }, ({ n }) => ({
  spec: `
    behaviour b() {
      assert none(<i />)
    }
  `,
  page: '<i></i>'.repeat(n),
  out: { message: 'assert failed', at: 'assert none(<i />)', in: ['b()'] },
}))

export const len = runs({ n: fc.nat(4), m: fc.nat(4) }, ({ n, m }) => ({
  spec: `
    behaviour b() {
      assert len(<i />) == ${n}
      assert len(<i /> | <b />) == ${n} + ${m}
      assert len(<i />) == len(<u />)
    }
  `,
  page: `
    ${'<i></i>'.repeat(n)}
    ${'<b></b>'.repeat(m)}
    ${'<u></u>'.repeat(n)}
  `,
  out: 'passes',
}))

// too few, or too many
export const lenFails = runs({ n: fc.integer({ min: 1, max: 4 }), off: fc.constantFrom(-1, 1) }, ({ n, off }) => ({
  spec: `
    behaviour b() {
      assert len(<i />) == ${n}
    }
  `,
  page: '<i></i>'.repeat(n + off),
  out: { message: 'assert failed', at: `assert len(<i />) == ${n}`, in: ['b()'] },
}))

// all of them have to hold
export const andFails = runs({}, () => ({
  spec: `
    behaviour b() {
      assert some(<i />) and some(<b />)
    }
  `,
  page: '<i></i>',
  out: { message: 'assert failed', at: 'assert some(<i />) and some(<b />)', in: ['b()'] },
}))

// ---- comparing values ------------------------------------------------------------------

export const compare = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    behaviour b(x: nat, y: nat)
      where some(<i data-x={x} data-y={y} />)
    {
      assert x == ${n}
      assert x != y
      assert y == x + 1
      assert 2 * (x + 1) == 2 * y
    }
  `,
  page: `<i data-x="${n}" data-y="${n + 1}"></i>`,
  out: 'passes',
}))

export const compareFails = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    behaviour b(x: nat)
      where some(<i data-x={x} />)
    {
      assert x != ${n}
    }
  `,
  page: `<i data-x="${n}"></i>`,
  out: { message: 'assert failed', at: `assert x != ${n}`, in: [`b(x: ${n})`] },
}))

// every value is a text, so it doesn't matter how it's written in the spec
export const compareTexts = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    behaviour b(x: nat, t: text)
      where some(<i data-x={x} data-t={t} />)
    {
      assert x == t
      assert x == "${n}"
      assert t == ${n}
      assert t != "0${n}"
    }
  `,
  page: `<i data-x="${n}" data-t="${n}"></i>`,
  out: 'passes',
}))

// a value is what it was when it was read
export const compareAfter = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    ${ITEM}
    behaviour b(x: nat)
      where some(item(x))
    {
      click item(x)
      assert x == ${n}
      assert some(item(x: x + 1))
    }
  `,
  page: `<i data-x="${n}" onclick="this.dataset.x = ${n + 1}">go</i>`,
  out: 'passes',
}))

// equal when they are in every place, and different when they aren't in any one
export const tuples = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    behaviour b(x: nat, y: nat)
      where some(<i data-x={x} data-y={y} />)
    {
      assert (x, y) == (${n}, ${n + 1})
      assert (x, y) != (${n}, ${n})
      assert (x, y) != (y, x)
    }
  `,
  page: `<i data-x="${n}" data-y="${n + 1}"></i>`,
  out: 'passes',
}))

export const tuplesFail = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    behaviour b(x: nat, y: nat)
      where some(<i data-x={x} data-y={y} />)
    {
      assert (x, y) == (${n}, ${n})
    }
  `,
  page: `<i data-x="${n}" data-y="${n + 1}"></i>`,
  out: { message: 'assert failed', at: `assert (x, y) == (${n}, ${n})`, in: [`b(x: ${n}, y: ${n + 1})`] },
}))

// a text can be calculated with if it's a number
export const calculate = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    behaviour b(t: text)
      where some(<i data-t={t} />)
    {
      assert t + 1 == ${n + 1}
    }
  `,
  page: `<i data-t="${n}"></i>`,
  out: 'passes',
}))

export const calculateFails = runs({ t: fc.constantFrom('abc', '', '03', '3.0', 'true') }, ({ t }) => ({
  spec: `
    behaviour b(t: text)
      where some(<i data-t={t} />)
    {
      assert t + 1 == 4
    }
  `,
  page: `<i data-t="${t}"></i>`,
  out: { message: `arithmetic needs numbers, got "${t}"`, at: 'assert t + 1 == 4', in: [`b(t: "${t}")`] },
}))

// ---- whether a value fits a pattern -------------------------------------------------------

export const fits = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    pattern Small is nat(max: ${n})
    behaviour b(t: text)
      where some(<i data-t={t} />)
        and Small(value: t)
    {
      assert t == ${n}
    }
  `,
  page: `
    <i data-t="${n}"></i>
    <i data-t="${n + 1}"></i>
    <i data-t="a"></i>
  `,
  out: 'passes',
}))

// -1 isn't a nat: it's only false
export const fitsComputed = runs({}, () => ({
  spec: `
    ${ITEM}
    behaviour b(x: nat)
      where some(item(x))
        and nat(value: x - 1)
    {}
  `,
  page: '<i data-x="0"></i>',
  out: 'never',
}))

// ---- for: the elements whose values pass ------------------------------------------------------

export const someFor = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    ${ITEM}
    behaviour b() {
      assert some(for item(x) in all(item) where x == ${n})
      assert none(for item(x) in all(item) where x == ${n + 2})
    }
  `,
  page: `
    <i data-x="${n}"></i>
    <i data-x="${n + 1}"></i>
  `,
  out: 'passes',
}))

// the `where` can ask about the rest of the page
export const noneFor = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    ${ITEM}
    behaviour b() {
      assert none(
        for item(x) in all(item)
          where none(<b data-x={x} />)
      )
    }
  `,
  page: `
    <i data-x="${n}"></i>
    <i data-x="${n + 1}"></i>
    <b data-x="${n}"></b>
    <b data-x="${n + 1}"></b>
  `,
  out: 'passes',
}))

// it's elements that are counted, not their values
export const lenFor = runs({ n: fc.nat(), times: fc.integer({ min: 1, max: 4 }) }, ({ n, times }) => ({
  spec: `
    ${ITEM}
    behaviour b() {
      assert len(for item(x) in all(item) where x == ${n}) == ${times}
    }
  `,
  page: `
    ${`<i data-x="${n}"></i>`.repeat(times)}
    <i data-x="${n + 1}"></i>
  `,
  out: 'passes',
}))

export const forDoesNotFit = runs({ n: fc.nat(), other: fc.constantFrom('<i></i>', '<i data-x="a"></i>') }, ({ n, other }) => ({
  spec: `
    ${ITEM}
    behaviour b() {
      assert some(for item(x) in all(<i />))
    }
  `,
  page: `
    <i data-x="${n}"></i>
    ${other}
  `,
  out: { message: "an element in all(...) doesn't fit <i data-x={x} />", at: 'assert some(for item(x) in all(<i />))', in: ['b()'] },
}))

// ---- for through values: those that pass, whether or not they're on the page ---------------------

export const lenValues = runs({ n: fc.nat(3) }, ({ n }) => ({
  spec: `
    ${ITEM}
    behaviour b() {
      assert len(for x in all(nat(max: 3))) == 4
      assert len(for x in all(nat(max: 3)) where none(item(x))) == 3
      assert some(for x in all(nat(max: 3)) where some(item(x)))
      assert none(for x in all(nat(max: 3)) where some(item(x)) and x != ${n})
    }
  `,
  page: `
    <i data-x="${n}"></i>
    <i data-x="9"></i>
  `,
  out: 'passes',
}))
