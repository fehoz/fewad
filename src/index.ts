// fewad: token trace
import { readFileSync, writeFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const VERSION = "0.3.6";

const HEX_LEN: Record<number, string> = { 32: "md5", 40: "sha1", 64: "sha256", 96: "sha384", 128: "sha512" };

export interface Finding { n: number; status: "ok" | "warn" | "fix" | "error"; digest: string; note: string; fixed: string }

/** Classify one line: "<digest> [*]name". Returns status, note and the normalised line. */
export function check(line: string, n: number): Finding {
  const crlf = line.endsWith("\r");
  const text = crlf ? line.slice(0, -1) : line;
  const m = /^(\S+)(\s+\*?.*)?$/.exec(text.trim());
  const tok = m ? m[1] : "";
  const rest = m && m[2] ? m[2] : "";
  const mk = (status: Finding["status"], note: string, fixed = tok): Finding =>
    ({ n, status, digest: tok, note, fixed: fixed + rest });
  if (!tok) return mk("error", "empty digest");
  if (crlf) return mk("fix", "line-ending conversion changes the hash of a text file");
  const sri = /^(sha256|sha384|sha512)-([A-Za-z0-9+/_-]+={0,2})$/.exec(tok);
  if (sri) {
    const want = { sha256: 43, sha384: 64, sha512: 86 }[sri[1] as "sha256"];
    const body = sri[2].replace(/=+$/, "");
    return body.length === want ? mk("ok", `SRI string, ${sri[1]}`) : mk("warn", `SRI ${sri[1]} value has ${body.length} characters, expected ${want}`);
  }
  if (/^[0-9a-fA-F]+$/.test(tok)) {
    const algo = HEX_LEN[tok.length];
    if (!algo) return tok.length < 32 ? mk("warn", "truncated digests are common in UIs but weaker") : mk("error", `${tok.length} hex digits match no known algorithm`);
    if (/[A-F]/.test(tok) && !/[a-f]/.test(tok)) return mk("warn", "hex digests may be upper or lower case for the same value", tok.toLowerCase());
    return mk("ok", `${algo} hex`);
  }
  if (/^[A-Za-z0-9_-]{43}=*$/.test(tok) || /^[A-Za-z0-9+/]{43}=$/.test(tok)) return mk("ok", "base64 sha256 (SRI strings add the algorithm prefix)");
  return mk("error", "not a hex digest, SRI string or base64 value");
}

export function run(argv: string[]): number {
  let json = false, stdin = false, quiet = false, fix = false, max = Infinity, file = "";
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--report") { if (argv[i + 1] === "json") { json = true; i++; } }
    else if (a === "--quiet") quiet = true;
    else if (a === "--fix") fix = true;
    else if (a === "--stdin" || a === "-") stdin = true;
    else if (a === "--max") {
      max = Number(argv[++i]);
      if (!Number.isInteger(max) || max < 1) { console.error("fewad: --max needs a positive integer"); return 2; }
    } else if (a.startsWith("--")) { console.error(`fewad: unknown flag ${a}`); return 2; }
    else file = a;
  }
  if (!stdin && !file) { console.error("usage: fewad FILE"); return 2; }
  let text: string;
  try { text = readFileSync(stdin ? 0 : file, "utf8"); }
  catch { console.error(`fewad: cannot read ${stdin ? "stdin" : file}`); return 2; }
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  const rows = lines.filter((l) => l.trim() && !l.startsWith("#"));
  let bad = false, n = 0;
  const fixed: string[] = [];
  for (const row of rows.slice(0, max)) {
    const r = check(row, ++n);
    if (r.status !== "ok") bad = true;
    fixed.push(r.fixed);
    if (!quiet) console.log(json ? JSON.stringify({ n: r.n, status: r.status, digest: r.digest, note: r.note }) : `fewad: digest ${r.n}: ${r.status} - ${r.note}`);
  }
  if (fix) {
    const out = fixed.join("\n") + (fixed.length ? "\n" : "");
    if (stdin) process.stdout.write(out);
    else { writeFileSync(`${file}.fixed`, out); if (!quiet) console.error(`fewad: wrote ${file}.fixed`); }
  }
  return bad ? 1 : 0;
}

export function selfTest(): void {
  const eq = (a: unknown, b: unknown) => { if (a !== b) throw new Error(`${a} !== ${b}`); };
  eq(check("d41d8cd98f00b204e9800998ecf8427e  empty", 1).status, "ok");
  eq(check("D41D8CD98F00B204E9800998ECF8427E", 1).fixed, "d41d8cd98f00b204e9800998ecf8427e");
  eq(check("abc123", 1).status, "warn");
  eq(check("abc\r", 1).status, "fix");
  eq(check("zzz!", 1).status, "error");
  eq(check("sha256-" + "A".repeat(43) + "=", 1).status, "ok");
  eq(run([]), 2);
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  if (args.includes("--self-test")) { selfTest(); console.log("self-test ok"); process.exit(0); }
  process.exitCode = run(args);
}
