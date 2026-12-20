import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const VALIDATE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "scripts", "validate.mjs");

const WORKFLOW = `name: CI
on:
  push:
    branches: [main]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - name: "Run tests"
        run: |
          echo "it's fine: quotes in a block scalar are free text"
          npm test
`;

const ISSUE_FORM = `name: Bug report
description: Something isn't working
body:
  - type: textarea
    attributes:
      label: 'What happened?'
`;

// A PATH holding only node, so the script runs the way it would without Ruby.
function nodeOnlyPath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zentro-bin-"));
  if (process.platform === "win32") {
    fs.writeFileSync(path.join(dir, "node.cmd"), `@echo off\r\n"${process.execPath}" %*\r\n`);
  } else {
    fs.symlinkSync(process.execPath, path.join(dir, "node"));
  }
  return dir;
}

function runValidate(files, { withRuby = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "zentro-validate-"));
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), content);
  }
  const env = { ...process.env };
  const binDir = withRuby ? null : nodeOnlyPath();
  if (binDir) env.PATH = binDir;
  try {
    const result = spawnSync(process.execPath, [VALIDATE], { cwd: root, env, encoding: "utf8" });
    return { status: result.status, output: `${result.stdout}${result.stderr}` };
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    if (binDir) fs.rmSync(binDir, { recursive: true, force: true });
  }
}

const rubyInstalled = spawnSync("ruby", ["-v"]).error === undefined;

test("validate: passes without ruby on PATH and says full YAML parsing was skipped", () => {
  const { status, output } = runValidate({
    ".github/workflows/ci.yml": WORKFLOW,
    ".github/ISSUE_TEMPLATE/bug.yml": ISSUE_FORM,
    ".github/ISSUE_TEMPLATE/config.yml": "blank_issues_enabled: false\n",
  });
  assert.equal(status, 0, output);
  assert.match(output, /Validation passed cleanly/);
  assert.match(output, /WARN: ruby not found on PATH/);
  assert.doesNotMatch(output, /ENOENT/);
});

test("validate: without ruby, basic YAML mistakes still exit 1", () => {
  const cases = [
    ["tab indentation", WORKFLOW.replace("  push:", "\tpush:"), /line 3: tab character used for indentation/],
    ["empty file", "# only a comment\n\n", /file is empty/],
    ["unclosed double quote", WORKFLOW.replace('"Run tests"', '"Run tests'), /unclosed double-quoted string/],
    ["unclosed single quote", ISSUE_FORM.replace("'What happened?'", "'What happened?"), /unclosed single-quoted string/],
    ["unbalanced brackets", WORKFLOW.replace("[main]", "[main"), /unbalanced brackets/],
    ["stray top-level line", `${ISSUE_FORM}oops\n`, /top-level line is not a "key: value" entry/],
  ];
  for (const [name, content, expected] of cases) {
    const file = name === "unclosed single quote" ? ".github/ISSUE_TEMPLATE/bug.yml" : ".github/workflows/ci.yml";
    const { status, output } = runValidate({ [file]: content });
    assert.equal(status, 1, `${name}: ${output}`);
    assert.match(output, expected, name);
  }
});

test("validate: without ruby, missing required workflow and issue form keys exit 1", () => {
  const { status, output } = runValidate({
    ".github/workflows/ci.yml": "name: CI\non: push\n",
    ".github/ISSUE_TEMPLATE/bug.yml": "name: Bug report\nbody: []\n",
  });
  assert.equal(status, 1, output);
  assert.match(output, /ci\.yml: missing required top-level key "jobs"/);
  assert.match(output, /bug\.yml: missing required top-level key "description"/);
});

test("validate: with ruby, YAML the basic checks miss still fails the full parse", { skip: !rubyInstalled && "ruby is not installed" }, () => {
  const { status, output } = runValidate(
    { ".github/workflows/ci.yml": `${WORKFLOW}extra: a: b\n` },
    { withRuby: true }
  );
  assert.equal(status, 1, output);
  assert.match(output, /Invalid YAML in \.github\/workflows\/ci\.yml/);
  assert.doesNotMatch(output, /ruby not found/);
});

test("validate: resolves root-relative local links against repository root (#176)", () => {
  const validHtml = "<!DOCTYPE html><html><head></head><body><a href=\"/home.html\">Store</a></body></html>\n";
  const brokenHtml = "<!DOCTYPE html><html><head></head><body><a href=\"/does-not-exist.html\">Broken</a></body></html>\n";
  const ok = runValidate({
    "404.html": validHtml,
    "home.html": "<!DOCTYPE html><html><head></head><body></body></html>\n",
  });
  assert.equal(ok.status, 0, ok.output);

  const fail = runValidate({
    "404.html": brokenHtml,
  });
  assert.equal(fail.status, 1, fail.output);
  assert.match(fail.output, /Missing local asset\/link target "\/does-not-exist\.html"/);
});

test("validate: each button needs its own explicit type and the error names the file", () => {
  const { status, output } = runValidate({
    "checkout.html": `<!DOCTYPE html><html><head></head><body>
      <button type="submit">Pay</button>
      <button>Click</button>
    </body></html>\n`,
  });
  assert.equal(status, 1, output);
  assert.match(output, /ERROR: <button>.*type.*checkout\.html/);
});

test("validate: rejects invalid button types and lookalike attributes", () => {
  for (const attrs of ['type="send"', 'type=""', "type", 'data-type="button"', `title='use type="reset"'`]) {
    const { status, output } = runValidate({
      "home.html": `<!DOCTYPE html><html><head></head><body><button ${attrs}>Go</button></body></html>\n`,
    });
    assert.equal(status, 1, `${attrs}: ${output}`);
    assert.match(output, /ERROR: <button>.*type.*home\.html/);
  }
});

test("validate: accepts all button types and ignores button text outside opening tags", () => {
  const { status, output } = runValidate({
    "index.html": `<!DOCTYPE html><html><head>
      <style>.sample::after { content: '<button>'; }</style>
    </head><body>
      <button type="button">View</button>
      <button title="Total > 0"
        type="submit">Pay</button>
      <BUTTON TYPE = 'RESET'>Clear</BUTTON>
      <button type=button>Close</button>
      <button-group></button-group>
      <div data-template="<button>"></div>
      <!-- <button> -->
      <script>const example = '<button>';</script>
    </body></html>\n`,
  });
  assert.equal(status, 0, output);
});

test("validate: reports duplicate HTML ids with the file and id", () => {
  const { status, output } = runValidate({
    "checkout.html": `<!DOCTYPE html><html><head></head><body>
      <main id="checkout"></main>
      <section id='checkout'></section>
    </body></html>\n`,
  });

  assert.equal(status, 1, output);
  assert.match(output, /ERROR: Duplicate id="checkout" in checkout\.html/);
});

test("validate: ignores id text in comments and script/style bodies", () => {
  const { status, output } = runValidate({
    "home.html": `<!DOCTYPE html><html><head>
      <style>.sample::after { content: 'id="summary"'; }</style>
    </head><body>
      <main id="summary"></main>
      <div data-template='id="summary"'></div>
      <!-- <section id="summary"></section> -->
      <script>const markup = '<section id="summary"></section>';</script>
    </body></html>\n`,
  });

  assert.equal(status, 0, output);
  assert.match(output, /Validation passed cleanly/);
});
