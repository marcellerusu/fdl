import fc from 'fast-check'
import { runs } from './runs.ts'

// what was clicked says so: <button data-hit>
const HIT = `onclick="this.dataset.hit = ''"`

// ---- an action needs exactly one element ------------------------------------------

export const click = runs({}, () => ({
  spec: `
    behaviour b() {
      click <button />
      assert some(<button data-hit />)
    }
  `,
  page: `<button ${HIT}>go</button>`,
  out: 'passes',
}))

const onOne = fc.constantFrom('click', 'right click', 'hover', 'type "a"')

export const actNothing = runs({ act: onOne }, ({ act }) => ({
  spec: `
    behaviour b() {
      ${act} <button />
    }
  `,
  page: '<p>go</p>',
  out: { message: 'expected exactly 1 element matching <button />, found 0', at: `${act} <button />`, in: ['b()'] },
}))

export const actSeveral = runs({ act: onOne, n: fc.integer({ min: 2, max: 5 }) }, ({ act, n }) => ({
  spec: `
    behaviour b() {
      ${act} <button />
    }
  `,
  page: '<button>go</button>'.repeat(n),
  out: { message: `expected exactly 1 element matching <button />, found ${n}`, at: `${act} <button />`, in: ['b()'] },
}))

export const dragToSeveral = runs({ n: fc.integer({ min: 2, max: 5 }) }, ({ n }) => ({
  spec: `
    behaviour b() {
      drag <b /> to <p />
    }
  `,
  page: `
    <b draggable="true">card</b>
    ${'<p>column</p>'.repeat(n)}
  `,
  out: { message: `expected exactly 1 element matching <p />, found ${n}`, at: 'drag <b /> to <p />', in: ['b()'] },
}))

// ---- and one that a user could do it to -------------------------------------------

export const actHidden = runs({ act: onOne }, ({ act }) => ({
  spec: `
    behaviour b() {
      ${act} <button />
    }
  `,
  page: '<button hidden>go</button>',
  out: { message: `can't ${act.replace(' "a"', '')}: it isn't visible`, at: `${act} <button />`, in: ['b()'] },
}))

export const clickDisabled = runs({}, () => ({
  spec: `
    behaviour b() {
      click <button />
    }
  `,
  page: '<button disabled>go</button>',
  out: { message: "can't click: it's disabled", at: 'click <button />', in: ['b()'] },
}))

// it can still be looked at
export const hoverDisabled = runs({}, () => ({
  spec: `
    behaviour b() {
      hover <button />
    }
  `,
  page: '<button disabled>go</button>',
  out: 'passes',
}))

export const typeNotInField = runs({ field: fc.constantFrom('<input type="checkbox">', '<input readonly>', '<input disabled>') }, ({ field }) => ({
  spec: `
    behaviour b() {
      type "milk" <input />
    }
  `,
  page: field,
  out: { message: "can't type: it isn't something you can type into", at: 'type "milk" <input />', in: ['b()'] },
}))

export const dragNotDraggable = runs({}, () => ({
  spec: `
    behaviour b() {
      drag <b /> to <p />
    }
  `,
  page: `
    <b>card</b>
    <p>column</p>
  `,
  out: { message: "can't drag: it isn't draggable", at: 'drag <b /> to <p />', in: ['b()'] },
}))

export const dragHidden = runs({}, () => ({
  spec: `
    behaviour b() {
      drag <b /> to <p />
    }
  `,
  page: `
    <b draggable="true" hidden>card</b>
    <p>column</p>
  `,
  out: { message: "can't drag: it isn't visible", at: 'drag <b /> to <p />', in: ['b()'] },
}))

export const dragToHidden = runs({}, () => ({
  spec: `
    behaviour b() {
      drag <b /> to <p />
    }
  `,
  page: `
    <b draggable="true">card</b>
    <p hidden>column</p>
  `,
  out: { message: "can't drag: where it goes isn't visible", at: 'drag <b /> to <p />', in: ['b()'] },
}))

export const dragPrevented = runs({}, () => ({
  spec: `
    behaviour b() {
      drag <b /> to <p />
    }
  `,
  page: `
    <b draggable="true" ondragstart="event.preventDefault()">card</b>
    <p>column</p>
  `,
  out: { message: "can't drag: the app prevented it", at: 'drag <b /> to <p />', in: ['b()'] },
}))

// ---- what each action does --------------------------------------------------------

export const rightClick = runs({}, () => ({
  spec: `
    behaviour b() {
      right click <button />
      assert some(<button data-menu />)
      assert none(<button data-hit />)
    }
  `,
  page: `<button ${HIT} oncontextmenu="this.dataset.menu = ''">go</button>`,
  out: 'passes',
}))

export const hover = runs({}, () => ({
  spec: `
    behaviour b() {
      hover <b />
      assert some(<b data-over="true" />)
      hover <p />
      assert some(<b data-over="false" />)
    }
  `,
  page: `
    <b onmouseenter="this.dataset.over = true" onmouseleave="this.dataset.over = false">menu</b>
    <p>elsewhere</p>
  `,
  out: 'passes',
}))

export const typeReplaces = runs({}, () => ({
  spec: `
    pattern field(content: text) is <input>{content}</input>
    behaviour b() {
      type "milk" <input />
      assert some(field(content: "milk"))
      type "" <input />
      assert some(field(content: ""))
    }
  `,
  page: '<input value="old">',
  out: 'passes',
}))

// and the app hears about it, whatever is typed
export const typeTells = runs({ kind: fc.constantFrom('text', 'rawstring', 'nat', 'bool') }, ({ kind }) => ({
  spec: `
    behaviour b(typed: ${kind}) {
      type typed <input />
      assert some(<p data-typed={typed}>{typed}</p>)
    }
  `,
  page: `
    <input oninput="p.textContent = p.dataset.typed = this.value">
    <p id="p"></p>
  `,
  out: 'passes',
}))

// where the focus is
export const keypress = runs({}, () => ({
  spec: `
    behaviour b() {
      type "milk" <input />
      keypress "up"
      assert some(<input data-key="ArrowUp" />)
    }
  `,
  page: '<input onkeydown="this.dataset.key = event.key">',
  out: 'passes',
}))

// no other key does what a browser would do for it
export const spaceDoesNotClick = runs({}, () => ({
  spec: `
    behaviour b() {
      keypress "space"
      assert some(<button data-key=" " />)
      assert none(<button data-hit />)
    }
  `,
  page: `
    <button id="it" ${HIT} onkeydown="this.dataset.key = event.key">go</button>
    <script>it.focus()</script>
  `,
  out: 'passes',
}))

export const enterSubmits = runs({}, () => ({
  spec: `
    behaviour b() {
      type "milk" <input />
      keypress "enter"
      assert some(<form data-sent />)
    }
  `,
  page: `
    <form onsubmit="event.preventDefault(); this.dataset.sent = ''">
      <input>
    </form>
  `,
  out: 'passes',
}))

export const drag = runs({}, () => ({
  spec: `
    behaviour b() {
      drag <b /> to <p />
      assert some(<p data-dropped />)
    }
  `,
  page: `
    <b draggable="true">card</b>
    <p ondragover="event.preventDefault()" ondrop="this.dataset.dropped = ''">column</p>
  `,
  out: 'passes',
}))

// the app didn't say that it takes the drop, which isn't a failure by itself
export const dragNotTaken = runs({}, () => ({
  spec: `
    behaviour b() {
      drag <b /> to <p />
      assert none(<p data-dropped />)
    }
  `,
  page: `
    <b draggable="true">card</b>
    <p ondrop="this.dataset.dropped = ''">column</p>
  `,
  out: 'passes',
}))

// ---- the events it sends, in order -----------------------------------------------------

/** Keeps the events of these types as `type:id` on the <body>, for each element with an id that they reach. */
const log = (types: string[]) => `
    <script>
      const seen = []
      for (const el of document.querySelectorAll('[id]'))
        for (const type of ${JSON.stringify(types)})
          el.addEventListener(type, (e) => {
            if (e.target === el) document.body.dataset.log = (seen.push(type + ':' + el.id), seen.join(' '))
          })
    </script>
`

// every mouse action moves it there first
export const mouseMoves = runs({ kind: fc.constantFrom('mouse', 'pointer'), act: fc.constantFrom('hover', 'click', 'right click') }, ({ kind, act }) => ({
  spec: `
    behaviour b() {
      hover <b />
      assert some(<body data-log="KINDover:b KINDenter:box KINDenter:b KINDmove:b" />)
      ${act} <i />
      assert some(<body data-log="KINDover:b KINDenter:box KINDenter:b KINDmove:b KINDout:b KINDleave:b KINDover:i KINDenter:i KINDmove:i" />)
    }
  `.replaceAll('KIND', kind),
  page: `
    <div id="box">
      <b id="b">one</b>
      <i id="i">two</i>
    </div>
    ${log(['over', 'out', 'enter', 'leave', 'move'].map((type) => kind + type))}
  `,
  out: 'passes',
}))

// and a click is only a click: nothing is pressed or let go
export const clickAlone = runs({}, () => ({
  spec: `
    behaviour b() {
      click <i />
      assert some(<body data-log="click:i" />)
    }
  `,
  page: `
    <i id="i">go</i>
    ${log(['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'])}
  `,
  out: 'passes',
}))

const DRAG = ['dragstart', 'dragenter', 'dragover', 'dragleave', 'drop', 'dragend']

export const dragEvents = runs({}, () => ({
  spec: `
    behaviour b() {
      drag <b /> to <p />
      assert some(<body data-log="dragstart:b dragenter:p dragover:p drop:p dragend:b" />)
    }
  `,
  page: `
    <b id="b" draggable="true">card</b>
    <p id="p" ondragover="event.preventDefault()">column</p>
    ${log(DRAG)}
  `,
  out: 'passes',
}))

export const dragEventsNotTaken = runs({}, () => ({
  spec: `
    behaviour b() {
      drag <b /> to <p />
      assert some(<body data-log="dragstart:b dragenter:p dragover:p dragleave:p dragend:b" />)
    }
  `,
  page: `
    <b id="b" draggable="true">card</b>
    <p id="p">column</p>
    ${log(DRAG)}
  `,
  out: 'passes',
}))

// what's dragged is the closest thing around it that can be, and it carries the app's data
export const dragCarries = runs({}, () => ({
  spec: `
    behaviour b() {
      drag <i /> to <p />
      assert some(<p data-got="milk" />)
    }
  `,
  page: `
    <b draggable="true" ondragstart="event.dataTransfer.setData('text/plain', 'milk')"><i>card</i></b>
    <p ondragover="event.preventDefault()" ondrop="this.dataset.got = event.dataTransfer.getData('text/plain')">column</p>
  `,
  out: 'passes',
}))

// ---- an assert is about the page as it is when it's reached -----------------------

export const assertFails = runs({}, () => ({
  spec: `
    behaviour b() {
      click <button />
      assert none(<button data-hit />)
    }
  `,
  page: `<button ${HIT}>go</button>`,
  out: { message: 'assert failed', at: 'assert none(<button data-hit />)', in: ['b()'] },
}))

// an update that comes after the event is too late
export const assertTooEarly = runs({ later: fc.constantFrom('setTimeout', 'queueMicrotask') }, ({ later }) => ({
  spec: `
    behaviour b() {
      click <button />
      assert some(<button data-hit />)
    }
  `,
  page: `<button onclick="${later}(() => (this.dataset.hit = ''))">go</button>`,
  out: { message: 'assert failed', at: 'assert some(<button data-hit />)', in: ['b()'] },
}))

// ---- its values come from the page, if the `where` reads them ----------------------

export const fromPage = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    behaviour b(x: nat)
      where some(<i data-x={x} />)
    {
      assert x == ${n}
    }
  `,
  page: `
    <i data-x="${n}"></i>
    <i data-x="a"></i>
    <b data-x="${n + 1}"></b>
  `,
  out: 'passes',
}))

// the rest of the `where` picks from those
export const fromPageFiltered = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    behaviour b(x: nat)
      where some(<i data-x={x} />)
        and none(<b data-x={x} />)
    {
      assert x == ${n}
    }
  `,
  page: `
    <i data-x="${n}"></i>
    <i data-x="${n + 1}"></i>
    <b data-x="${n + 1}"></b>
  `,
  out: 'passes',
}))

export const whereNever = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    behaviour b(x: nat)
      where some(<i data-x={x} />)
        and none(<b data-x={x} />)
    {}
  `,
  page: `
    <i data-x="${n}"></i>
    <b data-x="${n}"></b>
  `,
  out: 'never',
}))

// ---- or they're made up -----------------------------------------------------------

export const input = runs({}, () => ({
  spec: `
    behaviour b(words: text) {
      type words <input />
      assert some(<input>{words}</input>)
    }
  `,
  page: '<input value="old">',
  out: 'passes',
}))

// every listed value is tried, so the one that fails is found
export const inputListed = runs({}, () => ({
  spec: `
    behaviour b(key: "up" | "down") {
      assert key == "up"
    }
  `,
  page: '',
  out: { message: 'assert failed', at: 'assert key == "up"', in: ['b(key: "down")'] },
}))

export const inputListedTogether = runs({}, () => ({
  spec: `
    behaviour b(n: 1 | 2, on: bool) {
      assert (n, on) != (2, false)
    }
  `,
  page: '',
  out: { message: 'assert failed', at: 'assert (n, on) != (2, false)', in: ['b(n: 2, on: false)'] },
}))

// the same when the values have names, and a number is still said as one
export const inputNamed = runs({}, () => ({
  spec: `
    pattern Three is nat(min: 3) & nat(max: 3)
    pattern Key is "up" | "down"
    behaviour b(n: Three, key: Key) {
      assert key == "up"
    }
  `,
  page: '',
  out: { message: 'assert failed', at: 'assert key == "up"', in: ['b(n: 3, key: "down")'] },
}))

// and so is every number when there are few (100), so the one that the page doesn't have is found
export const inputFew = runs({ missing: fc.nat(99) }, ({ missing }) => ({
  spec: `
    behaviour b(x: nat(max: 99))
      where none(<i data-x={x} />)
    {
      assert x == ${missing}
    }
  `,
  page: Array.from({ length: 100 }, (_, x) => x).filter((x) => x !== missing).map((x) => `<i data-x="${x}"></i>`).join('\n'),
  out: 'passes',
}))

// ---- calling another one: its `where` has to hold -----------------------------------

const OPEN = `
    behaviour open(x: nat)
      where some(<i data-x={x} data-open />)
    {}
`

// at the start, it's part of the `where` of the one that calls it
export const callPicks = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    ${OPEN}
    behaviour b(x: nat)
      where some(<i data-x={x} />)
    {
      open(x)
      assert x == ${n}
    }
  `,
  page: `
    <i data-x="${n}" data-open></i>
    <i data-x="${n + 1}"></i>
  `,
  out: 'passes',
}))

// before any action, the values were a bad pick
export const callNever = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    ${OPEN}
    behaviour b(x: nat)
      where some(<i data-x={x} />)
    {
      assert x == ${n}
      open(x)
    }
  `,
  page: `<i data-x="${n}"></i>`,
  out: 'never',
}))

// after one, the spec led the page there
export const callFails = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    ${OPEN}
    behaviour b(x: nat)
      where some(<i data-x={x} />)
    {
      click <i data-x={x} />
      open(x)
    }
  `,
  page: `<i data-x="${n}">a</i>`,
  out: { message: "the `where` of open doesn't hold", at: 'open(x)', in: [`b(x: ${n})`] },
}))

// ---- for --------------------------------------------------------------------------

const ITEM = 'pattern item(x: nat) is <i data-x={x} />'

// the list is what it was when it was reached: a click removes an item, and the rest are still gone through
export const forEach = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    ${ITEM}
    behaviour b() {
      for item(x) in all(item) {
        click item(x)
      }
      assert none(item)
    }
  `,
  page: `
    <i data-x="${n}" onclick="this.remove()">a</i>
    <i data-x="${n + 1}" onclick="this.remove()">b</i>
  `,
  out: 'passes',
}))

export const forWhere = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    ${ITEM}
    behaviour b() {
      for item(x) in all(item) where x != ${n} {
        assert x == ${n + 1}
      }
    }
  `,
  page: `
    <i data-x="${n}"></i>
    <i data-x="${n + 1}"></i>
  `,
  out: 'passes',
}))

export const forFails = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    ${ITEM}
    behaviour b() {
      for item(x) in all(item) {
        assert x == ${n}
      }
    }
  `,
  page: `
    <i data-x="${n}"></i>
    <i data-x="${n + 1}"></i>
  `,
  out: { message: 'assert failed', at: `assert x == ${n}`, in: ['b()', `for item(x: ${n + 1}) in all(item)`] },
}))

// every element has to be one that the values can be read from
export const forDoesNotFit = runs({ n: fc.nat(), other: fc.constantFrom('<i></i>', '<i data-x="a"></i>') }, ({ n, other }) => ({
  spec: `
    ${ITEM}
    behaviour b() {
      for item(x) in all(<i />) {}
    }
  `,
  page: `
    <i data-x="${n}"></i>
    ${other}
  `,
  out: { message: "an element in all(...) doesn't fit <i data-x={x} />", at: 'for item(x) in all(<i />) {}', in: ['b()'] },
}))

// through values: each one, whether or not it's on the page
export const forValues = runs({ missing: fc.nat(3) }, ({ missing }) => ({
  spec: `
    behaviour b() {
      for n in all(nat(max: 3)) where none(<i data-x={n} />) {
        assert n == ${missing}
      }
    }
  `,
  page: [0, 1, 2, 3].filter((x) => x !== missing).map((x) => `<i data-x="${x}"></i>`).join('\n'),
  out: 'passes',
}))

// ---- a snapshot has the elements as they were ---------------------------------------

export const snapshot = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    ${ITEM}
    behaviour b() {
      before := all(item)
      click <button />
      assert none(item(x: ${n}))
      assert len(for item(x) in before where x == ${n}) == 1
    }
  `,
  page: `
    <i data-x="${n}" id="it"></i>
    <button onclick="it.dataset.x = ${n + 1}">go</button>
  `,
  out: 'passes',
}))

// what's asked about them is asked of the page as it is now
export const snapshotThenNow = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    ${ITEM}
    behaviour b() {
      before := all(item)
      click <button />
      for item(x) in before {
        assert some(item(x))
      }
    }
  `,
  page: `
    <i data-x="${n}" id="it"></i>
    <button onclick="it.remove()">go</button>
  `,
  out: { message: 'assert failed', at: 'assert some(item(x))', in: ['b()', `for item(x: ${n}) in before`] },
}))

export const snapshotDoesNotFit = runs({ other: fc.constantFrom('<i></i>', '<i data-x="a"></i>') }, ({ other }) => ({
  spec: `
    ${ITEM}
    behaviour b() {
      before := all(<i />)
      for item(x) in before {}
    }
  `,
  page: other,
  out: { message: "an element in before doesn't fit <i data-x={x} />", at: 'for item(x) in before {}', in: ['b()'] },
}))

// ---- match --------------------------------------------------------------------------

// only the first arm that fits
export const matchFirst = runs({ n: fc.nat(9) }, ({ n }) => ({
  spec: `
    behaviour b(x: text)
      where some(<i data-x={x} />)
    {
      match x {
        nat(max: 9) { click <button>small</button> }
        nat { click <button>number</button> }
        else { click <button>other</button> }
      }
      assert some(<button data-hit>small</button>)
      assert len(<button data-hit />) == 1
    }
  `,
  page: `
    <i data-x="${n}"></i>
    <button ${HIT}>small</button>
    <button ${HIT}>number</button>
    <button ${HIT}>other</button>
  `,
  out: 'passes',
}))

export const matchElse = runs({ x: fc.constantFrom('a', '', '-1', '007') }, ({ x }) => ({
  spec: `
    behaviour b(x: text)
      where some(<i data-x={x} />)
    {
      match x {
        nat { assert none(<i />) }
        else { click <button /> }
      }
      assert some(<button data-hit />)
    }
  `,
  page: `
    <i data-x="${x}"></i>
    <button ${HIT}>other</button>
  `,
  out: 'passes',
}))

export const matchNothing = runs({ n: fc.integer({ min: 10, max: 1000 }) }, ({ n }) => ({
  spec: `
    behaviour b(x: nat)
      where some(<i data-x={x} />)
    {
      match x {
        nat(max: 9) {}
      }
    }
  `,
  page: `<i data-x="${n}"></i>`,
  out: { message: `no arm matches \`x\`, which is ${n}`, at: 'match x {', in: [`b(x: ${n})`] },
}))

// ---- within: only what's inside one element ------------------------------------------

export const within = runs({}, () => ({
  spec: `
    behaviour b() {
      within <form /> {
        click <button />
        assert len(<button />) == 1
        assert none(<form />)
      }
      assert some(<form><button data-hit /></form>)
      assert len(<button />) == 2
    }
  `,
  page: `
    <form onsubmit="event.preventDefault()">
      <button ${HIT}>save</button>
    </form>
    <button>save</button>
  `,
  out: 'passes',
}))

export const withinSeveral = runs({ n: fc.integer({ min: 2, max: 5 }) }, ({ n }) => ({
  spec: `
    behaviour b() {
      within <form /> {}
    }
  `,
  page: '<form></form>'.repeat(n),
  out: { message: `within: expected exactly 1 element matching <form />, found ${n}`, at: 'within <form /> {}', in: ['b()', 'within <form />'] },
}))

// it's found again for each statement, so a `none` doesn't pass because the element is gone
export const withinGone = runs({}, () => ({
  spec: `
    behaviour b() {
      within <p /> {
        click <button />
        assert none(<button />)
      }
    }
  `,
  page: `
    <p>
      <button onclick="this.parentElement.remove()">close</button>
    </p>
  `,
  out: { message: 'within: expected exactly 1 element matching <p />, found 0', at: 'assert none(<button />)', in: ['b()', 'within <p />'] },
}))

// one that's called means the same wherever it's called from
export const withinCall = runs({}, () => ({
  spec: `
    behaviour two() {
      assert len(<i />) == 2
    }
    behaviour b() {
      within <p /> {
        assert len(<i />) == 1
        two()
      }
    }
  `,
  page: `
    <p><i></i></p>
    <i></i>
  `,
  out: 'passes',
}))

// ---- each walk has its own copy of the app -------------------------------------------------

export const freshApp = runs({}, () => ({
  spec: `
    behaviour b() {
      assert none(<body data-stale />)
      click <button />
    }
  `,
  page: `
    <button onclick="localStorage.used = window.used = 1">go</button>
    <script>
      if (localStorage.used || window.used) document.body.dataset.stale = ''
    </script>
  `,
  out: 'passes',
}))
