import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scan } from "../scripts/secret-scan.mjs";

// Fixtures are built from fragments at run time, so this file itself holds no secret shaped text.
const rep = (s, n) => s.repeat(n);
const fixtures = {
  "private-key-block": "-----BEGIN " + "RSA PRIVATE KEY-----",
  "github-token": "ghp" + "_" + rep("a1", 20),
  "github-fine-grained-token": "github" + "_pat_" + rep("Ab9_", 15),
  "aws-access-key-id": "AK" + "IA" + rep("Q7", 8),
  "azure-storage-account-key": "Account" + "Key=" + rep("Ab+/", 12) + "==",
  "azure-shared-access-key": "SharedAccess" + "Key=" + rep("Zz9+", 10),
  "sas-signature": "https://x.blob.core.windows.net/c?sv=2022&si" + "g=" + rep("Ab%2B", 8),
  "entra-client-secret": "abc" + "8Q" + "~" + rep("Xy7.", 10),
  jwt: "ey" + "Jhbgcio" + "iJIUzI1NiJ9.ey" + "JzdWIiOiIxMjM0NTY3ODkw" + ".dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U",
  "slack-token": "xox" + "b-" + rep("1234567890-", 3),
  "anthropic-api-key": "sk" + "-ant-" + rep("api03_Ab", 6),
  "openai-style-key": "sk" + "-" + rep("Ab12", 12),
};

function makeRepo(files) {
  const root = mkdtempSync(join(tmpdir(), "secret-scan-"));
  for (const [path, text] of Object.entries(files)) {
    const full = join(root, path);
    mkdirSync(join(full, ".."), { recursive: true });
    writeFileSync(full, text);
  }
  return root;
}

for (const [rule, text] of Object.entries(fixtures)) {
  test(`finds ${rule}`, () => {
    const root = makeRepo({ "notes/a.md": `line one\nconfig: ${text}\nline three\n` });
    const found = scan(root);
    assert.ok(found.some((f) => f.rule === rule && f.file === "notes/a.md" && f.line === 2), JSON.stringify(found));
  });
}

test("clean files pass", () => {
  const root = makeRepo({
    "README.md": "Plain words. A tenant id looks like a guid but is not a secret.\n",
    "a.json": '{"pin": "670712f0", "ref": "main"}\n',
  });
  assert.deepEqual(scan(root), []);
});

test("findings never contain the matched text", () => {
  const root = makeRepo({ "x.txt": fixtures["github-token"] + "\n" });
  const found = scan(root);
  assert.equal(found.length, 1);
  assert.deepEqual(Object.keys(found[0]).sort(), ["file", "line", "rule"]);
});

test("allow list silences one reviewed false positive, not others", () => {
  const root = makeRepo({
    "docs/example.md": fixtures["aws-access-key-id"] + "\n",
    "other.md": fixtures["aws-access-key-id"] + "\n",
    "scripts/secret-scan-allow.txt": "# reviewed\ndocs/example.md aws-access-key-id\n",
  });
  const found = scan(root);
  assert.equal(found.length, 1);
  assert.equal(found[0].file, "other.md");
});

test("a NUL byte does not hide a token (binary files are scanned too)", () => {
  const root = makeRepo({});
  writeFileSync(join(root, "b.md"), Buffer.concat([Buffer.from("x " + fixtures["github-token"] + "\n"), Buffer.from([0])]));
  writeFileSync(join(root, "c.bin"), Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from(fixtures["github-token"])]));
  const found = scan(root);
  assert.deepEqual(found.map((f) => f.file).sort(), ["b.md", "c.bin"]);
});

test("a token split by NUL bytes (UTF-16 text) is found", () => {
  const root = makeRepo({});
  writeFileSync(join(root, "u16.txt"), Buffer.from(fixtures["github-token"], "utf16le"));
  assert.equal(scan(root).length, 1);
});

test("a file too big to scan fails instead of being skipped", () => {
  const root = makeRepo({});
  const big = Buffer.alloc(65 * 1024 * 1024, 97);
  writeFileSync(join(root, "big.txt"), Buffer.concat([Buffer.from(fixtures["github-token"] + "\n"), big]));
  const found = scan(root);
  assert.deepEqual(found, [{ file: "big.txt", line: 0, rule: "file-too-large-to-scan" }]);
});
