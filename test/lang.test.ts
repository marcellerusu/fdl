import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import type { Generated } from '../src/commands.ts'
import { compile } from '../src/lang/compile.ts'

const HEADER = `
pattern State is "init" | "open" | "flagged"

pattern cell(x: nat, y: nat, state: State, mine: bool) is
  <any data-x={x} data-y={y} data-state={state} data-is-mine={mine} />

pattern around(x: nat, y: nat, state: State, mine: bool) is
  <any data-x={nat(min: x - 1, max: x + 1)} data-y={nat(min: y - 1, max: y + 1)} data-state={state} data-is-mine={mine} />
`

const fails = (body: string, message: RegExp) => assert.throws(() => compile(HEADER + body), message)

/** An input that's generated, as it's declared. */
const written = ({ name, pattern }: Generated) => `${name}: ${pattern.src}`

describe('compile errors', () => {
  test('arguments have no positions: each is labelled, or a variable named after its parameter', () => {
    fails(`behaviour b(a: nat, y: nat) where some(cell(a, y)) {}`, /`a` isn't a parameter of cell\(x, y, state, mine\): label it/)
    fails(`behaviour b(x: nat, y: nat) where some(cell(x, y, "open")) {}`, /this argument needs a label/)
    fails(`behaviour b(x: nat, y: nat) where some(cell(x, y, 1 + 1)) {}`, /this argument needs a label/)
    fails(`behaviour b(x: nat, y: nat) where some(cell(x, y, colour: "open")) {}`, /has no parameter `colour`/)
    fails(`behaviour b(x: nat, y: nat) where some(cell(x, y, x: 1)) {}`, /`x` is given twice/)
    assert.doesNotThrow(() => compile(HEADER + `behaviour b(a: nat, y: nat) where some(cell(x: a, y, state: "open")) {}`))
  })

  test('order does not matter, and a parameter with no argument is any value', () => {
    const m = compile(HEADER + `
      behaviour b(x: nat, y: nat) where some(cell(state: "open", y, x)) {}
      behaviour c(x: nat, y: nat) where some(cell(y, x)) {}`)
    // as JSON: a pattern in it is its source
    const same = (a: unknown, b: unknown) => assert.equal(JSON.stringify(a), JSON.stringify(b))
    same(m.b.node, compile(HEADER + `behaviour b(x: nat, y: nat) where some(cell(x, y, state: "open")) {}`).b.node)
    same(m.c.node, compile(HEADER + `behaviour c(x: nat, y: nat) where some(cell(x, y)) {}`).c.node)
  })

  test('a call to a behaviour gives every parameter a value', () => {
    const B = `behaviour open(x: nat, y: nat) where some(cell(x, y)) {}`
    fails(`${B} behaviour b() { open(x: 1) }`, /open\(x, y\) needs a value for `y`/)
    assert.doesNotThrow(() => compile(HEADER + `${B} behaviour b() { open(y: 2, x: 1) }`))
  })

  test('reusing a name is an error', () =>
    fails(
      `behaviour b(x: nat, y: nat) where some(cell(x, y)) {
        for cell(x, y) in all(cell(state: "open")) {}
      }`,
      /`x` is already defined/,
    ))

  test('unknown names', () => {
    fails(`behaviour b(x: nat, y: nat) where some(cell(x, y)) { click cell(x: z, y) }`, /unknown name `z`/)
    fails(`behaviour b(x: nat, y: nat) where some(cell(x, y)) { nope(x, y) }`, /unknown behaviour `nope`/)
    fails(`behaviour b(x: num) where some(cell(x, x)) {}`, /unknown pattern `num`/)
  })

  test('a text that a union never has is a mistake, like a typo', () => {
    const b = (cond: string) => `behaviour b(x: nat, y: nat, s: State) where some(cell(x, y, state: s)) and ${cond} {}`
    fails(b('some(cell(state: "opne"))'), /`state` is a State, got "opne"/)
    fails(b('some(cell(state: "init" | "opne"))'), /`state` is a State, got "opne"/) // also as one of several
    fails(b('some(cell(x: 1 | "a"))'), /`x` is a nat, got "a"/)
    fails(b('s == "opne"'), /these are never the same: `s`, which is State, and "opne"/)
    fails(b('(x, s) == (y, "opne")'), /these are never the same: `s`, which is State, and "opne"/)
    fails(`behaviour b(s: State) { match s { "opne" {} else {} } }`, /this arm never runs: `s`, which is State, never fits "opne"/)
    // a union is a name for its texts: another one can have the same
    assert.doesNotThrow(() => compile(HEADER + `pattern Door is "open" | "closed" behaviour b(s: State, d: Door) where s == d { assert none(cell(state: d)) }`))
  })

  test('types are checked at calls', () =>
    fails(`behaviour b(x: nat, y: nat) where some(cell(x, y, mine: 1)) {}`, /`mine` is a bool, got 1/))

  test('every nat and bool is a text, and a text can be one', () => {
    const P = `pattern item(id: text) is <any data-id={id} />`
    const ok = (b: string) => assert.doesNotThrow(() => compile(HEADER + `${P} ${b}`))
    ok(`behaviour b() { click item(id: 1) click item(id: true) }`)
    ok(`behaviour b(x: nat) where some(<any data-x={x} />) { click item(id: x) }`)
    ok(`behaviour b() { click cell(x: "1", mine: "true") }`)
    ok(`behaviour b(t: text) { click cell(x: t, mine: t) b(t: 1) }`)
    // what's written out is checked
    fails(`behaviour b() { click cell(x: "a") }`, /`x` is a nat, got "a"/)
    fails(`behaviour b() { click cell(x: "01") }`, /`x` is a nat, got "01"/)
    fails(`behaviour b() { click cell(mine: "yes") }`, /`mine` is a bool, got "yes"/)
    fails(`behaviour b(x: nat) { click cell(mine: x) }`, /`mine` is a bool, got `x`, which is nat/)
    fails(`pattern text is <any />`, /`text` is a reserved word/)
  })

  test('a rawstring is a text that is generated differently', () => {
    const P = `pattern item(id: text) is <any data-id={id} /> pattern raw(id: rawstring) is <any data-id={id} />`
    assert.doesNotThrow(() => compile(`${P}
      behaviour a(id: rawstring) { click item(id) b(id) }
      behaviour b(id: text) where id != "x" { type id raw(id) }
      behaviour c(id: rawstring) where some(item(id)) { a(id) for raw(id: other) in all(item()) where other == id { b(id: other) } }`))
    assert.doesNotThrow(() => compile(`${P} behaviour b(x: nat) where some(<any data-x={x} />) { click raw(id: x) click raw(id: 1) }`))
  })

  test('a variable as text', () => {
    const b = (literal: string) => `behaviour b(x: nat, y: nat) where some(cell(x, y)) { click ${literal} }`
    assert.doesNotThrow(() => compile(HEADER + b(`<p>{x}<b>{y}</b></p>`)))
    for (const mixed of [`<p>{x} left</p>`, `<p>{x}{y}</p>`, `<p>{x}{"a"}</p>`]) fails(b(mixed), /whole text of <p>, so it can't be mixed with other text/)
    fails(b(`<p>{x - 1}</p>`), /expected a pattern, a string or a variable in {...}, found "x"/)
    fails(b(`<p>{z}</p>`), /unknown name `z`/)
  })

  test('one some(...) has to read every parameter that comes from the page', () =>
    fails(`behaviour b(x: nat, y: nat) where some(<any data-x={x} />) and some(<any data-y={y} />) {}`, /needs a `where some\(...\)`.*\(x, y\)/))

  test('values can only be read back through patterns that use them directly', () =>
    fails(
      `behaviour b(x: nat, y: nat) where some(cell(x, y)) {
        for around(x: x1, y: y1) in all(cell()) {}
      }`,
      /`around` computes with its parameters/,
    ))

  test('reserved words can\'t be used as names', () => {
    for (const word of ['len', 'click', 'hover', 'drag', 'type', 'keypress', 'within', 'all', 'in', 'true', 'nat', 'rawstring', '_']) {
      const reserved = new RegExp(`\`${word}\` is a reserved word`)
      fails(`pattern ${word} is <any />`, reserved)
      fails(`behaviour ${word}() {}`, reserved)
      fails(`behaviour b(${word}: nat) where some(<any data-x={1} />) {}`, reserved)
    }
    fails(`behaviour b() { for cell(x: in) in all(cell()) {} }`, /found the reserved word `in`/)
    // these are the page's words, not the spec's
    assert.doesNotThrow(() => compile(`behaviour b() { assert some(<any in="x" where />) }`))
  })

  test("a variable can't have the name of a pattern", () => {
    const P = `pattern flag is <b /> pattern tile(x: nat) is <i data-x={x} /> pattern Digit is nat(max: 9)`
    for (const name of ['flag', 'tile', 'Digit']) {
      const taken = new RegExp(`\`${name}\` is a pattern, so a variable can't have its name`)
      fails(`${P} behaviour b(${name}: nat) {}`, taken)
      fails(`${P} invariant i(${name}: nat) where some(tile(x: ${name})) {}`, taken)
      fails(`${P} pattern p(${name}: nat) is <p data-n={${name}} />`, taken)
      fails(`${P} behaviour b() { ${name} := all(tile()) }`, taken)
      fails(`${P} behaviour b() { for tile(x: ${name}) in all(tile()) {} }`, taken)
      fails(`${P} behaviour b() { assert len(for tile(x: ${name}) in all(tile())) == 1 }`, taken)
      fails(`${P} behaviour b() { assert some(for ${name} in all(1 | 2)) }`, taken)
      // wherever the pattern is defined
      fails(`behaviour b(${name}: nat) {} ${P}`, taken)
    }
    // the page's words are its own
    assert.doesNotThrow(() => compile(`${P} behaviour b(x: nat) { assert none(<flag tile={x} />) }`))
  })

  test('mistakes in what a literal contains', () => {
    fails(`pattern p is <a>{3}</a>`, /expected a pattern, a string or a variable in {...}, found "3"/)
    fails(`pattern p is <a>\n<b>text`, /<b> is never closed/)
    fails(`pattern p is <my-a></my-b>`, /expected <\/my-a>, found <\/my-b>/)
    fails(`behaviour b() { assert some(<a>{""}</a>) }`, /can't be empty/)
    assert.doesNotThrow(() => compile(`behaviour b() { assert some(<a>{" "}</a>) }`))
  })

  test('& needs patterns that can match one element', () => {
    fails(`behaviour b() where some(<button /> & <div />) {}`, /can't be both <button> and <div>/)
    assert.doesNotThrow(() => compile(`behaviour b() where some(<button /> & <any /> & <button />) {}`))
    fails(`behaviour b() where some(<any /> & 3) {}`, /expected a pattern, found "3"/)
    fails(`behaviour b() where some(3 & <any />) {}`, /expected a pattern before &/)
    fails(`behaviour b(x: nat) where some(<any data-x={x} />) and some(<any /> & x) {}`, /expected a pattern, got/)
  })

  test('| needs patterns, and a combination with & that can never match is left out', () => {
    fails(`behaviour b() where some(<any /> | 3) {}`, /expected a pattern, found "3"/)
    fails(`behaviour b() where some(3 | <any />) {}`, /expected a pattern before \|/)
    fails(`behaviour b() where some((<a /> | <b />) & <div />) {}`, /can't be both <a> and <div>/)
    assert.doesNotThrow(() => compile(`behaviour b() where some((<a /> | <div />) & <div />) {}`))
  })

  test("an attribute's braces take a pattern about values", () => {
    const P = `pattern Digit is nat(min: 1, max: 9) pattern AtMost(n: nat) is nat(max: n) pattern tile(x: nat) is <i data-x={x} />`
    const b = (pattern: string) => `${P} behaviour b(x: nat, y: nat, t: text) { assert some(${pattern}) }`
    for (const v of ['nat', 'Digit', '1 | 2', '"a" | nat(min: x)', 'x & Digit', 'x | x + 1', 'AtMost(n: x)', 'AtMost', 'text(length: 3)', 'bool'])
      assert.doesNotThrow(() => compile(b(`<b data-n={${v}} />`)), v)
    fails(b('<b data-n={1 & 2} />'), /`1 & 2` can never match: nothing fits both/)
    fails(b('<b data-n={nat(min: 5, max: 3)} />'), /`nat\(min: 5, max: 3\)` can never match/)
    fails(b('<b data-n={tile} />'), /`tile` matches elements, and `data-n` is a value/)
    fails(b('<b data-n={1 | tile(x)} />'), /`tile` matches elements, and `data-n` is a value/)
    fails(b('<b data-n={Digt} />'), /unknown name `Digt`/)
    // it's read if it has to be that value, and not if it's one of several
    const made = (v: string) => compile(`${P} behaviour b(x: nat) where some(<b data-n={${v}} />) {}`).b.generated.map(written)
    assert.deepEqual([made('x'), made('x & Digit'), made('x | 3')], [[], [], ['x: nat']])
  })

  test("a pattern's `where` is about its binds", () => {
    const p = (where: string, binds = 'x: nat, y: nat, t: text') => `pattern p(${binds}) where ${where} is <b data-x={x} data-y={y} data-t={t} />`
    for (const ok of ['x == y', 'x != 3', '(x, y) != (1, 2)', 'x == y + 1 and t != "a"', 'nat(value: t)']) assert.doesNotThrow(() => compile(p(ok)), ok)
    fails(p('x == z'), /unknown name `z`/)
    fails(p('x == "a"'), /these are never the same/)
    fails(p('nat(value: "a")'), /this can never be true: "a" never fits nat/)
    fails(p('cell(x)'), /`cell` matches elements/)
    // it only says that two values differ, so neither says what the other is
    const other = 'pattern other(x: nat, x1: nat) where x1 != x is <b data-x={x1} />'
    assert.doesNotThrow(() => compile(`${other} behaviour b() { assert none(other(x: 1)) }`))
    fails(`${other} behaviour b() { assert none(other) }`, /`x` can't be worked out from `x1 != x`: give it a value, other\(x: \.\.\.\)/)
  })

  test('the same attribute on both sides of &, with nothing that fits both', () => {
    const P = `pattern Digit is nat(min: 1, max: 9) pattern tile(x: nat) is <i data-x={x} />`
    const b = (pattern: string) => `${P} behaviour b(x: nat, y: nat, t: text, on: bool) { assert none(${pattern}) }`
    const both = (a: string, c: string) => new RegExp(`this can never match: \`data-x\` can't be both ${a} and ${c}`)
    fails(b('<b data-x={1} /> & <b data-x={2} />'), both('1', '2'))
    fails(b('<b data-x="a" /> & <b data-x={nat} />'), both('"a"', 'nat'))
    fails(b('<b data-x={Digit} /> & <b data-x={10 | 11} />'), both('Digit', '10 \\| 11'))
    fails(b('tile(x: 1) & tile(x: 2)'), both('1', '2')) // through patterns
    fails(b('tile & <i data-x="a" />'), both('nat', '"a"'))
    fails(b('<b data-x={x} /> & <b data-x={on} />'), both('nat', 'bool'))
    fails(b('<p>{<b data-x={1} /> & <b data-x={2} />}</p>'), both('1', '2'))
    fails(`behaviour b() { assert none(cell(state: "open") & <any data-state="init" />) }`, /`data-state` can't be both "open" and "init"/)
    // limits and unions that aren't known yet could be anything
    assert.doesNotThrow(() => compile(HEADER + `behaviour b(s: State) { assert none(cell(state: s) & cell(state: "open")) }`))
    assert.doesNotThrow(() => compile(`pattern few(n: nat(max: top), top: nat) is <i data-x={n} data-top={top} /> behaviour b(x: nat) { assert none(few(top: x) & <i data-x={5} />) and none(<i data-x={nat(max: x)} /> & <i data-x={5} />) and none(<i data-x={(x | 1) & nat(min: 1)} /> & <i data-x={2} />) }`))
    // one side of a | is enough, and values that aren't known may be the same
    for (const ok of ['(tile(x: 1) | tile(x: 2)) & tile(x: 2)', 'tile(x) & tile(x: y)', 'tile(x) & tile(x: 3)', 'tile(x: 1) & tile', 'tile(x: 1) & <i data-y={2} />', '<b data-x /> & <b data-x={2} />', '<b data-x={t} /> & <b data-x={nat} />'])
      assert.doesNotThrow(() => compile(b(ok)), ok)
  })

  test('several values for a pattern argument, a | b', () => {
    assert.doesNotThrow(() => compile(HEADER + `behaviour b(x: nat, y: nat) where some(cell(x, y, state: "init" | "flagged")) {}`))
    assert.doesNotThrow(() => compile(HEADER + `behaviour b(x: nat) where some(cell(x, y: x | x + 1 | 3)) {}`))
    fails(`behaviour b() where some(cell(state: "init" | 3)) {}`, /`state` is a State, got 3/)
    fails(`behaviour b(x: nat, y: nat) where some(cell(x | y)) {}`, /this argument needs a label/)
    assert.doesNotThrow(() => compile(HEADER + `behaviour b(x: nat, y: nat) where some(cell(x, y)) { click cell(x: (x | y)) }`))
    fails(`behaviour b() { assert some(for cell(x: a | c) in all(cell())) }`, /each argument is a new name \(filter in all\(\.\.\.\) instead\)/)
    fails(`behaviour c(x: nat) {} behaviour b() { c(x: 1 | 2) }`, /a behaviour argument is one value, not several/)
    // read only when every alternative reads it, as with p | q
    assert.deepEqual(compile(HEADER + `behaviour b(x: nat, y: nat) where some(cell(x: x | y)) {}`).b.generated.map(written), ['x: nat', 'y: nat'])
    fails(`invariant i(x: nat, y: nat) where some(cell(x: x | y)) {}`, /takes every parameter \(x, y\)/)
  })

  test('a for after a comparison is the next statement', () => {
    for (const cond of ['x == y', 'x == (y)', 'x != ((y))', 'len(cell()) == y', 'len(cell()) == (y)', 'x == y and y == (x)'])
      assert.doesNotThrow(() => compile(HEADER + `behaviour b(x: nat, y: nat) where some(cell(x, y)) { assert ${cond}\n for cell(x: x1) in all(cell()) { assert x == x1 } }`), cond)
  })

  test('a comprehension, p for d in all(q) where cond, asks the page, so it only goes where the page is asked', () => {
    const C = `cell(x: x1) for cell(x: x1) in all(cell())`
    assert.doesNotThrow(() => compile(HEADER + `pattern c is ${C} behaviour b() { assert some(c) and len(${C}) == len(c) r := all(c) for cell(y: y1) in all(c) {} }`))
    fails(`behaviour b() where some(<div>{${C}}</div>) {}`, /a comprehension \(p for \.\.\.\) asks the page/)
    fails(`pattern c is ${C} behaviour b() { click c }`, /a comprehension \(p for \.\.\.\) asks the page/)
    fails(`behaviour b() where some((${C}) & (${C})) {}`, /& can only join a comprehension with patterns/)
    fails(`pattern c(x: nat) is cell(x) for cell(y: y1) in all(cell()) behaviour b() { for c(x: a) in all(cell()) {} }`, /`c` is a comprehension: read through a pattern/)
    // an action's target can't be one, so a for after it is the next statement
    assert.doesNotThrow(() => compile(HEADER + `behaviour b() { click cell(x: 1) for cell(x: x1) in all(cell()) {} hover cell(x: 2) }`))
    // values aren't read back through one: x isn't read from the page, so it's an input
    assert.deepEqual(compile(HEADER + `behaviour b(x: nat) where some(cell(x) for cell(y: y1) in all(cell())) {}`).b.generated.map(written), ['x: nat'])
  })

  test('a pattern calls itself only as the whole result of a comprehension, with names for arguments', () => {
    const CASCADE = `pattern cascade(x: nat, y: nat) is
      cell(x, y) | cascade(x: x1, y: y1) for cell(x: x1, y: y1) in all(around(x, y, state: "init")) where none(around(x, y, mine: true))`
    assert.doesNotThrow(() => compile(HEADER + CASCADE + ` behaviour b() { r := all(cascade(x: 1, y: 2)) assert some(cascade(x: 0, y: 0)) }`))
    fails(`pattern c(x: nat) is cell(x) | c(x)`, /`c` can only call itself as the whole result of a comprehension/)
    fails(`pattern c(x: nat) is cell(x) | (c(x: x1) & cell()) for cell(x: x1) in all(cell())`, /can only call itself as the whole result/)
    fails(`pattern c(x: nat) is cell(x) | cell(x: x1) for cell(x: x1) in all(cell()) where some(c(x: x1))`, /can only call itself as the whole result/)
    fails(`pattern c(x: nat) is cell(x) | cell(x: x1) for cell(x: x1) in all(c(x))`, /can only call itself as the whole result/)
    fails(`pattern c(x: nat) is cell(x) | cell(state: "init") & c(x: x1) for cell(x: x1) in all(cell())`, /the comprehension that calls `c` can't be joined with &/)
    fails(`pattern c(x: nat) is cell(x) | c(x: x1 + 1) for cell(x: x1) in all(cell())`, /`c` calls itself with `x` being something else than a name its for reads \(x1\) or its own `x`/)
    fails(`pattern c(x: nat, y: nat) is cell(x, y) | c(x: y, y: x1) for cell(x: x1) in all(cell())`, /calls itself with `x` being something else/)
    fails(`pattern c(x: nat, y: nat) is cell(x, y) | c(x: x1) for cell(x: x1) in all(cell())`, /c\(x, y\) needs a value for `y`/)
    fails(`pattern a(x: nat) is b(x) pattern b(x: nat) is cell(x) | a(x)`, /`a` calls itself through `b`: a pattern can only call itself directly/)
    // own parameters unchanged are fine
    assert.doesNotThrow(() => compile(HEADER + `pattern c(x: nat, y: nat) is cell(x, y) | c(x, y: y1) for cell(y: y1) in all(cell(x))`))
  })

  test('name := all(p): a snapshot, only used after in, in the rest of its block', () => {
    assert.doesNotThrow(() => compile(HEADER + `behaviour b() { r := all(cell()) for cell(x: x1) in r {} assert some(for cell(x: x1) in r) }`))
    fails(`behaviour b() { r := all(cell()) r := all(cell()) }`, /`r` is already defined/)
    fails(`behaviour b(x: nat) where some(cell(x)) { x := all(cell()) }`, /`x` is already defined/)
    fails(`behaviour b() { r := all(cell()) assert some(r) }`, /`r` is a snapshot: it can only go after `in`/)
    fails(`behaviour b() { r := all(cell()) click r }`, /`r` is a snapshot/)
    fails(`behaviour b() { r := all(cell()) assert some(cell(x: r)) }`, /got the snapshot `r`/)
    fails(`behaviour b() { for cell(x: x1) in r {} r := all(cell()) }`, /unknown name `r`/)
    fails(`behaviour b() { for cell(x: x1) in all(cell()) { r := all(cell()) } for cell(x: x2) in r {} }`, /unknown name `r`/)
    fails(`behaviour b() { for cell(x: x1) in cell {} }`, /`cell` isn't a snapshot: write all\(cell\)/)
    fails(`behaviour b() { r := cell() }`, /expected "all"/)
    fails(`invariant i() { r := all(cell()) }`, /an invariant can only contain/)
  })

  test('a value is read through | only if every alternative reads it', () => {
    const P = `pattern either(x: nat, y: nat) is <a data-x={x} data-y={y} /> | <b data-x={x} />`
    assert.deepEqual(compile(`${P} behaviour b(x: nat, y: nat) where some(either(x, y)) {}`).b.generated.map(written), ['y: nat'])
    fails(`${P} invariant i(x: nat, y: nat) where some(either(x, y)) {}`, /takes every parameter \(x, y\)/)
    fails(`${P} behaviour b() { assert some(for either(x: a, y: c) in all(either())) }`, /doesn't read `c` in every alternative/)
    assert.doesNotThrow(() => compile(`${P} behaviour b() { assert some(for either(x: a) in all(either())) }`))
  })

  test('a for over values', () => {
    const P = `pattern Digit is nat(min: 1, max: 9) pattern AtMost(n: nat) is nat(max: n) pattern Even(half: nat, value) where value == half * 2 is nat`
    const b = (body: string) => `${P} behaviour b(x: nat, y: nat) where some(cell(x, y)) { ${body} }`
    const some = (list: string) => b(`assert some(for n in all(${list}) where some(<b data-v={n} />))`)
    for (const list of ['Digit', 'nat(max: 3)', 'nat(max: x + 1)', 'nat(min: 2, max: x)', 'AtMost(n: x)', 'Even & Digit', 'bool', '1 | 2 | "many"', 'State', 'x | y', '3', 'text(length: 0)', 'nat(max: 9999)']) {
      assert.doesNotThrow(() => compile(HEADER + some(list)), list)
      assert.doesNotThrow(() => compile(HEADER + b(`for n in all(${list}) where none(<b data-v={n} />) { assert none(<b data-v={n} />) }`)), list)
    }
    assert.doesNotThrow(() => compile(HEADER + `${P} invariant i() { for n in all(Digit) { assert none(cell(x: n)) } }`))

    // before anything runs
    for (const list of ['nat', 'nat(min: 3)', 'nat(min: x)', 'text', 'text(length: 2)', 'Even', 'AtMost', 'Digit | text', '1 | nat(min: x)', 'nat(max: 10000)', 'nat & text(length: 9)'])
      fails(some(list), /can't go through all of `.*`: it has too many values/)
    fails(b('for n in all(nat) {}'), /can't go through all of `nat`: it has too many values/)
    fails(some('1 & 2'), /`1 & 2` can never match: nothing fits both/)
    fails(some('nat(max: z)'), /unknown name `z`/)

    // `n` is a new name, for one of the values
    fails(b('assert some(for x in all(Digit))'), /`x` is already defined/)
    fails(b('assert some(for Digit in all(Digit))'), /`Digit` is a pattern, so a variable can't have its name/)
    // one side of a `|` can be one that nothing fits, also beside one that's only known by trying values
    for (const list of ['1 | "a" & nat(max: 5)', 'Even & nat(max: 9) | "a" & nat(max: 5)', 'x & Even', '(Even | x) & nat(max: 9)'])
      assert.doesNotThrow(() => compile(HEADER + some(list)), list)
    fails(some('Even & bool'), /`Even & bool` can never match: nothing fits both/)
    fails(b('assert some(for n in all(Digit) where m == 1)'), /unknown name `m`/)
    fails(b('assert some(for n in all(Digit)) and n == 1'), /unknown name `n`/)
    fails(b('for n in all(Digit) { click cell(x: z, y) }'), /unknown name `z`/)
    fails(b('assert some(for n in all(Digit) where n == 10)'), /these are never the same: `n`, which is Digit, and 10/)
    fails(b('for n in all(State) { assert n == 3 }'), /these are never the same: `n`, which is State, and 3/)

    fails(b('assert some(for in in all(Digit))'), /the reserved word `in`/)
    fails(b('assert some(for n in 3)'), /expected all\(\.\.\.\) or the name of a snapshot, found "3"/)
    fails(b('assert some(for n in x)'), /`x` isn't a snapshot/)

    // values take a name, and elements are read through a pattern
    fails(b('assert some(for cell(x: a) in all(Digit))'), /`all\(\.\.\.\)` has values here, so each takes a name: for n in all\(\.\.\.\)/)
    fails(b('for cell(x: a) in all(1 | 2) {}'), /`all\(\.\.\.\)` has values here, so each takes a name: for n in all\(\.\.\.\)/)
    fails(b('assert some(for c in all(cell()))'), /expected a pattern call after `for`/)
    fails(b('for c in all(cell()) {}'), /expected a pattern call after `for`/)
    // they aren't on the page
    fails(b('r := all(Digit)'), /`Digit` is about values, and this needs a pattern that matches elements/)
    fails(b('assert some(Digit)'), /`Digit` is about values, and this needs a pattern that matches elements/)
    fails(b('assert some(cell(x: n) for n in all(Digit))'), /a `for` over values can't go after a pattern: give it the values, e\.g\. cell\(x: Digit\)/)
  })

  test('an attribute can only be written once in a literal', () =>
    fails(`behaviour b() where some(<any data-s="a" data-s="b" />) {}`, /`data-s` is written twice/))

  test('there is no spread', () => fails(`pattern p is <any ...cell() />`, /expected an attribute name, found "\."/))

  test('there are no comments', () => {
    for (const src of ['// why\npattern A is "a"', 'pattern A is "a" // why', 'pattern A is "a" /* why */ | "b"', 'pattern p is <a // why\n/>', 'pattern p is <a>{/* why */}</a>'])
      assert.throws(() => compile(src), /there are no comments/, src)
  })

  test('type needs a text (a string or a variable) and a target', () => {
    assert.doesNotThrow(() => compile(HEADER + `behaviour b() { type "a" <input type="text" /> type "" cell() }`))
    fails(`behaviour b() { type <input /> }`, /expected the text to type \(a string or a variable\), e\.g\. type "hello" <input \/>, found "<"/)
    fails(`behaviour b() { type 1 <input /> }`, /expected the text to type/)
    const P = `pattern item(id: text) is <any data-id={id} /> behaviour b(id: text) where some(item(id))`
    assert.doesNotThrow(() => compile(HEADER + `${P} { type id <input /> type id (<input /> & <any name="q" />) type id item(id) }`))
    fails(`${P} { type nope <input /> }`, /unknown name `nope`/)
    fails(`${P} { type where <input /> }`, /expected the text to type .*found "where"/)
    assert.doesNotThrow(() => compile(`behaviour b(x: nat) where some(<any data-x={x} />) { type x <input /> }`))
    assert.doesNotThrow(() => compile(`pattern E is "on" | "off" behaviour b(x: bool, e: E) { type x <input /> type e <input /> }`))
    fails(`pattern field is <input /> behaviour b() { type field <input /> }`, /type needs a value, got a pattern/)
    fails(`behaviour b() { type "a" }`, /expected a value, found "}"/)
    fails(`behaviour b() { type "a" "b" }`, /expected a pattern, found "b"/)
  })

  test('drag needs two patterns', () => {
    assert.doesNotThrow(() => compile(HEADER + `behaviour b() { drag cell() & <b /> to <p /> & <any id="a" /> }`))
    // `to` is only special here, so it can still be a name
    assert.doesNotThrow(() => compile(`pattern to is <p /> behaviour b() { drag to to to }`))
    assert.doesNotThrow(() => compile(`pattern at(x: nat) is <any data-x={x} /> behaviour b(to: nat) where some(at(x: to)) { drag at(x: to) to at(x: to) }`))
    fails(`behaviour b() { drag <b /> }`, /expected "to", found "}"/)
    fails(`behaviour b() { drag <b /> <p /> }`, /expected "to", found "<"/)
    fails(`behaviour b() { drag <b /> to }`, /expected a value, found "}"/)
    fails(`behaviour b() { drag "a" to <p /> }`, /expected a pattern, found "a"/)
    fails(`behaviour b() { drag <b /> to 3 }`, /expected a pattern, found "3"/)
  })

  test('within needs a pattern and a block', () => {
    assert.doesNotThrow(() => compile(`pattern form is <form /> behaviour b() { within form { click <b /> } within form & <any id="a" /> {} }`))
    fails(`behaviour b() { within { click <b /> } }`, /expected a value, found "{"/)
    fails(`behaviour b() { within <p /> click <b /> }`, /expected "{", found "click"/)
    fails(`behaviour b() { within 3 {} }`, /expected a pattern, found "3"/)
    // mistakes inside are found
    fails(`behaviour b() { within <p /> { click cell(x: z) } }`, /unknown name `z`/)
  })

  test('keypress needs a known key, and has no target', () => {
    assert.doesNotThrow(() => compile(`behaviour b() { keypress "space" keypress "right" }`))
    fails(`behaviour b() { keypress "spcae" }`, /unknown key "spcae": the keys are "space", "enter", "escape", .* and "right"/)
    fails(`behaviour b() { keypress "toString" }`, /unknown key/)
    fails(`behaviour b() { keypress "ArrowRight" }`, /unknown key/)
    fails(`behaviour b() { keypress "space" <button /> }`, /expected a statement, found "<"/)
    fails(`behaviour b() { keypress "space" cell() }`, /`cell` is a pattern/)
  })

  test('an invariant can\'t act on the page', () => {
    for (const action of ['hover <button />', 'drag <b /> to <p />', 'type "a" <input />', 'keypress "space"'])
      fails(`behaviour b() {} invariant i(x: nat) where some(<any data-x={x} />) { ${action} }`, /can only contain `assert`/)
    const inv = (body: string) => `invariant i(s: State) where some(<any data-s={s} />) { ${body} }`
    const loop = `for cell(x) in all(cell())`
    assert.doesNotThrow(() => compile(HEADER + inv(`match s { "init" { ${loop} { assert some(cell(x)) } } "open" {} "flagged" {} }`)))
    // nested ones too
    fails(inv(`${loop} { click cell(x) }`), /can only contain `assert`, `for`, `match` and `within`/)
    fails(inv(`match s { "init" {} "open" { keypress "space" } "flagged" {} }`), /can only contain `assert`, `for`, `match` and `within`/)
    fails(inv(`within <p /> { click <b /> }`), /can only contain `assert`, `for`, `match` and `within`/)
    assert.doesNotThrow(() => compile(HEADER + inv(`within <p /> { ${loop} { assert some(cell(x)) } }`)))
  })

  test('syntax errors give a line', () => assert.throws(() => compile('pattern p is <any', 'f.fdl'), /^Error: f\.fdl:1:/))

  test('mistakes in len', () => {
    fails(`behaviour b() where len(cell()) {}`, /expected "=="/)
    fails(`behaviour b() where len(3) == 3 {}`, /expected a pattern/)
    fails(`behaviour b() where len(cell()) == true {}`, /can only be compared to a number/)
  })

  test('mistakes in comparisons', () => {
    const mistake = (cond: string, message: RegExp) => fails(`behaviour b() { assert ${cond} }`, message)
    mistake('cell() == cell()', /only values can be compared, got a pattern/)
    mistake('z == 1', /unknown name `z`/)
    mistake('cell()', /`cell` matches elements\. To ask if there is one on the page, use `some\(cell\(\.\.\.\)\)`/)
    mistake('', /expected some\(\.\.\.\), none.* a comparison.* or a pattern about a value.*, found "}"/)
    mistake('len(<b />) != 1', /expected "=="/)
  })

  test('comparing values that are never the same', () => {
    const b = (cond: string) => `behaviour b(n: nat, on: bool, t: text, few: 1 | 2, c: nat | "99+") { assert ${cond} }`
    for (const cond of ['n == "1"', 't == 1', 't == n', 't == on', 'few == n', 'c == 7', 'c == "99+"', 'c == n', 'n - 1 == 0 - 1', '1 == "1"', 'true != 1', '1 == 2'])
      assert.doesNotThrow(() => compile(b(cond)), cond)
    fails(b('n == on'), /these are never the same: `n`, which is nat, and `on`, which is bool/)
    fails(b('n != "a"'), /these are never the same: `n`, which is nat, and "a"/)
    fails(b('"yes" == on'), /these are never the same: "yes" and `on`, which is bool/)
    assert.doesNotThrow(() => compile(b('few != 3 and c != "100+"'))) // always true, which can be what was meant
    fails(b('few == 3'), /these are never the same: `few`, which is 1 \| 2, and 3/)
    fails(b('c == "99"  and c == "100+"'), /these are never the same: `c`, which is nat \| "99\+", and "100\+"/)
    fails(b('n + 1 == on'), /these are never the same: a number and `on`, which is bool/)
    fails(b('(n, t) == (1, 2) and (n, t) == (t, n) and (n, on) == (1, 2)'), /these are never the same: `on`, which is bool, and 2/)
  })

  test('only what could be a number is calculated with', () => {
    const b = (cond: string) => `behaviour b(n: nat, on: bool, t: text, c: nat | "99+", s: "a" | "b") { assert ${cond} }`
    for (const cond of ['t + 1 == 2', 'c + 1 == 2', '"7" + 1 == 8', 'n + t == 2']) assert.doesNotThrow(() => compile(b(cond)), cond)
    fails(b('on + 1 == 2'), /arithmetic needs numbers, got `on`, which is bool/)
    fails(b('s + 1 == 2'), /arithmetic needs numbers, got `s`, which is "a" \| "b"/)
    fails(b('"a" + 1 == 2'), /arithmetic needs numbers, got "a"/)
  })

  test('mistakes in tuples', () => {
    const mistake = (cond: string, message: RegExp) => fails(`behaviour b(x: nat, y: nat) where some(cell(x, y)) { assert ${cond} }`, message)
    mistake('(x, y) == x', /can't compare a tuple with a single value/)
    mistake('(x, y) == (x, y, 1)', /can't compare tuples of different lengths: 2 and 3/)
    mistake('(x, y) == (y, "a")', /these are never the same: `y`, which is nat, and "a"/)
    mistake('(x,) == (y,)', /a tuple has at least two values/)
    mistake('some(cell(x: (x, y), y))', /a tuple can only be compared/)
    assert.doesNotThrow(() => compile(HEADER + `behaviour b(x: nat, y: nat, s: State) where some(cell(x, y, state: s)) and (x, s) != (y, "open") {}`))
  })

  test('mistakes in for, in a condition', () => {
    const where = `(x: nat, y: nat) where some(cell(x, y))`
    fails(`behaviour b${where} and none(for cell(x) in all(cell())) {}`, /`x` is already defined/)
    fails(`behaviour b${where} and none(for cell(x: 1) in all(cell())) {}`, /each argument is a new name \(filter in all\(\.\.\.\) instead\)/)
    fails(`behaviour b${where} and none(for around(x: a) in all(cell())) {}`, /`around` computes with its parameters/)
    fails(`behaviour b${where} and none(for cell(x: a) in all(cell()) where a == z) {}`, /unknown name `z`/)
    fails(`behaviour b${where} { assert len(for cell(x: a) in all(cell()) where a == "a") == 1 }`, /these are never the same: `a`, which is nat, and "a"/)
    fails(`behaviour b${where} and none(for cell(x: a) in all(cell())) { click cell(x: a, y) }`, /unknown name `a`/)
    fails(`invariant i(x: nat) where some(for cell(x: a) in all(cell(x))) {}`, /needs a `where some\(\.\.\.\)`/)
    assert.doesNotThrow(() => compile(HEADER + `invariant i${where} {
      assert len(for cell(x: a, y: b) in all(around(x, y)) where (a, b) != (x, y) and none(cell(x: a, y: b, state: "open")))
        == len(for cell(x: c) in all(cell(mine: true)))
    }`))
  })

  test('invariants', () => {
    const where = `(x: nat, y: nat) where some(cell(x, y))`
    fails(`invariant i${where} { click cell(x, y) }`, /can only contain `assert`/)
    fails(`invariant i${where} { i(x, y) }`, /can only contain `assert`/)
    fails(`invariant i${where} {} behaviour b${where} { i(x, y) }`, /`i` is an invariant: it's checked after every action/)
    fails(`invariant i(x: nat) { }`, /invariant `i` needs a `where some/)
    fails(`invariant i${where} { assert some(cell(x: z, y)) }`, /unknown name `z`/)
  })
})

describe('inputs and match', () => {
  const IN = `pattern Input is "mouse" | "key" `
  const W = `where some(cell(x, y))`

  test('listed values no some(...) reads are an input, and each combination of them is a case of its own', () => {
    const m = compile(HEADER + IN + `
      behaviour one(x: nat, y: nat, input: Input) ${W} {}
      behaviour two(a: Input, b: Input) {}
      behaviour three(on: bool, n: 1 | 2) {}
      behaviour mixed(c: true | "mixed") {}
      behaviour both(n: (1 | 2 | 3) & (2 | 3 | 4)) {}
      behaviour read(x: nat, y: nat, state: State) where some(cell(x, y, state)) {}`)
    assert.deepEqual(m.one.cases, [{ input: 'mouse' }, { input: 'key' }])
    assert.equal(m.two.cases.length, 4)
    assert.deepEqual(m.three.cases, [{ on: 'true', n: '1' }, { on: 'true', n: '2' }, { on: 'false', n: '1' }, { on: 'false', n: '2' }])
    assert.deepEqual([m.mixed.cases, m.both.cases], [[{ c: 'true' }, { c: 'mixed' }], [{ n: '2' }, { n: '3' }]])
    for (const b of [m.one, m.two, m.three, m.mixed, m.both]) assert.deepEqual([b.enumerated, b.generated], [[], []])
    assert.deepEqual(m.read.cases, [{}])
  })

  test('any other type no some(...) reads is generated', () => {
    const m = compile(HEADER + IN + `
      behaviour mix(x: nat, y: nat, on: bool, input: Input, words: text, raw: rawstring, n: nat) ${W} and none(cell(x: n, y)) {}
      behaviour read(x: nat, y: nat) ${W} {}`)
    assert.deepEqual(m.mix.generated.map(written), ['words: text', 'raw: rawstring', 'n: nat'])
    assert.equal(m.mix.cases.length, 4)
    assert.deepEqual(m.read.generated, [])
  })

  test('with a nat or a text beside them, listed values are generated', () => {
    const m = compile(`behaviour b(d: nat | "99+", e: "none" | text(length: 3)) {}`)
    assert.deepEqual(m.b.generated.map(written), ['d: nat | "99+"', 'e: "none" | text(length: 3)'])
    assert.deepEqual([m.b.cases, m.b.enumerated], [[{}], []])
  })

  test('a nat with limits is an input with every value when there are few, and is generated when there are many', () => {
    const m = compile(HEADER + `behaviour b(a: nat(min: 2, max: 4), b: nat(max: 1) | 7, c: nat(max: 1000), d: nat(min: 3), e: nat()) {}`)
    assert.deepEqual(m.b.enumerated, [{ name: 'a', values: ['2', '3', '4'] }, { name: 'b', values: ['0', '1', '7'] }])
    assert.deepEqual(m.b.generated.map(written), ['c: nat(max: 1000)', 'd: nat(min: 3)', 'e: nat'])
  })

  test('mistakes in limits say where they are', () => {
    fails(`pattern p(a: nat(min: 5, max: 3)) is <any data-a={a} />`, /<spec>:9: `nat\(min: 5, max: 3\)` can never match/)
    fails(`behaviour b(a: nat(size: 3)) {}`, /`nat` has no `size`/)
    fails(`behaviour b(a: bool(max: 3)) {}`, /`bool` has no `max`/)
    fails(`behaviour b(a: Age(max: 3)) {}`, /unknown pattern `Age`/)
    fails(`pattern p(a: nat(max: 9)) is <any data-a={a} /> behaviour b() { click p(a: "x") }`, /`a` is nat\(max: 9\), got "x"/)
  })

  test('mistakes in limits that come from another bind', () => {
    const body = `is <any data-a={a} data-b={b} />`
    assert.doesNotThrow(() => compile(`pattern p(a: nat(min: 1, max: b - 1), b: nat) ${body} behaviour c() { assert none(p(a: 3)) }`))
    // each is the other's limit, which says they're equal. Both are read, so it's settled
    assert.doesNotThrow(() => compile(`pattern p(a: nat(max: b), b: nat(max: a)) ${body} behaviour c() { assert none(p()) }`))
    fails(`pattern p(a: nat(max: c), b: nat) ${body}`, /unknown name `c`/)
    fails(`pattern p(a: nat(max: a), b: nat) ${body}`, /`a` can't be its own limit/)
    fails(`pattern p(a: nat(max: b), b: text) ${body}`, /`nat`: `max` is a whole number, got `b`, which is text/)

    const P = `pattern p(a: nat(max: m), m: nat) is <any data-a={a} />`
    assert.doesNotThrow(() => compile(`${P} behaviour c() { assert none(p(a: 3, m: 5)) }`))
    assert.doesNotThrow(() => compile(`${P} behaviour c() { assert some(p(a: 3)) and some(p) }`))
    const Q = `pattern n(x: nat) is <any data-x={x} /> pattern q(a: nat(max: m), m: nat) is <any data-a={a} data-m={m} /> for n(x: y) in all(n())`
    assert.doesNotThrow(() => compile(`${Q} behaviour c() { assert none(q(m: 3)) }`))
    fails(`${Q} behaviour c() { assert none(q()) }`, /`q` is a comprehension, so `m` can't be read back through it to check a limit: give a value/)
    fails(`behaviour c(a: nat(max: b - 1), b: text) {}`, /arithmetic needs numbers, got `b`, which is text/)
    fails(`behaviour c(a: nat(max: b), b: nat(max: d), d: nat(max: a)) {}`, /`a`, `b` and `d` are each other's limits, so none of them can be made up first/)
    // m isn't on the element, so it's not read from the page: both are made up
    assert.deepEqual(compile(`${P} behaviour c(x: nat, y: nat) where some(p(a: x, m: y)) {}`).c.generated.map(written), ['x: nat', 'y: nat'])
    // in the debugger, both are read off the page
    assert.deepEqual(compile(`pattern p(a: nat(min: 1, max: b), b: nat) ${body}`).p.params, [{ name: 'a', kind: 'page' }, { name: 'b', kind: 'page' }])
    fails(`behaviour c(a: nat(max: b), b: nat(max: a)) {}`, /`a` and `b` are each other's limits, so neither can be made up first/)
  })

  test('what a bind is given narrows it, and it is a mistake if nothing is left', () => {
    const P = `pattern num(n: nat) is <b data-n={n} /> pattern few(n: 1 | 2) is num(n) pattern teen(n: nat(min: 13, max: 19)) is num(n)`
    const ok = (cond: string) => assert.doesNotThrow(() => compile(HEADER + `${P} behaviour b(x: nat, t: text, few_x: 1 | 2) { assert ${cond} }`), cond)
    const bad = (cond: string, message: RegExp) => fails(`${P} behaviour b(x: nat, t: text, few_x: 1 | 2) { assert ${cond} }`, message)
    bad(`none(num(n: -1))`, /`n` is a nat, got -1/)
    bad(`none(num(n: 0 - 1))`, /`n` is a nat, got -1/)
    bad(`none(num(n: 1.5))`, /`n` is a nat, got 1\.5/)
    bad(`none(few(n: 3))`, /`n` is 1 \| 2, got 3/)
    bad(`none(few(n: 2 | 3))`, /`n` is 1 \| 2, got 3/)
    bad(`none(few(n: 3 | 4))`, /`n` is 1 \| 2, got 3 \| 4/)
    bad(`none(teen(n: nat(max: 12)))`, /`n` is nat\(min: 13, max: 19\), got nat\(max: 12\)/)
    bad(`none(teen(n: few_x))`, /`n` is nat\(min: 13, max: 19\), got `few_x`, which is 1 \| 2/)
    bad(`none(num(n: 1 & 2))`, /`1 & 2` can never match: nothing fits both/)
    bad(`none(num(n: nat & bool))`, /`nat & bool` can never match: nothing fits both/)
    // something is left, or it depends on a value
    for (const cond of ['none(few(n: 2 | 1))', 'none(teen(n: nat(max: 13)))', 'none(few(n: x))', 'none(few(n: t))', 'none(num(n: x - 1))', 'none(teen(n: nat(max: x)))', 'none(num(n: x & nat(max: 3)))', 'none(num(n: x & 3))'])
      ok(cond)
    // also in a behaviour's call
    fails(`behaviour d(n: 1 | 2) {} behaviour b() { d(n: 3) }`, /`n` is 1 \| 2, got 3/)
    fails(`behaviour d(n: 1 | 2) {} behaviour b() { d(n: 1 & nat) }`, /a behaviour argument is one value, not a pattern/)
  })

  test('& between values in a definition', () => {
    const m = compile(`behaviour b(a: nat(min: 2) & nat(max: 4), b: (1 | 2 | 3) & (2 | 3 | 4), c: nat(min: 5) & text, d: nat & text(length: 1)) {}`)
    assert.deepEqual(m.b.enumerated, [{ name: 'a', values: ['2', '3', '4'] }, { name: 'd', values: [...'0123456789'] }])
    assert.deepEqual(m.b.cases, [{ b: '2' }, { b: '3' }])
    assert.deepEqual(m.b.generated.map(written), ['c: nat(min: 5) & text'])
    fails(`behaviour b(a: nat & bool) {}`, /<spec>:9: `nat & bool` can never match: nothing fits both/)
    // it's a nat, so it can be a limit and is calculated with, and never "a"
    assert.doesNotThrow(() => compile(`behaviour b(a: nat & text, b: nat(max: a) & nat(min: 2)) where a + 1 == 3 {}`))
    fails(`behaviour b(a: nat & text) where a == "a" {}`, /these are never the same: `a`, which is nat & text, and "a"/)
  })

  test('your own patterns about values', () => {
    const D = `pattern Digit is nat(min: 1, max: 9) pattern Status is "todo" | "done" pattern num(n: Digit) is <b data-n={n} /> pattern card(s: Status) is <i data-s={s} />`
    const m = compile(`${D} behaviour b(d: Digit, s: Status, e: Digit & nat(min: 8), n: Digit | nat(min: 20)) {}`)
    assert.deepEqual(m.b.enumerated, [{ name: 'd', values: [...'123456789'] }, { name: 'e', values: ['8', '9'] }])
    assert.deepEqual(m.b.cases, [{ s: 'todo' }, { s: 'done' }])
    assert.deepEqual(m.b.generated.map(written), ['n: Digit | nat(min: 20)'])
    assert.equal(m.b.show({ d: '3', s: 'todo', e: '8', n: '20' }), 'b(d: 3, s: "todo", e: 8, n: 20)')
    // they match no elements, so the debugger doesn't list them
    assert.deepEqual(Object.keys(m), ['b', 'num', 'card'])

    const ok = (cond: string) => assert.doesNotThrow(() => compile(HEADER + `${D} behaviour b(x: nat, d: Digit) { assert ${cond} }`), cond)
    for (const cond of ['none(num(n: Digit))', 'none(num(n: Digit & nat(max: 3)))', 'none(num(n: x | Digit))', 'none(num(n: x & Digit))', 'd + 1 == x', 'd == 9', 'none(card(s: "done"))']) ok(cond)
    const bad = (cond: string, message: RegExp) => fails(`${D} behaviour b(x: nat, d: Digit) { assert ${cond} }`, message)
    bad(`none(card(s: "tood"))`, /`s` is a Status, got "tood"/)
    bad(`none(num(n: 10))`, /`n` is a Digit, got 10/)
    bad(`none(num(n: Status))`, /`n` is a Digit, got Status/)
    bad(`d == 10`, /these are never the same: `d`, which is Digit, and 10/)
    bad(`d == Digit`, /only values can be compared, got a pattern/)
    bad(`d + Digit == 3`, /arithmetic needs numbers, got a pattern/)
  })

  test('your own patterns about values, with binds', () => {
    const D = `
      pattern AtMost(n: nat) is nat(max: n)
      pattern Sized(size: nat) is text(length: size)
      pattern pager(current: nat(min: 1) & AtMost(n: total), total: nat) is <nav data-page={current} data-total={total} />
      pattern num(n: AtMost(n: 9)) is <b data-n={n} />`
    const m = compile(`${D} behaviour b(d: AtMost(n: 3), t: Sized(size: nat(max: 4)), e: AtMost(n: d), f: AtMost) {}`)
    assert.deepEqual(m.b.enumerated, [{ name: 'd', values: ['0', '1', '2', '3'] }])
    assert.deepEqual(m.b.generated.map(written), ['t: Sized(size: nat(max: 4))', 'e: AtMost', 'f: AtMost'])
    assert.deepEqual(Object.keys(m), ['b', 'pager', 'num'])

    const ok = (cond: string) => assert.doesNotThrow(() => compile(HEADER + `${D} behaviour b(x: nat, t: text) { assert ${cond} }`), cond)
    for (const cond of ['none(num(n: AtMost(n: x)))', 'none(num(n: AtMost(n: x - 1) & nat(min: 2)))', 'none(num(n: x | AtMost(n: 3)))', 'none(pager(current: AtMost(n: 3)))', 'none(pager(total: AtMost(n: x)))', 'none(num(n: AtMost))', 'none(num(n: AtMost(n: nat(max: 3))))']) ok(cond)
    const bad = (cond: string, message: RegExp) => fails(`${D} behaviour b(x: nat, t: text) { assert ${cond} }`, message)
    bad(`none(num(n: 10))`, /`n` is AtMost\(n: 9\), got 10/)
    bad(`none(num(n: AtMost(n: t)))`, /AtMost: `n` is a nat, got `t`, which is text/)
    bad(`none(num(n: AtMost(n: 2) & nat(min: 3)))`, /can never match: nothing fits both/)
    bad(`some(AtMost(n: 3))`, /`AtMost` is about values, and this needs a pattern that matches elements/)
    bad(`x == AtMost(n: 3)`, /only values can be compared, got a pattern/)
    fails(`${D} behaviour b(a: AtMost(n: c)) {}`, /unknown name `c`/)
    fails(`${D} behaviour b(a: AtMost(n: a)) {}`, /`a` can't be its own limit/)
    fails(`${D} behaviour b(a: AtMost(n: c), c: AtMost(n: a)) {}`, /`a` and `c` are each other's limits/)
    // its binds follow the rules for any pattern's
    fails(`${D} pattern P(n: nat, n: nat) is nat(max: n)`, /`n` is declared twice/)
    fails(`${D} pattern P(AtMost: nat) is nat(max: 3)`, /`AtMost` is a pattern, so a variable can't have its name/)
    fails(`${D} pattern P(n: pager) is nat(max: 3)`, /`pager` matches elements, and `n` is a value/)
  })

  test('a pattern about values as a condition', () => {
    const P = `
      pattern Small is nat(max: 3)
      pattern AtMost(n: nat) is nat(max: n)
      pattern Start(k: nat) is nat(min: 10 * k, max: 10 * k + 1)
      pattern tile(x: nat) is <i data-x={x} />`
    const b = (cond: string) => `${P} behaviour b(x: nat, t: text, on: bool, few: 1 | 2) { assert ${cond} }`
    // `k` is left out: with one value to check, it can be worked out
    for (const cond of ['nat(value: t)', 'Small(value: x)', 'AtMost(n: x, value: x + 1)', 'AtMost(value: 3)', 'Start(value: x)', 'text(length: 3, value: t)', 'nat(value: few)', 'len(for tile(x: y) in all(tile) where Small(value: y)) == 1'])
      assert.doesNotThrow(() => compile(b(cond)), cond)
    assert.doesNotThrow(() => compile(`${P} behaviour b(x: nat) where some(tile(x)) and Small(value: x) {}`))

    // without a value, there's nothing to ask
    fails(b('Small()'), /`Small` is about a value, so say which: Small\(value: \.\.\.\)/)
    fails(b('nat(max: 3)'), /`nat` is about a value, so say which: nat\(value: \.\.\.\)/)
    fails(b('Small(value: 1 | 2)'), /Small: `value` is one value here, not a pattern/)
    fails(b('Small(value: nat)'), /Small: `value` is one value here, not a pattern/)
    // nothing it could be fits
    fails(b('nat(value: "a")'), /this can never be true: "a" never fits nat/)
    fails(b('nat(value: on)'), /this can never be true: `on`, which is bool, never fits nat/)
    fails(b('nat(min: 5, value: few)'), /this can never be true: `few`, which is 1 \| 2, never fits nat\(min: 5\)/)
    fails(b('Small(n: 1, value: x)'), /Small\(\) has no parameter `n`/)
    // elements
    fails(b('tile(x: 1)'), /`tile` matches elements\. To ask if there is one on the page, use `some\(tile\(\.\.\.\)\)`/)
    fails(b('some(tile(value: x))'), /tile: `value` is the element, which only the page can give/)
    fails(b('some(Small(value: x))'), /`Small` is about values, and this needs a pattern that matches elements/)
  })

  test('`value` is what a pattern matches', () => {
    // after a colon, it's what's before it
    const given = (name: string) => new RegExp(`${name}: \`value\` is what's before the colon, so it can't be given`)
    fails(`behaviour b(x: nat(value: 3)) {}`, given('nat'))
    fails(`pattern Small is nat(max: 3) behaviour b(x: Small(value: 3)) {}`, given('Small'))
    fails(`behaviour b() { assert some(cell(x: nat(value: 3))) }`, given('nat'))
    // so nothing else in a pattern can have its name
    const taken = /`value` is what the pattern matches: what it fits goes after `is`/
    fails(`pattern key(value: nat) is <button data-key={value} />`, taken)
    fails(`pattern AtMost(value: nat) is nat(max: value)`, taken)
    // it's listed to be mentioned in a `where`. On an element there's nothing to say about it
    fails(`pattern key(digit: nat, value) is <button data-key={digit} />`, /`value` is the element here, so it can't be listed/)
    fails(`pattern key(digit: nat) where value == 3 is <button data-key={digit} />`, /`value` is the element here, and a pattern's `where` is only about values/)
    fails(`pattern P(value, value) is nat`, /`value` is declared twice/)
    // mistakes in a definition are found where it is, also if nothing uses it
    fails(`pattern Even(half: nat, value) where value == hlf * 2 is nat`, /<spec>:9: unknown name `hlf`/)
    fails(`pattern P(value) where some(<b />) is nat`, /can't ask about the page/)
    fails(`pattern key is <b /> pattern P(value) where key(value) is nat`, /`key` matches elements, and a pattern's `where` is only about values/)
    fails(`pattern Even(half: nat, value) where value == half * 2 is nat behaviour b(x: Even) {}`, /can't be worked out for every `half`: give it a value, Even\(half: \.\.\.\)/)
    // a behaviour doesn't match anything
    assert.doesNotThrow(() => compile(`behaviour b(value: nat) { assert nat(value) }`))
  })

  test('a pattern about values and one that matches elements are not the same', () => {
    const P = `pattern Digit is nat(max: 9) pattern key(digit: Digit) is <kbd>{digit}</kbd> pattern flag is <b />`
    // after a colon
    fails(`${P} behaviour b(x: key) {}`, /`key` matches elements, and `x` is a value\. To ask if there is one on the page, use `where some\(key\(\.\.\.\)\)`/)
    fails(`${P} behaviour b(x: flag) {}`, /`flag` matches elements, and `x` is a value\. To ask if there is one on the page, use `where some\(flag\)`/)
    fails(`${P} behaviour b(x: 1 | key) {}`, /`key` matches elements/)
    fails(`${P} behaviour b() { assert none(key(digit: flag)) }`, /`digit` is a Digit, got a pattern/)
    // where elements go
    for (const use of ['assert some(Digit)', 'click Digit', 'assert len(Digit) == 1', 'assert some(<p>{Digit}</p>)', 'assert some(flag & Digit)'])
      fails(`${P} behaviour b() { ${use} }`, /`Digit` is about values, and this needs a pattern that matches elements/)
    // one of each
    for (const body of ['flag | Digit', 'Digit & key()', '<b /> | Digit'])
      fails(`${P} pattern both is ${body}`, /`\|` and `&` join patterns about values, or patterns that match elements, not one of each/)
    fails(`${P} pattern Digit is 1`, /`Digit` is already defined/)
  })

  test('a pattern works with and without ()', () => {
    const P = `pattern tile(x: nat) is <i data-x={x} /> pattern Digit is nat(max: 9)`
    for (const use of ['assert some(tile)', 'click tile', 't := all(tile) for tile(x: x1) in t {}', 'for tile(x: x1) in all(tile) {}', 'drag tile to tile', 'assert none(tile(x: Digit()))'])
      assert.doesNotThrow(() => compile(`${P} behaviour b() { ${use} }`), use)
    assert.deepEqual(compile(`${P} behaviour b(d: Digit()) {}`).b.enumerated, compile(`${P} behaviour b(d: Digit) {}`).b.enumerated)
    fails(`${P} behaviour b(x: tile) {}`, /`tile` matches elements, and `x` is a value/)
    fails(`${P} behaviour b(x: nat) { assert x == tile }`, /only values can be compared, got a pattern/)
    fails(`${P} behaviour b() { assert some(Digit()) }`, /`Digit` is about values, and this needs a pattern that matches elements/)
  })

  test("a bind that is left out, when its value can't be worked out", () => {
    const give = (binds: string, literal: string, message: RegExp) => {
      fails(`pattern p(${binds}) is ${literal} behaviour b() { assert some(p) }`, message)
      fails(`pattern p(${binds}) is ${literal} behaviour b() { assert some(p()) }`, message)
    }
    give('a: nat, b: nat', '<i data-n={a + b} />', /`a` and `b` can't both be worked out from `a \+ b`: give one a value, p\(a: \.\.\.\)/)
    give('a: nat', '<i data-n={a * a} />', /`a` can't be worked out from `a \* a`: give it a value, p\(a: \.\.\.\)/)
    give('n: nat(max: a + b), a: nat, b: nat', '<i data-n={n} />', /`a` and `b` can't both be worked out from `a \+ b`: give one a value, p\(a: \.\.\.\)/)
    // in a limit that a call gives, or when two patterns inside need it and the element doesn't show it
    const few = 'pattern few(n: nat(max: top), top: nat) is <i data-n={n} /> pattern less(m: nat(max: top), top: nat) is <i data-m={m} />'
    fails(`${few} pattern p(a: nat) is few(n: nat(max: a)) behaviour b() { assert some(p) }`, /`a` can't be worked out from a limit in a call: give it a value, p\(a: \.\.\.\)/)
    fails(`${few} pattern p(a: nat) is few(top: a) & less(top: a) behaviour b() { assert some(p) }`, /nothing says what `a` is, and several patterns need it: give it a value, p\(a: \.\.\.\)/)
    // one that's also somewhere on its own is read from there
    assert.doesNotThrow(() => compile(`pattern p(a: nat, b: nat) is <i data-a={a} data-n={a + b} data-s={a * a} /> behaviour b() { assert some(p) }`))
    assert.doesNotThrow(() => compile(`pattern p(a: nat, b: nat) is <i data-n={a + b} /> behaviour b() { assert some(p(a: 1)) }`))
  })

  test('mistakes in the length of a text', () => {
    const P = `pattern p(t: text(length: m), m: nat) is <any>{t}</any>`
    assert.doesNotThrow(() => compile(`${P} behaviour c() { assert none(p(t: "abc", m: 3)) }`))
    assert.doesNotThrow(() => compile(`${P} behaviour c() { assert none(p()) }`))
    fails(`behaviour c(t: text(length: nat(max: t))) {}`, /`t` can't be its own limit/)
    fails(`behaviour c(t: text(length: m), m: text) {}`, /`text`: `length` is a whole number, got `m`, which is text/)
    fails(`behaviour c(t: bool(length: 3)) {}`, /`bool` has no `length`/)
    const Q = `pattern q(t: text, n: nat) is <any data-n={n}>{t}</any>`
    assert.doesNotThrow(() => compile(`${Q} behaviour c() { assert none(q(t: rawstring(length: nat(max: 3)))) }`))
    assert.doesNotThrow(() => compile(`${Q} behaviour c() { assert none(q(n: text(length: 3))) assert none(q(t: nat)) }`))
  })

  test('mistakes in a pattern given to a bind', () => {
    const P = `pattern p(n: nat) is <any data-n={n} />`
    const b = (arg: string) => `${P} behaviour b(t: text) { assert none(p(n: ${arg})) }`
    assert.doesNotThrow(() => compile(HEADER + b('nat') + ` behaviour c() { assert none(p(n: 1 | nat(min: 2 + 3, max: 9))) }`))
    fails(b('nat(min: 5, max: 3)'), /`nat\(min: 5, max: 3\)` can never match/)
    fails(b('nat(min: t)'), /`nat`: `min` is a whole number, got `t`, which is text/)
    fails(b('nat(max: 1.5)'), /`nat`: `max` is a whole number, got 1.5/)
    fails(b('nat(size: 3)'), /`nat` has no `size`/)
    assert.doesNotThrow(() => compile(b('text')))
    fails(b('bool'), /`n` is a nat, got bool/)
    fails(`behaviour a(n: nat) {} behaviour b() { a(n: nat(max: 3)) }`, /a behaviour argument is one value, not a pattern/)
    fails(`${P} behaviour b() { for p(n: nat) in all(p()) {} }`, /each argument is a new name/)
  })

  test('mistakes in values listed after a colon', () => {
    const P = `pattern p(n: 1 | 2, s: "init" | "open", m: nat | "99+") is <any data-n={n} data-s={s} data-m={m} />`
    fails(`${P} behaviour b() { click p(n: "a") }`, /`n` is 1 \| 2, got "a"/)
    fails(`${P} behaviour b() { click p(s: "flagged") }`, /`s` is "init" \| "open", got "flagged"/)
    assert.doesNotThrow(() => compile(HEADER + `${P} behaviour b(x: nat, t: text) { click p(n: t) click p(n: "1") click p(m: t) click p(m: x) click p(m: "99+") click p(n: x) click p(s: "open") }`))
    fails(`behaviour b(s: 1 | Sate) {}`, /unknown pattern `Sate`/)
  })

  test('invariants have no inputs', () => {
    fails(`invariant i(words: text) {}`, /takes every parameter \(words\)/)
    fails(`${IN} invariant i(x: nat, y: nat, input: Input) ${W} {}`, /takes every parameter \(x, y, input\)/)
  })

  test('mistakes are compile errors, in every block', () => {
    const b = (body: string) => `${IN} behaviour b(x: nat, y: nat, input: Input) ${W} { ${body} }`
    fails(b(`match input { "mouse" {} "touch" {} }`), /this arm never runs: `input`, which is Input, never fits "touch"/)
    fails(b(`match nope { "mouse" {} }`), /unknown name `nope`/)
    fails(b(`match input { "mouse" {} "key" { click cell(x: z, y) } }`), /unknown name `z`/)
    // in every arm, and in the `else`
    fails(b(`match x { nat {} } match y { 1 {} else { click cell(x: z, y) } }`), /unknown name `z`/)
  })

  test('a match: what its arms can be', () => {
    const P = `${IN} pattern AtMost(n: nat) is nat(max: n) pattern Even(half: nat, value) where value == half * 2 is nat pattern flag is <b />`
    const b = (body: string) => `${P} behaviour b(x: nat, y: nat, on: bool, few: 1 | 2 | "many", digit: nat(max: 9), t: text, input: Input) ${W} { ${body} }`
    for (const ok of [
      'match x { nat(max: 9) {} else {} }',
      'match x { nat(max: 9) {} nat(max: 99) {} nat {} }', // the second is for 10 to 99
      'match x { y {} AtMost(n: y + 1) {} Even {} else {} }',
      'match x { nat(max: 9) {} }', // it may be all there is
      'match digit { nat(max: 5) {} }', // the same: its values aren't listed
      'match few { nat {} "many" {} }',
      'match few { 1 {} else {} }',
      'match on { true {} false {} }',
      'match t { "a" | "b" {} nat { assert x == 1 } text(length: nat(min: 3)) {} else {} }',
      'match input { "mouse" {} else {} }',
      'match input { "mouse" | "key" {} }',
      'match x { else {} }',
    ])
      assert.doesNotThrow(() => compile(HEADER + b(ok)), ok)

    // a value that's listed, and has no arm
    fails(b('match input { "mouse" {} }'), /no arm matches `input` when it's "key": add one, or an `else`/)
    fails(b('match few { 1 {} }'), /no arm matches `few` when it's 2 or "many": add one, or an `else`/)
    fails(b('match on { true {} }'), /no arm matches `on` when it's false: add one, or an `else`/)
    fails(b('match input {}'), /no arm matches `input` when it's "mouse" or "key"/)
    fails(b('match x {}'), /a match needs at least one arm/)

    // an arm that can never run
    fails(b('match x { nat(max: 9) {} 3 {} else {} }'), /this arm never runs: the ones before it match everything it does/)
    fails(b('match x { 1 {} 2 {} 1 | 2 {} else {} }'), /this arm never runs: the ones before it match everything it does/)
    fails(b('match t { nat {} nat(max: 3) {} else {} }'), /this arm never runs: the ones before it match everything it does/)
    fails(b('match t { text(length: nat(min: 2)) {} "abc" {} else {} }'), /this arm never runs: the ones before it match everything it does/)
    fails(b('match input { "mouse" {} "key" {} "key" {} }'), /this arm never runs: the ones before it match everything it does/)
    fails(b('match few { nat {} "many" {} else {} }'), /this `else` never runs: the arms before it match everything `few` can be/)
    fails(b('match x { nat {} else {} }'), /this `else` never runs: the arms before it match everything `x` can be/)
    fails(b('match x { "a" {} else {} }'), /this arm never runs: `x`, which is nat, never fits "a"/)
    fails(b('match few { 3 {} else {} }'), /this arm never runs: `few`, which is 1 \| 2 \| "many", never fits 3/)
    fails(b('match x { 1 & 2 {} else {} }'), /`1 & 2` can never match: nothing fits both/)

    // only values
    fails(b('match x { flag {} else {} }'), /`flag` matches elements, and `x` is a value/)
    fails(b('match x { Digt {} else {} }'), /unknown name `Digt`/)
  })
})

describe('patterns, for the debugger', () => {
  test('a parameter is read off the page, unless it goes through arithmetic, a pattern that calls itself, or only some of a | b', () => {
    const m = compile(HEADER + `
      pattern cascade(x: nat, y: nat) is
        cell(x, y)
          | cascade(x: x1, y: y1)
              for cell(x: x1, y: y1) in all(around(x, y, state: "init"))
              where none(around(x, y, mine: true))
      pattern either(x: nat, state: State, on: bool) is cell(x, state) | cell(state, mine: on)
      pattern unused(n: nat) is <b />
      pattern plain is <b />`)
    const kinds = (name: string) => m[name].params.map((p: { name: string; kind: string }) => `${p.name}: ${p.kind}`)
    assert.deepEqual(kinds('cell'), ['x: page', 'y: page', 'state: page', 'mine: page'])
    assert.deepEqual(kinds('around'), ['x: nat', 'y: nat', 'state: page', 'mine: page'])
    assert.deepEqual(kinds('cascade'), ['x: nat', 'y: nat'])
    assert.deepEqual(kinds('either'), ['x: nat', 'state: page', 'on: listed'])
    assert.deepEqual(kinds('unused'), ['n: nat'])
    assert.deepEqual(kinds('plain'), [])
  })
})
