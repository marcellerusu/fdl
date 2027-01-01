// The debugger, driven like a user: Playwright's keyboard and mouse send the events a real one does.

import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import type { Browser, Page } from 'playwright'
import { load, openRunner } from '../src/browser.ts'
import type { debug } from '../src/debug.ts'
import { compile } from '../src/lang/compile.ts'

// a list that a button adds to, and a listener of its own before any of the app's others
const HTML = `<!doctype html><body><input><button>add</button><ul></ul><script>
  const input = document.querySelector('input')
  document.querySelector('button').onclick = () => {
    const li = document.createElement('li')
    li.textContent = input.value
    document.querySelector('ul').append(li)
    input.value = ''
  }
  window.addEventListener('keydown', (e) => (document.body.dataset.key = e.key), true)
</script></body>`
const SPEC = `behaviour add(s: text) {
  type s <input />
  click <button>add</button>
  assert some(<li>{s}</li>)
}
behaviour never() where some(<p />) {}
pattern item(s: text) is <li>{s}</li>
pattern adder is <button>add</button>
pattern para is <p />`

let browser: Browser
let page: Page
before(async () => {
  ;({ browser, page } = await load('./debug.ts', true))
  await page.setViewportSize({ width: 1720, height: 840 })
  await page.evaluate((args) => (globalThis as unknown as { runner: { debug: typeof debug } }).runner.debug(...args), [SPEC, 'a.fdl', HTML, 1, 2] as Parameters<typeof debug>)
})
after(() => browser.close())

const app = () => page.frameLocator('iframe')
const input = () => app().locator('input')

test('the app is paused at its step, and nothing the user does reaches it, not even a listener it added first', async () => {
  await page.getByText('paused at step 2 · click to interact').waitFor()
  assert.equal(await app().locator('li').count(), 2)
  await input().focus()
  await page.keyboard.type('xyz')
  assert.equal(await input().inputValue(), '')
  assert.equal(await app().locator('body').getAttribute('data-key'), null)
})

test('clicking the app detaches it, which the panel shows, and then the app can be used', async () => {
  const box = (await input().boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2) // on the overlay
  await page.getByText('detached: the app may have changed since step 2.').waitFor()
  assert.equal(await page.getByText('paused at step 2').isVisible(), false)
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2) // on the app now
  await page.keyboard.type('xyz')
  assert.equal(await input().inputValue(), 'xyz')
})

test('going back to the step replays it in a fresh app, paused again', async () => {
  await page.getByRole('button', { name: 'back to step 2' }).click()
  await page.getByText('paused at step 2 · click to interact').waitFor()
  assert.equal(await input().inputValue(), '')
  assert.equal(await app().locator('li').count(), 2)
  assert.equal(await page.getByText('detached').count(), 0)
})

test('choosing another step pauses the app there', async () => {
  await page.getByText('0  page load').click()
  await page.getByText('paused at step 0 · click to interact').waitFor()
  assert.equal(await app().locator('li').count(), 0)
})

const step = (k: number) => page.locator('li.step').filter({ hasText: new RegExp(`^${k}\\s`) })
/** a tab under the exploration's steps */
const tab = (name: string) => page.getByRole('tab', { name, exact: true })

test('exploring from a step opens a tab, and lists the behaviours that can run after it', async () => {
  await step(1).hover()
  await step(1).getByRole('button', { name: 'explore' }).click()
  await page.getByText('paused at step 1 · click to interact').waitFor()
  assert.equal(await tab('behaviours').getAttribute('aria-selected'), 'true')
  assert.equal(await page.getByText('add(s)', { exact: true }).isVisible(), true)
  // the seed's steps after it aren't part of the exploration
  assert.equal(await step(2).count(), 0)
  // what can't run is folded
  assert.equal(await page.getByText('never()', { exact: true }).count(), 0)
  await page.getByRole('button', { name: "▸ can't run (1)" }).click()
  assert.equal(await page.getByText('never()', { exact: true }).isVisible(), true)
  // the tab says where it starts
  await page.locator('.tab').filter({ hasText: 'exploration' }).hover()
  // (a walk that passes isn't shrunk, so its strings keep their random values)
  assert.equal(await page.getByText(/^from step 1: add\(s: ".+"\)$/).isVisible(), true)
})

test(`the patterns tab lists the spec's patterns, folds those that match nothing, and stays chosen when the step changes`, async () => {
  await tab('patterns').click()
  assert.equal(await page.getByText('item(s)', { exact: true }).isVisible(), true)
  assert.equal(await page.getByText('adder()', { exact: true }).isVisible(), true)
  assert.equal(await page.getByText('add(s)', { exact: true }).count(), 0)
  // there's no <p>
  assert.equal(await page.getByText('para()', { exact: true }).count(), 0)
  await page.getByRole('button', { name: '▸ matches nothing (1)' }).click()
  assert.equal(await page.getByText('para()', { exact: true }).isVisible(), true)
  await step(0).click()
  await page.getByText('paused at step 0 · click to interact').waitFor()
  assert.equal(await tab('patterns').getAttribute('aria-selected'), 'true')
  assert.equal(await page.getByText('item(s)', { exact: true }).isVisible(), true)
  await step(1).click()
  await tab('behaviours').click()
  assert.equal(await page.getByText('add(s)', { exact: true }).isVisible(), true)
})

test('exploring from another step asks before closing the exploration', async () => {
  // (only from the seed's steps)
  assert.equal(await page.getByRole('button', { name: 'explore' }).count(), 0)
  await page.locator('.tab').filter({ hasText: 'seed' }).click()
  await step(0).hover()
  await step(0).getByRole('button', { name: 'explore' }).click()
  await page.getByText('Close the exploration from step 1 and explore from step 0?').waitFor()
  await page.getByRole('button', { name: 'cancel' }).click()
  assert.equal(await page.getByText('Close the exploration').count(), 0)
  await page.locator('.tab').filter({ hasText: 'exploration' }).click()
  await tab('behaviours').waitFor()
})

test(`closing the exploration goes back to the seed's steps`, async () => {
  await page.locator('.tab').filter({ hasText: 'exploration' }).hover()
  await page.getByRole('button', { name: 'close the exploration' }).click()
  assert.equal(await page.locator('.tab').count(), 0)
  assert.equal(await step(2).count(), 1)
  assert.equal(await page.getByRole('tab').count(), 0)
})

test(`dragging the panel's edge resizes it, and the app is drawn smaller to fit, at its own size`, async () => {
  const panelWidth = () => page.locator('aside').evaluate((e) => e.getBoundingClientRect().width)
  assert.equal(await panelWidth(), 560)
  const box = (await page.getByRole('separator', { name: 'resize the panel' }).boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + 100)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 - 200, box.y + 100, { steps: 5 })
  await page.mouse.up()
  assert.equal(await panelWidth(), 760)
  const frame = await page.locator('iframe').evaluate((f) => [f.getBoundingClientRect().width, (f as HTMLElement).offsetWidth])
  assert.deepEqual(frame, [1720 - 760, 1280 + 4]) // drawn in the room left; laid out at 1280, with its border
  await page.getByText(/^paused at step \d+ · click to interact$/).waitFor()
})

// ---- what the panel shows, asked for directly ------------------------------------------------

describe('without the panel', () => {
  let runner: Awaited<ReturnType<typeof openRunner>>
  before(async () => void (runner = await openRunner()))
  after(() => runner.close())

  // a list that a button adds to. Clicking an item is meant to do nothing, but with 3 or more it removes the item
  const LIST = `<input><button onclick="const li = document.createElement('li'); li.textContent = document.querySelector('input').value; li.onclick = () => document.querySelectorAll('li').length >= 3 && li.remove(); document.querySelector('ul').append(li)">add</button><ul></ul>`
  const ADD = `behaviour add(s: text) {
    type s <input />
    click <button>add</button>
    assert some(<li>{s}</li>)
  }`
  const CLICK_ITEM = `behaviour click_item(s: text) where some(<li>{s}</li>) and len(<li>{s}</li>) == 1 {
    click <li>{s}</li>
    assert some(<li>{s}</li>)
  }`

  test(`the debugger steps through the walk the report shows, and only its last step fails`, async () => {
    const html = `<!doctype html><body>${LIST}</body>`
    const [report] = (await runner.run(ADD + CLICK_ITEM, 'a.fdl', html, { walks: 1, steps: 20, seed: 7 })).results[1].failures
    const debugged = await runner.page.evaluate(([src, html]) => {
      const walk = (globalThis as any).runner.debugWalk(src, 'a.fdl', html, 7, 20)
      const stops = walk.calls.map((_: string, k: number) => walk.at(k + 1)).map(({ app, failure, problem }: any) => (app.close(), { failure, problem }))
      return { calls: walk.calls, stops }
    }, [ADD + CLICK_ITEM, html])
    assert.deepEqual(debugged.calls, report.walk.calls)
    const last = debugged.stops.pop()
    assert.deepEqual(debugged.stops, debugged.stops.map(() => ({ failure: undefined, problem: undefined })))
    assert.deepEqual([last.failure.message, last.failure.where, last.failure.steps], [report.message, report.where, report.steps])
  })

  test('the debugger lists the behaviours that can run, leaving out the parts of `where` that read a text or nat', async () => {
    const spec = ADD + CLICK_ITEM + `
      behaviour add_new(s: text) where none(<li>{s}</li>) and some(<button>add</button>) { type s <input /> }
      behaviour count(n: nat(min: 1, max: 3)) where len(<li />) == n {}
      behaviour flagged(on: bool) where on == true {}
      behaviour never(on: bool) where on == true and on == false {}`
    const listed = (body: string) =>
      runner.page.evaluate(([src, html]) => {
        const stop = (globalThis as any).runner.debugWalk(src, 'a.fdl', html, 7, 0).at(0)
        const all = stop.behaviours()
        stop.app.close()
        return all.filter((b: any) => b.can).map((b: any) => b.name)
      }, [spec, `<!doctype html><body>${body}</body>`])
    // no items: nothing to click or count. add_new's `none(...)` reads what would be typed, so it's left out
    assert.deepEqual(await listed(LIST), ['add(s)', 'add_new(s)', 'flagged(on)'])
    assert.deepEqual(await listed(LIST.replace('<ul></ul>', '<ul><li>x</li></ul>')), ['add(s)', 'click_item(s)', 'add_new(s)', 'count(n)', 'flagged(on)'])
  })

  test('the debugger lists the patterns, and which match nothing: one with a typed input may match, as nothing is typed yet', async () => {
    const spec = ADD + `
      pattern item(s: text) is <li>{s}</li>
      pattern near(n: nat) is <li data-n={nat(min: n - 1, max: n + 1)} />
      pattern flag(on: bool) is <p data-on={on} />
      pattern adder is <button>add</button>`
    const listed = (body: string) =>
      runner.page.evaluate(([src, html]) => {
        const stop = (globalThis as any).runner.debugWalk(src, 'a.fdl', html, 7, 0).at(0)
        const all = stop.patterns()
        stop.app.close()
        return all.map((p: any) => `${p.name} ${p.matches}`)
      }, [spec, `<!doctype html><body>${body}</body>`])
    assert.deepEqual(await listed(LIST), ['item(s) false', 'near(n) true', 'flag(on) false', 'adder() true'])
    assert.deepEqual(await listed(LIST.replace('<ul></ul>', '<ul><li>x</li></ul><p data-on="true"></p>')), ['item(s) true', 'near(n) true', 'flag(on) true', 'adder() true'])
  })

  test('an exploration goes on after a step that fails, and a step is made from the values chosen and typed', async () => {
    const html = `<!doctype html><body>${LIST}</body>`
    const r = await runner.page.evaluate(([src, html]) => {
      const walk = (globalThis as any).runner.debugWalk(src, 'a.fdl', html, 7, 20)
      const n = walk.steps.length // its last step fails
      const start = walk.at(0)
      const made = start.behaviours().find((b: any) => b.name === 'add(s)').make({}, { s: 'typed' })
      start.app.close()
      const stop = walk.at(n + 1, [...walk.steps, made])
      stop.app.close()
      return { n, failed: stop.failed, failure: stop.failure, made: walk.text(made) }
    }, [ADD + CLICK_ITEM, html])
    assert.deepEqual([r.failed, r.failure, r.made], [[r.n], undefined, 'add(s: "typed")'])
  })
})

// what the panel asks for: a field for what can't be read off the page, a list for what can only be a few things
describe('the parameters of a pattern', () => {
  const ITEM = 'pattern item(x: nat, done: bool) is <i data-x={x} data-done={done} />'
  const params = (pattern: string) => compile(`${ITEM} pattern p${pattern}`).p.params.map((p: { name: string; kind: string }) => `${p.name}: ${p.kind}`)

  test('read off the page', () => {
    assert.deepEqual(params('(x: nat, done: bool) is item(x, done)'), ['x: page', 'done: page'])
    assert.deepEqual(params('(x: nat(min: 1, max: y), y: nat) is <i data-x={x} data-y={y} />'), ['x: page', 'y: page'])
  })
  test('not when it goes through arithmetic, or only some of a | b', () => {
    assert.deepEqual(params('(x: nat, done: bool) is item(x: x + 1, done)'), ['x: nat', 'done: page'])
    assert.deepEqual(params('(x: nat, done: bool) is item(x) | item(done)'), ['x: nat', 'done: listed'])
  })
  test('not in a pattern that calls itself', () => {
    assert.deepEqual(params('(x: nat) is item(x) | p(x: a) for item(x: a) in all(item(x: x + 1))'), ['x: nat'])
  })
  test('not when nothing uses it', () => {
    assert.deepEqual(params('(n: nat) is <b />'), ['n: nat'])
    assert.deepEqual(params(' is <b />'), [])
  })
})
