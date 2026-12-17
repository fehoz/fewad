# Using fewad

This usage guide shows how to run fewad on checksums and digests, from a one-off token trace check to a step in a CI job.

```sh
npx fewad input.hash
```

Or from code:

```ts
import { run } from "./index";

const status = run(["--report", "data.hash"]);
console.log(status);
```

Exit status is 0 when every digest passes, 1 when something needs attention, 2 on bad input.

## Options

| Flag | What it does |
|---|---|
| `--quiet` | print nothing, only set the exit code |
| `--max N` | stop after N digests |
| `--stdin` | read from standard input instead of a file |
