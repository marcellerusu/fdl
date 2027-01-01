import fc from 'fast-check'
import { runs } from './runs.ts'

// Which elements a pattern matches, and the values that are read from them.

// ---- tags and attributes ------------------------------------------------------------

export const tag = runs({}, () => ({
  spec: `
    behaviour b() {
      assert len(<b />) == 1
      assert len(<my-cell />) == 1
      assert len(<any data-x="1" />) == 3
    }
  `,
  page: `
    <b data-x="1"></b>
    <i data-x="1"></i>
    <my-cell data-x="1"></my-cell>
  `,
  out: 'passes',
}))

// the ones it lists have to be there, and any others are ignored
export const attributes = runs({}, () => ({
  spec: `
    behaviour b() {
      assert len(<b data-x="1" data-y="2" />) == 1
    }
  `,
  page: `
    <b data-x="1" data-y="2" data-z="3" class="big"></b>
    <b data-x="1" data-y="3"></b>
    <b data-x="1"></b>
  `,
  out: 'passes',
}))

export const attributeThere = runs({}, () => ({
  spec: `
    behaviour b() {
      assert len(<b data-x />) == 3
    }
  `,
  page: `
    <b data-x></b>
    <b data-x=""></b>
    <b data-x="1"></b>
    <b></b>
  `,
  out: 'passes',
}))

// as it's written: case and spaces count
export const attributeExact = runs({ other: fc.constantFrom('Open', ' open', 'open ', 'opened', '') }, ({ other }) => ({
  spec: `
    behaviour b() {
      assert some(<b id="it" data-state="open" />)
      assert none(<b id="other" data-state="open" />)
    }
  `,
  page: `
    <b id="it" data-state="open"></b>
    <b id="other" data-state="${other}"></b>
  `,
  out: 'passes',
}))

// a number is written one way
export const attributeNumber = runs({ n: fc.nat(), other: fc.constantFrom('.0', ' ', 'a') }, ({ n, other }) => ({
  spec: `
    behaviour b() {
      assert len(<b data-x={${n}} />) == 1
    }
  `,
  page: `
    <b data-x="${n}"></b>
    <b data-x="0${n}"></b>
    <b data-x="${n}${other}"></b>
  `,
  out: 'passes',
}))

// what fits a pattern about values is in spec/patterns/
export const attributePattern = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    behaviour b() {
      assert len(<b data-x={nat(max: ${n}) | "many"} />) == 2
    }
  `,
  page: `
    <b data-x="${n}"></b>
    <b data-x="many"></b>
    <b data-x="${n + 1}"></b>
    <b data-x=""></b>
    <b></b>
  `,
  out: 'passes',
}))

// ---- what's inside it ------------------------------------------------------------------

// at any depth, and the one that's matched is the outermost
export const inside = runs({}, () => ({
  spec: `
    behaviour b() {
      assert len(<div><b /></div>) == 1
      assert some(<div id="it"><b /></div>)
      assert none(<p><b /></p>)
    }
  `,
  page: `
    <div id="it">
      <ul><li><b></b><b></b></li></ul>
    </div>
    <div></div>
    <p></p>
    <b></b>
  `,
  out: 'passes',
}))

// in any order
export const insideSeveral = runs({}, () => ({
  spec: `
    behaviour b() {
      assert len(<div><b /><i /></div>) == 2
    }
  `,
  page: `
    <div><b></b><i></i></div>
    <div><i></i><p><b></b></p></div>
    <div><b></b><b></b></div>
  `,
  out: 'passes',
}))

export const insidePattern = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    pattern item(x: nat) is <i data-x={x} />
    behaviour b() {
      assert len(<div>{item(x: ${n})}</div>) == 1
    }
  `,
  page: `
    <div><i data-x="${n}"></i></div>
    <div><i data-x="${n + 1}"></i></div>
  `,
  out: 'passes',
}))

// ---- text: a whole piece of the element's own, not of what's inside it ---------------------

// an element between two pieces keeps them apart. A comment doesn't, which is how React writes `Save {what}`
const SAVE = `
    behaviour b() {
      assert some(<button>Save all</button>)
    }
`

export const text = runs({ inside: fc.constantFrom('Save all', 'Save <!-- -->all', '<i></i>Save all', 'Save all<b>3</b>', '3<b></b>Save all') }, ({ inside }) => ({
  spec: SAVE,
  page: `<button>${inside}</button>`,
  out: 'passes',
}))

export const textOther = runs({ inside: fc.constantFrom('Save all of it', 'save all', 'Saveall', 'Save', '', '<b>Save</b> all', 'Save <i></i>all', '<b>Save all</b>', '<b>Save all</b> (3)') }, ({ inside }) => ({
  spec: SAVE,
  page: `<button>${inside}</button>`,
  out: { message: 'assert failed', at: 'assert some(<button>Save all</button>)', in: ['b()'] },
}))

// the page's text is taken as it is: its spaces and line breaks count
export const textSpaces = runs({ inside: fc.constantFrom(' Save all', 'Save all ', 'Save  all', 'Save\nall', '\n  Save all\n', 'Save all <b>3</b>') }, ({ inside }) => ({
  spec: SAVE,
  page: `<button>${inside}</button>`,
  out: { message: 'assert failed', at: 'assert some(<button>Save all</button>)', in: ['b()'] },
}))

// and the spec's don't, except in a string
export const textLayout = runs({}, () => ({
  spec: `
    behaviour b() {
      assert some(<button>   Save    all </button>)
    }
  `,
  page: '<button>Save all</button>',
  out: 'passes',
}))

export const textExact = runs({ other: fc.constantFrom('a b', ' a b', 'a  b', ' a  b ', '\n a  b', ' a\n b') }, ({ other }) => ({
  spec: `
    behaviour b() {
      assert some(<p id="it">{" a  b"}</p>)
      assert none(<p id="other">{" a  b"}</p>)
    }
  `,
  page: `
    <p id="it"> a  b</p>
    <p id="other">${other}</p>
  `,
  out: 'passes',
}))

// ---- text that's a variable: each piece is a way to read it ---------------------------------

const DESC = 'pattern item(desc: text) is <li>{desc}</li>'

export const textRead = runs({ inside: fc.constantFrom('buy milk', 'buy <!-- -->milk', '<i></i>buy milk', 'buy milk<b>!</b>') }, ({ inside }) => ({
  spec: `
    ${DESC}
    behaviour b(desc: text)
      where some(item(desc))
    {
      assert desc == "buy milk"
    }
  `,
  page: `<li>${inside}</li>`,
  out: 'passes',
}))

// as it is, with its spaces and line breaks
export const textReadSpaces = runs({}, () => ({
  spec: `
    ${DESC}
    behaviour b(desc: text)
      where some(item(desc))
    {
      assert desc == "\\n  buy   milk "
    }
  `,
  page: '<li>\n  buy   milk </li>',
  out: 'passes',
}))

// the same as when it's written out, so a name can be replaced by its value
export const textOwn = runs({}, () => ({
  spec: `
    ${DESC}
    behaviour b() {
      assert none(<li>milk</li>) and none(item(desc: "milk"))
      assert some(<li>{" (3)"}</li>) and some(item(desc: " (3)"))
      assert some(<li><b>milk</b></li>)
    }
  `,
  page: '<li><b>milk</b> (3)</li>',
  out: 'passes',
}))

// it's still one element
export const textSeveral = runs({}, () => ({
  spec: `
    pattern part(n: nat) is <p>{n}</p>
    behaviour b() {
      assert some(<p>3</p>) and some(part(n: 3))
      assert some(<p>4</p>) and some(part(n: 4))
      assert none(part(n: 34))
      assert len(part) == 1
    }
  `,
  page: '<p>3<b>/</b>4</p>',
  out: 'passes',
}))

export const textSeveralRead = runs({}, () => ({
  spec: `
    ${DESC}
    invariant short(desc: text)
      where some(item(desc))
    {
      assert desc == "milk"
    }
  `,
  page: '<li>milk<b>!</b>eggs</li>',
  out: { message: 'assert failed', at: 'assert desc == "milk"', in: ['short(desc: "eggs"), on page load'] },
}))

// what's around an element doesn't have its text
export const textAround = runs({}, () => ({
  spec: `
    pattern says(desc: text) is <any>{desc}</any>
    behaviour b() {
      assert len(says(desc: "milk")) == 1
    }
  `,
  page: '<div><p>milk</p></div>',
  out: 'passes',
}))

// only spaces aren't text: they're how the HTML is laid out
export const textNone = runs({ inside: fc.constantFrom('', '  ', '<b></b>', '<b>milk</b>', '\n  <b>milk</b>\n') }, ({ inside }) => ({
  spec: `
    ${DESC}
    behaviour b(desc: text)
      where some(item(desc))
    {}
  `,
  page: `<li>${inside}</li>`,
  out: 'never',
}))

export const textDoesNotFit = runs({ n: fc.nat(), other: fc.constantFrom('a', '-1', '1.5', '007') }, ({ n, other }) => ({
  spec: `
    behaviour b(count: nat)
      where some(<p>{count}</p>)
    {
      assert count == ${n}
    }
  `,
  page: `
    <p>${n}</p>
    <p>${other}</p>
  `,
  out: 'passes',
}))

// ---- a field's text is what's in it now ----------------------------------------------------

const TITLE = 'pattern title(content: text) is <any data-title>{content}</any>'

// so one pattern is for where it's shown and where it's edited
export const field = runs({ tag: fc.constantFrom('<input data-title value="old">', '<textarea data-title>old</textarea>') }, ({ tag }) => ({
  spec: `
    ${TITLE}
    behaviour b() {
      assert len(title(content: "old")) == 1
      type "new" <any data-title />
      assert len(title(content: "new")) == 1
      assert none(title(content: "old"))
    }
  `,
  page: tag,
  out: 'passes',
}))

// its attributes are still only attributes
export const fieldAttribute = runs({}, () => ({
  spec: `
    behaviour b() {
      type "new" <input />
      assert some(<input value="old">new</input>)
    }
  `,
  page: '<input value="old">',
  out: 'passes',
}))

export const fieldEmpty = runs({}, () => ({
  spec: `
    ${TITLE}
    behaviour b() {
      assert len(title(content: "")) == 1
      assert some(<input data-title /> & title(content: ""))
    }
  `,
  page: `
    <input data-title>
    <b data-title></b>
  `,
  out: 'passes',
}))

// it isn't part of the text around it
export const fieldInside = runs({}, () => ({
  spec: `
    ${TITLE}
    behaviour b() {
      assert some(title(content: "name"))
      assert len(title) == 1
    }
  `,
  page: '<form data-title>name<input value="milk"></form>',
  out: 'passes',
}))

export const notField = runs({ type: fc.constantFrom('checkbox', 'submit', 'hidden') }, ({ type }) => ({
  spec: `
    ${TITLE}
    behaviour b() {
      assert none(title)
    }
  `,
  page: `<input type="${type}" value="milk" data-title>`,
  out: 'passes',
}))

// ---- calling a pattern ------------------------------------------------------------------------

// what's left out is any value, but it's there and it fits
export const leftOut = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    pattern item(x: nat, done: bool) is <i data-x={x} data-done={done} />
    behaviour b() {
      assert len(item) == 2
      assert len(item()) == 2
      assert len(item(x: ${n})) == 1
      assert len(item(done: true)) == 1
    }
  `,
  page: `
    <i data-x="${n}" data-done="true"></i>
    <i data-x="${n + 1}" data-done="false"></i>
    <i data-x="${n}" data-done="yes"></i>
    <i data-x="${n}"></i>
  `,
  out: 'passes',
}))

// and it's one value, the same everywhere in the pattern
export const leftOutTwice = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    pattern last(page: nat) is <nav data-page={page}><b>{page}</b></nav>
    behaviour b() {
      assert len(last) == 1
    }
  `,
  page: `
    <nav data-page="${n}"><b>${n}</b></nav>
    <nav data-page="${n}"><b>${n + 1}</b></nav>
  `,
  out: 'passes',
}))

// 0 isn't one more than any nat
export const leftOutComputed = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    pattern after(x: nat) is <i data-x={x + 1} />
    behaviour b() {
      assert len(after) == 1
      assert some(after(x: ${n}))
    }
  `,
  page: `
    <i data-x="0"></i>
    <i data-x="${n + 1}"></i>
  `,
  out: 'passes',
}))

// some x has an x + 1 with one digit
export const leftOutComputedLength = runs({ n: fc.integer({ min: 1, max: 9 }) }, ({ n }) => ({
  spec: `
    pattern short(x: nat) is <i data-x={x + 1 & text(length: 1)} />
    behaviour b() {
      assert len(short) == 1
    }
  `,
  page: `
    <i data-x="0"></i>
    <i data-x="${n}"></i>
    <i data-x="${n + 9}"></i>
  `,
  out: 'passes',
}))

export const several = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    pattern item(x: nat) is <i data-x={x} />
    behaviour b() {
      assert len(item(x: ${n} | ${n + 2})) == 2
      assert len(item(x: nat(min: ${n + 1}))) == 2
    }
  `,
  page: `
    <i data-x="${n}"></i>
    <i data-x="${n + 1}"></i>
    <i data-x="${n + 2}"></i>
  `,
  out: 'passes',
}))

// -1 isn't a nat, so it matches nothing
export const computedBelowZero = runs({}, () => ({
  spec: `
    pattern item(x: nat) is <i data-x={x} />
    behaviour b(x: nat)
      where some(item(x))
    {
      assert none(item(x: x - 1))
    }
  `,
  page: `
    <i data-x="0"></i>
    <i data-x="-1"></i>
  `,
  out: 'passes',
}))

// a limit that's another bind is about the same element, and counts when a call leaves it out
export const limit = runs({ n: fc.integer({ min: 1, max: 1000 }) }, ({ n }) => ({
  spec: `
    pattern pager(current: nat(min: 1, max: total), total: nat) is
      <nav data-page={current} data-total={total} />
    behaviour b() {
      assert len(pager) == 1
      assert some(pager(current: ${n}))
      assert none(pager(current: ${n + 1}))
    }
  `,
  page: `
    <nav data-page="${n}" data-total="${n}"></nav>
    <nav data-page="${n + 1}" data-total="${n}"></nav>
    <nav data-page="0" data-total="${n}"></nav>
  `,
  out: 'passes',
}))

export const where = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    pattern diagonal(x: nat, y: nat)
      where x == y
      is <i data-x={x} data-y={y} />
    behaviour b() {
      assert len(diagonal) == 1
      assert some(diagonal(x: ${n}))
      assert none(diagonal(x: ${n + 1}))
    }
  `,
  page: `
    <i data-x="${n}" data-y="${n}"></i>
    <i data-x="${n + 1}" data-y="${n}"></i>
  `,
  out: 'passes',
}))

// ---- & and | -----------------------------------------------------------------------------------

// one element that matches both
export const and = runs({}, () => ({
  spec: `
    behaviour b() {
      assert len(<any><b /></any> & <div data-x="1" />) == 1
    }
  `,
  page: `
    <div data-x="1"><b></b></div>
    <div data-x="1"></div>
    <div><b></b></div>
    <p data-x="1"><b></b></p>
  `,
  out: 'passes',
}))

// what each needs inside can be the same element
export const andInside = runs({}, () => ({
  spec: `
    behaviour b() {
      assert some(<p><b /></p> & <p><b /></p>)
    }
  `,
  page: '<p><b></b></p>',
  out: 'passes',
}))

// an element that matches both counts once
export const or = runs({}, () => ({
  spec: `
    behaviour b() {
      assert len(<b /> | <any data-x="1" />) == 3
    }
  `,
  page: `
    <b></b>
    <b data-x="1"></b>
    <i data-x="1"></i>
    <i></i>
  `,
  out: 'passes',
}))

export const orRead = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    pattern either(x: nat) is <b data-x={x} /> | <i data-n={x} />
    behaviour b() {
      assert len(either) == 2
      assert none(for either(x) in all(either) where x != ${n} and x != ${n + 1})
    }
  `,
  page: `
    <b data-x="${n}"></b>
    <i data-n="${n + 1}"></i>
    <i data-x="${n + 2}"></i>
  `,
  out: 'passes',
}))

// ---- p for d in all(q): what each element of q says to look for ----------------------------------

const ITEM = 'pattern item(row: nat, done: bool) is <i data-row={row} data-done={done} />'

// every item in a row with one that's done, once each
export const comprehension = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    ${ITEM}
    behaviour b() {
      assert len(item(row: r) for item(row: r) in all(item(done: true))) == 3
    }
  `,
  page: `
    <i data-row="${n}" data-done="true"></i>
    <i data-row="${n}" data-done="true"></i>
    <i data-row="${n}" data-done="false"></i>
    <i data-row="${n + 1}" data-done="false"></i>
  `,
  out: 'passes',
}))

export const comprehensionWhere = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    ${ITEM}
    pattern in_finished_row is
      item(row: r)
        for item(row: r) in all(item)
        where none(item(row: r, done: false))
    behaviour b() {
      assert len(in_finished_row) == 2
      assert none(in_finished_row & item(row: ${n}))
    }
  `,
  page: `
    <i data-row="${n}" data-done="true"></i>
    <i data-row="${n}" data-done="false"></i>
    <i data-row="${n + 1}" data-done="true"></i>
    <i data-row="${n + 1}" data-done="true"></i>
  `,
  out: 'passes',
}))

// one that calls itself goes on from each it reaches, and ends though they're all next to each other
export const callsItself = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    pattern cell(x: nat) is <i data-x={x} />
    pattern open_near(x: nat) is <i data-x={nat(min: x - 1, max: x + 1)} data-open />
    pattern reached(x: nat) is
      cell(x)
        | reached(x: x1)
            for cell(x: x1) in all(open_near(x))
    behaviour b() {
      assert len(reached(x: ${n})) == 3
      assert none(reached(x: ${n}) & cell(x: nat(min: ${n + 3})))
    }
  `,
  page: `
    <i data-x="${n}" data-open></i>
    <i data-x="${n + 1}" data-open></i>
    <i data-x="${n + 2}" data-open></i>
    <i data-x="${n + 3}"></i>
    <i data-x="${n + 4}" data-open></i>
  `,
  out: 'passes',
}))

// each side is found on its own, also when one is narrowed and they reach the same cells
export const callsItselfOr = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    pattern cell(x: nat) is <i data-x={x} />
    pattern open_near(x: nat) is <i data-x={nat(min: x - 1, max: x + 1)} data-open />
    pattern reached(x: nat) is
      cell(x)
        | reached(x: x1)
            for cell(x: x1) in all(open_near(x))
    behaviour b() {
      assert len(reached(x: ${n}) | reached(x: ${n + 4})) == 4
      assert len(reached(x: ${n}) & cell(x: ${n}) | reached(x: ${n + 1})) == 3
    }
  `,
  page: `
    <i data-x="${n}" data-open></i>
    <i data-x="${n + 1}" data-open></i>
    <i data-x="${n + 2}" data-open></i>
    <i data-x="${n + 3}"></i>
    <i data-x="${n + 4}" data-open></i>
  `,
  out: 'passes',
}))

// ---- reading values back --------------------------------------------------------------------------

// two places that read the same bind have to agree
export const readTwice = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    behaviour b(x: nat)
      where some(<i data-x={x} data-y={x} />)
    {
      assert x == ${n}
    }
  `,
  page: `
    <i data-x="${n}" data-y="${n}"></i>
    <i data-x="${n + 1}" data-y="${n}"></i>
  `,
  out: 'passes',
}))

// each way of reading an element is one
export const readInside = runs({ n: fc.nat() }, ({ n }) => ({
  spec: `
    pattern pair(row: nat, x: nat) is <ul data-row={row}><li data-x={x} /></ul>
    behaviour b() {
      for pair(row, x) in all(pair) {
        click <ul data-row={row}><li data-x={x} /></ul>
      }
      assert some(<ul data-clicks="2" />)
    }
  `,
  page: `
    <ul data-row="${n}" data-clicks="0" onclick="this.dataset.clicks++">
      <li data-x="1">a</li>
      <li data-x="2">b</li>
    </ul>
  `,
  out: 'passes',
}))

// the same values are one, however many elements have them
export const readDistinct = runs({ n: fc.nat(), times: fc.integer({ min: 1, max: 4 }) }, ({ n, times }) => ({
  spec: `
    behaviour b() {
      for item(x) in all(item) {
        click <button />
      }
      assert some(<button data-clicks="1" />)
    }
    pattern item(x: nat) is <i data-x={x} />
  `,
  page: `
    ${`<i data-x="${n}"></i>`.repeat(times)}
    <button data-clicks="0" onclick="this.dataset.clicks++">go</button>
  `,
  out: 'passes',
}))
