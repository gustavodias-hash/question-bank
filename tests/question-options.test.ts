import assert from "node:assert/strict";
import test from "node:test";
import { removeQuestionOption } from "../lib/question-options.ts";

const options = ["A", "B", "C", "D"].map((label, position) => ({ label, position, content: `Texto ${label}` }));
test("removing an earlier option preserves the correct content", () => {
  const result = removeQuestionOption(options, 0, "C");
  assert.equal(result.answerKey, "B");
  assert.equal(result.options.find((option) => option.label === result.answerKey)?.content, "Texto C");
});
test("removing the correct answer requires a new answer key", () => {
  assert.equal(removeQuestionOption(options, 1, "B").answerKey, null);
});
test("removing an option preserves an annulled or missing answer key", () => {
  assert.equal(removeQuestionOption(options, 0, "ANULADA").answerKey, "ANULADA");
  assert.equal(removeQuestionOption(options, 0, null).answerKey, null);
  assert.equal(removeQuestionOption(options, 3, "A").answerKey, "A");
});
