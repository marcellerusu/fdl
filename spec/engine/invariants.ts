import fc from 'fast-check'
import { runs } from './runs.ts'

const FINE = `
    invariant fine(x: nat)
      where some(<i data-x={x} />)
    {
      assert none(<i data-x={x} data-bad />)
    }
`

export const holds = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    behaviour act() {
      click <button />
    }
    ${FINE}
  `,
  page: `
    <i data-x="${n}"></i>
    <i data-x="${n + 1}"></i>
    <button>go</button>
  `,
  out: 'passes',
}))

export const aboutNothing = runs({}, () => ({
  spec: `
    behaviour act() {
      click <button />
    }
    ${FINE}
  `,
  page: `
    <i data-x="a"></i>
    <button>go</button>
  `,
  out: 'never',
}))

// it's about every match, not one of them
export const brokenOnLoad = runs({ n: fc.nat(), good: fc.integer({ min: 1, max: 4 }) }, ({ n, good }) => ({
  spec: `
    behaviour act() {
      click <button />
    }
    ${FINE}
  `,
  page: `
    ${`<i data-x="${n + 1}"></i>`.repeat(good)}
    <i data-x="${n}" data-bad></i>
    <button>go</button>
  `,
  out: { message: 'assert failed', at: 'assert none(<i data-x={x} data-bad />)', in: [`fine(x: ${n}), on page load`] },
}))

// and it's checked after every action
export const brokenByAction = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    behaviour act() {
      click <button />
    }
    ${FINE}
  `,
  page: `
    <i data-x="${n}" id="it"></i>
    <button onclick="it.dataset.bad = ''">go</button>
  `,
  out: { message: 'assert failed', at: 'assert none(<i data-x={x} data-bad />)', in: ['act()', `fine(x: ${n}), after click (line 2)`] },
}))

// also when the next one would put it right
export const brokenForAMoment = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    behaviour twice() {
      click <button />
      click <button />
    }
    ${FINE}
  `,
  page: `
    <i data-x="${n}" id="it"></i>
    <button onclick="it.toggleAttribute('data-bad')">go</button>
  `,
  out: { message: 'assert failed', at: 'assert none(<i data-x={x} data-bad />)', in: ['twice()', `fine(x: ${n}), after click (line 2)`] },
}))

// it's about the whole page, also after an action in a `within`
export const wholePage = runs({}, () => ({
  spec: `
    behaviour act() {
      within <p /> {
        click <button />
      }
    }
    invariant two() {
      assert len(<button />) == 2
    }
  `,
  page: `
    <p><button>go</button></p>
    <button>go</button>
  `,
  out: 'passes',
}))
