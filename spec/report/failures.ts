// What a failure says.

import fc from 'fast-check'
import { reports } from './reports.ts'

// ---- where it was ------------------------------------------------------------------------

// the line, what it was in the middle of, the steps, and the command that runs them again
export const failed = reports({}, () => ({
  spec: `
    behaviour b(x: nat)
      where some(<i data-x={x} />)
    {
      within <div /> {
        for n in all(1 | 2) {
          assert n == x
        }
      }
    }
  `,
  page: '<div><i data-x="1"></i></div>',
  out: `
    behaviours
      ✗ b ×0

    failed
      assert failed
        at app.fdl:6: assert n == x
        in b(x: 1)
        in within <div />
        in for 2 in all(1 | 2)
        after 1 step. The last one fails:
          b(x: 1)
        rerun: npx tsx src/cli.ts app.fdl app.html --seed 1 --walks 1

    2 walks, 2 steps, seed 1
  `,
}))

// it fails what it broke, and the behaviour that broke it
export const brokenInvariant = reports({}, () => ({
  spec: `
    invariant fine() {
      assert some(<p />)
    }
    invariant i() {
      assert none(<b />)
    }
    behaviour b() {
      click <p />
    }
  `,
  page: `<p onclick="this.innerHTML = '<b></b>'">x</p>`,
  out: `
    invariants
      ✓ fine ×4
      ✗ i ×2

    behaviours
      ✗ b ×0

    failed
      assert failed
        at app.fdl:5: assert none(<b />)
        in b()
        in i(), after click (line 8)
        after 1 step. The last one fails:
          b()
        rerun: npx tsx src/cli.ts app.fdl app.html --seed 1 --walks 1

    2 walks, 2 steps, seed 1
  `,
}))

// nothing was done yet, so there are no steps
export const brokenOnLoad = reports({}, () => ({
  spec: `
    invariant i() {
      assert none(<p />)
    }
    behaviour b() {}
  `,
  page: '<p>x</p>',
  out: `
    invariants
      ✗ i ×0

    behaviours
      ? b ×0

    failed
      assert failed
        at app.fdl:2: assert none(<p />)
        in i(), on page load
        rerun: npx tsx src/cli.ts app.fdl app.html --seed 1 --walks 1

    never checked
      ? b

    2 walks, 0 steps, seed 1
  `,
}))

// ---- each failure once -------------------------------------------------------------------------

// `caller` and `called` fail on the same line: the one with the fewest calls inside each other is enough
export const shownOnce = reports({}, () => ({
  spec: `
    behaviour caller() {
      called()
    }
    behaviour called() {
      assert none(<p />)
    }
  `,
  page: '<p>x</p>',
  out: `
    behaviours
      ✗ caller ×0
      ✗ called ×0

    failed
      assert failed
        at app.fdl:5: assert none(<p />)
        in called()
        after 1 step. The last one fails:
          called()
        rerun: npx tsx src/cli.ts app.fdl app.html --seed 1 --walks 1

    2 walks, 2 steps, seed 1
  `,
}))

export const twoFailures = reports({}, () => ({
  spec: `
    behaviour a() {
      assert none(<p />)
    }
    behaviour b() {
      assert none(<p>x</p>)
      click <b />
    }
  `,
  page: '<p>y</p>',
  out: `
    behaviours
      ✗ a ×0
      ✗ b ×0

    failed
      assert failed
        at app.fdl:2: assert none(<p />)
        in a()
        after 1 step. The last one fails:
          a()
        rerun: npx tsx src/cli.ts app.fdl app.html --seed 2 --walks 1
      expected exactly 1 element matching <b />, found 0
        at app.fdl:6: click <b />
        in b()
        after 1 step. The last one fails:
          b()
        rerun: npx tsx src/cli.ts app.fdl app.html --seed 1 --walks 1

    2 walks, 2 steps, seed 1
  `,
}))

// ---- the steps ------------------------------------------------------------------------------------

// only the steps it takes: `look` changes nothing, so it's left out
export const shrunk = reports({}, () => ({
  spec: `
    behaviour add(n: nat)
      where some(<button data-n={n} />)
    {
      click <button />
      assert none(<button data-n="3" />)
    }
    behaviour look() {}
  `,
  page: '<button data-n="0" onclick="this.dataset.n++">x</button>',
  options: { walks: 1 },
  out: `
    behaviours
      ✗ add ×2
      ✓ look ×3

    failed
      assert failed
        at app.fdl:5: assert none(<button data-n="3" />)
        in add(n: 2)
        after 3 steps, shrunk from 6. The last one fails:
          add(n: 0)
          add(n: 1)
          add(n: 2)
        rerun: npx tsx src/cli.ts app.fdl app.html --seed 1 --walks 1

    1 walk, 6 steps, seed 1
  `,
}))

// a made-up text is named after its parameter, if it fails all the same
export const shortNames = reports({ type: fc.constantFrom('text', 'rawstring') }, ({ type }) => ({
  spec: `
    behaviour b(title: ${type}) {
      type title <input />
      assert none(<input />)
    }
  `,
  page: '<input>',
  out: `
    behaviours
      ✗ b ×0

    failed
      assert failed
        at app.fdl:3: assert none(<input />)
        in b(title: "title 1")
        after 1 step. The last one fails:
          b(title: "title 1")
        rerun: npx tsx src/cli.ts app.fdl app.html --seed 1 --walks 1

    2 walks, 2 steps, seed 1
  `,
}))

// ---- running it again --------------------------------------------------------------------------------

// with the seed of its walk, and the steps when they aren't 20. What a shell would split is quoted
export const rerun = reports(
  { seed: fc.nat(1000), steps: fc.integer({ min: 1, max: 19 }), files: fc.constantFrom(['it works.fdl', "'it works.fdl'"], ["it's.fdl", "'it'\\''s.fdl'"], ['specs/a-b.fdl', 'specs/a-b.fdl']) },
  ({ seed, steps, files: [file, quoted] }) => ({
    spec: `
    behaviour b() {
      assert none(<p />)
    }
  `,
    page: '<p>x</p>',
    options: { seed, steps },
    files: [file, 'app.html'],
    out: `
    behaviours
      ✗ b ×0

    failed
      assert failed
        at ${file}:2: assert none(<p />)
        in b()
        after 1 step. The last one fails:
          b()
        rerun: npx tsx src/cli.ts ${quoted} app.html --seed ${seed} --walks 1 --steps ${steps}

    2 walks, 2 steps, seed ${seed}
  `,
  }),
)

// ---- what the app did wrong by itself --------------------------------------------------------------------

const BROKEN = (notes: string[]) => `
    behaviours
      ✗ b ×0

    failed
      assert failed
        at app.fdl:3: assert some(<p>done</p>)
        in b()
${notes.map((note) => `        ${note}\n`).join('')}        after 1 step. The last one fails:
          b()
        rerun: npx tsx src/cli.ts app.fdl app.html --seed 1 --walks 1

    2 walks, 2 steps, seed 1
  `
const CLICK = `
    behaviour b() {
      click <p />
      assert some(<p>done</p>)
    }
  `

// errors that nothing in the app caught, often why it fails
export const pageErrors = reports(
  {
    of: fc.constantFrom<[page: string, errors: string[]]>(
      [`<p onclick="done()">x</p>`, ['Uncaught ReferenceError: done is not defined']],
      [`<script>start()</script><p>x</p>`, ['Uncaught ReferenceError: start is not defined']],
      [`<script>start()</script><p onclick="throw new Error('no')">x</p>`, ['Uncaught ReferenceError: start is not defined', 'Uncaught Error: no']],
      [`<p onclick="try { done() } catch {}">x</p>`, []],
    ),
  },
  ({ of: [page, errors] }) => ({ spec: CLICK, page, out: BROKEN(errors.map((e) => `page error: ${e}`)) }),
)

// the mouse isn't a real one, so nothing matches `:hover`
const HOVER = "note: the app's script looked for `:hover`, which the runner can't set. It has to use mouse or pointer events"
export const looksForHover = reports({ look: fc.constantFrom(`this.matches(':hover')`, `this.closest('p:hover')`, `document.querySelector('p:hover')`, `document.body.querySelectorAll(':hover')`) }, ({ look }) => ({
  spec: CLICK,
  page: `<p onclick="${look}">x</p>`,
  out: BROKEN([HOVER]),
}))

// (the name of a class)
export const classWithHover = reports({}, () => ({
  spec: CLICK,
  page: String.raw`<p onclick="this.matches('.md\\:hover')">x</p>`,
  out: BROKEN([]),
}))
