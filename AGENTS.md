# Agent instructions

## No code comments

Never write comments in code. Comments let an AI justify false or bad code instead of fixing it.

- This covers every kind of comment: line, block, JSDoc, JSX, CSS, HTML, `TODO` notes and commented-out code.
- It covers all code in the repo: source, tests, styles, markup, scripts and config.
- Tool directives are comments too (`@ts-ignore`, `@ts-expect-error`, `eslint-disable`, `prettier-ignore`, `@vitest-environment`, `/// <reference>`). Fix the cause, or use the tool's config file.
- If code needs explaining, make it clearer: better names, smaller functions, more precise types, or a test that shows the behaviour.
- If you find a comment in code you are editing, delete it.
- Don't move the justification somewhere else, such as a string or an unused variable.

The only exception is the `.env.example` files, where comments tell people which values to fill in.
