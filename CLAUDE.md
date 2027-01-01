# Working on fdl

## Syntax changes start in `test/syntax/`

`test/syntax/` is the reference for the syntax and its AST: what goes in, what comes out, and the exact error for
each mistake. Any work on the syntax (new syntax, a change to a node, a parse error, a fix) goes in this order:

1. Write the syntax down in `test/syntax/` first: its cases, and the mistakes with their messages.
2. Run `npx tsx --test test/syntax.test.ts` and check that they fail, for the reason you expect.
3. Then change the implementation (`src/lang/`) until they pass.

Never change a case to match what the parser happens to do.

`npx tsx test/syntax/show.ts <case> [how many]` prints samples of a case, to read its AST whole.

### Writing a case

```ts
export const plus = syntax({ l: one, r: one }, ({ l, r }) => ({
  in: p`${l} + ${r}`,
  out: { kind: 'binary', op: '+', l: l.out, r: r.out },
}))
```

- The first argument says what goes in the holes, and the second writes the source and its AST. No conditions or helper
  logic there: a case that needs an `if` is two cases.
- Every case is listed in `test/syntax.test.ts`, so it runs on its own as well as inside others.
- A hole for something that could group differently has brackets around it in the source. What goes first
  (`a & b | c`) is a fixed case, in `order`.
- A mistake has its exact message and position. Only the parser's: the compiler's are in `test/lang.test.ts`.

### What patterns mean: `test/patterns/`

`test/patterns/` is the same for patterns about values (`nat`, `1 | 2`): each case has a pattern, texts that fit it and texts
that don't. They're examples, so put the traps in `doesNotMatch`. `test/patterns.test.ts` also has laws, which hold for any
pattern. The implementation is in `src/patterns/`, and the order of work is the same: cases first, and see them fail.

Only patterns about values are described there. Which elements a pattern finds is tested in `test/run.test.ts`, in a browser: as
cases it'd need a DOM in Node, and jsdom works with `src/dom.ts` as it is. Eventually, the cases and laws should be the source of
what the language is.

### The AST

- It says what was written. What a name refers to is for `src/lang/compile.ts` to find out.
- Every field is written out, with `[]` or `null` when there's nothing, so a kind of node always has the same fields.
- `line` is ignored when comparing.
