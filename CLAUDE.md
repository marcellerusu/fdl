# Working on the spec language

## Syntax changes start in `test/syntax/`

`test/syntax/` is the reference for the syntax and its AST: what goes in, what comes out, and the exact error for
each mistake. Any work on the syntax (new syntax, a change to a node, a parse error, a fix) goes in this order:

1. Write the syntax down in `test/syntax/` first: its cases, and the mistakes with their messages.
2. Run `npx tsx --test test/syntax.test.ts` and check that they fail, for the reason you expect.
3. Then change the implementation (`src/lang/`) until they pass.

Never change a case to match what the parser happens to do. How cases are written is in `SYNTAX_TESTS.md`.
