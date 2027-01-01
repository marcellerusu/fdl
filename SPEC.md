# fdl (frontend description language)

This document defines fdl, a language for writing **specs** for web apps, and the
runner that checks them. A spec (a `.fdl` file) describes behaviours. Each one
runs as an automated UI test against the real rendered DOM, never against the
implementation's internal state.

## Purpose

The spec is the source of truth. The loop:

1. An LLM reads the spec and generates an HTML app.
2. The spec runs against that generated app.
3. The result says whether the app does what the spec says.
4. The LLM uses the report of what failed to fix the app, and the loop repeats
   until every behaviour passes.

## Principles

- **State lives in the DOM.** Every web app being specified must expose its state
  in the DOM (e.g. `data-state`, `data-is-mine`). This is a deliberate
  limitation: it is what makes behaviours checkable from the outside, whatever
  the implementation. The DOM defines the domain too. For example, the board is
  whatever cells exist, so specs contain no bounds checks.
- **The app updates before its event handler returns.** The runner never waits: right
  after an action, it checks the page as it is. An update that comes later, from a
  timer, a promise or a request, is too late, and the assertion fails.
- **Unspecified behaviour is the spec author's responsibility.** Whatever the spec
  doesn't constrain, the generated app is free to choose. Example: `open` in
  `examples/minesweeper.fdl` only clicks cells without a mine, so what clicking a mine does
  is up to the app.
- **No ambiguity.** When there's a choice between short and explicit, the syntax
  is explicit. Every argument is written out, and every new name is made in a
  place you can see.
- **Behaviours are data.** A behaviour's body doesn't run anything. It's compiled
  to a list of commands, and an interpreter runs them later. That lets the
  interpreter look at a body before running it, which is how a call at the start
  of a behaviour adds to its `where` (see [Calling a behaviour](#calling-a-behaviour)).
- **No comments.** Nothing in a spec is only for the reader. Behaviour explained
  in a comment is never checked, so whatever matters has to be specified. `//` and
  `/*` are errors (in the text of a literal, they're just text).

## Example

A longer one is in `examples/minesweeper.fdl`.

```
enum State { init, open, flagged }

pattern cell(x: nat, y: nat, state: State, mine: bool) is
  <any data-x={x} data-y={y} data-state={state} data-is-mine={mine} />

pattern around(x: nat, y: nat, state: State, mine: bool) is
  cell(state, mine)
    & <any data-x={(x - 1)..=(x + 1)} data-y={(y - 1)..=(y + 1)} />

pattern cascade(x: nat, y: nat) is
  cell(x, y)
    | cascade(x: x1, y: y1)
        for cell(x: x1, y: y1) in all(around(x, y, state: .init))
        where none(around(x, y, mine: true))

invariant cells_are_unique(x: nat, y: nat)
  where some(cell(x, y))
{
  assert len(cell(x, y)) == 1
}

behaviour open(x: nat, y: nat)
  where some(cell(x, y, state: .init, mine: false))
{
  region := all(cascade(x, y))
  click cell(x, y)
  for cell(x: x1, y: y1) in region {
    assert some(cell(x: x1, y: y1, state: .open))
  }
}

behaviour toggle_flag(x: nat, y: nat, state: State)
  where some(cell(x, y, state))
    and none(cell(x, y, state: .open))
{
  right click cell(x, y)
  assert none(cell(x, y, state))
  assert none(cell(x, y, state: .open))
}
```

## Types

What goes after a parameter's `:` is a pattern for its value. A value read from the page (an attribute, or an element's
[text](#variables-as-text)) that doesn't fit it doesn't match.

**Every value is text, as on the page**, and nothing is converted: `7` and `"7"` are the same value, and so are `true` and
`"true"`. Every `nat` and `bool` is also a `text`, so each can be given where the other is expected:

- A text given to a `nat` matches nothing if it isn't one, and a behaviour called with it can't happen. Written out,
  `cell(x: "a")`, it's an error.
- A number is written one way, also in an attribute: `data-x={3}` matches `3`, and not `3.0` or `03`.
- `+`, `-` and `*` need numbers. A text that isn't one fails the run. If it never could be, it's an error.

- `nat`: a non-negative integer, written the one way it can be. `"-1"`, `"1.5"`, `"3.0"`, `"007"` and `"abc"` don't match.
  Intentional, not `num`.
  - A computed value that isn't one matches nothing: `cell(x: x - 1, y)` when `x` is 0. A behaviour called with one can't
    happen. Written out, `cell(x: -1)`, it's an error.
  - **Limits, both included:** `nat(min: 1, max: 9)`, `nat(min: 1)`, `nat(max: 9)`. They're whole numbers.
    Anything outside them doesn't match. As an [input](#inputs) with at most 100 values, the
    runner tries every one. With more, each step gets one at random.
  - **A limit can be another parameter**, or be computed from some: `current: nat(min: 1, max: total), total: nat`, in any
    order. It's checked once all of an element has been read.
    - It counts even if a call leaves it out: `pager(current: 13)` doesn't match a pager with 12 pages.
    - If `total` isn't on the element and a call leaves it out, there has to be [some value](#what-a-call-leaves-out) that
      fits. Through a comprehension, it always has to be given.
    - An input is made up after its limits. Two inputs can't be each other's limits. In a pattern two parameters can, and
      then they're equal.
  - Only arguments are checked. `x - 1` in an attribute (as in `around`) can
    be negative, and just doesn't match.
- `bool`: the page value must be exactly `"true"` or `"false"`. A missing or
  empty attribute is invalid and never matches.
- `text`: the attribute's value exactly as it is, with case and spaces kept. Any
  value fits, also an empty one. A missing attribute never matches.
  - Read from text, spaces around it are dropped and several in a row count as one.
  - It can be [typed](#type).
  - If the possible values are known, prefer an enum: its cases are checked.
  - **Its length:** `text(length: 5)`, `text(length: nat(max: 80))`, `text(length: 2 | nat(min: 4))`. It can be computed, or be
    [another parameter](#types): `draft: text(length: used), used: nat`.
    - It's counted like JavaScript's `.length` and HTML's `maxlength`, so an emoji can be 2. It's the length of the text
      as it's read: an attribute's as it is, an element's without the spaces that are dropped.
    - An [input](#inputs) is made up within it: often as short or as long as it can be, and empty only if it has to be.
  - `rawstring` is a `text`, also with a `length`, whose generated [inputs](#inputs) are random printable ASCII
    instead of words. It can find an app that doesn't escape its HTML.
- **A value, which only matches itself, and several with `|`:** `1 | 2`, `"a" | "b"`, `true`, `State.init | State.open`. They
  mix with each other and with the types above: `count: nat | "99+"`.
  - With values of several kinds, calculating works for those that are numbers: `count + 1` fails the run on `99+`.
  - As an [input](#inputs), the runner tries every value listed. With a `nat` or a `text` among them, it makes one up.
  - A value that isn't one of them doesn't match: with `small(n: 1 | 2)`, `some(small(n: x))` is false when `x` is 3. Called
    with one, a behaviour [can't happen](#calling-a-behaviour).
- **`&` is what fits both:** `nat(min: 3) & nat(max: 9)`, `nat & text(length: 2)` (10 to 99). It goes before `|`, and brackets
  change that: `(1 | 2 | 3) & (2 | 3 | 4)` is `2 | 3`.
- **If nothing can ever match, and that's clear from what's written, it's an error:** `1 & 2`, `nat & bool`, and `small(n: 3)`,
  since an argument narrows its parameter. Otherwise `none(small(n: 3))` would always pass. A part of a `|` that nothing fits
  is left out: `small(n: 2 | 3)` is `small(n: 2)`.
- **Your own, by name:** see [below](#your-own-patterns-about-values).
- A range of whole numbers, `1..=9` or `0..9`: a `nat` that is one of them. Only a
  behaviour's or an invariant's parameter can have one.
  - Read from the page, a value outside it doesn't convert.
  - As an [input](#inputs), the runner tries every value in it.
  - Called with a value outside it, the behaviour [can't happen](#calling-a-behaviour).
  - An empty range (`3..3`) is an error: it has no values.
- `enum`: see below.

### Your own patterns about values

```
pattern HumanAge is nat(max: 120)
pattern Status is "todo" | "in progress" | "done"

pattern user(age: HumanAge) is <any data-age={age} />
```

- The name means exactly what it's defined as, and goes wherever a pattern about values does: after a colon, with `|` and `&`,
  as a text's length, and in a call: `user(age: HumanAge & nat(min: 18))`.
- It can be made from others, in any order, but not from itself.
- By convention the name is in `PascalCase`. Patterns that match elements are in `snake_case`.
- **A pattern is about values or matches elements, never both:** `<b /> | 1` is an error, and so are `some(HumanAge)` and `x: cell`.
- **It can have parameters**, and a call means its body with their values:

  ```
  pattern AtMost(n: nat) is nat(max: n)
  pattern Between(lo: nat, hi: nat) is nat(min: lo) & AtMost(n: hi)

  pattern pager(current: Between(lo: 1, hi: total), total: nat) is
    <nav data-page={current} data-total={total} />
  ```

  - They're given as in any call: `AtMost(n: x + 1)`. A parameter can also be one of the values,
    `pattern OrNone(only: text) is only | "none"`, and can be given a pattern: `AtMost(n: nat(max: 5))` is 0 to 5.
  - What's given has to fit the parameter's own pattern. Written out, it's an error if it doesn't. Computed, nothing matches.
  - [What a call leaves out](#what-a-call-leaves-out) has some value, as in any pattern: `AtMost` is any nat, and `Between(lo: 5)` is
    5 and up.
  - It's an error when that leaves gaps with no end to them. With `pattern Start(k: nat) is nat(min: 10 * k, max: 10 * k + 1)`,
    `Start` would be 0, 1, 10, 11, 20, 21 and so on. `Start(k: nat(max: 2))` is fine.
- **It can have a [`where`](#where-on-a-pattern)**, before `is`. List `value`, the thing it matches, to mention it there:

  ```
  pattern Double(half: nat, value) where value == half * 2 is nat
  pattern Name(value) where value != "" and value != "none" is text
  ```

  - `value` has no pattern of its own: what it fits goes after `is`.
  - After a colon, every value that fits has to be known, and that can't be worked out when `value` is on both sides of a `==`, or is
    multiplied by itself: `value == 4 - value` and `value * value == 9` are errors there. On an element or in a condition there's
    one value to check, and they're fine.

### Enums

```
enum State { init, open, flagged }
```

- A case's name is the string compared against the page: `State.open` matches
  `data-state="open"`.
- It has at least one case.
- Only identifiers are allowed as case names, and not [reserved words](#reserved-words). There's no way to write a case
  for a page value like `"in-progress"`. The app has to use identifier-shaped
  values.
- **Dot shorthand:** where the expected type is known (an argument whose
  parameter is a `State`), `.open` means `State.open`. Where no type is known,
  `.open` is an error. Write `State.open`.

## Patterns

A pattern describes what part of the DOM looks like.

### Literals

A JSX-like literal is **data**: a description of one element.

```
<any data-x={x} data-state="open" />
```

- **Tags:** `<any>` matches any tag. Tags can be custom elements: `<my-cell />`.
- **Attributes match partially.** The listed attributes must be present and
  equal. Any others are ignored. Writing the same attribute twice in one literal
  is an error.
- **An attribute with no value** only has to be there, whatever its value:
  `<button disabled />`.
- **An attribute value is a value, a pattern about values or a range:**
  - a value: `"open"`, `3`, `x`, `x - 1`.
    - Arithmetic is `+`, `-` and `*`, with parentheses. `*` binds tighter. It works
      wherever a number does, e.g. `len(p) == width * height`.
    - Strings compare as strings. In one, `\n` is a line break, `\t` a tab, `\"` a quote and `\\` a backslash. Any other
      backslash is an error.
    - A number has to be written the one way it can be: `data-x={3}` matches `data-x="3"`, and not `data-x="3.0"`.
  - a pattern about values, as after a colon: `data-value={Digit}`, `data-n={1 | 2}`, `data-n={nat(max: x)}`.
    - A variable in it is its value: `{x & Digit}` has to be `x`, and `x` a `Digit`. In `{x | 3}` it may be either, so `x`
      can't be read from it.
    - Endless gaps are fine, as there's one value to check.
  - a range, as in Rust: `a..b` is any number from `a` up to but not including
    `b` (`0..4` is `0 <= _ < 4`), and `a..=b` includes `b`. This lets a single
    pattern describe an area, e.g. `around` (a 3×3 block).
    - Both ends are needed, and they're numbers: `..4` and `1..` are errors.
    - Each end is a number, a name or in parentheses: `(x - 1)..=(x + 1)`.
      `x - 1..=x + 1` is an error.
    - It isn't only about integers: `0..4` matches `data-x="3.5"`.
    - An empty range (`3..3`, `4..0`) never matches. It isn't an error.
  - An attribute that isn't a valid number (empty, `"abc"`) never matches a
    number or a range.
- Ranges only appear as attribute values, and as [types](#types). They are never passed as
  arguments to a pattern, so a `nat` parameter always holds a `nat`.
- **Children** are other literals, text, or a pattern or a variable in braces:
  `<div>{cell(x, y)}</div>`, `<b>{desc}</b>`.
  - **Nesting means descendant, not direct child.** `<a><b/></a>` matches
    `<a><c><b/></c></a>`, the same way CSS's descendant combinator works.
  - A pattern with no children says nothing about the element's contents.
- **Text** has to be the whole text of the element, or of something inside it.
  Case matters. Spaces and line breaks around it don't, and several in a row
  count as one.
  - `<button>Save</button>` matches `<button><i></i> Save</button>` and
    `<button><b>Save</b> (3)</button>`, but not `<button>Save as</button>`.
  - It's written with one space between words. More than one, or a line break, is an error.
  - Text containing `{` or `<` goes in a string: `<p>{"a < b"}</p>`.
  - A string matches exactly, with no spaces or line breaks ignored: `<p>{" a  b"}</p>` matches `<p> a  b</p>` but
    not `<p>a b</p>`, and `<p>{"a < b"}</p>` doesn't match if there's a line break before the `a`.

#### Variables as text

```
pattern item(desc: text, checked: bool) is
  <any role="listitem">
    <any>{desc}</any>
    <any role="checkbox" aria-checked={checked} />
  </any>
```

`{desc}` is the **whole text of the element it's in**, so what the user already sees
doesn't have to be repeated in an attribute.

- Spaces and line breaks count as they do for other text. An element without any text
  never matches, unless it's a [field](#text-in-a-field).
- It's stricter than text written out, which can also be the text of something inside
  the element: with `desc` being `"Save"`, `<button>{desc}</button>` doesn't match
  `<button><b>Save</b> (3)</button>`. So an element is found again by what was read from it.
- It works for every type: `<any role="status">{count}</any>` reads a `nat`. Text
  that doesn't convert doesn't match.
- **Make sure reading has one answer.** In `<li><b>milk</b><button>x</button></li>`,
  `<li><any>{desc}</any></li>` could read `milk` or `x`, and a step gets either. Say which
  element is meant: `<li><b>{desc}</b></li>`.
- Only elements are read: `<li><any>{desc}</any></li>` doesn't see the `milk` in
  `<li>milk <button>x</button></li>`. It needs an element of its own.
- It can't be mixed with other text: `<p>{n} items left</p>` is an error. Neither can
  it be computed (`{n - 1}`).

#### Text in a field

The text of a text-like `<input>` or a `<textarea>` is **what's in it now**, so one pattern can
describe a value both where it's shown and where it's edited:

```
pattern title(content: text) is <any data-field="title">{content}</any>
```

`title(content: "Buy milk")` matches `<b data-field="title">Buy milk</b>`, and an
`<input data-field="title">` after `type "Buy milk"`.

- **A field can be empty**, and then its text is `""`: `title(content: "")` matches an empty
  field, but not an empty `<b>`.
- It isn't part of the text of an element around the field: `<form>{value}</form>` doesn't
  read what's in the form's fields.
- A disabled or read-only field can be read too. Checkboxes, buttons and `<select>`s aren't fields.
- Attributes are still only attributes: `value="old"` stays the same when the user types.

### What a match is

- **The root is the subject.** A match is the outermost element of the pattern.
  `some`, `none`, `len`, `all`, `click`, `hover` and `drag` all refer to that element.
  To refer to an element inside another one, use [`within`](#within).
- **Bounds come for free.** A coordinate that isn't on the board simply never
  matches, so `none(...)` is naturally safe at the edges.

### Declaring a pattern

`pattern` declares a **pattern constructor**: a function from typed parameters
to a pattern.

```
pattern name(param: type, ...) is <pattern>
```

- The body is a literal, a call to another pattern, or several of those joined
  with `&` or `|`. It can be a [comprehension](#comprehensions-p-for-d-in-allq) too.
- A pattern with no parameters is a constant. A pattern whose
  parameters feed expressions (`x - 1`) is the same kind of thing. There's no
  separate "computed pattern".
- There are no default values for parameters: one left out of a call is any value.
- Rest parameters are out of scope. A pattern that forwards parameters to
  another one lists them again.

### What a call leaves out

**A pattern matches if there's some value for each parameter that's left out that makes it fit**, and it's the same value
everywhere the pattern uses it. So leaving one out is the same as trying every value.

```
pattern twice(n: nat) is <nav data-page={n} data-total={n} />     // twice: both are the same nat
pattern next(n: nat) is <b data-n={n + 1} />                      // next: 1 and up, as -1 isn't a nat
pattern few(n: nat(max: top), top: nat) is <b data-n={n} />       // few(top: nat(max: 5)): 0 to 5
```

- Each call has its own, and so does each side of a `|`.
- When the value can't be worked out, it's an error that asks for one:
  - a calculation with two unknowns, `{a + b}`, or one multiplied by itself, `{a * a}`, unless the element also has them on
    their own
  - a limit in a call, `few(n: nat(max: a))`
  - one that isn't on the element, and that several patterns inside need
  - one that a comprehension uses more than once
- A limit isn't checked when neither it nor what it limits is on the element.

### Calling a pattern

```
cell(x, y)
cell(x, y, state: .open)
cell(x: x1, y: y1, mine: true)
```

- **Arguments have no positions.** Each one names the parameter it's for, so they
  can come in any order. An argument is either:
  - labelled with its parameter's name: `state: .open`, `x: x1`,
  - a variable with the same name as the parameter (`x` for `x`), like JS's `{ x }`.

  So `cell(a, b, .open)` and `cell(x, y, _, _)` are errors. The correct forms are
  `cell(x: a, y: b, state: .open)` and `cell(x, y)`.
- **A parameter with no argument is any value.** `cell(x, y)` is any cell at `x, y`,
  and `cell()` is any cell. Like `_` used to, it still needs the attribute to be
  there with a valid value. `state: _` says the same thing out loud. See [below](#what-a-call-leaves-out).
- **`cell` is the same as `cell()`.**
- A label that isn't a parameter, or a parameter given twice, is an error.
- There's no variant syntax (`cell/open`). Pass a labelled argument instead.
- **An argument can be a built-in type, which narrows it:** `cell(x: nat(min: x - 1, max: x + 1))` is a cell at most one
  away. The parameter's own type still counts.
  - Limits can be computed, and can be below 0. If that leaves nothing between them, nothing matches. Written out,
    `nat(min: 5, max: 3)` is an error.
  - A value can't be [read back](#reading-values-back) through a limit that's computed from it.
  - It can be joined with others, `x: 5 | nat(max: 1)` or `x: x1 & nat(max: 3)`, but not be part of a calculation. A behaviour's argument is one value.
- **An argument can be several values, joined with `|`:** `cell(x, y, state: .init | .flagged)`
  is `cell(x, y, state: .init) | cell(x, y, state: .flagged)`, so the rules of [`|`](#alternatives-)
  hold: an element counts once, and only what every alternative reads can be read back.
  - Any values: enum cases, numbers, strings, variables and arithmetic, e.g. `x: x1 | x1 + 1 | 3`.
    Each is checked against the parameter's type, and `.open` gets its enum from it.
  - With several such arguments, it's every combination: `cell(x: 0 | 1, y: 0 | 1)` is four cells.
  - It needs a label: `cell(x | y)` is an error.
  - `_` can't be one of them (it's already any value), and neither can a range.
  - It's only for a pattern's arguments. A behaviour's argument, a name after `for` and an
    attribute in a literal (`data-x={1 | 2}`) are one value each.

### `where` on a pattern

What its binds have to be, when a [pattern](#types) after a colon can't say it. It goes before `is`:

```
pattern diagonal(x: nat, y: nat)
  where x == y
  is cell(x, y)

pattern other(x: nat, y: nat, x1: nat, y1: nat)
  where (x1, y1) != (x, y)
  is cell(x: x1, y: y1)
```

- **It's only about the binds:** comparisons, and patterns about a value, joined with `and`. A pattern is about one element, so
  `some`, `none` and `len` are errors.
- **It's checked once the element has been read**, so it doesn't matter which binds are given and which are read.
- What a call leaves out has [some value](#what-a-call-leaves-out) that passes: with `where next == x + 1`, leaving out `next` is fine.
  A `!=` can't say what that is, so it's an error that asks for a value: `other(x1: 3)` needs `x` and `y`.
- It can be on a [pattern about values](#your-own-patterns-about-values) too, and then it can also say something about `value`.

### Combining patterns: `&`

`p & q` matches **one element that matches both** `p` and `q`, like an
intersection type in TypeScript.

```
pattern a is <any><span /></any>
pattern b is a & <div><div /></div>
```

`b` is a `div` with a `span` and a `div` somewhere inside it, in any order.

- **It only adds constraints.** Anything that matches `p & q` also matches `p`.
  Attributes, tags and children from both sides all have to hold.
- **The same attribute on both sides has to satisfy both.**
  `cell(state, mine) & <any data-x={1..=3} />` narrows `data-x`.
  - It's an error if nothing fits both, also through patterns: `<any data-s="a" /> & <any data-s="b" />`,
    `cell(x: 1) & cell(x: 2)`. Otherwise `none(...)` of it would always pass.
  - Values that aren't known yet may be the same: `cell(x: x1) & cell(x: x2)` is fine, and just doesn't match when they differ.
- **Two different tags** (`<button /> & <div />`) are a compile error. `<any>`
  goes with every tag.
- **One element can satisfy several children.** `<any><b /></any> & <any><b /></any>`
  needs only one `b`.
- It works wherever a pattern does: `click p & q`, `some(p & q)`, `all(p & q)`.
  The pattern after `for` is the exception: it has to be a single call.
- **There's no spread or override.** To vary part of a pattern, make that part a
  parameter.

### Alternatives: `|`

`p | q` matches **every element that matches `p` or `q`**, like a union type in TypeScript.

```
pattern peer(row: nat, col: nat, band: nat, stack: nat, digit: nat) is
  filled(row, digit) | filled(col, digit) | filled(band, stack, digit)
```

`peer` is every filled cell in the row, the column or the box.

- **An element counts once.** A cell in both the row and the box is one element of `peer(...)`,
  so `len` counts it once.
- **`&` binds tighter.** `p & q | r` is `(p & q) | r`. With brackets, `(p | q) & r` is
  `p & r | q & r`. A combination that can never match, like `<a /> & <div />`, is left out; it's
  an error only if that leaves nothing.
- **A value is read only if every alternative reads it.** Through `peer`, `digit` can be read
  but `row` can't, since the column's alternative doesn't look at the row. A behaviour's parameter
  that isn't read that way is an input, and a name after `for` has to be read by every alternative.
- It works wherever a pattern does: `click p | q` still needs exactly one element.

### Comprehensions: `p for d in all(q)`

```
pattern mines_around_open is
  around(x: x1, y: y1, mine: true) for cell(x: x1, y: y1) in all(cell(state: .open))
```

For each element of `all(q)`, read through `d` as a [`for`](#for--in-all) would, the elements matching `p`
built with those values. Like a list comprehension, a `map` that gives several elements for each.

- **`where` filters:** `p for d in all(q) where cond` keeps only the elements of `q` whose values pass. It
  looks at the page, like the `where` of a [`for` in a condition](#for-in-a-condition).
- **An element counts once**, however many elements of `q` give it.
- **The `for` takes the one pattern right before it**, so it binds tighter than `&` and `|`:
  `a() | b() for ...` is `a() | (b() for ...)`, and `a() & b() for ...` is `a() & (b() for ...)`. To take more,
  use parentheses: `(a() | b()) for ...`.
- **A name alone can't go before `for`:** `flag for ...` is an error, also as `(flag) for ...`. It's the same
  pattern for every element.
- **It asks the page.** A pattern is about one element alone; a comprehension needs the other elements on
  the page to say which ones it gives. So it only goes where the page is asked: `some`, `none`, `len`,
  `all(...)` (also as a [snapshot](#snapshots-name--allp)), and in other patterns that end up there.
  - Not in an action or a `within`, and not inside a literal. A `for` after an action's target or
    a comparison is the next statement: `click cell(x, y)` or `assert x == y`, then `for ...`.
  - `& p` narrows what it gives, so `p` has to be a pattern: two comprehensions can't be joined with `&`.
  - Values aren't [read back](#reading-values-back) through it: it can't give a behaviour its values,
    and it can't go after `for`, as `d`.

### A pattern that calls itself

```
pattern cascade(x: nat, y: nat) is
  cell(x, y)
    | cascade(x: x1, y: y1)
        for cell(x: x1, y: y1) in all(around(x, y, state: .init))
        where none(around(x, y, mine: true))
```

"The cell, and the cascade from each `.init` cell around it, if it has no mines around it": what one click
opens in minesweeper.

- **Each call is gone into once.** `around(x, y)` holds the cell itself, and the cells around it have it
  around them too, so the calls go round in circles. A call with the same values as one already gone into
  adds nothing, and what all of them give together is the pattern's elements: a flood fill. It's how SQL's
  `WITH RECURSIVE ... UNION` ends.
- **Only as the whole result of a comprehension:** `cascade(x: x1, y: y1) for ...`. Not in its `all(...)`
  or `where`, not narrowed (`cascade(...) & p for ...`), and that comprehension isn't joined with `&`.
- **Each argument is a name its `for` reads, or the pattern's own parameter unchanged**, and none is left
  out. So every call has values from the page, and there are only so many: `cascade(x: x1 + 1, ...)` could
  go on forever, so it's an error.
- **Only itself:** a pattern that gets back to itself through another one is an error.

### Reading values back

Matching a pattern against the page can also fill in its parameters. That's where
a behaviour's values come from, and the names in a `for`.

- A parameter can only be read back if it goes **straight to an attribute or
  text**.
  `around` uses `x - 1`, so it can't be used to read values. That's why
  `cascade` reads `x1` and `y1` through `cell`.
- A parameter used in several places must have the **same value** in all of them
  (unification).
- What's read is the set of **distinct values**, not elements. Identical sets are
  de-duplicated.

## Conditions

- `some(p)`: at least one element matches `p`. It doesn't mean "all":
  `some(around(x, y, state: .open))` is true as soon as the cell at `x, y`
  itself is open.
- `none(p)`: no element matches `p`. This is the way to say "all":
  "every neighbour is open" is written as "no neighbour is not open".
  - There's no "not" yet, so "not open" has to list the other cases:
    `none(around(x, y, state: .init | .flagged))`.
    A case added to the enum later has to be added here too.
- `len(p) == len(q)`, `len(p) == 3`: how many elements match. Each element counts
  once, however many ways it matches. `len` goes on the left, and it can
  only be compared with `==`.
  - Prefer `none` for "all": a fixed count like "9 neighbours" breaks at the
    board's edges, while `none` is safe there.
- `a == b`, `a != b`: whether two values are the same, e.g. `hidden == checked`.
  - Any two values, also with arithmetic: `x == y + 1`. An enum's value can only be compared with another of the same enum.
  - It's an error if they can never be the same: `n == "a"`, or `few == 3` when `few` is `1 | 2`. With `!=`, that's only an
    error for another kind of value: `few != 3` is always true, which may be what you mean, but `n != "a"` isn't.
  - `.open` gets its enum from the other side: `state != .open`.
  - Only values can be compared, not patterns, ranges or `_`.
  - It's about the values a step already has. It doesn't read the page again, so after
    an action, `checked` is still what it was when it was read.
  - **Tuples** compare several values at once: `(x1, y1) != (x, y)` says "another cell".
    `==` holds when every position is equal, `!=` when any differs. Both sides have the
    same length, and each position is compared as above. A tuple can only be compared.
- `nat(max: 3, value: x)`, `HumanAge(value: x)`: whether a value fits a pattern about values. **`value` is the thing a pattern
  matches**, so this asks the same as `x: nat(max: 3)` does after a colon.
  - It's one value, also a computed one. -1 doesn't fit `nat`.
  - It's an error if nothing it could be fits: `nat(value: "a")`.
  - What's left out has [some value](#what-a-call-leaves-out). Endless gaps are fine here, as there's one value to check:
    `Start(value: 11)` is true, though `x: Start` is an [error](#your-own-patterns-about-values).
  - After a colon, `value` is what's before it, so it can't be given. For a pattern that matches elements it's the element, which
    only the page can give.
  - So no other parameter of a pattern can be called `value`. A behaviour's can.
- `cond and cond`.

### `for` in a condition

`some`, `none` and `len` can take a `for` without a block: the elements of `all(p)` whose
values, read through `d`, pass its `where`.

```
none(
  for cell(x: x1, y: y1) in all(around(x, y, state: .init))
    where (x1, y1) != (x, y)
      and none(around(x: x1, y: y1, mine: true))
)
```

"No other unopened cell around `x, y` has no mines around it." The `where` is about each element
in turn, through its own names, so it can say something about other elements of the page.

- `d` and `all(p)` follow the rules of [the statement](#for--in-all): `d` is a pattern call
  with only new names, and every element of `all(p)` has to fit it, or the spec fails
  at that line.
- The new names only exist in its `where`.
- `len` counts **elements**, like `len(p)`, not distinct values: an element counts once if any
  way of reading it passes.
- It looks where the condition does: inside a `within`, only inside, and so does its `where`.
- It never lists a behaviour's candidates: its names are its own.

### `for` over a range

`some`, `none` and `len` can also go through the numbers of a range, with `for n in lo..=hi`
(or `lo..hi`): the numbers that pass its `where`.

```
len(for other in 1..=9 where none(peer(row, col, band, stack, digit: other))) == 1
```

"Exactly one digit isn't held by any peer." Use it for values the page doesn't list.

- `n` is a new name, a `nat`, and only exists in its `where`. Without a `where`, every number counts.
- The ends are worked out when the condition is reached, so they can use values: `for n in 0..=x`.
  A range whose start is less than 0 fails the run, like any other number that isn't a `nat`.
- It only goes in a condition. A `for` statement still goes through `all(p)`.

Conditions about patterns are checked against the live page when they're reached.

## Behaviours

```
behaviour name(param: type, ...)
  where condition
    and condition
{
  statements
}
```

**Behaviours are functions.** Parameters are plain typed variables, and `where`
is the guard. The parameters' values come from a caller, from the page, or from
the runner ([inputs](#inputs)).

### Values from the page

When the runner starts a behaviour as a step of a [walk](#running), it finds the values itself:

1. It lists every candidate on the page, and adds a value for each
   [input](#inputs).
2. It checks `where` for each one.
3. It picks **one at random** from those that pass.

If no candidate passes, the behaviour can't happen yet, and the walk tries another.

**Where candidates come from:** a `some(...)` in the `where` whose pattern puts
every parameter (except [inputs](#inputs)) straight into an attribute or text, e.g.
`some(cell(x, y, state: .init))`. The first one that does lists the
candidates, and the rest of `where` filters them. If the parameters are only read
by several `some(...)`s between them, it's an error.

### Inputs

```
enum Input { mouse, spacebar }

behaviour toggle_flag(x: nat, y: nat, state: State, input: Input)
  where some(cell(x, y, state))
    and none(cell(x, y, state: .open))
{
  match input {
    .mouse { right click cell(x, y) }
    .spacebar {
      hover cell(x, y)
      keypress .space
    }
  }
  assert none(cell(x, y, state))
  assert none(cell(x, y, state: .open))
}
```

A parameter that no `some(...)` in the `where` reads is an **input**: its value
doesn't come from the page, so the runner supplies it. Here `state` comes from the
page, and `input` is an input.

- **An enum: every case**, each as if it were its own behaviour, with its own
  steps and its own line in the report (`toggle_flag(input: .spacebar)`). Several enums run
  in every combination. It's for saying the same thing about several ways of doing it.
- **A range: every value in it**, crossed with the values from the page. The rest of
  `where` keeps those that pass, and one is picked at random, so a behaviour can name a
  value that isn't on the page:

  ```
  behaviour full_house_within_col(row: nat, col: nat, band: nat, stack: nat, digit: 1..=9)
    where some(empty(row, col, band, stack))
      and len(empty(col)) == 1
      and none(filled(col, digit))
  ```

  Unlike an enum, it's one behaviour with one line in the report.
- **A `text`, `nat` or `bool`: a random value for each step.** It's for saying
  something about any value, e.g. what a user types:

  ```
  behaviour add_item(desc: text) {
    type desc new_item()
    keypress .enter
    assert some(item(desc))
  }
  ```

  - A `text` is a few lowercase words, like `mauris amet sapien`, so a failure is easy to
    read. It's never empty, with no spaces around it and never several in a row, so it can be
    found again as [text](#variables-as-text).
  - The report shows the values a failed step had, renamed after the parameter (`"desc 1"`)
    if the failure doesn't depend on them.
  - A generated value is rarely one that's on the page. To act on something that's
    there, read it with a `some(...)`.
- The rest of `where` filters inputs too. If no value passes, the behaviour can't happen yet.
- A caller passes it like any other argument: `toggle_flag(x, y, state, input: .mouse)`,
  or `toggle_flag(x, y, state, input)` to pass on its own.
- An invariant can't have inputs.

### Calling a behaviour

`toggle_flag(x, y, state, input)` runs a behaviour with the caller's values.

- The arguments follow the same rules as a pattern's, except that every parameter
  needs a value, and `_` isn't one: `toggle_flag(x: x1, y: y1, state, input: .mouse)`.
- The called behaviour's `where` is checked against them. If it doesn't hold:
  - **before any action in the step**, the step can't happen, including every
    parent: the values were just a bad pick. The walk tries another.
  - **after an action**, the walk fails at the call. The spec led the page to a
    state where the behaviour should apply, so skipping it would hide a bug.
- If a behaviour *starts* by calling another with its own values, that
  behaviour's `where` is part of its own, so it only picks values the other one
  accepts.
- Don't write a cascade as a behaviour calling itself: each call acts again. Describe what it
  reaches as a [pattern that calls itself](#a-pattern-that-calls-itself), keep it with
  `region := all(...)` before the action, and check it after, as `open` does above.
  - Not as an invariant: one only sees the page now, and the page can't tell a cell the
    cascade missed from one it rightly left alone. In minesweeper, a flagged cell the cascade
    went around, unflagged later, looks just like a cell it should have opened.

## Statements

| Statement | Meaning |
|---|---|
| `click p` | Click the one element matching `p`. |
| `right click p` | The same, with the right mouse button. |
| `hover p` | Move the mouse over the one element matching `p`. |
| `drag p to q` | Drag the one element matching `p` onto the one matching `q`. |
| `type value p` | Replace what's in the one field matching `p` with `value`, a string literal or a variable. |
| `keypress .key` | Press a key. |
| `assert cond` | Fail the test if `cond` is false. |
| `for d in all(p) where cond { ... }` | Run the block for each set of values `d` reads from the elements matching `p`. The `where` is optional. |
| `name := all(p)` | Keep the elements matching `p` as they are now, to go through later with `for d in name`. |
| `match name { pattern { ... } else { ... } }` | Run the block of the first pattern that `name` fits. |
| `within p { ... }` | Run the block, looking only inside the one element matching `p`. |
| `name(args)` | Call another behaviour. |

### Actions

Actions are events sent by a script, not a real mouse and keyboard. Only what's
described here happens.

- `click`, `right click`, `hover`, `type` and both sides of `drag` need **exactly one** matching
  element, and it has to be visible, or the walk fails.
- The invariants are checked after each action.

**`hover p`** moves the mouse to the middle of the element, straight from where it was.

- It sends `out` and `leave` events to what the mouse was on, `over` and `enter` events to
  what it's on now, then a `move`: first as pointer events (`pointerover`), then as mouse
  events (`mouseover`). If it was already there, it only sends the `move`.
- `click`, `right click` and `drag` move the mouse in the same way first, as part of the same
  action. A `drag` leaves it on `q`. `type` and `keypress` don't move it.
- It starts outside the page, and stays where it is until the next of those actions. If the app
  changes what's under it, nothing is sent until then.
- **It doesn't set `:hover`**: a script can't. An app has to follow the mouse with events, not
  look for `:hover` in its script. If one does look, a failure says so. What only CSS
  shows on `:hover` stays hidden, so it can't be clicked.

**`click p`** focuses the element and clicks it. A disabled one fails the walk. The browser
does what it does for any click, e.g. a submit button submits its form. There's no
`mousedown`, `mouseup`, `pointerdown` or `pointerup`, and it isn't noticed if something covers
the element.

**`right click p`** sends `contextmenu`.

**`drag p to q`** is HTML drag and drop: `p`, or an element around it, has to be `draggable`.

- It sends `dragstart`, then `dragenter` and `dragover` to `q`, then `drop`, then `dragend`.
  They share one `dataTransfer`, and happen in the middle of the element.
- As in a browser, `q` only gets the `drop` if the app prevents the `dragover`. Otherwise it
  gets a `dragleave`, and the step carries on: `assert` what dropping should do, or that it
  does nothing.
- An app that prevents the `dragstart` fails the walk.
- There are no mouse or pointer events during the drag, so an app that follows those to drag can't be checked.
- `q` can be where `p` already is.
- It's one action: the invariants are checked after the drop, not during the drag.
- `to` isn't a reserved word: it can still be a name.

**`type value p`** focuses the field, replaces its value and sends one `input` event.

- The field is a text-like `<input>` or a `<textarea>` that isn't disabled or read-only.
- The text is a string literal, or a `text` or `nat` variable. Any other type is a
  compile error. `type "" p` clears the field.
- What's in a field can be [read as its text](#text-in-a-field), so it can be asserted on.

**`keypress .key`** sends `keydown` and `keyup` to the element that has the focus, or to
the `<body>`.

- The keys are `.space`, `.enter`, `.escape`, `.tab`, `.backspace`, `.delete`,
  `.up`, `.down`, `.left` and `.right`. Any other is a compile error.
- `.enter` in an `<input>` submits its form, unless the app prevents the `keydown`. No other
  key does anything by itself: `.tab` doesn't move the focus, and `.space` doesn't click a
  button.

### `for ... in all`

- `all(p)` reads the page **when it's reached** (after any earlier actions) and
  gives a list of snapshots. A snapshot holds an element's attributes and text at that
  moment. Actions in the block don't change the list.
- `all(p)` only goes after `in`, or after `name :=` (see [Snapshots](#snapshots-name--allp)). It can't be
  passed around.
- `for d in all(p)` reads values out of each snapshot through `d`, a pattern
  call, e.g. `for cell(x: x1, y: y1) in all(around(x, y))`.
  - The names in `d` are **new names**, filled from the snapshot,
    like JS `for (const { x: x1, y: y1 } of cells)`.
  - `d` may only contain new names. Filter in `all(...)` instead.
  - Every parameter in `d` has to go straight to an attribute or text
    (see [Reading values back](#reading-values-back)).
  - If a snapshot doesn't fit `d` (e.g. it's missing `data-x`), the spec fails
    at that line.

### Snapshots: `name := all(p)`

```
behaviour toggle_flag(x: nat, y: nat, state: State)
  where some(cell(x, y, state))
    and none(cell(x, y, state: .open))
{
  board := all(cell())
  right click cell(x, y)
  for cell(x: x1, y: y1, state: s) in board where (x1, y1) != (x, y) {
    assert some(cell(x: x1, y: y1, state: s))
  }
}
```

`board` keeps the elements matching `p` **as they are when it's reached**, so a behaviour can say what an
action changed: here, that no other cell did.

- `for d in board` goes through them, as a statement or [in a condition](#for-in-a-condition), with the
  same rules as `for d in all(p)`. The values `d` reads are what the elements had then. A `where` and
  the block look at the page as it is now.
- An element the app removed since is still in it.
- It's a name, made where it's written, for the rest of its block. Reusing one already in scope is an error.
- It only goes after `in`: `some(board)`, `click board` and `cell(x: board)` are errors.
- Only in a behaviour. An invariant never acts, so there's nothing to compare.
- **\* Not a final design.** Each element is copied whole, with everything inside it, since what's read
  from it later can look inside. That could be slow on a big page.

### `match`

```
match input {
  .mouse { click cell(x, y) }
  .spacebar {
    hover cell(x, y)
    keypress .space
  }
}
```

- It takes the name of a value: an input, or one read from the page
  (a parameter, or a name from a `for`).
- **An arm is a pattern about values**, as after a colon:

  ```
  match count {
    nat(max: 9) { ... }
    "99+" | "many" { ... }
    else { ... }
  }
  ```

  A variable is its value, and in an enum's `match` the enum's name can be left out.
- **The arms are tried in order, and the first that matches is the one that runs.** It's fine if later ones would match too.
- **At least one has to match.** `else` goes last, for when none does. Without one, a value that no arm matches fails the run.
  If the values are listed (an enum, `bool`, `1 | 2`) and one has no arm, it's an error before running, so a case added later can't be
  forgotten. An arm where nothing happens is written `.open {}`.
- An arm or an `else` that can never run is an error, when that's clear from what's written: `nat {} 3 {}`.
- It looks at the value, not at the page: a `state` read before an action is still
  the old one after it.
- If a behaviour starts with a `match` whose block starts with a call, that call's
  `where` is part of the behaviour's own for that case, as if the `match` weren't there.

### `within`

```
within <dialog open /> {
  type title <input name="title" />
  click <button>Create</button>
}
```

`click <dialog open><button>Create</button></dialog>` clicks the dialog, because the root of
a pattern is what it matches. `within` is how to click the button in it.

- Every pattern in the block only matches elements **inside** the one matching `p`, at any
  depth: in actions, conditions and `all(...)`. The element itself isn't inside.
- `p` needs **exactly one** match, or the walk fails.
- **`p` is matched again for each statement**, so the app can redraw the element. It has to keep
  matching until the end of the block: `within item(desc, checked: false)` stops matching once
  the item is checked. If it doesn't match, the walk fails, so `none(...)` never passes just
  because the element is gone.
- What's about the element itself goes after the block: `assert none(<dialog open />)` in the
  block above would look for a dialog in the dialog.
- Both sides of a `drag` are inside, so it can't go from one `within` to another.
- **A behaviour called in the block sees the whole page**, and so do the invariants checked after an
  action: they mean the same everywhere.
- A `within` in a `within` looks inside the outer one.

## Invariants

```
invariant cells_are_unique(x: nat, y: nat)
  where some(cell(x, y))
{
  assert len(cell(x, y)) == 1
}
```

- Something that's true of the page all the time, not something the user does.
  It's checked on page load and after every action, whichever behaviour is running.
- It's written like a behaviour, but **`where` means every match**, not one
  picked at random.
- The body can only contain `assert`, `for`, `match` and `within`, nested in any way: it looks
  at the page and never acts on it. An invariant can't be called.
- It only sees the page as it is now, so it can't compare before and after.
- Use one for what has to hold in every state (e.g. cells are unique). It's
  stricter than an `assert` in a behaviour: it removes freedom from the app in
  every state a walk can reach.
- A failure fails the walk. The report says which invariant it was, and which action broke
  it, or that it was already broken on page load.

## Names

### Making a new name vs using one

- **New names are made in exactly three places:**
  - pattern, behaviour and invariant parameters,
  - the names in the pattern on the left of a `for ... in`, as a statement or in a
    [condition](#for-in-a-condition),
  - a [snapshot](#snapshots-name--allp): `name := all(p)`.
- **Everywhere else, a name is a use.** `cell(x: x1, y: y1)` means the cell
  at the existing `x1, y1`. A name that hasn't been made yet is an error.
- **Reusing a name that's already in scope (shadowing) is an error.**
  `for cell(x, y) in all(...)` inside a behaviour that already has
  `x, y` has to rename them: `for cell(x: x1, y: y1) in all(...)`.
- **A variable can't have the name of a pattern**, wherever the pattern is defined. So a name alone always means one thing.

### Reserved words

These can't be used as names: `enum`, `pattern`, `behaviour`, `invariant`, `is`,
`where`, `and`, `click`, `right`, `hover`, `drag`, `type`, `keypress`, `assert`, `for`, `match`, `else`, `within`, `in`, `all`, `some`,
`none`, `len`, `true`, `false`, `nat`, `bool`, `text`, `rawstring`, `_`. Tags and
attributes can be any of these (`<label for="x">`), because they're the page's words. Enum cases can't.

## Running

`npx tsx src/cli.ts app.fdl app.html [--walks N] [--steps N] [--seed N] [--debug]`

The runner takes **walks**: each opens a fresh copy of the app, with empty storage, then runs
up to `--steps` behaviours (20 by default), one after another. There are 20 walks by
default. So a behaviour only says when it can happen and what it changes, and nothing has
to build a state for it: the walks get there. `examples/tickets.fdl` is written this way.

- Each step is a behaviour picked at random, then one of its enum cases, with [values from
  the page](#values-from-the-page). Only one whose `where` holds can be picked. A case that
  hasn't run in the walk yet goes first, so a walk tries each one it can before it repeats
  one. Walk `w` starts by trying case `(seed + w) mod n`, so consecutive walks start with
  every case in turn.
- A behaviour has to hold **in every state where its `where` does**, not just on a fresh
  page: `assert len(item()) == 2` after adding two items assumes the list was empty.
- A walk ends after its last step, or when no behaviour can happen.
- The invariants are checked on page load and after every action.
- **A failure is shrunk.** The first walk to find it is replayed without one of its steps,
  as long as it still fails on the same line with the same message, until no step can go.
  A step that can't happen any more goes too: without the step that made a card, the steps
  that used it. Then, in every walk that found it, each generated string is renamed after
  its parameter (`"title 1"`), if it still fails.
- **A walk depends only on its seed**: which behaviour is next, its values, and the app's
  own `Math.random` all come from it. Walk `w` gets `seed + w`, so one
  walk runs again, and shrinks the same way, on its own. The seed is new each time, unless
  `--seed` gives one.
- The app is one HTML file that's ready as soon as it's parsed.
- An app that never finishes handling an event hangs the runner.

### The report

- Each invariant and each behaviour gets one line: `✓` passed, `✗` failed, `?` never checked,
  and how often it held or got to its end, also when another behaviour called it
  (`✓ move ×89`), so something rare stands out. A behaviour with enum [inputs](#inputs)
  gets the worst of its cases.
- `failed` shows the spec line, the values of each behaviour, `for`, `within` and invariant it
  was in (`in toggle_flag with {...}`), any JS errors in the app, and a note if its script looked
  for `:hover`. The same failure is shown once, however many walks ran into it.
- Under it are the steps of the shrunk walk, as calls: `move(title: "title 1", to: .done)`. The last one fails. Then the command that runs that walk again, with its
  seed: it fails, and shrinks, the same way. Run it after a fix.
- An invariant that breaks fails the behaviour that was running too. One broken on page
  load only fails itself.
- `never checked` lists every `?`, with the enum case: `chord(input: .spacebar)`. For a behaviour,
  its `where` never held when a walk could pick it, and no other behaviour got to its end by
  calling it. For an invariant, nothing on any page matched its `where`. It counts as a
  failure: otherwise an app with an empty page would pass.
- The last line counts walks and steps, and has the seed.
- Exit code 0: everything passed. 1: something failed, or was never checked. 2: wrong usage,
  or a mistake in the spec.

### The debugger

`--debug` opens the walk `--seed` gives (one is picked and printed without it) in a browser
window, shrunk as the report shows it: the app on the left, the steps on the right. It runs
until the window is closed. `DEBUGGER.md` describes it in full.

- Choosing a step shows the app after it, replayed from a fresh copy. The app is paused
  there: clicking it lets it be used freely.
- **Exploring**: from any step, the panel lists the behaviours that can run, and a form
  chooses one's values (from the page, an enum, typed, or `_` for the runner to pick).
  Running it adds the step to the exploration, after which more can be added, also after
  a failure.

## Implementation

None of this is part of the language.

| File | What it does |
|---|---|
| `src/cli.ts` | Reads the files, prints the results, or opens the debugger. |
| `src/browser.ts` | Opens a browser and loads the rest into an empty page: hidden for a run, in a window for the debugger. |
| `src/debug.ts` | The debugger's panel (see `DEBUGGER.md`). |
| `src/run.ts` | Runs a spec: walks of behaviours, one command at a time, and shrinks a failure. |
| `src/app.ts` | Opens the app in an iframe, and acts on it. |
| `src/dom.ts` | Finds the elements that match a pattern, and reads their values. |
| `src/lang/` | Compiles a spec into commands and patterns, which are plain data (`src/commands.ts`, `src/pattern.ts`). |

- **Everything from `run.ts` down runs in the browser, and is synchronous.** The app is in an
  iframe on the same page, so acting on it and reading it are function calls.
- **Mistakes are found at compile time:** every behaviour is built once with stand-in values,
  entering every `for` body and every block of a `match`. Only
  whether a computed number is a `nat` is checked while a spec runs.
- **CSS narrows, JS decides.** A pattern's tags, exact strings and which attributes are present
  go into a CSS selector. Numbers, ranges, text and nesting are checked in JS.

## Open

- `:hover`, in CSS and in an app's script.
- `drag` in apps that follow mouse or pointer events.
- Failing a walk when reading a text could give several answers.
- Seeding the app's other randomness: `Date.now()`, `crypto.getRandomValues`.
- Snapshots copy each element whole (see [Snapshots](#snapshots-name--allp)): a faster way to keep them.
- Other keys for `keypress` (letters, digits), and modifiers (ctrl, shift).
- A "not" for conditions.
- A pattern that calls itself anywhere but as the whole result of a comprehension, or through another one.
- Candidates from several `some(...)` clauses: today one has to read every
  parameter.
- Values in the pattern after `for`, not just new names.
