# fewad

This repository holds fewad, a dependency-free TypeScript helper that makes token trace on checksums and digests predictable.

fewad: compact hash utility for token trace (typescript)


## Links

- [Releases](https://github.com/fehoz/fewad/releases) and [wiki](https://github.com/fehoz/fewad/wiki)

## Why

The tool exists because line-ending conversion changes the hash of a text file. A related trap is that truncated digests are common in UIs but weaker.

## Install

```sh
npm install github:fehoz/fewad
```

No runtime dependencies, only Node built-ins. Tested with Node 20+. The tool is a single file, `src/index.ts`. To run it straight from a checkout:

```sh
node --experimental-strip-types src/index.ts sums.txt
```

Newer Node releases strip types without the flag.

## Input format

fewad reads a text file with one digest per line, in the layout that `sha256sum` and friends use: the digest, optional whitespace, an optional `*` for binary mode, and an optional file name. Blank lines and lines starting with `#` are ignored. A bare digest with no file name works too.

Recognised digests:

- hex digests of 32, 40, 64, 96 or 128 digits (md5, sha1, sha256, sha384, sha512)
- SRI strings such as `sha256-...`, `sha384-...` and `sha512-...`
- base64 or base64url sha256 values of 43 characters

Here is a sample `sums.txt`:

```
# sums
d41d8cd98f00b204e9800998ecf8427e  empty.txt
DA39A3EE5E6B4B0D3255BFEF95601890AFD80709  a.txt
e3b0c442  short.txt
sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=
not-a-digest
```

## Usage

```sh
npx fewad sums.txt
```

```
fewad: digest 1: ok - md5 hex
fewad: digest 2: warn - hex digests may be upper or lower case for the same value
fewad: digest 3: warn - truncated digests are common in UIs but weaker
fewad: digest 4: ok - SRI string, sha256
fewad: digest 5: error - not a hex digest, SRI string or base64 value
```

Each digest is numbered in order, ignoring comments and blank lines. The status is one of:

| Status | Meaning |
|---|---|
| `ok` | recognised and well formed |
| `warn` | usable but suspect: upper-case hex, or fewer than 32 hex digits |
| `fix` | the line carries a trailing carriage return from line-ending conversion |
| `error` | not recognisable as a digest, or a hex length that matches no algorithm |

The run above exits with status 1.

## Options

| Flag | What it does |
|---|---|
| `--quiet` | print nothing, only set the exit code |
| `--max N` | stop after N digests |
| `--stdin` | read from standard input instead of a file |
| `--report json` | print one JSON object per digest instead of text |
| `--fix` | write normalised lines to `FILE.fixed` |

A lone `-` in place of the file name also means standard input. `--report` without `json` after it keeps the text format.

### JSON report

```sh
npx fewad --report json --max 2 sums.txt
```

```
{"n":1,"status":"ok","digest":"d41d8cd98f00b204e9800998ecf8427e","note":"md5 hex"}
{"n":2,"status":"warn","digest":"DA39A3EE5E6B4B0D3255BFEF95601890AFD80709","note":"hex digests may be upper or lower case for the same value"}
```

### Fixing

`--fix` lowercases upper-case hex digests and drops stray carriage returns. It never edits the input. For a file it writes `sums.txt.fixed` next to it and says so on stderr:

```sh
npx fewad --fix sums.txt
cat sums.txt.fixed
```

```
fewad: wrote sums.txt.fixed
d41d8cd98f00b204e9800998ecf8427e  empty.txt
da39a3ee5e6b4b0d3255bfef95601890afd80709  a.txt
e3b0c442  short.txt
sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=
not-a-digest
```

Lines it cannot repair, like the truncated digest and the invalid one, are copied through unchanged, and the exit status still reports them. When the input is standard input, the fixed text goes to stdout:

```sh
printf 'ABCDEF0123456789ABCDEF0123456789  x\n' | npx fewad --fix -
```

```
fewad: digest 1: warn - hex digests may be upper or lower case for the same value
abcdef0123456789abcdef0123456789  x
```

## Using it from code

```ts
import { run, check } from "./index";

const status = run(["--report", "json", "sums.txt"]);
console.log(status);

const f = check("DA39A3EE5E6B4B0D3255BFEF95601890AFD80709", 1);
console.log(f.status, f.fixed);
```

`run(argv)` takes the arguments after the script name and returns the exit status without calling `process.exit`. `check(line, n)` classifies one line and returns `n`, `status`, `digest`, `note` and `fixed`.

## In CI and shell pipelines

The exit code is the contract. Fail a job when a checksum list has problems, without printing anything:

```sh
npx fewad --quiet release/SHA256SUMS || exit 1
```

A CRLF check is one pipe away. `fewad` flags the carriage return before it looks at the digest:

```sh
printf 'abc\r\n' > crlf.txt
npx fewad crlf.txt
```

```
fewad: digest 1: fix - line-ending conversion changes the hash of a text file
```

## Checking a single value

Pipe one digest in to see how it is classified. A well-formed sha256 value:

```sh
echo "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855" | npx fewad -
```

```
fewad: digest 1: ok - sha256 hex
```

An SRI string whose body is the wrong length gets a warning that says what was expected:

```sh
echo "sha512-abc" | npx fewad -
```

```
fewad: digest 1: warn - SRI sha512 value has 3 characters, expected 86
```

The first command exits with 0 and the second with 1, so either can be used directly in an `if` in a shell script. Lengths are checked after trailing `=` padding is removed, which is why padded and unpadded SRI values are treated the same way.

## Exit status

| Code | Meaning |
|---|---|
| 0 | every digest is `ok` |
| 1 | at least one `warn`, `fix` or `error` |
| 2 | bad input: no file, unreadable file, unknown flag, or a bad `--max` |

## Edge cases it handles

- The same file hashed in text mode on Windows can differ. A line ending in `\r` is reported as `fix`.
- Hex digests may be upper or lower case for the same value. Only fully upper-case values are flagged; mixed case is left alone.
- SRI strings prefix the algorithm name, which plain digests lack. The base64 body length is checked against the named algorithm.
- Base64 and base64url differ in two characters and padding; both are accepted for sha256.
- An empty file, or one with only comments, prints nothing and exits 0.

## Troubleshooting

**`usage: fewad FILE`.** No input was named. Give a path, `-` or `--stdin`.

**`cannot read`.** The path is missing or not a file.

**`N hex digits match no known algorithm`.** The value is 32 or more hex digits but not a standard length. It may be cut off or padded.

**The checksum lists a name I do not recognise.** The file name is ignored. Only the first token on each line is examined.

## FAQ

**Can it run in CI?**
Yes. The exit codes are the contract; `--report json` gives machine-readable details.

**Does it change my checksums and digests?**
Only with `--fix`, and then it writes a new file; the input is never modified in place.

**Does it compute hashes?**
No. It inspects the digests you already have. It does not read the files they refer to.

## Limitations

It does not try to repair every malformed digest; it reports what it cannot handle. It does not verify that a digest is correct for any file, and it does not know which algorithm you meant when two lengths could fit; a 64-digit value is always called sha256. Names with spaces are kept as they are in the `.fixed` output.

## Testing

The file exports `selfTest()`. Run it with:

```sh
node --experimental-strip-types src/index.ts --self-test
```

It prints `self-test ok` and exits 0 on success.

## Contributing

Issues with a minimal failing input are the most useful kind of report.

## Design choices

There is no configuration file, only flags. The parser never guesses silently; it reports ambiguity. Findings follow input order so output is stable.

## Changelog

- 0.1.0: first release.

## Scope

fewad only handles token trace for checksums and digests. Anything outside that, such as converting formats or fixing unrelated problems, is left to other tools so the output stays small and predictable.
