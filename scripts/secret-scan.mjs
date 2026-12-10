// Simple secret scan for preflight. Looks for high confidence secret shapes in every file git would
// commit (tracked, or new and not ignored). It prints the rule and the file and line, never the
// matched text, so a failing run does not copy the secret into a log.
// Usage: node scripts/secret-scan.mjs [--root <dir>]   (falls back to walking <dir> when it is not a git checkout)
// Allow list: scripts/secret-scan-allow.txt, one `path rule` pair per line, for a reviewed false positive.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const RULES = [
  { name: "private-key-block", re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY-----/ },
  { name: "github-token", re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}\b/ },
  { name: "github-fine-grained-token", re: /\bgithub_pat_[A-Za-z0-9_]{50,}\b/ },
  { name: "aws-access-key-id", re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "azure-storage-account-key", re: /AccountKey=[A-Za-z0-9+/]{40,}={0,2}/ },
  { name: "azure-shared-access-key", re: /SharedAccessKey=[A-Za-z0-9+/]{30,}={0,2}/ },
  { name: "sas-signature", re: /[?&]sig=[A-Za-z0-9%]{30,}/ },
  { name: "entra-client-secret", re: /\b[A-Za-z0-9_.-]{3}8Q~[A-Za-z0-9_.~-]{30,}/ },
  { name: "jwt", re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  { name: "slack-token", re: /\bxox[baprs]-[A-Za-z0-9-]{20,}/ },
  { name: "anthropic-api-key", re: /\bsk-ant-[A-Za-z0-9_-]{20,}/ },
  { name: "openai-style-key", re: /\bsk-[A-Za-z0-9]{40,}\b/ },
];

const MAX_BYTES = 64 * 1024 * 1024; // above this the scan fails the file instead of skipping it
const SKIP_DIRS = new Set([".git", "node_modules"]);

function listFiles(root) {
  try {
    const out = execFileSync("git", ["-C", root, "ls-files", "--cached", "--others", "--exclude-standard", "-z"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 64 * 1024 * 1024,
    });
    return out.split("\0").filter(Boolean);
  } catch {
    const files = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        if (SKIP_DIRS.has(name)) continue;
        const p = join(dir, name);
        const s = statSync(p);
        if (s.isDirectory()) walk(p);
        else files.push(relative(root, p));
      }
    };
    walk(root);
    return files;
  }
}

export function loadAllow(root) {
  const p = join(root, "scripts", "secret-scan-allow.txt");
  if (!existsSync(p)) return new Set();
  return new Set(
    readFileSync(p, "utf8")
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#")),
  );
}

export function scan(root) {
  const allow = loadAllow(root);
  const findings = [];
  for (const file of listFiles(root)) {
    const full = join(root, file);
    let buf;
    try {
      const s = statSync(full);
      if (!s.isFile()) continue;
      // A file too big to read is a failure, never a silent skip (padding after a token must not hide it).
      if (s.size > MAX_BYTES) {
        if (!allow.has(`${file} file-too-large-to-scan`)) findings.push({ file, line: 0, rule: "file-too-large-to-scan" });
        continue;
      }
      buf = readFileSync(full);
    } catch {
      continue;
    }
    // Every file is scanned, binary or not (a NUL byte must not hide a token). Read as latin1 so any byte
    // sequence is text, and drop NUL bytes so UTF-16 text and a token split by a NUL are still seen.
    const lines = buf.toString("latin1").split("\n");
    lines.forEach((rawLine, i) => {
      const line = rawLine.includes("\0") ? rawLine.replaceAll("\0", "") : rawLine;
      for (const rule of RULES) {
        if (rule.re.test(line) && !allow.has(`${file} ${rule.name}`)) {
          findings.push({ file, line: i + 1, rule: rule.name });
        }
      }
    });
  }
  return findings;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf("--root");
  const root = resolve(at > -1 ? process.argv[at + 1] : join(fileURLToPath(import.meta.url), "..", ".."));
  const findings = scan(root);
  if (findings.length) {
    for (const f of findings) console.log(`${f.file}:${f.line} looks like a secret (${f.rule})`);
    console.log(
      `Secret scan found ${findings.length} possible secret(s). Remove them and rotate the credential if it was ever pushed. ` +
        "For a reviewed false positive add `<path> <rule>` to scripts/secret-scan-allow.txt.",
    );
    process.exit(1);
  }
  console.log("no secrets found");
}
