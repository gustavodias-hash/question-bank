import assert from "node:assert/strict";
import test from "node:test";
import { splitStudyText } from "../lib/study-text.ts";
import { DEMO_QUESTION_SEEDS } from "../lib/demo/dataset.ts";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadUi } from "./helpers/ui-module.ts";

test("Study text: indented blocks become code with the common indentation removed", () => {
  const segments = splitStudyText("Considere:\n\n    function f(x):\n        return x\n\nQual é o resultado?");
  assert.deepEqual(segments, [
    { kind: "text", text: "Considere:" },
    { kind: "code", code: "function f(x):\n    return x" },
    { kind: "text", text: "Qual é o resultado?" },
  ]);
});

test("Study text: fenced blocks keep the language and preserve inner blank lines", () => {
  const segments = splitStudyText("Antes\n```python\nvalores = [2, 4]\n\ntotal = sum(valores)\n```\nDepois");
  assert.deepEqual(segments, [
    { kind: "text", text: "Antes" },
    { kind: "code", code: "valores = [2, 4]\n\ntotal = sum(valores)", lang: "python" },
    { kind: "text", text: "Depois" },
  ]);
});

test("Study text: regular prose, an unclosed fence and an indent without a blank line stay text", () => {
  assert.deepEqual(splitStudyText("Linha 1\nLinha 2"), [{ kind: "text", text: "Linha 1\nLinha 2" }]);
  assert.deepEqual(splitStudyText("Início\n```\nsem fim"), [{ kind: "text", text: "Início\n```\nsem fim" }]);
  assert.deepEqual(splitStudyText("Item:\n    continuação"), [{ kind: "text", text: "Item:\n    continuação" }]);
  assert.deepEqual(splitStudyText(""), []);
  assert.deepEqual(splitStudyText(null), []);
  assert.deepEqual(splitStudyText("a\r\n\r\n    b\r\n"), [{ kind: "text", text: "a" }, { kind: "code", code: "b" }]);
});

test("Study text: demo question #102 shows the binary search as a code block", () => {
  const statement = DEMO_QUESTION_SEEDS.find((question) => question.id === 102)!.statement;
  const code = splitStudyText(statement).filter((segment) => segment.kind === "code");
  assert.equal(code.length, 1);
  assert.match(code[0].kind === "code" ? code[0].code : "", /^function search\(A, n, x\):\n {4}lo ← 0[\s\S]*\n {4}return lo$/);
});

test("Study text: renders <pre><code> only with text nodes, without interpreting HTML", () => {
  const { StudyText } = loadUi<typeof import("../components/shared/study-text.tsx")>("components/shared/study-text.tsx");
  const plain = renderToStaticMarkup(createElement(StudyText, { className: "study-prose", text: "<b>texto</b>" }));
  assert.equal(plain, '<p class="study-prose">&lt;b&gt;texto&lt;/b&gt;</p>');
  const html = renderToStaticMarkup(createElement(StudyText, { className: "study-prose study-statement", text: "Veja:\n\n    if a < b: <script>alert(1)</script>\n\nFim" }));
  assert.match(html, /^<div class="study-prose study-statement" data-study-text="">/);
  assert.match(html, /<pre class="study-code" tabindex="0"><code>if a &lt; b: &lt;script&gt;alert\(1\)&lt;\/script&gt;<\/code><\/pre>/);
  assert.doesNotMatch(html, /<script>/);
});
