import assert from "node:assert/strict";
import test from "node:test";
import { addMultiFilter, childrenForDiscipline, childrenForTopic, keepValidIds } from "../lib/catalog-selection.ts";

test("changing subjects keeps only topics that belong to the selected parents", () => {
  const topics = [{ id: 11, name: "Português", disciplineId: 1 }, { id: 12, name: "Matemática", disciplineId: 2 }];
  assert.deepEqual(keepValidIds([11, 12], childrenForDiscipline(topics, [2])), [12]);
  assert.deepEqual(childrenForDiscipline(topics, []), topics);
});

test("changing the topic clears incompatible subtopics", () => {
  const subtopics = [{ id: 21, name: "A", parentId: 11 }, { id: 22, name: "B", parentId: 12 }];
  assert.deepEqual(keepValidIds([21, 22], childrenForTopic(subtopics, [12])), [22]);
  assert.deepEqual(childrenForTopic(subtopics, []), []);
});

test("multiple filters serialize the selection without turning empty into a restriction", () => {
  const params = new URLSearchParams();
  addMultiFilter(params, "disciplineIds", [1, 2]);
  addMultiFilter(params, "years", [2025, 2026]);
  addMultiFilter(params, "boardIds", []);
  assert.equal(params.toString(), "disciplineIds=1%2C2&years=2025%2C2026");
});
