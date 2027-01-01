# Unifying patterns, values and types

Everything is a pattern, in four forms:

1. **Value patterns:** primitive values, with `|` and `&`. `(1 | 2 | 3) & (2 | 3 | 4)` is `2 | 3`.
2. **Primitive patterns:** `nat`, `bool`, `text`, `rawstring`, with `|` and `&`.
3. **Enums**, or unions of strings in their place.
4. **HTML patterns**, as they are.

**Every value is text, and a pattern about values says which texts fit.** That's all a page has. `text` is all of them,
`nat` the ones that are whole numbers, `bool` is `true` and `false`. So `7` and `"7"` are the same value, every `nat` is
also a `text`, and nothing is ever converted.

What's known about a value is every pattern it has passed, joined with `&`. In `match y { nat(min: 10) { ... } }`, with
`y: nat(max: 20)`, `y` is 10 to 20 inside the arm. The compiler works that out: it isn't stored while a spec runs.

A pattern works both ways: it **checks** that something matches it, and it **generates** things that do. Whatever it
generates, it has to match.

And `:` is shorthand for `where`:

```
pattern user(name: text) is <any>{name}</any>

pattern user(name)
  where text(value: name)
  is <any>{name}</any>
```

Ranges (`1..=9`) go away as a result. They aren't the point.

## Questions

Settled one at a time, in order. Nothing gets built before they're all answered. An answer is written under its question
once it's approved.

**The core**

1. [x] What exactly does `x: P` stand for, for each form of `P`?

   **`x: P` means `x` matches `P`, and is short for `P(value: x)`. Names in `P` are looked up first.** Any pattern can be
   called (question 14), so this covers every form:

   - A primitive value: `3(value: x)` is true when `x` is the text `3`.
   - `nat(max: 18)`: `nat(max: 18, value: x)`.
   - `P | Q`: `P(value: x) | Q(value: x)`, and the same for `&`.

   The one other use is a new name after `for`: it gets the value of `x`.

   Your own patterns work like the built-in ones, and that's how `:` is extended: `pattern HumanAge is nat(max: 120)`, then
   `age: HumanAge`.

   **A variable can't have the same name as a pattern**, even where it wouldn't be ambiguous: parameters, names after
   `for`, and snapshots. In the examples only `card_in(title, column)` in `tickets.fdl` does: it becomes
   `card_in(title, status)`.
2. [x] What do we call the thing a pattern is matched against, and how is it marked?

   **A bind:** a name in a pattern whose value can come from several places. The use decides which, not the definition.
   "Parameter" sounds like values only go in.

   - **give:** you say it, `cell(x: 3)`.
   - **read:** what was matched has it, `for cell(x: x1) in ...`.
   - **generate:** the pattern makes it, `desc` in `behaviour add_item(desc: text)`.
   - **open:** nowhere, you don't mention it, so any value will do: `cell()`. There's no `_`: leaving a bind out says it.

   **Any bind can be given or read. It doesn't matter which part of a pattern settles its value.** In
   `a: nat(min: b, max: 10), b: nat`, reading `b` settles the limit for `a`. If nothing settles it, it's open. Limits and
   `where`s are checked once everything on the element has been read, so the order binds are written in never matters.

   **A pattern matches if there's some value for each open bind that makes it fit**, and it's the same value everywhere that bind
   is used. So leaving a bind out is the same as giving it its own pattern, and with `pattern AtMost(n: nat) is nat(max: n)`,
   `AtMost()` is any nat. `cell` is the same as `cell()`. When what fits can't be worked out exactly, as with
   `nat(min: n * 10, max: n * 10 + 1)`, leaving `n` out is an error that asks for a value.

   A name in a definition has to be one of its binds. Only `for` makes new names.

   **`value` is the thing a pattern matches. Every pattern has one, and `:` fills it** (question 14). So no other bind can
   be called `value`.
3. [x] Can people write `where` on a pattern, or is it only how `:` is explained?

   **They can write it, before `is`. It's only about the pattern's binds:** comparisons, and patterns about values.

   ```
   pattern diagonal(x: nat, y: nat)
     where x == y
     is cell(x, y)
   ```

   `x: P` is the short way to write `where P(value: x)`. Nothing about the page (`some`, `none`, `len`): a pattern is about
   one element alone, and comprehensions are for the rest.

   A pattern about values is a condition on its own, anywhere conditions go: `assert HumanAge(value: x)`.
4. [x] Do HTML patterns have a `value` as well? Can one go after a `:`?

   **They do: the element. But `value` is the only bind that can hold an element**, and the page always supplies it. So
   patterns can't take elements, like `child_of(outer, inner)`: it reads like a relation between two, but matches one.

   After a `:`, an HTML pattern can never match, since a primitive value is never an element (question 6). `x: key` is an
   error that points to `where some(key(digit: x))`: is there one on the page?

   HTML patterns still go inside each other: `<any role="list">{card(title)}</any>`.

**Combining**

5. [x] What do `|` and `&` mean across the forms, and what type does a bind have then?

   **They work between any two patterns about values, or any two HTML patterns**, never one of each.

   - With `|`, anything mixes, and the order never matters: `nat(max: 99) | "99+"`. `nat | text` is just `text`.
   - `+`, `-` and `*` need numbers. It's a compile error if a value can never be one, and fails the run if it isn't one.

   **The principle, here and below: the compiler reports what's simple to be sure about. Everything else is checked when
   the spec runs, and fails the run with a clear message. Nothing is ever silently wrong.**
6. [x] When two patterns can never intersect, is it an error? Can we always tell?

   **If nothing could ever match, and that's clear from what's written, it's a compile error.** `1 & 2`, `nat & bool`, and
   `user(age: "old")`, since giving a bind a value narrows it. Otherwise `none(...)` of it would always pass.

   - `nat & text` is `nat`, since every nat is a text.
   - Impossible parts of a `|` are dropped: `(1 | 2 | 3) & (2 | 3 | 4)` is `2 | 3`. It's an error only if nothing is left.
   - A value that's only known during the run and is outside the limits just doesn't match.
   - A `where` that contradicts itself isn't reported.
   - In HTML: two different tags, and the same attribute on both sides.

   It's easy while every bind of a primitive is a limit (`min`, `max`, `length`), since two limits combine into one. So
   prefer limits when designing the primitives. The exact cases get nailed down in tests, in the style of `test/syntax/`
   (question 17).

**Enums**

7. [x] Should unions of strings replace enums?

   **Yes, enums go away.** A named union of texts replaces them:

   ```
   pattern Status is "todo" | "in progress" | "done"
   ```

   - `.todo` and `Status.todo` become `"todo"`, and `keypress .space` becomes `keypress "space"`. There are no dots left.
   - A case can be any text the page has, not only a name.
   - Typos are still caught: `card(status: "tood")` can never match (question 6).
   - Two unions that share a text aren't different types: `"done"` is `"done"`.

   **Naming convention: your own patterns about values are in PascalCase** (`Status`, `HumanAge`, `Digit`). Patterns that
   match elements stay in snake_case (`card`, `level_button`).

8. [x] Should `match` handle more than enums? What does covering every case mean then?

   **It works on any bind, with the meaning of `:`. In `match x`, the arm `P { ... }` runs when `x: P`.**

   ```
   match count {
     nat(min: num, max: 100) { ... }
     "99+" | "many" { ... }
     else { ... }
   }
   ```

   - **The arms are tried in order, and the first one that matches is the one that runs.** The ones after it aren't looked at, so
     it's fine if they'd match too.
   - **At least one has to match.** `else` goes last, and is for when none does. Without one, nothing matching fails the run.
   - The compiler reports what it's sure about: an arm that can never run, and a value that's listed and has no arm.
   - `else` is a new reserved word, and `_` is removed from the language.
   - Only values: for elements there's `some(...)`.

**The primitives**

9. [x] `nat`: which binds, and can the limits be negative or computed?

   **`nat(value, min, max)`. Both limits are included, and can be left out.** They're binds like any other: given, computed,
   or settled by another bind.

   ```
   pattern pager(current: nat(min: 1, max: total), total: nat) is
     <nav data-page={current} data-total={total} />
   ```

   - A limit can be any whole number, also below 0, so `x: nat(min: x - 1, max: x + 1)` works when `x` is 0.
   - A number is written one way: `3.0` and `007` aren't nats. (Today `3.0` is 3.)
   - A computed value below 0 doesn't match. (Today it fails the run.) Written out, `cell(x: -1)`, it's a compile error.
10. [x] `text`: which binds, and what does length count?

    **`text(value, length)`.** `length` is a number, so its limits are a pattern: `text(length: nat(max: 80))`. It works both
    ways, e.g. a counter that has to agree with what's typed:

    ```
    pattern composer(draft: text(length: used), used: nat) is
      <form>
        <textarea>{draft}</textarea>
        <any data-used={used} />
      </form>
    ```

    - It's counted like JavaScript's `.length` and HTML's `maxlength`: an emoji can be 2.
    - It counts the text as fdl reads it: an element's after its spaces are tidied, an attribute's exactly as it is.
    - Nothing like `starts_with` or `matches` for now: they aren't limits (question 6).
11. [x] `bool`: is it a primitive, or just `true | false`?

    **It's a built-in name for `true | false`, with no binds besides `value`.** So `match` can cover it, it's finite, and it
    mixes: `checked: bool | "mixed"`, for a checkbox that can be in between.

    `true` and `"true"` are the same value. A missing or an empty attribute isn't a `bool`.
12. [x] `rawstring`: a pattern of its own, or a `text` that's only generated differently?

    **A pattern of its own, `rawstring(value, length)`. It matches exactly what `text` matches, and only generates
    differently:** random characters instead of words, to find apps that don't escape their HTML. They're the same type, so
    either can be given where the other is expected.

**What follows from it**

13. [x] `name: text(length: nat(max: 10))`: does a pattern inside a pattern's argument fall out of the design?

    **Yes. Wherever a bind takes a value, it can take a pattern, at any depth.** Every `:` means the same, also inside
    another. If the bind already has a pattern, both have to hold: `user(age: nat(min: 18))` is 18 to 120 when `age` is
    `nat(max: 120)`.

    Something still has to settle the bind. A text settles its own `length`, but nothing settles the limit in
    `nat(max: nat(max: 10))`, so that's an error.
14. [x] Naming your own: where does its `value` come from?

    **Every pattern has a `value`, the thing it matches, and `is` passes it along.** These are the same:

    ```
    pattern AtMost(n: nat) is nat(max: n)
    pattern AtMost(n: nat, value) is nat(max: n)(value)
    pattern AtMost(n: nat, value) is nat(max: n, value)
    ```

    - **Any pattern can be called:** `"a"(value: x)`, `(1 | 2 | 3)(value: 2)`, `<any />(value)`. Not straight after a literal
      inside HTML, where `<b />(3)` is followed by the text "(3)".
    - **In one go or in steps:** `P(a)(b)` is `P(a, b)`.
    - With `value` given, a pattern about values is true or false. With it open, it describes everything that fits, and
      `some(P)` asks if the page has one.
    - List `value` only to mention it, e.g. in a `where`.

    In the examples, `key`, `filled` and `peer` (sudoku) and `field` (tickets) have a bind called `value` for something
    else: they become `key(digit)`, `field(name, content)` and so on.
15. [x] Generating: how does each form do it?

    **Each pattern generates what it matches**, for a behaviour's binds that nothing on the page supplies. HTML patterns
    don't generate: the page always has the elements.

    - A value generates itself, `P | Q` from either, `nat` a number within its limits, `text` words and `rawstring` characters
      within their `length`. Your own do what their body does.
    - `P & Q` is worked out first, as in question 6, and generated from that: nothing is made and thrown away.
    - **Listed values each run as their own behaviour**, with their own line in the report: `"mouse" | "spacebar"`, `bool`.
      Limits are one behaviour: `Digit`, `nat`, `text`.
    - From limits, the runner tries different values in random order until the `where` passes.

    **Still open: how many it tries before giving up.** It should try all of them when there are few, like the 9 of `Digit`,
    so it knows when the behaviour can't happen.
16. [x] What replaces each use of ranges?

    **`..` and `..=` are removed.**

    - **In an attribute:** its braces take a pattern, like `:`: `data-value={Digit}`. Mostly it's given to a bind instead:
      `cell(row: nat(max: 8))`.
    - **As an input:** it's typed with a pattern, `digit: Digit`.
    - **In a loop:** `for n in all(Digit)`, in a condition or as a statement.

    **`all(P)` is everything `P` matches:** elements from the page, or the values themselves. After `for`, values take a name
    (`n`), and elements are read through a pattern (`cell(x: x1)`).

    - **`all` of values without an end is a compile error**, before anything runs: `all(nat)`, `all(nat(min: x))`, `all(text)`.
    - `some`, `none` and `len` need elements, or a `for`. `some(Digit)` is an error: its answer never changes, and it looks
      like it asks about the page.

**Last**

17. [x] How do we implement this so it's easy to maintain, the way `test/syntax/` is for the syntax?

    **`test/patterns/` is the reference for what patterns mean**, as `test/syntax/` is for what they look like:

    - **Cases:** a pattern, next to what it matches and what it doesn't.
    - **Mistakes**, with their exact messages.
    - **Laws**, checked on random combinations:
      - what `P` generates, `P` matches
      - `P & Q` matches when both do, `P | Q` when either does, in any order
      - "can never match" is reported only when no value matches
      - `all(P)` has every value that matches, once each
      - short and long forms do the same: `nat(max: n)(value: x)` and `nat(max: n, value: x)`

    To pin down with concrete cases: what can never match and what's left of a `|` (6), which arms of a `match` overlap and
    what's missing (8), what settles a bind and when nothing does (2 and 9).

    **In the code, each primitive is one file in `src/patterns/` with the same few functions:** does this text fit,
    combine with another, generate, list all. Nothing else knows `nat` or `text` by name. None of it needs a browser.

## Still open

- Reading a limit that only the value says: in `draft: text(length: used), used: nat`, `used` is the length of `draft`. A call
  can leave it out, but when the page doesn't show it, it can't be read into a name (question 10).
- How many values the runner tries from a pattern with limits before giving up (question 15). For now: all of them up to
  100 (`FEW` in `compile.ts`), and with more, one at random for each step.

## Where the tests are going

The cases and laws should end up being **the source of what the language is**, as a `.fdl` file is for an app.

Known limitation: `test/patterns/` only describes patterns about values. Which elements an HTML pattern finds, like
`len(near(n: 1)) == 3`, is in the regular tests (`test/run.test.ts`), in a browser. Describing those as cases needs a DOM in
Node: jsdom works with `src/dom.ts` as it is.

## Slices

Each goes: cases in `test/syntax/` and `test/patterns/`, see them fail, parser, compiler, runtime, `SPEC.md`. All tests pass
after each one.

1. [x] **Types become patterns.** `test/patterns/` and `src/patterns/` start here, with `nat`, `bool`, `text` and `rawstring`
   as they are, and values with `|` after a colon in a definition: `age: 1 | 2`.
2. [x] **`nat(min, max)`:**
   - [x] written-out limits in a definition: `age: nat(min: 1, max: 120)`
   - [x] in a call, where they can be computed: `cell(x: nat(min: x - 1, max: x + 1))`
   - [x] settled by another bind: `current: nat(min: 1, max: total), total: nat`
3. [x] **`text(length)` and `rawstring(length)`.**
4. [x] **Values are text while a spec runs.** Enums keep their own rules until slice 10.
5. [x] **`&` between values**, and the error when nothing can ever match. A computed value that doesn't fit matches nothing.
6. [x] **Your own: `pattern HumanAge is nat(max: 120)`.**
   - [x] a name for a pattern about values, used wherever one goes
   - [x] one name having one meaning: a variable can't share a pattern's. Rename in the tickets example
   - [x] what's left out is open, everywhere (question 2), and any pattern works with or without `()`: `cell` is `cell()`
   - [x] with binds of its own: `pattern AtMost(n: nat) is nat(max: n)`
   - [x] `value`, and patterns about values as conditions: `assert HumanAge(value: x)`. Renames in the sudoku and tickets examples
7. [x] **An attribute's braces take a pattern.** The same attribute on both sides of `&` with nothing that fits both is an
   error (question 6).
8. [x] **`where` on a pattern.** Left out until something needs them (question 14): calling a pattern that's written out,
   `(1 | 2)(value: x)`, and calling in steps, `P(a)(b)`.
   - [x] on a pattern that matches elements
   - [x] on a pattern about values, and listing `value` to mention it there
9. [x] **`match` with patterns, and `else`.**
   - [x] patterns as arms, tried in order
   - [x] `_` goes
10. [ ] **Unions of strings replace enums**, and `keypress "space"`. All the examples but sudoku change.
11. [ ] **`all(Digit)`**, and `for` through it.
12. [ ] **Generating:** listed values as their own behaviours, and trying values until the `where` passes.
13. [ ] **Ranges go.** Sudoku and minesweeper move over. Compare how long the examples take before and after.
14. [ ] **Docs:** the fdl skill, `DEBUGGER.md`, `CLAUDE.md`. Then this file is deleted.

## How it is today

- `|` between values only works in a call, `cell(x: 1 | 2)`. It copies the pattern once for each value, since the body may
  compute with it (`x - 1`).
- Ranges only work in an attribute, in a behaviour's or an invariant's parameter, and in a `for` in a condition.
- Only behaviours and invariants have a `where`.
