// The lines that every declaration has, and what was never checked.

import { reports } from './reports.ts'

// ---- a line each, with how often it held ---------------------------------------------

// an invariant is checked on page load, and after every action
export const passes = reports({}, () => ({
  spec: `
    invariant one() {
      assert some(<p />)
    }
    behaviour click_it() {
      click <p />
    }
  `,
  page: '<p>x</p>',
  out: `
    invariants
      ✓ one ×42

    behaviours
      ✓ click_it ×40

    2 walks, 40 steps, seed 1
  `,
}))

export const oneWalk = reports({}, () => ({
  spec: `
    behaviour b() {}
  `,
  page: '',
  options: { walks: 1, steps: 1, seed: 7 },
  out: `
    behaviours
      ✓ b ×1

    1 walk, 1 step, seed 7
  `,
}))

// each walk starts with another one, so `called` also gets to its end inside `caller`
export const countsCalls = reports({}, () => ({
  spec: `
    behaviour caller() {
      called()
    }
    behaviour called() {}
  `,
  page: '',
  options: { steps: 1 },
  out: `
    behaviours
      ✓ caller ×1
      ✓ called ×2

    2 walks, 2 steps, seed 1
  `,
}))

// ---- listed values: one line, with the worst of them ---------------------------------

export const listed = reports({}, () => ({
  spec: `
    behaviour b(key: "up" | "down", on: bool) {}
  `,
  page: '',
  out: `
    behaviours
      ✓ b ×40

    2 walks, 40 steps, seed 1
  `,
}))

export const listedNever = reports({}, () => ({
  spec: `
    behaviour b(key: "up" | "down")
      where key == "up"
    {}
  `,
  page: '',
  out: `
    behaviours
      ? b ×40

    never checked
      ? b(key: "down")

    2 walks, 40 steps, seed 1
  `,
}))

export const listedFails = reports({}, () => ({
  spec: `
    behaviour b(key: "up" | "down" | "left")
      where key != "left"
    {
      assert key == "up"
    }
  `,
  page: '',
  options: { steps: 1 },
  out: `
    behaviours
      ✗ b ×1

    failed
      assert failed
        at app.fdl:4: assert key == "up"
        in b(key: "down")
        after 1 step. The last one fails:
          b(key: "down")
        rerun: npx tsx src/cli.ts app.fdl app.html --seed 1 --walks 1 --steps 1

    never checked
      ? b(key: "left")

    2 walks, 2 steps, seed 1
  `,
}))

// ---- never checked -----------------------------------------------------------------------

export const neverChecked = reports({}, () => ({
  spec: `
    behaviour b()
      where some(<b />)
    {}
    invariant i()
      where some(<i />)
    {
      assert none(<p />)
    }
  `,
  page: '<p>x</p>',
  out: `
    invariants
      ? i ×0

    behaviours
      ? b ×0

    never checked
      ? i
      ? b

    2 walks, 0 steps, seed 1
  `,
}))

// `called` is never picked itself here, and being called is enough
export const onlyCalled = reports({}, () => ({
  spec: `
    behaviour caller() {
      called(n: 1)
    }
    behaviour called(n: nat)
      where some(<p data-n={n} />)
    {}
  `,
  page: '<p data-n="1">x</p>',
  options: { walks: 1, steps: 1, seed: 2 },
  out: `
    behaviours
      ✓ caller ×1
      ✓ called ×1

    1 walk, 1 step, seed 2
  `,
}))
