# Plan: syntax tests

A reference for the AST, checked against the parser: for each piece of syntax, the text that goes in and the AST
that comes out. The parser stays hand-written. The files describe the AST we want, and the parser changes to match.

```ts
export const definition = syntax({ name: word, arg: word, type, body: html }, ({ name, arg, type, body }) => ({
  in: p`pattern ${name}(${arg}: ${type}) is ${body}`,
  out: { kind: 'pattern_definition', id: name, binds: [{ id: arg, type: type.out }], body: body.out },
}))
```

## Rules

- `make` (the second argument) has no conditions and no helper logic. A case that needs an `if` is two cases.
- Every case runs on its own, as well as inside the cases that use it.
- A hole for a whole expression has brackets around it in the source: `{...}`, `(...)`. Precedence and flattening
  (`a & b | c`, `a | b | c`) are fixed cases.
- Errors are fixed cases with the exact message and position. Only the parser's errors: the compiler's stay in
  `test/lang.test.ts`.
- The AST says what was written. What a name refers to is for `compile.ts` to find out.
- `line` is ignored when comparing.
- An empty field is written out: `attrs: []`. So a kind of node always has the same fields.

## Files

    test/syntax.test.ts         runs every case (`npm test` only picks up test/*.test.ts)
    test/syntax/syntax.ts       syntax(), p, word
    test/syntax/show.ts         prints samples of a case
    test/syntax/types.ts        builtins, user-defined types, enum definitions
    test/syntax/values.ts       names, numbers, strings, bools, _, enum cases, arithmetic, tuples
    test/syntax/patterns.ts     literals, calls, &, |, comprehensions
    test/syntax/conditions.ts   some, none, len, comparisons, for, and
    test/syntax/invariant.ts    the definition, assert, for, within, match
    test/syntax/behaviour.ts    the definition, actions, snapshots, calls

The case files aren't tests themselves: they import each other's cases, and importing a test file would run it again.

## Changes to the parser

- `parseAs(what, src)`, next to `parse`: `type`, `value`, `pattern`, `condition`, `statement` or `definition`. It fails if anything is left over.
- The reserved words are exported, so `word` never makes one.
- Node shapes change one slice at a time. `compile.ts` is the only code that reads the AST, so it changes in the
  same commit.

## Slices

Each one is a commit, with every test passing. Its open questions are settled first, one at a time.

1. **The runner and one case.** First rename `k` to `kind` everywhere in the AST, on its own. Then `syntax.ts`,
   `syntax.test.ts`, `parseAs`, the `definition` case above, and enum
   definitions. `syntax.test.json` goes.
2. **Reading whole ASTs.** `npx tsx test/syntax/show.ts <case> [how many]` prints samples of a case. (Types and enum
   definitions were done with slice 1.)
3. **Patterns: literals.** Tags, attributes, text, nesting.
   - Settled: `<b>hi</b>` has a `text_node`, `<b>{"hi"}</b>` a `str`.
   - Settled: a `text_node` has no whitespace at its ends, and whitespace alone makes no node. Between words it can
     only have one space. More is an error: "text can only have one space between words: for exact spaces, use a
     string, {"Buy    milk"}", or for a line break, "...: put it on one line".
   - Settled: a `str` matches the page's text exactly, ignoring no whitespace. A `text_node` ignores it around the text
     and matches any between words, as before. The runner changed for this in its own commit.
   - Settled: an attribute with no value has `value: null`, as `tag: null` is any tag.
4. **Patterns: values.** Numbers, strings, bools, `_`, enum cases, arithmetic, tuples.
   - Settled: parentheses aren't in the AST, only the grouping they cause.
5. **Patterns: combining.** Calls, `&`, `|`, comprehensions. Patterns can now contain patterns, so generation needs
   a depth limit.
   - Settled: `|` between values is an `or`, as between patterns.
   - Settled: `cell(x)` has `label: null`, so it isn't the same as `cell(x: x)`.
   - Settled: what a `for` goes through is its `in`: `{ kind: 'all', pattern }`, or an `id` for a snapshot.
6. **Conditions.** Also a comprehension's `where`.
   - Settled: `len(p) == 3` is a `compare`, with a `len` node for `len(p)`.
7. **Invariants.** And the statements that only check, which a behaviour has too.
   - Settled: `invariant_definition`, and later `behaviour_definition`. `match` has its variable as an `id`, its arms
     have a `case`, and an `assert` has `conditions`.
8. **Behaviours.** Actions, snapshots and calls.
   - Settled: each action has its own kind, a `drag` has `from` and `to`, and `r := all(p)` is a `snapshot` with an
     `all` node as its `value`.
9. **Checks over everything.**
   - Each node kind has a case. The list of kinds is typed, so adding one to the AST without listing it doesn't
     typecheck.
   - Broken input: tokens of valid cases deleted, doubled and swapped. The parser gives an AST or a
     `SpecSyntaxError` with a position inside the text, never another error, and never hangs.

Not planned: ranges (`1..=9`), as a type or anywhere else. They're going to be removed.

Not planned: printing an AST back as source and parsing it again. It needs a printer nothing else uses.
