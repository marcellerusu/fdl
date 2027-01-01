// Runs small specs against small pages, in a real browser.

import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { openRunner } from '../src/browser.ts'

const HEADER = `
pattern State is "init" | "open" | "flagged"
pattern cell(x: nat, y: nat, state: State, mine: bool) is
  <any data-x={x} data-y={y} data-state={state} data-is-mine={mine} />
pattern around(x: nat, y: nat, state: State, mine: bool) is
  <any data-x={nat(min: x - 1, max: x + 1)} data-y={nat(min: y - 1, max: y + 1)} data-state={state} data-is-mine={mine} />
`
const cell = (x: number | string, y: number | string, state: string, mine: string) =>
  `<b data-x="${x}" data-y="${y}" data-state="${state}" data-is-mine="${mine}">.</b>`

let runner: Awaited<ReturnType<typeof openRunner>>
before(async () => void (runner = await openRunner()))
after(() => runner.close())

const seed = () => Math.floor(Math.random() * 2 ** 31)
/** `walks` walks of one step each: one behaviour from a fresh app, one that hasn't run yet first. Not shrunk, so a failure has the values it had. */
const run = async (page: string, spec: string, walks = 1) =>
  (await runner.run(HEADER + spec, 'a.fdl', `<!doctype html><body>${page}</body>`, { walks, steps: 1, seed: seed(), shrink: false })).results

/** The conditions that don't hold on the page. */
async function wrong(page: string, conds: string[], patterns = '') {
  const results = await run(page, patterns + conds.map((cond, i) => `behaviour b${i}() { assert ${cond} }`).join('\n'), conds.length)
  return conds.filter((_, i) => !results[i].passed)
}
async function holds(page: string, { yes = [], no = [] }: { yes?: string[]; no?: string[] }, patterns = '') {
  assert.deepEqual(await wrong(page, [...yes, ...no], patterns), no)
}

/** Every set of values a behaviour with these parameters can start with. */
async function reads(page: string, params: string, pattern: string) {
  const [r] = await run(page, `behaviour b(${params}) where some(${pattern}) { assert 1 == 2 }`, 60)
  return [...new Set(r.failures.map((f) => JSON.stringify(f.steps[0].values)))].sort().map((s) => JSON.parse(s))
}

/** Checks that the last behaviour in a spec always passes, never can happen, or always fails with a message. */
async function expect(outcome: 'pass' | 'never' | RegExp, page: string, spec: string, walks = 10) {
  const r = (await run(page, spec, walks)).at(-1)!
  if (outcome === 'pass') assert.deepEqual([r.failures, r.passed > 0], [[], true], spec)
  else if (outcome === 'never') assert.deepEqual([r.failures, r.passed], [[], 0], spec)
  else {
    assert.deepEqual([r.failures.length > 0, r.passed], [true, 0], spec)
    for (const f of r.failures) assert.match(f.message, outcome)
  }
  return r
}

describe('patterns', () => {
  test('tags and attributes', () =>
    holds(`<table><tr><td data-x="1" data-state="open" class="extra"></td></tr></table><p data-label='say "hi" ] \\ there'></p>
      <button disabled>a</button><my-cell><x-b></x-b></my-cell>`, {
      yes: ['some(<any data-state="open" />)', 'some(<td data-state="open" />)', String.raw`some(<any data-label={"say \"hi\" ] \\ there"} />)`,
        'len(<button disabled />) == 1', 'some(<my-cell><x-b /></my-cell>)'],
      no: ['some(<div data-state="open" />)', 'some(<any data-state="init" />)', 'some(<any data-flag="yes" />)', 'some(<button hidden />)'],
    }))

  test('children are descendants at any depth, and the outermost element is the match', () =>
    holds(`<div id="a"><p><b data-m="1"></b><b data-m="1"></b></p></div>`, {
      yes: ['some(<div><b data-m="1" /></div>)', 'len(<div><b /></div>) == 1', 'some(<div><b /></div> & <any id="a" />)'],
      no: ['some(<p><div /></p>)'],
    }))

  test('text is the whole text of the element or of something inside it', async () => {
    for (const inside of ['Save', '\n  Save ', '<i></i>Save', '<b>Sa</b>ve', '<i>Save</i> (3)', 'Save <i>3</i>'])
      await holds(`<button>${inside}</button>`, { yes: ['some(<button>Save</button>)'] })
    for (const inside of ['Save as', 'save', 'Unsaved', '']) await holds(`<button>${inside}</button>`, { no: ['some(<button>Save</button>)'] })
  })

  test('a string as text matches exactly, spaces and line breaks too', async () => {
    const strings = ['Buy milk', 'Buy    milk', ' Buy milk '].map((s) => `some(<p>{"${s}"}</p>)`)
    const [one, four, ends] = strings
    const only = (inside: string, yes: string[]) =>
      holds(`<p>${inside}</p>`, { yes: ['some(<p>Buy milk</p>)', ...yes], no: strings.filter((s) => !yes.includes(s)) })
    for (const inside of ['Buy milk', 'Buy <b>milk</b>', '<b>Buy milk</b> (3)', '<i></i>Buy milk<i></i>!', '<input value="Buy milk">']) await only(inside, [one])
    for (const inside of ['Buy    milk', 'Buy  <b>  milk</b>', '<input value="Buy    milk">']) await only(inside, [four])
    for (const inside of [' Buy milk ', ' <b>Buy milk </b>', '<input value=" Buy milk ">']) await only(inside, [ends])
    for (const inside of ['\n  Buy milk\n', 'Buy\nmilk', ' Buy milk', '  Buy milk ']) await only(inside, [])
    await holds(`<p>Buy\n\tmilk</p>`, { yes: [String.raw`some(<p>{"Buy\n\tmilk"}</p>)`], no: [one] })
    await holds(`<p> </p><i></i>`, { yes: ['some(<p>{" "}</p>)'], no: ['some(<i>{" "}</i>)'] })
    await holds(`<p>a &lt; b</p><i>a &lt; b c</i>`, { yes: ['some(<p>{"a < b"}</p>)'], no: ['some(<i>{"a < b"}</i>)'] })
    await expect(/<p>\{" Buy  milk"\}<\/p>/, '<p>Buy milk</p>', `behaviour b() { click <p>{" Buy  milk"}</p> }`)
  })

  test('a number is the text it is written as, and is written one way', async () => {
    const yes = ['some(<any data-x={3} />)', 'some(<any data-x="3" />)', 'some(<any data-x={nat(min: 2, max: 4)} />)', 'some(<any data-x={1 + 2} />)']
    await holds(`<b data-x="3"></b>`, { yes, no: ['some(<any data-x={nat(min: 4, max: 5)} />)'] })
    for (const other of ['3.0', '03', ' 3', '+3']) await holds(`<b data-x="${other}"></b>`, { no: yes })
    await holds(`<b data-x="1.5"></b><b data-x="2.50"></b><b data-x="-1"></b>`, { yes: ['some(<any data-x={1.5} />)', 'some(<any data-x={0 - 1} />)'], no: ['some(<any data-x={2.5} />)'] })
    for (const bad of ['', 'abc', '0x3', ' 3 ', '1e1', 'Infinity']) await holds(`<b data-x="${bad}"></b>`, { no: ['some(<any data-x={nat(max: 1000)} />)'] })
  })

  test('_ needs a valid value', async () => {
    const any = ['some(cell(x: 0, y: 0))']
    await holds(`<b data-x="0" data-y="0" data-state="init"></b>`, { no: any })
    await holds(cell(0, 0, 'init', 'maybe'), { no: any })
    await holds(cell(0, 0, 'exploded', 'false'), { no: any })
    await holds(cell(0, 0, 'open', 'true'), { yes: any })
  })

  test('&: one element matches every part', async () => {
    await holds(cell(2, 0, 'init', 'false'), {
      yes: ['some(cell(state: "init") & <any data-x={nat(min: 1, max: 3)} />)'],
      no: ['some(cell(state: "init") & <any data-x={nat(min: 3, max: 5)} />)', 'some(cell(state: "open") & <any data-x={2} />)'],
    })
    const both = 'some(<any><span /></any> & <div><i /></div>)'
    for (const page of ['<div><span></span><i></i></div>', '<div><i></i><span></span></div>']) await holds(page, { yes: [both] })
    for (const page of ['<div><i></i></div>', '<div><span></span></div>', '<p><span></span><i></i></p>']) await holds(page, { no: [both] })
  })
})

  test('|: an element matches if it matches any alternative, and counts once', async () => {
    const page = cell(0, 0, 'open', 'false') + cell(1, 0, 'init', 'true') + cell(2, 1, 'flagged', 'true')
    await holds(page, {
      yes: ['len(cell(state: "open") | cell(mine: true)) == 3', 'len(cell(x: 1) | cell(y: 0)) == 2',
        'some(<i /> | cell(state: "flagged"))', 'none(<i /> | cell(state: "open", mine: true))',
        'len(cell(y: 0) | cell(mine: true) & <any data-x="2" />) == 3',
        'len((cell(x: 0) | cell(x: 1)) & cell(mine: true)) == 1',
        'some(<body>{<i /> | cell(x: 2)}</body>)'],
      no: ['some(<i /> | <u />)', 'len(cell(y: 0) | cell(y: 0)) == 4', 'some(<body>{<i /> | <u />}</body>)'],
    })
    await expect(/expected exactly 1 element matching <i \/> \| <u \/>, found 2/, '<i></i><u></u>', `behaviour b() { click <i /> | <u /> }`)
    await expect('pass', '<i></i><b></b>', `behaviour b() { click <i /> | <u /> }`)
  })

  test('several values for an argument: the pattern with each one, as alternatives', async () => {
    const page = cell(0, 0, 'open', 'false') + cell(1, 0, 'init', 'true') + cell(2, 1, 'flagged', 'true')
    await holds(page, {
      yes: ['len(cell(state: "init" | "flagged")) == 2', 'len(cell(state: "open" | "init", mine: true)) == 1',
        'len(cell(x: 0 | 2, y: 0 | 1)) == 2', 'len(cell(x: 1 | 1)) == 1', 'none(cell(state: "open" | "init", y: 1))'],
      no: ['some(cell(state: "open" | "init", x: 2))'],
    })
    assert.deepEqual(await reads(page, 'x: nat, y: nat', 'cell(x, y, state: "init" | "flagged")'), [{ x: '1', y: '0' }, { x: '2', y: '1' }])
  })

  test('a comprehension: what its result matches, for each element whose values pass its where', async () => {
    // x: 0 1 2
    // y0 i o f
    // y1 i i o   (mines at (2, 0) and (0, 1))
    const page = cell(0, 0, 'init', 'false') + cell(1, 0, 'open', 'false') + cell(2, 0, 'flagged', 'true') +
      cell(0, 1, 'init', 'true') + cell(1, 1, 'init', 'false') + cell(2, 1, 'open', 'false')
    const open = 'for cell(x: x1) in all(cell(state: "open"))'
    await holds(page, {
      yes: [
        `len(cell(x: x1) ${open}) == 4`,
        `len(cell(state: "init") ${open}) == 3`, // each element counts once, whichever values gave it
        `len(cell(x: x1, y: y1) for cell(x: x1, y: y1) in all(cell()) where some(cell(x: x1, y: y1, mine: true))) == 2`,
        `len(around(x: x1, y: y1) for cell(x: x1, y: y1) in all(cell(state: "flagged"))) == 4`,
        // the for takes only the pattern right before it
        `len(cell(state: "init") & cell(x: x1) ${open}) == 1`,
        `len(cell(x: 0, y: 0) | cell(x: x1) ${open} where 1 == 2) == 1`,
        `len((cell(x: x1) for cell(x: x1) in all(cell(state: "flagged"))) & cell(state: "open")) == 1`,
        // a comprehension in all(...): its elements, read through the pattern after for
        `len(for cell(x: a) in all(cell(x: x1) ${open}) where a == 2) == 2`,
        `none(cell(x: x1) for cell(x: x1) in all(cell(state: "open")) where some(cell(x: x1, state: "flagged")) and none(cell(x: x1, mine: true)))`,
      ],
      no: [`some(cell(x: x1) ${open} where 1 == 2)`],
    })
    await expect('pass', page, `
      pattern columns_of(state: State) is cell(x: x1) for cell(x: x1) in all(cell(state))
      pattern opened is columns_of(state: "open")
      behaviour b() {
        assert len(columns_of(state: "flagged")) == 2 and len(opened) == 4
        r := all(opened)
        for cell(x: a, y: b) in all(opened) { assert some(cell(x: a, y: b)) }
        assert len(for cell(x: a) in r) == 4
      }`)
  })

  test('a pattern that calls itself: every call it reaches, each gone into once', async () => {
    // x: 0 1 2 3
    // y0 i i i i*    (* a mine)
    // y1 i i i i
    // y2 o f i i
    const rows = ['iiii', 'iiii', 'ofii']
    const states: Record<string, string> = { i: 'init', o: 'open', f: 'flagged' }
    const page = rows.flatMap((row, y) => [...row].map((c, x) => cell(x, y, states[c], String(x === 3 && y === 0)))).join('')
    const CASCADE = `pattern cascade(x: nat, y: nat) is
      cell(x, y) | cascade(x: x1, y: y1) for cell(x: x1, y: y1) in all(around(x, y, state: "init")) where none(around(x, y, mine: true))`
    // from (0, 0) it floods every "init" cell it reaches through cells with no mines around, and stops at the
    // numbers: (2, 0), (2, 1) and (3, 1) are next to the mine, so it doesn't go on from them
    const nine = 'len(cascade(x: 0, y: 0)) == 9'
    await expect('pass', page, `${CASCADE} behaviour b() {
      assert ${nine}
      assert none(cascade(x: 0, y: 0) & (cell(state: "open") | cell(state: "flagged") | cell(mine: true)))
      assert len(cascade(x: 3, y: 0)) == 1 and len(cascade(x: 2, y: 0)) == 1
      assert len(cell(state: "init") & cascade(x: 0, y: 0)) == 9
      assert len(cascade(x: 0, y: 0) | cascade(x: 3, y: 2)) == 9
      assert len((cell(x: 3) & cascade(x: 0, y: 0)) | cascade(x: 3, y: 2)) == 9
      assert len(cascade(x: x1, y: y1) for cell(x: x1, y: y1) in all(cell(y: 0, x: 0 | 3))) == 10
      r := all(cascade(x: 0, y: 0))
      assert len(for cell(x: a, y: b) in r) == 9
    }`)
  })

  test('|: values are read through every alternative', async () => {
    const P = `pattern either(x: nat, y: nat) is <a data-x={x} data-y={y} /> | <b data-x={x} />`
    assert.deepEqual(await reads(`<a data-x="1" data-y="5"></a><b data-x="2"></b><b data-x="1"></b>`, 'x: nat', `<a data-x={x} data-y={5} /> | <b data-x={x} />`), [{ x: '1' }, { x: '2' }])
    await expect('pass', `<a data-x="1" data-y="5"></a><b data-x="2"></b><i data-x="9"></i>`, `${P}
      behaviour b() { assert len(for either(x: n) in all(either())) == 2 and none(for either(x: n) in all(either()) where n == 9) }`)
  })

describe("an attribute's braces take a pattern about values", () => {
  const page = ['0', '1', '3', '9', '10', '03', 'a', ''].map((n) => `<b data-n="${n}"></b>`).join('') + '<u></u>'
  const P = `
    pattern Digit is nat(min: 1, max: 9)
    pattern AtMost(n: nat) is nat(max: n)
    pattern Start(k: nat) is nat(min: 10 * k, max: 10 * k + 1)
    pattern up_to(top: nat) is <b data-n={AtMost(n: top)} />
    pattern pair(n: nat) is <b data-n={n | n + 2} />
    pattern Odd(half: nat, value) where value == half * 2 + 1 is nat
    pattern Other(than: nat, value) where value != than is nat
    pattern num(n: nat) is <b data-n={n} />
    pattern Square(of: nat, value) where value * value == of is nat
    pattern Middle(value) where value == 6 - value is nat
    pattern odd(half: nat) is <b data-n={Odd(half)} />
    pattern other(than: nat) is <b data-n={Other(than)} />
    pattern short(n: nat) is <b data-n={n + 1 & text(length: 1)} />
  `

  test('it matches the values that fit', () =>
    holds(
      page,
      {
        yes: [
          'len(<b data-n={nat} />) == 5',
          'len(<b data-n={Digit} />) == 3',
          'len(<b data-n={1 | "a" | 7} />) == 2',
          'len(<b data-n={nat(min: 9) | "a"} />) == 3',
          'len(<b data-n={Digit & nat(max: 3)} />) == 2',
          'len(<b data-n={text} />) == 8',
          'len(<b data-n={""} />) == 1',
          'len(<b data-n={Start} />) == 3', // 0, 1 and 10
          'len(<b data-n={Odd} />) == 3', // 1, 3 and 9: some `half` fits
          'len(<b data-n={Odd(half: 1)} />) == 1',
          'len(<b data-n={Other(than: 3)} />) == 4',
          'len(odd) == 3',
          'len(odd(half: 4)) == 1',
          'len(other(than: 9)) == 4',
          'Odd(value: 7)',
          'Square(of: 9, value: 3)',
          'len(<b data-n={Square(of: 9)} />) == 1',
          'len(<b data-n={Middle} />) == 1',
          'Odd(value: 7, half: 3)',
          'len(for num(n) in all(num) where Odd(value: n)) == 3',
          'len(up_to(top: 3)) == 3',
          'len(short) == 3', // some `n + 1` with one digit: 1, 3 and 9
          'len(up_to) == 5', // some `top` is big enough
          'len(up_to(top: nat(max: 1))) == 2',
          'len(pair(n: 1)) == 2', // 1 and 3
          'len(<b data-n={nat} /> & <b data-n={nat(min: 5)} />) == 2',
        ],
      },
      P,
    ))

  test('an input gets values that pass its `where`', async () => {
    const r = await run('<p></p>', `${P} behaviour b(top: nat(max: 9), x: Other(than: 2) & nat(max: 3), y: nat(max: 4) & Odd(half: nat(max: 9))) { assert some(<u />) }`, 60)
    const got = (name: string) => [...new Set(r[0].failures.map((f) => f.steps[0].values[name] as string))].sort()
    assert.deepEqual([got('x'), got('y')], [['0', '1', '3'], ['1', '3']])
  })

  test('a variable in it is that value, and can be read', async () => {
    const values = async (v: string) => (await run(page, `${P} behaviour b(x: nat) where some(<b data-n={${v}} />) { assert 1 == 2 }`, 60))[0].failures.map((f) => f.steps[0].values.x as string)
    assert.deepEqual([...new Set(await values('x & Digit'))].sort(), ['1', '3', '9'])
    await expect('pass', page, `${P} behaviour b(x: nat) where some(<b data-n={x} />) and x == 9 { assert len(<b data-n={x | x + 1} />) == 2 and len(<b data-n={x & nat(max: 5)} />) == 0 }`, 40)
  })
})

describe('`where` on a pattern', () => {
  const page = [0, 1, 2].flatMap((y) => [0, 1, 2].map((x) => cell(x, y, x === y ? 'open' : 'init', 'false'))).join('')
  const P = `
    pattern diagonal(x: nat, y: nat)
      where x == y
      is cell(x, y)
    pattern other(x: nat, y: nat, x1: nat, y1: nat)
      where (x1, y1) != (x, y)
      is cell(x: x1, y: y1)
    pattern left_of(next: nat, x: nat)
      where next == x + 1
      is cell(x)
    pattern corner(x: nat, y: nat)
      where x != 1 and y != 1 and nat(max: 2, value: x)
      is cell(x, y)
  `

  test('it matches the elements whose values pass', () =>
    holds(
      page,
      {
        yes: [
          'len(diagonal) == 3',
          'len(diagonal(x: 1)) == 1',
          'len(diagonal(x: 1, y: 2)) == 0',
          'len(diagonal(x: nat(min: 1))) == 2',
          'len(diagonal | cell(x: 0)) == 5', // 0,0 counts once
          'len(diagonal & cell(state: "init")) == 0',
          'len(other(x: 1, y: 1)) == 8',
          'len(other(x: 9, y: 1)) == 9',
          'len(other(x: 1, y: 1, x1: 1)) == 2',
          'len(left_of(next: 2)) == 3',
          'len(left_of(next: 0)) == 0',
          'len(left_of) == 9', // `next` isn't on the page, and some value fits
          'len(corner) == 4',
        ],
      },
      P,
    ))

  test('its values can be read, and given by an input', async () => {
    const r = await run(page, `${P} behaviour b(x: nat, y: nat) where some(diagonal(x, y)) { assert 1 == 2 }`, 60)
    assert.deepEqual([...new Set(r[0].failures.map((f) => `${f.steps[0].values.x} ${f.steps[0].values.y}`))].sort(), ['0 0', '1 1', '2 2'])
    await expect('pass', page, `${P} behaviour b(x: nat, y: nat) where some(cell(x, y)) { assert len(other(x, y)) == 8 }`)
    await expect('pass', page, `${P} behaviour b() { for diagonal(x, y) in all(diagonal) { assert x == y } }`)
  })
})

// a pattern matches if there's some value for each bind that's left out that makes it fit
describe('a bind that is left out', () => {
  const nav = (...pairs: [page: number | string, total: number | string][]) => pairs.map(([p, t]) => `<nav data-page="${p}" data-total="${t}"></nav>`).join('')
  const bs = (...ns: (number | string)[]) => ns.map((n) => `<b data-n="${n}"></b>`).join('')

  test('a pattern works with and without ()', () =>
    holds(
      `${bs(0, 3)}<i></i><p><b data-n="5"></b></p>`,
      { yes: ['some(num)', 'len(num) == 3', 'len(num) == len(num())', 'len(num & <any data-n="3" />) == 1', 'len(num | flag) == 4', 'some(<p>{num}</p>)', 'len(for num(n: x) in all(num)) == 3', 'len(named) == 3', 'len(num(n: Small())) == 2'] },
      `pattern num(n: nat) is <b data-n={n} /> pattern flag is <i /> pattern named is num pattern Small is nat(max: 3)`,
    ))

  test('it has one value, the same everywhere in the pattern', () =>
    holds(
      `${nav([5, 5], [3, 4], ['x', 'x'])}${bs(8)}<ul data-n="1"><li>1</li><li>2</li></ul><ul data-n="3"><li>1</li></ul>`,
      {
        yes: [
          'len(twice()) == 1',
          'len(twice(n: nat)) == 1',
          'len(twice(n: nat(max: 4))) == 0',
          'len(twice(n: 3 | 5)) == 1',
          'len(list()) == 1', // on two elements
          'len(passed()) == 1', // through another pattern
          'len(joined()) == 1', // on both sides of &
          'len(either()) == 2', // each side of | has its own
          'len(two()) == 2', // and so does each call: 3 and 4 fit
          'len(for twice(n: x) in all(twice())) == 1',
        ],
      },
      `pattern twice(n: nat) is <nav data-page={n} data-total={n} />
       pattern list(n: nat) is <ul data-n={n}><li>{n}</li></ul>
       pattern passed(n: nat) is twice(n)
       pattern page(n: nat) is <nav data-page={n} />
       pattern total(n: nat) is <nav data-total={n} />
       pattern joined(n: nat) is page(n) & total(n)
       pattern either(n: nat) is twice(n) | <b data-n={n} />
       pattern two is page() & total()
      `,
    ))

  test('a computed value: there has to be one it can be computed from', () =>
    holds(
      `${bs(0, 1, 2, 3, 8, 'x')}${nav([3, 4], [3, 5], [0, 1])}`,
      {
        yes: [
          'len(next()) == 4', // not 0: -1 isn't a nat
          'len(next(n: nat(max: 1))) == 2', // 1 and 2
          'len(even()) == 3', // 0, 2 and 8
          'len(left()) == 4', // not 0: n would be 10, and it's at most 9
          'len(after()) == 2', // 3, 4 and 0, 1
          'len(after(n: nat(min: 1))) == 1',
          'len(sum(a: 2)) == 3', // 2, 3 and 8
        ],
      },
      `pattern next(n: nat) is <b data-n={n + 1} />
       pattern even(n: nat) is <b data-n={2 * n} />
       pattern left(n: nat(max: 9)) is <b data-n={10 - n} />
       pattern after(n: nat) is <nav data-page={n} data-total={n + 1} />
       pattern sum(a: nat, b: nat) is <b data-n={a + b} />
      `,
    ))

  test('a limit: there has to be one that the value is within', () =>
    holds(
      `${bs(0, 3, 8, 'x')}<p data-t="abc"></p><p data-t="abcdef"></p>`,
      {
        yes: [
          'len(few()) == 3',
          'len(few(top: nat)) == 3',
          'len(few(top: nat(max: 5))) == 2',
          'len(few(top: nat(max: 5) | 8)) == 3',
          'len(few(n: 3)) == 1',
          'len(small()) == 2', // its `top` is at most 7
          'len(near()) == 3', // one value for both limits: 1 more or less than n
          'len(near(mid: nat(min: 5))) == 1',
          'len(tens()) == 1', // 0, as 3 and 8 aren't in 0..1, 10..11, 20..21, and so on
          'len(between()) == 3',
          'len(between(hi: 5)) == 2',
          'len(sized()) == 2', // there's always some length
          'len(sized(m: nat(max: 4))) == 1',
        ],
      },
      `pattern few(n: nat(max: top), top: nat) is <b data-n={n} />
       pattern small(n: nat(max: top), top: nat(max: 7)) is <b data-n={n} />
       pattern near(n: nat(min: mid - 1, max: mid + 1), mid: nat) is <b data-n={n} />
       pattern tens(n: nat(min: 10 * k, max: 10 * k + 1), k: nat) is <b data-n={n} />
       pattern between(n: nat(min: lo, max: hi), lo: nat, hi: nat) is <b data-n={n} />
       pattern sized(t: text(length: m), m: nat) is <p data-t={t} />
      `,
    ))
})

describe('leaving a bind out is the same as trying every value', () => {
  // every pair from 0 to 5, and each pattern's `n` tried from 0 to 12
  const upTo = (n: number) => Array.from({ length: n + 1 }, (_, i) => i)
  const page = upTo(5).flatMap((a) => upTo(5).map((b) => `<ul data-a="${a}" data-b="${b}"><li data-c="${(a * b) % 4}">${b}</li></ul>`)).join('')
  const P = `
    pattern a(n: nat) is <ul data-a={n} />
    pattern b(n: nat) is <ul data-b={n} />
    pattern c(n: nat) is <li data-c={n} />
    pattern a_up_to(top: nat, n: nat(max: top)) is <ul data-a={n} />
    pattern c_up_to(top: nat, n: nat(max: top)) is <li data-c={n} />
    pattern a_near(mid: nat, n: nat(min: mid - 1, max: mid + 1)) is <ul data-a={n} />
    pattern a_not_near(mid: nat, n: nat(max: mid - 2) | nat(min: mid + 2)) is <ul data-a={n} />
    pattern few(k: nat(max: 2)) is <ul />
    pattern AtMost(n: nat) is nat(max: n)
    pattern Around(n: nat) is nat(min: n - 1, max: n + 1)
    pattern Between(lo: nat, hi: nat) is nat(min: lo) & AtMost(n: hi)
    pattern a_at_most(top: nat, k: AtMost(n: top)) is <ul data-a={k} />
    pattern a_around(mid: nat, k: Around(n: mid)) is <ul data-a={k} />
    pattern a_between(top: nat, k: Between(lo: 1, hi: top) | 5) is <ul data-a={k} />
    pattern a_less(top: nat, k: AtMost(n: top - 1)) is <ul data-a={k} />
  `
  const bodies = [
    '<ul data-a={n} data-b={n} />',
    '<ul data-a={n}><li data-c={n} /></ul>',
    '<ul data-a={n}><li>{n}</li></ul>',
    'a(n) & b(n)',
    'a(n) & b(n: n + 1)',
    'a(n: n + 1) & b(n: 2 * n)',
    '<ul data-a={n + 1} data-b={4 - n} />',
    '<ul data-a={3 * n - 1} />',
    '<ul data-a={n} data-b={n * n} />',
    '<ul data-b={n}>{c(n: n - 1)}</ul>',
    'a_up_to(top: n) & b(n)',
    'b(n) & a_up_to(top: n + 1)',
    'a_up_to(top: 2 * n) & b(n: n + 1)',
    'a_up_to(top: 5 - n)',
    'a_near(mid: n)',
    'a_near(mid: n) & b(n)',
    'a_near(mid: 2 * n + 1)',
    'a_not_near(mid: n) & b(n)',
    'a_not_near(mid: n)',
    '<ul>{c_up_to(top: n)}</ul> & b(n)',
    '<ul>{c_up_to(top: n)}{<li>{n}</li>}</ul>',
    'a_at_most(top: n)',
    'a_at_most(top: n) & b(n)',
    'a_around(mid: n)',
    'a_around(mid: n) & b(n)',
    'a_around(mid: 2 * n) & b(n)',
    'a_between(top: n) & b(n)',
    'a_less(top: n)',
    'a_less(top: n) & b(n)',
    'a(n: AtMost(n: 2)) & b(n)',
    '<ul data-a={AtMost(n: n)} data-b={n} />',
    '<ul data-a={n | 5} data-b={n} />',
    '<ul data-a={n & nat(min: 2)} />',
    '<ul data-a={nat(min: n, max: n + 1)} data-b={n} />',
    '<ul data-a={Around(n: 2 * n)} />',
    'few(k: n) & a(n)',
    'few(k: n - 1) & a(n)',
    'a_up_to(top: 3, n)',
    'a(n) | b(n: n + 3)',
  ]
  // these have a `where`
  const WHERE = `
    pattern a_then(k: nat, next: nat) where next == k + 1 is <ul data-a={k} />
    pattern a_b_differ(k: nat, m: nat) where k != m is <ul data-a={k} data-b={m} />
    pattern a_under(k: nat, top: nat) where AtMost(n: top, value: k) is <ul data-a={k} />
  `
  const withWhere = [
    'a_then(next: n)',
    'a_then(k: n)',
    'a_then(next: 2 * n) & b(n)',
    'a_b_differ(k: n)',
    'a_b_differ(m: n)',
    'a_under(top: n)',
    'a_under(top: n) & b(n)',
  ]
  const given = ['', 'nat(max: 2)', 'nat(min: 2)', '1 | nat(min: 4)', 'nat(min: 1, max: 3) & nat(min: 2)']
  for (const body of [...bodies, ...withWhere])
    test(body, async () => {
      const conds = given.map((g) => {
        const each = upTo(12).map(String).join(' | ')
        return `len(p(${g && `n: ${g}`})) == len(p(n: ${g ? `(${each}) & (${g})` : each}))`
      })
      await holds(page, { yes: conds }, `${P} ${withWhere.includes(body) ? WHERE : ''} pattern p(n: nat) is ${body} `)
    })
})

describe('reading values', () => {
  test('are typed, distinct, and left out when not valid', async () => {
    assert.deepEqual(await reads(['3.0', '4', '4', '-1', '1.5', 'x', ''].map((x) => `<b data-x="${x}"></b>`).join(''), 'x: nat', '<b data-x={x} />'), [{ x: '4' }])
    assert.deepEqual(await reads(`<p data-v=" A 1"></p><p data-v=""></p><p></p>`, 'v: text', '<p data-v={v} />'), [{ v: ' A 1' }, { v: '' }])
    assert.deepEqual(await reads(`<p data-v="true"></p><p data-v="yes"></p>`, 'v: bool', '<p data-v={v} />'), [{ v: 'true' }])
    assert.deepEqual(await reads(`<p data-v="open"></p><p data-v="shut"></p>`, 'v: State', '<p data-v={v} />'), [{ v: 'open' }])
  })

  test('the same parameter in two places has one value', async () => {
    assert.deepEqual(await reads(`<b data-x="1" data-z="1"></b><b data-x="2" data-z="9"></b>`, 'x: nat', '<b data-x={x} data-z={x} />'), [{ x: '1' }])
    assert.deepEqual(await reads(`<p data-d="a">a</p><p data-d="b">c</p><p data-d=" d ">d</p>`, 'd: text', '<p data-d={d}>{d}</p>'), [{ d: ' d ' }, { d: 'a' }])
  })

  test('from nested elements', async () =>
    assert.deepEqual(await reads(`<ul data-r="0"><li data-x="5"></li><li data-x="6"></li></ul>`, 'r: nat, x: nat', '<ul data-r={r}><li data-x={x} /></ul>'), [{ r: '0', x: '5' }, { r: '0', x: '6' }]))

  test('from text: the whole text of the element, spaces squashed, never empty', async () => {
    assert.deepEqual(await reads(`<p> buy \n <b>oat</b>  milk </p><p> </p>`, 't: text', '<p>{t}</p>'), [{ t: 'buy oat milk' }])
    assert.deepEqual(await reads(`<p>3</p><p> 04 </p><p>x</p><p>-1</p>`, 'n: nat', '<p>{n}</p>'), [{ n: '3' }])
  })

  test(`a field's text is what's in it, which can be nothing`, async () => {
    for (const more of ['', 'type="email"', 'type="nonsense"', 'readonly', 'disabled'])
      assert.deepEqual(await reads(`<input value=" a  b " ${more}><input ${more}>`, 't: text', '<input>{t}</input>'), [{ t: '' }, { t: 'a b' }])
    assert.deepEqual(await reads(`<textarea>a</textarea><textarea></textarea>`, 't: text', '<textarea>{t}</textarea>'), [{ t: '' }, { t: 'a' }])
    assert.deepEqual(await reads(`<input type="number" value="3"><input value="x"><input>`, 'n: nat', '<input>{n}</input>'), [{ n: '3' }])
    await holds(`<input value="Save"><p></p>`, { yes: ['some(<input>Save</input>)', 'some(<body>Save</body>)'], no: ['some(<input>Sav</input>)'] })
    for (const other of ['<input type="checkbox">', '<input type="submit">', '<input type="hidden" value="a">'])
      assert.deepEqual(await reads(other, 't: text', '<input>{t}</input>'), [])
  })

  test('one pattern matches a value where it is shown and where it is edited', async () =>
    void await expect('pass', `<b data-f="t"></b><input data-f="t" oninput="b.textContent = this.value" value="old"><b id="b" data-f="t"></b>
      <textarea data-f="t">old</textarea>`, `
      pattern field(v: text) is <any data-f="t">{v}</any>
      behaviour b(s: rawstring) where s != "old" {
        assert len(field(v: "old")) == 2 and none(field(v: s))
        type s <input /> assert len(field(v: s)) == 2
        type s <textarea /> assert len(field(v: s)) == 3 and none(field(v: "old"))
        type "" <input /> assert len(field(v: "")) == 1 and some(<input value="old" />)
      }`, 30))

  test('what is read finds its element again, whatever it contains', async () => {
    for (const v of ['in-progress', `&quot;]\\ '`, 'a&#10;b', 'a&#13;1', '&lt;i>', ' a  b '])
      await expect('pass', `<p data-v="${v}">${v}</p><p>other</p>`, `
        behaviour b(v: text, t: text) where some(<p data-v={v}>{t}</p>) { assert len(<p data-v={v} />) == 1 and len(<p>{t}</p>) == 1 }`)
  })
})

describe('conditions', () => {
  test('len', () =>
    holds(cell(0, 0, 'init', 'false') + cell(1, 0, 'init', 'true') + cell(2, 0, 'open', 'false'), {
      yes: ['len(cell(state: "init")) == 8 - 2 * 3', 'len(cell(state: "flagged")) == 0', 'len(cell(state: "open")) == len(cell(mine: true))'],
      no: ['len(cell(state: "init")) == 3', 'len(cell(state: "init")) == len(cell(mine: true))'],
    }))

  test('comparing values', () =>
    holds('', {
      yes: ['true == true', 'true != false', '"a" != "b"', '1 + 2 == 3', '2 - 3 == -1', '"open" == "open"', '"init" != "open"'],
      no: ['true == false', '"a" == "A"', '1 != 1', '"open" == "init"', '1 == 1 and none(<body />)'],
    }))

  test('comparing tuples', () =>
    holds('', {
      yes: ['(1, 2) == (1, 2)', '(1, 2) != (1, 3)', '(1, 2) != (2, 1)', '("open", "a") == ("open", "a")', '(1, (2, 3)) != (1, (2, 4))'],
      no: ['(1, 2) != (1, 2)', '(1, 2) == (2, 1)', '(true, 1) == (false, 1)'],
    }))

  test('for in a condition: the elements whose values pass its where', async () => {
    const page = cell(0, 0, 'open', 'false') + cell(1, 0, 'open', 'false') + cell(1, 1, 'init', 'false') + cell(2, 2, 'open', 'false')
    const open = (where: string) => `for cell(x: a, y: b) in all(cell(state: "open")) where ${where}`
    await holds(page, {
      yes: [`some(${open('a == b')})`, `len(${open('a == b')}) == 2`, `len(${open('(a, b) != (1, 0)')}) == len(${open('a == b')})`,
        `len(for cell(x: a) in all(cell())) == 4`, `none(${open('none(around(x: a, y: b, state: "init"))')})`,
        `some(${open('some(cell(x: a, y: b + 1))')})`],
      no: [`some(${open('a == 2 and b == 0')})`, `none(${open('a == b')})`, `len(${open('a == b')}) == 3`,
        `some(for cell(x: a, y: b) in all(cell(state: "init")) where a != b)`],
    })
    await expect('pass', cell(0, 0, 'init', 'false') + cell(1, 0, 'init', 'false') + cell(2, 2, 'open', 'false'),
      `behaviour b(x: nat, y: nat) where some(cell(x, y)) and none(${open('(a, b) != (x, y)')}) { assert (x, y) == (2, 2) }`, 20)
    await expect(/doesn't fit/, cell(0, 0, 'open', 'false') + `<b data-state="open"></b>`,
      `behaviour b() { assert some(for cell(x: a) in all(<any data-state="open" />)) }`)
  })

  test('for over values: those that pass its where, each once', async () => {
    const page = cell(0, 0, 'open', 'false') + cell(2, 0, 'open', 'false') + cell(3, 0, 'init', 'false')
    const P = `pattern Odd(half: nat, value) where value == half * 2 + 1 is nat`
    const open = (list: string) => `for n in all(${list}) where some(cell(x: n, state: "open"))`
    await expect('pass', page, `${P} behaviour b() {
      assert len(${open('nat(max: 3)')}) == 2 and len(${open('nat(min: 1, max: 3)')}) == 1 and none(${open('nat(min: 3, max: 9)')})
      assert some(for n in all(nat(max: 3)) where n == 3 and some(cell(x: n, state: "init")))
      assert none(for n in all(nat(max: 3)) where none(cell(x: n)) and n != 1)
      assert len(for n in all(nat(min: 1, max: 9))) == 9 and len(for n in all(Odd & nat(max: 9))) == 5
      assert len(for n in all(1 | 2 | 2 | nat(max: 2) | "many")) == 4 and len(for n in all(bool)) == 2
      assert len(for s in all(State) where none(cell(state: s))) == 1 and some(for s in all(State) where s == "flagged")
    }`)
    // with values that are only known while it runs, which can leave none
    await expect('pass', page, `behaviour b(x: nat) where some(cell(x, state: "open")) and len(for n in all(nat(max: x)) where some(cell(x: n))) == 1 { assert x == 0 }`, 20)
    await expect(/can't go through all of `nat\(max: x \* 9999\)`: it has too many values/, page, `behaviour b(x: nat) where some(cell(x)) and x == 2 { assert some(for n in all(nat(max: x * 9999))) }`, 20)
    await expect('pass', page, `behaviour b(x: nat) where some(cell(x)) { assert none(for n in all(nat(max: x - 4))) and some(for n in all(x | 7) where n == x) }`, 20)
  })

  test('a for statement over values runs its block for each, in order', async () => {
    const page = `<button data-n="1">0</button><button data-n="3">0</button><p></p>
      <script>onclick = (e) => { const p = document.querySelector('p'); e.target.dataset.n && (p.textContent += e.target.dataset.n) }</script>`
    const button = `pattern button(n: nat) is <button data-n={n} />`
    await expect('pass', page, `${button} behaviour b() { for n in all(nat(max: 5)) where some(button(n)) { click button(n) } assert some(<p>{"13"}</p>) }`)
    await expect('pass', page, `${button} behaviour b() { for n in all(3 | 1) { click button(n) } assert some(<p>{"31"}</p>) }`)
    // it's in the steps, with its value
    const r = await expect(/^assert failed$/, page, `${button} behaviour b() {
  for n in all(nat(max: 3)) where n != 0 {
    assert some(button(n))
  }
}`)
    assert.deepEqual(r.failures[0].steps.at(-1), { text: 'for 2 in all(nat(max: 3)) where n != 0', values: { n: '2' } })
  })

  test('a computed value that is not a nat matches nothing', async () => {
    const b = (body: string) => `behaviour b(x: nat, y: nat) where some(cell(x, y, state: "init")) ${body}`
    const page = cell(0, 0, 'init', 'false')
    for (const body of [
      `and none(cell(x: x - 1, y)) {}`,
      `{ for cell(x: a) in all(cell(x: x - 1, y)) { assert 1 == 2 } }`,
      `{ for cell(x: a) in all(cell()) where none(cell(x: a - 1, y)) {} }`,
      `{ assert len(cell(x: x - 1 | x, y)) == 1 }`,
    ])
      await expect('pass', page, b(body))
    await expect(/expected exactly 1 element matching nothing, found 0/, page, b(`{ click cell(x: x - 1, y) }`))
    await expect('never', page, `behaviour a(n: nat) {} ${b('{ a(n: x - 1) }')}`)
  })

  test('a bind that a call leaves out is passed on as any value of its pattern', async () => {
    const page = cell(0, 0, 'init', 'false') + cell(1, 0, 'open', 'true') + cell(2, 0, 'open', 'false')
    const P = `
      pattern any_cell(x: nat, state: State, mine: bool) is cell(x, state, mine)
      pattern low(x: nat(max: 1), state: "init" | "open") is any_cell(x, state)`
    await expect('pass', page, `${P} behaviour b() { assert len(any_cell()) == 3 and len(any_cell(state: "open")) == 2 and len(low()) == 2 and len(low(x: nat(min: 1))) == 1 }`)
  })

  test('& between values: a call matches what fits every part', async () => {
    const page = [0, 1, 2, 5, 13].map((n) => `<b data-n="${n}"></b>`).join('')
    const P = `pattern num(n: nat) is <b data-n={n} />`
    const yes = (cond: string) => expect('pass', page, `${P} behaviour b(x: nat) where some(num(n: x)) and x == 2 { assert ${cond} }`, 30)
    await yes(`len(num(n: nat(min: 1) & nat(max: 5))) == 3 and len(num(n: nat & text(length: 2))) == 1`)
    await yes(`len(num(n: (0 | 1 | 2) & nat(min: x - 1))) == 2 and len(num(n: 13 | nat(min: x) & nat(max: 5))) == 3`)
    // a value fits or it doesn't
    await yes(`len(num(n: x & nat(max: 2))) == 1 and none(num(n: x & nat(max: 1))) and len(num(n: (x | x - 1) & nat(max: 1))) == 1`)
  })
})

describe('behaviours', () => {
  test('only start with values the whole where allows', async () => {
    const page = cell(0, 0, 'init', 'true') + cell(1, 0, 'init', 'false') + cell(5, 5, 'init', 'false')
    await expect('pass', page, `behaviour b(x: nat, y: nat) where some(cell(x, y, state: "init")) and none(around(x, y, mine: true)) { assert x == 5 and y == 5 }`)
    await expect('never', page, `behaviour b(x: nat, y: nat) where some(cell(x, y, state: "open")) {}`)
    await expect('never', page, `behaviour b(x: nat, y: nat) where some(cell(x, y)) and x == 9 {}`)
  })

  const OPENED = `behaviour opened(x: nat, y: nat) where some(cell(x, y, state: "open")) {}`
  const ANY = `(x: nat, y: nat) where some(cell(x, y))`

  test('a call at the start adds its where, also in a match', async () => {
    const page = cell(0, 0, 'init', 'false') + cell(1, 0, 'open', 'false')
    await expect('pass', page, `${OPENED} behaviour b${ANY} { opened(x, y) assert x == 1 }`)
    await expect('pass', page, `${OPENED} pattern I is "a" behaviour b(x: nat, y: nat, i: I) where some(cell(x, y)) { match i { "a" { opened(x, y) } } assert x == 1 }`)
  })

  test(`a call whose where does not hold: before any action the step can't happen, and after one it fails`, async () => {
    const page = cell(0, 0, 'init', 'false')
    await expect('never', page, `${OPENED} behaviour b${ANY} { assert 1 == 1 opened(x, y) }`)
    await expect(/the `where` of opened doesn't hold/, page, `${OPENED} behaviour b${ANY} { click cell(x, y) opened(x, y) }`)
  })

  test('for: reads the page when reached, and its list stays as it was', async () => {
    const open = `<script>onclick = (e) => (e.target.dataset.state = 'open')</script>`
    await expect('pass', cell(0, 0, 'init', 'false') + cell(1, 0, 'init', 'false') + cell(9, 9, 'init', 'false') + open, `behaviour b() {
      for cell(x, y) in all(cell(state: "init")) where y == 0 { click cell(x, y) }
      assert len(cell(state: "init")) == 1
    }`)
    await expect(/doesn't fit/, cell(0, 0, 'open', 'false') + `<b data-state="open"></b>`, `behaviour b() { for cell(x) in all(<any data-state="open" />) {} }`)
  })

  test('name := all(p): the elements as they were, used after an action', async () => {
    // a click opens every cell and removes the one at x = 1
    const act = `<button>go</button><script>document.querySelector('button').onclick = () => {
      for (const b of document.querySelectorAll('b')) b.dataset.state = 'open'
      document.querySelector('[data-x="1"]').remove()
    }</script>`
    const page = cell(0, 0, 'init', 'false') + cell(1, 0, 'init', 'false') + act
    await expect('pass', page, `behaviour b() {
      before := all(cell())
      click <button />
      for cell(x: x1, state: s) in before { assert s == "init" }
      assert len(for cell(x: x1) in before) == 2
      assert len(for cell(x: x1) in before where some(cell(x: x1, state: "open"))) == 1
      assert none(for cell(x: x1) in before where some(cell(x: x1, state: "init")))
    }`)
    // a for over it goes through what it was, not the page now
    await expect(/assert failed/, page, `behaviour b() {
      before := all(cell())
      click <button />
      for cell(x: x1) in before { assert some(cell(x: x1)) }
    }`)
    await expect(/an element in before doesn't fit/, page, `behaviour b() { before := all(<button />) for cell(x: x1) in before {} }`)
  })

  test('a snapshot copies what is inside each element, and what is typed in a field', async () => {
    const page = `<ul><li><i>milk</i></li></ul><input><button>go</button><script>document.querySelector('button').onclick = () => {
      document.querySelector('ul').innerHTML = ''
      document.querySelector('input').value = 'bye'
    }</script>`
    await expect('pass', page, `
      pattern item(desc: text) is <li><i>{desc}</i></li>
      pattern field(content: text) is <input>{content}</input>
      behaviour b() {
        type "hello" <input />
        items := all(item())
        fields := all(field())
        click <button />
        assert none(item())
        for item(desc) in items { assert desc == "milk" }
        for field(content) in fields { assert content == "hello" }
        assert some(field(content: "bye"))
      }`)
  })

  test('every combination of listed inputs is run, and other inputs are generated', async () => {
    const results = await run(`<p data-x="7">`, `pattern I is "a" | "b" behaviour t(x: nat, i: I, s: text, n: nat, on: bool) where some(<p data-x={x} />) { assert 1 == 2 }`, 40)
    assert.deepEqual(results.map((r) => [r.name, r.failures.length > 0]), [['t(i: "a", on: true)', true], ['t(i: "a", on: false)', true], ['t(i: "b", on: true)', true], ['t(i: "b", on: false)', true]])
    assert.equal(results.flatMap((r) => r.failures).length, 40)
    const { x, i, s, n, on } = results[3].failures[0].steps[0].values
    assert.deepEqual([x, i, on, typeof s], ['7', 'b', 'false', 'string'])
    assert.match(String(n), /^\d+$/)
    assert.ok(new Set(results.flatMap((r) => r.failures.map((f) => f.steps[0].values.s))).size > 20)
  })

  test('values listed after a colon: only those are read, in a pattern and in what calls it', async () => {
    const page = ['1', '2', '3', 'x', '99+', ''].map((n) => `<b data-n="${n}"></b>`).join('')
    const P = `pattern small(n: 1 | 2) is <b data-n={n} />`
    assert.deepEqual(await reads(page, 'n: 1 | 3', '<b data-n={n} />'), [{ n: '1' }, { n: '3' }])
    assert.deepEqual(await reads(page, 'n: nat | "99+"', '<b data-n={n} />'), [{ n: '1' }, { n: '2' }, { n: '3' }, { n: '99+' }])
    await expect('pass', page, `${P} behaviour b() { assert len(small()) == 2 and some(small(n: 2)) and len(small(n: 1 | 2)) == 2 }`)
    await expect('pass', page, `${P} behaviour b(n: nat) where some(<b data-n={n} />) and n == 3 { assert none(small(n)) }`)
    // 3 is on the page, but it isn't small
    await expect('pass', page, `${P} behaviour b(n: nat) where some(small(n)) { assert n != 3 }`, 30)
    await expect('pass', page, `${P} behaviour b() { for small(n: m) in all(small()) { assert m != 3 } }`)
  })

  test('a nat with limits: only those within them are read, made up and called with', async () => {
    const page = [0, 12, 13, 19, 20].map((n) => `<b data-n="${n}"></b>`).join('')
    const P = `pattern teen(n: nat(min: 13, max: 19)) is <b data-n={n} />`
    assert.deepEqual(await reads(page, 'n: nat(min: 13)', '<b data-n={n} />'), [{ n: '13' }, { n: '19' }, { n: '20' }])
    assert.deepEqual(await reads(page, 'n: nat(max: 12)', '<b data-n={n} />'), [{ n: '0' }, { n: '12' }])
    await expect('pass', page, `${P} behaviour b() { assert len(teen()) == 2 }`)
    await expect('pass', page, `${P} behaviour b(n: nat) where some(<b data-n={n} />) and n == 20 { assert none(teen(n)) }`)
    await expect('pass', page, `${P} behaviour b(n: nat(max: 15)) where some(teen(n)) { assert n == 13 }`, 30) // both have to fit
    await expect('pass', '', `behaviour b(n: nat(min: 1000)) { assert n != 999 }`)
    const D = `behaviour d(n: nat(max: 1)) { assert n == 1 }`
    await expect('pass', '<b data-n="0"></b>', `${D} behaviour b(n: nat) where some(<b data-n={n} />) { d(n: n + 1) }`)
    await expect('never', '<b data-n="0"></b>', `${D} behaviour b(n: nat) where some(<b data-n={n} />) { d(n: n + 2) }`)
  })

  test('a pattern given to a bind narrows it, and its limits can be computed', async () => {
    const page = [0, 1, 2, 5, 13, 20].map((n) => `<b data-n="${n}"></b>`).join('')
    const P = `
      pattern num(n: nat) is <b data-n={n} />
      pattern teen(n: nat(min: 13, max: 19)) is <b data-n={n} />
      pattern near(n: nat) is num(n: nat(min: n - 1, max: n + 1))`
    const yes = (cond: string) => expect('pass', page, `${P} behaviour b() { assert ${cond} }`)
    await yes(`len(num(n: nat)) == 6 and len(num(n: nat(max: 2))) == 3 and len(num(n: 5 | nat(max: 1))) == 3`)
    await yes(`len(near(n: 1)) == 3 and len(near(n: 0)) == 2 and none(near(n: 9))`) // the limit for 0 is -1
    await yes(`len(teen(n: nat(max: 15))) == 1 and len(teen(n: nat(max: 15) & nat(min: 14))) == 0`) // all have to fit
    // computed limits that leave nothing between them match nothing
    await expect('pass', page, `${P} behaviour b(n: nat) where some(num(n)) and n != 0 and n != 1 and n != 2 { assert none(num(n: nat(min: n, max: 2))) }`)
  })

  test('your own patterns about values: what is read, made up and called with fits them', async () => {
    const page = [0, 1, 9, 10].map((n) => `<b data-n="${n}"></b>`).join('') + `<i data-s="todo"></i><i data-s="other"></i>`
    const P = `
      pattern Digit is nat(min: 1, max: 9)
      pattern Status is "todo" | "in progress"
      pattern num(n: nat) is <b data-n={n} />
      pattern digit(n: Digit) is num(n)
      pattern card(s: Status) is <i data-s={s} />`
    await expect('pass', page, `${P} behaviour b() { assert len(digit()) == 2 and len(num(n: Digit)) == 2 and len(num(n: 0 | Digit)) == 3 and len(card()) == 1 }`)
    await expect('pass', page, `${P} behaviour b(n: Digit) where some(num(n)) { assert n != 10 and some(digit(n)) }`)
    // a call with a value that doesn't fit can't happen
    await expect('never', page, `${P} behaviour a(d: Digit) {} behaviour b(n: nat) where some(num(n)) and n != 1 and n != 9 { a(d: n) }`)
    const each = await run('', `${P} behaviour b(s: Status) { assert 1 == 2 }`, 20)
    assert.deepEqual(each.map((r) => [...new Set(r.failures.map((f) => f.steps[0].text))]), [['b(s: "todo")'], ['b(s: "in progress")']])
  })

  test('a pattern about values as a condition says the same as it does after a colon', async () => {
    const texts = ['0', '3', '5', '11', '12', '007', '-1', 'abc', 'true', '']
    const page = texts.map((t) => `<p data-t="${t}"></p>`).join('')
    const P = `
      pattern Small is nat(max: 3)
      pattern AtMost(n: nat) is nat(max: n)
      pattern Word is "abc" | Small
      pattern t_is(t: text) is <p data-t={t} />`
    const fit = async (params: string, where: string) => {
      const [r] = await run(page, `${P} behaviour b(${params}) where some(t_is(t))${where} { assert 1 == 2 }`, 100)
      return [...new Set(r.failures.map((f) => f.steps[0].values.t as string))].sort()
    }
    const both: [pattern: string, condition: string, fits: string[]][] = [
      ['nat', 'nat(value: t)', ['0', '11', '12', '3', '5']],
      ['nat(min: 4, max: 11)', 'nat(min: 4, max: 11, value: t)', ['11', '5']],
      ['bool', 'bool(value: t)', ['true']],
      ['text(length: 3)', 'text(length: 3, value: t)', ['007', 'abc']],
      ['Small', 'Small(value: t)', ['0', '3']],
      ['AtMost(n: 5)', 'AtMost(value: t, n: 5)', ['0', '3', '5']],
      ['Word', 'Word(value: t)', ['0', '3', 'abc']],
    ]
    for (const [pattern, condition, fits] of both) assert.deepEqual([await fit(`t: ${pattern}`, ''), await fit('t: text', ` and ${condition}`)], [fits, fits], pattern)
    // its gaps have no end, but each value is in one or not
    const [r] = await run(page, `${P} pattern Start(k: nat) is nat(min: 10 * k, max: 10 * k + 1) behaviour b(t: text) where some(t_is(t)) and Start(value: t) { assert 1 == 2 }`, 60)
    assert.deepEqual([...new Set(r.failures.map((f) => f.steps[0].values.t))].sort(), ['0', '11'])
    // computed: -1 isn't a nat, so this is false, and not a failed run
    await expect('never', page, `${P} behaviour b(x: nat) where some(<p data-t={x} />) and x == 0 and nat(value: x - 1) {}`)
  })

  test('your own patterns about values, with binds: given by a call, or by the page', async () => {
    const page = [0, 1, 2, 5].map((n) => `<b data-n="${n}"></b>`).join('') + [[0, 12], [3, 12], [13, 12]].map(([c, t]) => `<nav data-page="${c}" data-total="${t}"></nav>`).join('')
    const P = `
      pattern Around(n: nat) is nat(min: n - 1, max: n + 1)
      pattern PageOf(total: nat) is nat(min: 1, max: total)
      pattern num(n: nat) is <b data-n={n} />
      pattern pager(current: PageOf(total), total: nat) is <nav data-page={current} data-total={total} />`
    const yes = (cond: string) => expect('pass', page, `${P} behaviour b(x: nat) where some(num(n: x)) and x == 1 { assert ${cond} }`, 30)
    await yes(`len(num(n: Around(n: x))) == 3 and len(num(n: Around(n: x - 1))) == 2 and none(num(n: Around(n: x + 7)))`)
    await yes(`none(num(n: Around(n: x - 2)))`) // -1 isn't a nat, so it fits nothing
    await yes(`len(pager()) == 1 and some(pager(current: 3)) and none(pager(current: 13))`)
  })

  test('a limit that is another bind: both are read, then checked', async () => {
    const nav = (current: number, total: number) => `<nav data-page="${current}" data-total="${total}"></nav>`
    const page = [nav(0, 12), nav(3, 12), nav(12, 12), nav(13, 12), nav(7, 9)].join('')
    const P = `
      pattern pager(current: nat(min: 1, max: total), total: nat) is <nav data-page={current} data-total={total} />
      pattern last(n: nat) is pager(current: n, total: n)
      pattern inside(current: nat(max: total - 1), total: nat) is <nav data-page={current} data-total={total} />`
    const yes = (cond: string) => expect('pass', page, `${P} behaviour b() { assert ${cond} }`)
    await yes(`len(pager()) == 3 and len(pager(total: 12)) == 2 and len(inside()) == 3`)
    await yes(`some(pager(current: 3)) and none(pager(current: 13))`) // total isn't given, but still counts
    await yes(`len(pager(current: nat(max: 5))) == 1 and some(last(n: 12)) and none(last(n: 3))`)
    await expect('pass', page, `${P} behaviour b() { for pager(current: c, total: t) in all(pager()) { assert (c, t) != (13, 12) and (c, t) != (0, 12) } }`)
    assert.deepEqual(await reads(page, 'c: nat(min: 1, max: t), t: nat', '<nav data-page={c} data-total={t} />'), [{ c: '12', t: '12' }, { c: '3', t: '12' }, { c: '7', t: '9' }])
  })

  test('a limit that is another bind: each element is checked against its own', async () => {
    const nav = (current: number, total: number) => `<nav data-page="${current}"><i data-total="${total}"></i></nav>`
    const P = `
      pattern pager(current: nat(max: total), total: nat) is <nav data-page={current}><i data-total={total} /></nav>
      pattern two() is <div>{pager()}{pager(current: nat(min: 5))}</div>
      pattern either(a: nat(max: b), b: nat) is <nav data-page={a}><i data-total={b} /></nav> | <u data-a={a} data-b={b} />`
    const yes = (page: string, cond: string) => expect('pass', page, `${P} behaviour b() { assert ${cond} }`)
    // two calls in one pattern have different totals
    await yes(`<div>${nav(1, 2)}${nav(8, 9)}</div>`, `some(two())`)
    await yes(`<div>${nav(1, 2)}${nav(8, 7)}</div>`, `none(two())`)
    // the total is one of two: any that fits will do, and both have to be read to know
    await yes(`<nav data-page="5"><i data-total="3"></i><i data-total="7"></i></nav>`, `len(pager()) == 1 and none(pager(total: 3)) and some(pager(total: 7))`)
    await yes(nav(3, 4) + nav(5, 4), `len(pager() & pager(current: nat(min: 1))) == 1 and len(pager() | <i />) == 3`)
    await yes(nav(3, 4) + nav(5, 4) + `<u data-a="1" data-b="1"></u><u data-a="2" data-b="1"></u>`, `len(either()) == 2`)
    await yes(nav(3, 4) + nav(5, 4), `len(for pager(current: c, total: t) in all(pager()) where c == 3 and t == 4) == 1`)
  })

  test('a limit that is another bind: an invariant is only about what fits', async () => {
    const page = `<b data-a="1" data-t="2"></b><b data-a="3" data-t="2"></b>`
    const inv = (type: string) => `invariant i(a: ${type}, t: nat) where some(<b data-a={a} data-t={t} />) { assert a != 3 } behaviour b() { assert some(<b />) }`
    const all = await run(page, inv('nat(max: t)'), 5)
    assert.ok(all.every((r) => r.passed > 0 && !r.failures.length))
    await failsOnLoad(page, inv('nat'))
  })

  test('a limit that is another bind: an input is made up within it', async () => {
    const page = '<nav data-total="3"></nav>'
    // t is read from the page, and n is an input: 1, 2 or 3
    const values = async (spec: string) => {
      const [r] = await run(page, `${spec} { assert 1 == 2 }`, 60)
      return [...new Set(r.failures.map((f) => JSON.stringify(f.steps[0].values)))].sort().map((s) => JSON.parse(s))
    }
    assert.deepEqual(await values(`behaviour b(n: nat(min: 1, max: t), t: nat) where some(<nav data-total={t} />)`), [{ t: '3', n: '1' }, { t: '3', n: '2' }, { t: '3', n: '3' }])
    // both are made up, the limit first
    for (const { lo, hi } of await values(`behaviour b(hi: nat(min: lo), lo: nat)`)) assert.ok(Number(hi) >= Number(lo), `${lo} to ${hi}`)
    for (const { n } of await values(`behaviour b(n: 7 | nat(min: 5, max: t), t: nat) where some(<nav data-total={t} />)`)) assert.equal(n, '7')
    await expect('never', page, `behaviour b(n: nat(min: 5, max: t), t: nat) where some(<nav data-total={t} />) {}`)
  })

  test('the length of a text is counted as the text is read', async () => {
    const page = ['ab', ' ab ', 'abcd'].map((t) => `<b data-t="${t}">${t}</b>`).join('')
    const P = `
      pattern attr(t: text) is <b data-t={t} />
      pattern inside(t: text) is <b>{t}</b>
      pattern short(t: text(length: nat(max: 2))) is <b data-t={t} />`
    const yes = (page: string, cond: string) => expect('pass', page, `${P} behaviour b() { assert ${cond} }`)
    // an attribute as it is, and text without the spaces around it
    await yes(page, `len(attr(t: text(length: 2))) == 1 and len(attr(t: text(length: 4))) == 2`)
    await yes(page, `len(inside(t: text(length: 2))) == 2 and len(inside(t: text(length: nat(min: 3)))) == 1`)
    await yes(page, `len(short()) == 1 and some(short(t: "ab")) and none(for attr(t) in all(attr()) where t == "abcd" and some(short(t)))`)
    assert.deepEqual(await reads(page, 't: text(length: nat(min: 3))', '<b data-t={t} />'), [{ t: ' ab ' }, { t: 'abcd' }])
  })

  test('a length that is another bind: a counter agrees with what is typed', async () => {
    const form = (draft: string, used: number) => `<form><textarea>${draft}</textarea><i data-used="${used}"></i></form>`
    const P = `pattern composer(draft: text(length: used), used: nat) is <form><textarea>{draft}</textarea><i data-used={used} /></form>`
    await expect('pass', form('hello', 5) + form('hello', 4), `${P} behaviour b() { assert len(composer()) == 1 and some(composer(draft: "hello")) and none(composer(used: 4)) }`)
  })

  test('a text with a length is made up within it', async () => {
    const [r] = await run('', `behaviour b(t: text(length: nat(min: 3, max: 6)), r: rawstring(length: n), n: nat(min: 1, max: 4)) { assert 1 == 2 }`, 60)
    assert.equal(r.failures.length, 60)
    for (const { t, r: raw, n } of r.failures.map((f) => f.steps[0].values as { t: string; r: string; n: string })) {
      assert.ok(t.length >= 3 && t.length <= 6, t)
      assert.equal(raw.length, Number(n))
    }
  })

  test('7 and "7" are the same value', async () => {
    const page = `<b data-n="3"></b><b data-n="12"></b><i data-t="3"></i><i data-t="abc"></i><i data-t="03"></i><u data-on="true"></u>`
    const P = `
      pattern num(n: nat) is <b data-n={n} />
      pattern item(t: text) is <i data-t={t} />
      pattern flag(on: bool) is <u data-on={on} />
      pattern num_or_item(t: text) is num(n: t) | item(t)`
    await holds(page, { yes: ['1 == "1"', '"7" + 1 == 8', 'true == "true"', '(1, "2") == ("1", 2)'], no: ['1 == "01"', '1 == "1.0"', 'true == 1', '"" == 0'] })
    const yes = (cond: string) => expect('pass', page, `${P} behaviour b() { assert ${cond} }`)
    await yes(`some(num(n: "3")) and some(item(t: 3)) and some(flag(on: "true"))`)
    await yes(`len(num(n: text(length: 1))) == 1 and len(item(t: nat)) == 1`) // both have to fit
    await yes(`len(for item(t) in all(item()) where t == 3) == 1 and len(for num(n) in all(num()) where some(item(t: n))) == 1`)
    // a text given to a nat matches nothing if it isn't one
    await yes(`len(for item(t) in all(item()) where some(num(n: t))) == 1`)
    // what's written out is only a mistake where it's written: this pattern is for either
    await yes(`len(num_or_item(t: "abc")) == 1 and len(num_or_item(t: 3)) == 2`)
    await expect('never', page, `${P} behaviour a(n: nat) {} behaviour b(t: text) where some(item(t)) and t != 3 { a(n: t) }`)
  })

  test('calculating with a text fails the run if it is not a number', async () => {
    const b = (page: string, type = 'text') => [page, `behaviour b(t: ${type}) where some(<i data-t={t} />) { assert t + 1 == 4 }`] as const
    await expect('pass', ...b(`<i data-t="3"></i>`))
    for (const bad of ['abc', '', '03', '3.0', 'true']) await expect(new RegExp(`arithmetic needs numbers, got "${bad}"`), ...b(`<i data-t="${bad}"></i>`))
    await expect('pass', ...b(`<i data-t="3"></i>`, 'nat | "99+"'))
    await expect(/arithmetic needs numbers, got "99\+"/, ...b(`<i data-t="99+"></i>`, 'nat | "99+"'))
    // only if it's reached
    await expect('pass', `<i data-t="3"></i><i data-t="abc"></i>`, `behaviour b(t: text) where some(<i data-t={t} />) and t != "abc" and t + 1 == 4 {}`)
  })

  test('any value can be typed', async () => {
    const typed = (type: string, as: string) => expect('pass', '<input>', `behaviour b(v: ${type}) { type v <input /> assert some(<input>{${as}}</input>) }`)
    await typed('bool', 'v')
    await typed('1 | "two"', 'v')
  })

  test('a step shows each value as its bind is written', async () => {
    const [r] = await run('', `behaviour b(n: 3, t: text(length: 0), same: "3", on: true, c: nat(max: 7, min: 7) | "99+", s: "open") { assert 1 == 2 }`, 20)
    const shown = new Set(r.failures.map((f) => f.steps[0].text))
    for (const text of shown) assert.match(text, /^b\(n: 3, t: "", same: "3", on: true, c: (7|"99\+"), s: "open"\)$/)
    assert.equal(shown.size, 2)
  })

  test('values listed after a colon are tried as an input, and a call with another is a step that cannot happen', async () => {
    const page = `<p data-v="1"></p>`
    await expect('pass', page, `behaviour b(d: 1 | 2) where none(<p data-v={d} />) { assert d == 2 }`)
    await expect('pass', '', `behaviour b(d: nat | "99+") { assert d != "-1" }`)
    const D = `behaviour d(v: 1 | 2) { assert v != 0 }`
    await expect('pass', page, `${D} behaviour b(x: nat) where some(<p data-v={x} />) { d(v: x + 1) }`)
    await expect('never', page, `${D} behaviour b(x: nat) where some(<p data-v={x} />) { d(v: x + 2) }`)
  })

  test('an input with few values tries every one, and the where picks', async () => {
    const page = [1, 2, 4].map((v) => `<p data-v="${v}"></p>`).join('')
    await expect('pass', page, `behaviour b(d: nat(min: 1, max: 4)) where none(<p data-v={d} />) { assert d == 3 }`)
    await expect('never', page, `behaviour b(d: nat(min: 1, max: 2)) where none(<p data-v={d} />) {}`)
    const [r] = await run(`<p data-x="0"></p><p data-x="1"></p>`, `behaviour b(x: nat, d: nat(min: 1, max: 3)) where some(<p data-x={x} />) { assert 1 == 2 }`, 60)
    assert.equal(new Set(r.failures.map((f) => JSON.stringify(f.steps[0].values))).size, 6)
  })

  test('a nat with limits read from the page only reads values within them, and a call outside it is a step that cannot happen', async () => {
    assert.deepEqual(await reads([0, 3, 9, 10].map((x) => `<b data-x="${x}"></b>`).join(''), 'x: nat(min: 1, max: 9)', '<b data-x={x} />'), [{ x: '3' }, { x: '9' }])
    const page = cell(0, 0, 'init', 'false')
    const D = `behaviour d(v: nat(min: 1, max: 9)) { assert v != 0 }`
    await expect('never', page, `${D} behaviour b${ANY} { d(v: x) }`)
    await expect('pass', page, `${D} behaviour b${ANY} { d(v: x + 1) }`)
  })

  // about 1 in 20 of the values pass
  test('a generated value that the where rules out is tried again, with another one', async () => {
    const often = async (spec: string, page = '') => (await run(page, spec, 40))[0].passed
    assert.ok((await often(`behaviour b(n: nat(max: 200)) where nat(max: 9, value: n) { assert n != 10 }`)) >= 35)
    assert.ok((await often(`behaviour b(n: nat(max: 200), m: nat(max: n)) where n == m + 1 { assert n != m }`)) >= 20)
    // also with a value from the page, which may be the wrong one
    assert.ok((await often(`behaviour b(x: nat, n: nat(max: 200)) where some(<b data-x={x} />) and x == 2 and nat(max: 9, value: n) { assert x == 2 }`, '<b data-x="1"></b><b data-x="2"></b>')) >= 35)
    // there's none, so it gives up
    await expect('never', '', `behaviour b(n: nat) where n + 1 == n {}`)
  })

  test('a generated text is words, and a rawstring is any characters', async () => {
    const [{ failures }] = await run('', `behaviour t(s: text, raw: rawstring) { assert 1 == 2 }`, 50)
    const values = failures.map((f) => f.steps[0].values as { s: string; raw: string })
    for (const { s, raw } of values) {
      assert.match(s, /^[a-z]+( [a-z]+)*$/)
      assert.match(raw, /^[!-~]+( [!-~]+)*$/)
    }
    assert.ok(values.some(({ raw }) => /[<&]/.test(raw)))
  })

  test('only a rawstring finds an app that does not escape its HTML', async () => {
    const page = `<input oninput="p.innerHTML = this.value"><p id="p"></p>`
    const b = (type: string) => `behaviour b(s: ${type}) { type s <input /> assert some(<p>{s}</p>) }`
    await expect('pass', page, b('text'), 50)
    const [{ failures }] = await run(page, b('rawstring'), 500)
    assert.ok(failures.length > 0)
    assert.ok(failures.every((f) => /[<&]/.test(String(f.steps[0].values.s))))
  })

  test('match runs the block for the case', async () =>
    void await expect('pass', cell(0, 0, 'open', 'true') + cell(1, 0, 'init', 'false'), `behaviour b() {
      for cell(state, mine) in all(cell()) { match state { "init" { assert mine == false } "open" { assert mine == true } "flagged" { assert 1 == 2 } } }
    }`))

  // `assert 1 == 2` is where it shouldn't get
  const arms = (arms: string, where = '') => `
    pattern Even(half: nat, value) where value == half * 2 is nat
    pattern says(n: text, kind: text) is <b data-n={n} data-kind={kind} />
    behaviour b() { for says(n, kind) in all(says) ${where} { match n { ${arms} } } }`
  const says = (...pairs: [n: string, kind: string][]) => pairs.map(([n, kind]) => `<b data-n="${n}" data-kind="${kind}"></b>`).join('')

  test('match runs the first arm that matches, and only that one', async () => {
    const page = says(['0', 'small'], ['9', 'small'], ['10', 'even'], ['11', 'nat'], ['a', 'other'], ['', 'other'])
    const is = (what: string) => `{ assert kind == "${what}" }`
    await expect('pass', page, arms(`nat(max: 9) ${is('small')} Even ${is('even')} nat ${is('nat')} else ${is('other')}`))
    // in another order, `nat` gets them all
    await expect(/assert failed/, page, arms(`nat ${is('nat')} else ${is('other')}`))
    await expect('pass', says(['3', '3'], ['4', 'x']), arms(`kind {} else { assert kind == "x" }`)) // a variable is its value
  })

  test('a match where nothing matches fails', async () => {
    await expect(/^no arm matches `n`, which is "a"$/, says(['1', ''], ['a', '']), arms('nat {}'))
    await expect(/^no arm matches `n`, which is 12$/, says(['12', '']), arms('nat(max: 9) {} "a" {}'))
    await expect('pass', says(['1', ''], ['a', '']), arms('nat {}', 'where n != "a"'))
    await expect('pass', says(['a', '']), arms('nat { assert 1 == 2 } else {}'))
  })

  test('count as passed each time they get to the end, also when called', async () => {
    const [never, called, caller] = await run(`<p>`, `behaviour never() where some(<nope />) {} behaviour called() {} behaviour caller() { called() }`, 4)
    assert.deepEqual([never.passed, called.passed, caller.passed > 0], [0, 4, true])
  })

  test('consecutive walks start with every case in turn', async () => {
    const results = await run(`<p>`, `pattern E is "a" | "b" | "c" | "d" | "e" behaviour b(e: E) {} behaviour other() {}`, 6)
    assert.deepEqual(results.map((r) => r.passed), [1, 1, 1, 1, 1, 1])
  })

  test('a failure says where it was, and with which values', async () => {
    const r = await expect(/^assert failed$/, cell(3, 4, 'open', 'false'), `behaviour b() { c() }
behaviour c() {
  for cell(x, y) in all(cell()) {
    assert none(cell(x, y))
  }
}`)
    assert.deepEqual(r.failures[0].where, { file: 'a.fdl', line: 10, code: 'assert none(cell(x, y))' })
    assert.deepEqual(r.failures[0].steps, [{ text: 'c()', values: {} }, { text: 'for cell(x: 3, y: 4) in all(cell())', values: { x: '3', y: '4' } }])
  })
})

/** Checks that the first invariant in a spec fails on page load, which no behaviour did. */
async function failsOnLoad(page: string, spec: string) {
  const [i, ...rest] = await run(page, spec, 5)
  assert.deepEqual([i.failures.length, rest.flatMap((r) => r.failures)], [5, []], spec)
  for (const f of i.failures) assert.match(f.steps[0].text, /, on page load$/)
}

describe('within', () => {
  const HIT = `<script>onclick = (e) => (e.target.dataset.hit = '')</script>`
  const page = `<div id="a"><i>x</i><b>1</b></div><div id="b"><i>x</i><b>2</b><b>3</b></div><i>x</i>${HIT}`
  const b = (body: string) => `behaviour b() { ${body} }`

  test('acts on an element inside another, and not on the same one elsewhere', async () => {
    await expect(/matching <i \/>, found 3/, page, b('click <i />'))
    // what can be anything is shown as its pattern
    await expect(/matching <i data-n=\{nat\} \/>, found 0/, page, `pattern item(n: nat) is <i data-n={n} /> ${b('click item()')}`)
    await expect(/matching <i data-n=\{nat\(max: 3\)\} \/>, found 0/, page, b('click <i data-n={nat(max: 3)} />'))
    await expect('pass', page, b(`within <any id="b" /> { click <i /> assert some(<i data-hit />) }
      assert some(<any id="b"><i data-hit /></any>) and len(<any data-hit />) == 1`))
    await expect('pass', `<form><input></form><input>`, b(`within <form /> { type "x" <input /> assert some(<input>x</input>) } assert len(<input>x</input>) == 1`))
    await expect('pass', `<p><b draggable="true">x</b><i ondragover="event.preventDefault()" ondrop="this.dataset.hit = ''">y</i></p><b>x</b><i>y</i>`,
      b(`within <p /> { drag <b /> to <i /> assert some(<i data-hit />) }`))
  })

  test('conditions and for only look inside, and not at the element itself', async () => {
    await expect('pass', page, b(`within <any id="b" /> { assert len(<b />) == 2 and len(<b />) == len(<b />) and none(<b>1</b>) and none(<div />) } assert len(<b />) == 3`))
    const cells = `<p>${cell(1, 0, 'open', 'false')}</p>${cell(2, 0, 'open', 'false')}<b data-state="open"></b>`
    await expect('pass', cells, b(`within <p /> { for cell(x) in all(<any data-state="open" />) where some(cell(x)) { assert x == 1 } }`), 20)
    await expect('pass', cells, b(`within <p /> {
      assert len(for cell(x: a) in all(cell())) == 1
        and none(for cell(x: a) in all(cell()) where some(cell(x: a + 1)))
    }`))
  })

  test('can be nested, and ends with its block', async () =>
    void await expect('pass', `<ul><li id="a"><b>x</b></li><li id="b"><b>x</b></li></ul><li id="a"><b>x</b></li>`,
      b(`within <ul /> { within <li id="a" /> { assert len(<b />) == 1 } assert len(<b />) == 2 } assert len(<b />) == 3`)))

  test('uses the values of the behaviour', async () =>
    void await expect('pass', `<p data-x="1"><b>1</b></p><p data-x="2"><b>2</b></p>`,
      `behaviour b(x: nat) where some(<p data-x={x} />) { within <p data-x={x} /> { assert some(<b>{x}</b>) and len(<b />) == 1 } }`))

  test('needs exactly one element', async () => {
    await expect(/^within: expected exactly 1 element matching <p \/>, found 0$/, '', b(`within <p /> {}`))
    await expect(/^within: expected exactly 1 element matching <p \/>, found 2$/, '<p></p><p></p>', b(`within <p /> {}`))
  })

  test('finds its element again for each statement', async () => {
    const redraws = `<div id="box"></div><script>const draw = (n) => (box.innerHTML = '<p><b data-n="' + n + '" onclick="draw(' + (n + 1) + ')">x</b></p>'); draw(0)</script>`
    await expect('pass', redraws, b(`within <p /> { click <b /> click <b /> assert some(<b data-n="2" />) }`))
    // `none` would pass if an element that's gone had nothing in it
    const r = await expect(/^within: .* found 0$/, `<p><b onclick="this.parentElement.remove()">x</b></p>`, `behaviour b() {
      within <p /> {
        click <b />
        assert none(<b />)
      }
    }`)
    assert.equal(r.failures[0].where.code, 'assert none(<b />)')
    assert.deepEqual(r.failures[0].steps.map((s) => s.text), ['b()', 'within <p />'])
  })

  test('called behaviours and invariants still see the whole page', async () => {
    const counts = `behaviour all_three() where some(<any id="a" />) { assert len(<b />) == 3 }`
    await expect('pass', page, `${counts} behaviour b() { within <any id="b" /> { all_three() click <i /> all_three() assert len(<b />) == 2 } }`)
    const three = (n: number) => `behaviour b() { within <any id="b" /> { click <i /> assert len(<b />) == 2 } }
      invariant i() where some(<any id="a" />) { assert len(<b />) == ${n} }`
    await expect('pass', page, three(3))
    await failsOnLoad(page, three(2))
  })

  test('works in an invariant', async () => {
    const inv = `behaviour b() {} invariant i(id: text) where some(<div id={id} />) { within <div id={id} /> { assert len(<b />) == 1 } }`
    await expect('pass', `<div id="a"><b></b></div><div id="b"><b></b></div>`, inv)
    await failsOnLoad(page, inv)
  })
})

describe('invariants', () => {
  const FINE = `invariant fine(x: nat) where some(<any data-x={x} />) { assert none(<any data-x={x} data-bad />) }`
  const steps = async (page: string) => {
    const [r] = await run(page, `behaviour b() { click <button /> keypress "up" } ${FINE}`)
    return r.failures.map((f) => f.steps.map((s) => s.text))
  }

  test('are checked for every match, on load and after every action', async () => {
    const page = (button: string, more = '') => `<p data-x="1"></p><p data-x="2" ${button && `id="p"`} ${more}></p><button onclick="${button}">b</button>`
    assert.deepEqual(await steps(page('')), [])
    assert.deepEqual(await steps(page('', 'data-bad')), [['fine(x: 2), on page load']])
    assert.deepEqual(await steps(page(`p.dataset.bad = ''`)), [['b()', 'fine(x: 2), after click (line 7)']])
    assert.deepEqual(await steps(page('') + `<script>onkeydown = () => (document.querySelector('p').dataset.bad = '')</script>`), [['b()', 'fine(x: 1), after keypress "up" (line 7)']])
  })
})

describe('actions', () => {
  const button = (onclick: string, more = '') => `<button data-state="init" onclick="${onclick}" ${more}>b</button>`
  const OPENS = `this.dataset.state = 'open'`
  const CLICK = `behaviour b() { click <button /> assert some(<button data-state="open" />) }`

  test('an app has to update before its event handler returns', async () => {
    await expect('pass', button(OPENS), CLICK)
    for (const later of ['setTimeout', 'queueMicrotask']) await expect(/^assert failed$/, button(`${later}(() => ${OPENS})`), CLICK)
  })

  test('need exactly one element', async () => {
    for (const action of ['click <b />', 'right click <b />', 'type "a" <b />', 'drag <b /> to <body />', 'drag <body /> to <b />'])
      for (const [page, n] of [['', 0], ['<b>1</b><b>2</b>', 2]] as const) await expect(new RegExp(`expected exactly 1 element matching <b />, found ${n}`), page, `behaviour b() { ${action} }`)
  })

  test(`refuse what a user can't do`, async () => {
    await expect(/can't click: it isn't visible/, button(OPENS, 'hidden'), CLICK)
    await expect(/can't click: it's disabled/, button(OPENS, 'disabled'), CLICK)
    for (const field of ['<input type="checkbox">', '<input readonly>', '<input disabled>', '<fieldset disabled><input></fieldset>', '<button>b</button>'])
      await expect(/can't type: it isn't something you can type into/, field, `behaviour b() { type "x" ${field.includes('input') ? '<input />' : '<button />'} }`)
  })

  test('right click is a contextmenu, not a click', async () =>
    void await expect('pass', button(OPENS, `oncontextmenu="this.dataset.state = 'flagged'"`), `behaviour b() { right click <button /> assert some(<button data-state="flagged" />) }`))

  test('type replaces what is there, with any text or nat', async () =>
    void await expect('pass', `<input value="old" oninput="p.textContent = p.dataset.v = this.value"><p id="p"></p>`, `
      behaviour b(s: rawstring, n: nat) {
        type s <input /> assert some(<p data-v={s}>{s}</p>)
        type n <input /> assert some(<p data-v={n}>{n}</p>)
        type "" <input /> assert some(<p data-v="" />)
      }`, 50))

  test('keypress goes where the focus is, and enter submits a form unless prevented', async () => {
    const form = (keydown = '') => `<form onsubmit="event.preventDefault(); this.dataset.sent = this.q.value"><input name="q" onkeydown="${keydown}"></form>`
    const spec = `behaviour b() { type "x" <input /> keypress "enter" assert some(<form data-sent="x" />) }`
    await expect('pass', form(), spec)
    await expect(/^assert failed$/, form('event.preventDefault()'), spec)
    await expect('pass', `<script>onkeydown = (e) => (document.body.dataset.key = e.key + e.target.tagName)</script>`, `behaviour b() { keypress "up" assert some(<body data-key="ArrowUpBODY" />) }`)
  })

  describe('drag', () => {
    // logs every drag event on the <body>, as `type:target`
    const LOG = `<script>for (const type of ['dragstart', 'dragenter', 'dragover', 'dragleave', 'drop', 'dragend'])
      addEventListener(type, (e) => (document.body.dataset.log = (document.body.dataset.log ?? '') + type + ':' + e.target.localName + ' '))</script>`
    const page = ({ b = 'draggable="true"', p = 'ondragover="event.preventDefault()"' } = {}) => `<b ${b}><i>x</i></b><p ${p}>y</p>${LOG}`
    const logs = (log: string, from = '<b />') => `behaviour b() { drag ${from} to <p /> assert some(<body data-log="${log} " />) }`

    test('drops where the app takes it, and only there', async () => {
      await expect('pass', page(), logs('dragstart:b dragenter:p dragover:p drop:p dragend:b'))
      await expect('pass', page({ p: '' }), logs('dragstart:b dragenter:p dragover:p dragleave:p dragend:b'))
    })

    test('drags the closest draggable element', async () =>
      void await expect('pass', page(), logs('dragstart:b dragenter:p dragover:p drop:p dragend:b', '<i />')))

    test('carries data, and says where it is', async () =>
      void await expect('pass', page({
        b: `draggable="true" ondragstart="event.dataTransfer.setData('text/plain', 'hi')"`,
        p: `ondragover="event.preventDefault()" ondrop="this.dataset.got = event.dataTransfer.getData('text/plain'); this.dataset.over = document.elementFromPoint(event.clientX, event.clientY) === this"`,
      }), `behaviour b() { drag <b /> to <p /> assert some(<p data-got="hi" data-over="true" />) }`))

    test('refuses what a user can\'t do', async () => {
      const spec = `behaviour b() { drag <b /> to <p /> }`
      await expect(/can't drag: it isn't draggable/, page({ b: '' }), spec)
      await expect(/can't drag: it isn't visible/, page({ b: 'draggable="true" hidden' }), spec)
      await expect(/can't drag: where it goes isn't visible/, page({ p: 'hidden' }), spec)
      await expect(/can't drag: the app prevented it/, page({ b: 'draggable="true" ondragstart="event.preventDefault()"' }), spec)
    })

    test('is one action for the invariants', async () => {
      const spec = `behaviour b() { drag <b /> to <p /> } invariant fine() { assert none(<p data-bad />) }`
      const over = `ondragover="event.preventDefault(); this.dataset.bad = ''"`
      await expect('pass', page({ p: `${over} ondrop="delete this.dataset.bad"` }), spec)
      const r = await expect(/^assert failed$/, page({ p: over }), spec)
      assert.match(r.failures[0].steps.at(-1)!.text, /^fine\(\), after drag/)
    })
  })

  describe('the mouse', () => {
    // logs the events of one kind on every element, as `type:target`, without the prefix
    const LOG = (kind: string) => `<script>for (const el of document.querySelectorAll('[id]')) for (const type of ['over', 'out', 'enter', 'leave', 'move'])
      el.addEventListener('${kind}' + type, (e) => { if (e.target === el) document.body.dataset.log = (document.body.dataset.log ?? '') + type + ':' + el.id + ' ' })</script>`
    const page = `<div id="box"><b id="b">x</b><i id="i" draggable="true">y</i></div><p id="p" ondragover="event.preventDefault()">z</p>`
    const ENTER_B = 'over:b enter:box enter:b move:b'
    const logs = async (actions: string, log: string) => {
      for (const kind of ['mouse', 'pointer']) await expect('pass', page + LOG(kind), `behaviour b() { ${actions} assert some(<body data-log="${log} " />) }`)
    }

    test('hover enters an element, and leaves the last one', async () => {
      await logs('hover <b />', ENTER_B)
      await logs('hover <b /> hover <b />', `${ENTER_B} move:b`)
      await logs('hover <b /> hover <i />', `${ENTER_B} out:b leave:b over:i enter:i move:i`)
      await logs('hover <b /> hover <p />', `${ENTER_B} out:b leave:b leave:box over:p enter:p move:p`)
      await logs('hover <b /> hover <div />', `${ENTER_B} out:b leave:b over:box move:box`)
    })

    test('every mouse action moves it', async () => {
      await logs('click <b />', ENTER_B)
      await logs('right click <b />', ENTER_B)
      await logs('hover <b /> click <p />', `${ENTER_B} out:b leave:b leave:box over:p enter:p move:p`)
      await logs('drag <i /> to <p />', 'over:i enter:box enter:i move:i out:i leave:i leave:box over:p enter:p move:p')
    })

    test('says where it is and where it came from', async () =>
      void await expect('pass', page + `<script>p.onpointerover = (e) => Object.assign(p.dataset, {
          from: e.relatedTarget.id, type: e.pointerType, over: document.elementFromPoint(e.clientX, e.clientY) === p })</script>`,
        `behaviour b() { hover <b /> hover <p /> assert some(<p data-from="b" data-type="mouse" data-over="true" />) }`))

    test('hover needs one visible element, but it can be disabled', async () => {
      await expect(/found 0/, '', `behaviour b() { hover <b /> }`)
      await expect(/can't hover: it isn't visible/, '<b hidden>x</b>', `behaviour b() { hover <b /> }`)
      await expect('pass', '<button disabled>x</button>', `behaviour b() { hover <button /> }`)
    })

    test('what hovering shows can be clicked', async () =>
      void await expect('pass', `<div onmouseenter="b.hidden = false" onmouseleave="b.hidden = true"><i>menu</i><b id="b" hidden onclick="this.dataset.hit = ''">x</b></div>`,
        `behaviour b() { hover <i /> click <b /> assert some(<b data-hit />) }`))

    test('an element the app redraws or removes under the mouse', async () => {
      await expect('pass', `<div id="box"></div><script>const draw = () => (box.innerHTML = '<b onclick="box.dataset.hit = 1">x</b>'); draw(); box.onmouseenter = draw</script>`,
        `behaviour b() { click <b /> assert some(<div data-hit />) }`)
      await expect('pass', `<b onclick="this.remove()">x</b><p onmouseover="this.dataset.over = ''">y</p>`, `behaviour b() { click <b /> hover <p /> assert some(<p data-over />) }`)
    })

    test('a failure says if the app looked for `:hover`', async () => {
      const looks = async (key: string) => {
        const r = await expect(/^assert failed$/, `<b data-x=":hover">x</b><style>b:hover { color: red }</style><script>onkeydown = () => { ${key} }</script>`,
          `behaviour b() { hover <b data-x=":hover" /> keypress "space" assert none(<b />) }`)
        return r.failures[0].readsHover
      }
      for (const key of [`document.querySelector('b:hover')`, `document.querySelectorAll(':hover')`, `document.body.matches(':hover')`, `document.body.closest('p, :hover')`])
        assert.equal(await looks(key), true, key)
      assert.equal(await looks(`document.querySelector('b')`), false)
    })
  })

  test('errors in the app are reported with the failure', async () => {
    const r = await expect(/^assert failed$/, button(`throw new Error('oops')`), CLICK)
    assert.match(r.failures[0].errors[0], /oops/)
  })

  test('every walk starts from a fresh app', async () =>
    void await expect('pass', button(`localStorage.n = window.n = 1`) + `<script>if (localStorage.n || window.n) document.body.dataset.stale = ''</script>`, `behaviour b() { assert none(<body data-stale />) click <button /> }`))
})

describe('walks', () => {
  const walk = (page: string, spec: string, walks = 20, steps = 20, s = seed()) =>
    runner.run(spec, 'a.fdl', `<!doctype html><body>${page}</body>`, { walks, steps, seed: s })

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

  test('walks reach what a fresh page never has', async () => {
    const { results, steps } = await walk(`<ul></ul>` + LIST.replace(/>= 3/, '> 99'), ADD + CLICK_ITEM, 5, 10)
    assert.deepEqual(results.map((r) => [r.name, r.failures.length, r.passed > 0]), [['add', 0, true], ['click_item', 0, true]])
    assert.equal(steps, 50)
  })

  test('a walk tries every case it can before it repeats one', async () => {
    const { results } = await walk(`<p>`, `pattern E is "a" | "b" | "c" behaviour b(e: E) {} behaviour other() {}`, 1, 4)
    assert.deepEqual(results.map((r) => r.passed), [1, 1, 1, 1])
  })

  test('a failure is shrunk to the fewest steps, with short names, and a step that cannot happen any more goes too', async () => {
    const { results } = await walk(LIST, ADD + CLICK_ITEM)
    const { failures } = results[1]
    for (const f of failures) assert.match(f.walk.calls[0], /^add\(s: "s 1"\)$/)
    // the first walk to find it drops steps, the others only get short names
    const shrunk = failures[0].walk
    assert.equal(shrunk.calls.length, 4)
    assert.deepEqual(shrunk.calls.slice(0, 3), ['add(s: "s 1")', 'add(s: "s 2")', 'add(s: "s 3")'])
    assert.match(shrunk.calls[3], /^click_item\(s: "s [123]"\)$/)
    assert.ok(shrunk.from >= 4)
  })

  test(`a walk's seed runs it again, and shrinks it the same way`, async () => {
    const failures = async (walks: number, seed: number) => (await walk(LIST, ADD + CLICK_ITEM, walks, 20, seed))[`results`][1].failures
    const [first] = await failures(20, 7)
    assert.deepEqual(await failures(20, 7), await failures(20, 7))
    const [again] = await failures(1, first.walk!.seed)
    assert.deepEqual(again, first)
  })

  test('any walk runs again from its seed alone, whatever walks came before it', async () => {
    const html = `<!doctype html><body>${LIST}</body>`
    const walks = (n: number, s: number) => runner.run(ADD + CLICK_ITEM, 'a.fdl', html, { walks: n, steps: 20, seed: s, shrink: false })
    const later = (await walks(20, 7)).results[1].failures.filter((f) => f.walk.seed !== 7)
    assert.ok(later.length > 5)
    for (const f of later) assert.deepEqual((await walks(1, f.walk.seed)).results[1].failures, [f])
  })

  test(`the seed is the app's Math.random too`, async () => {
    const page = `<p></p><script>document.querySelector('p').textContent = String(Math.random())</script>`
    const spec = `behaviour b(s: text) where some(<p>{s}</p>) { assert none(<p>{s}</p>) }`
    const shown = async (seed: number) => (await walk(page, spec, 1, 1, seed)).results[0].failures[0].steps[0].values.s
    assert.equal(await shown(1), await shown(1))
    assert.notEqual(await shown(1), await shown(2))
  })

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

  test('the debugger lists the behaviours that can run, leaving out the parts of `where` that read a string or nat', async () => {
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

  test('a walk ends when nothing can happen', async () => {
    const { results, steps } = await walk(`<p>`, `behaviour b() where some(<b />) {}`, 3, 10)
    assert.deepEqual([results[0].passed, steps], [0, 0])
  })
})
