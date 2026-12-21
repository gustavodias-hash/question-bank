import assert from "node:assert/strict";
import test from "node:test";
import { filterBySearch, matchesSearch, normalizeSearchText, searchHaystack, searchTerms } from "../lib/settings-search.ts";

test("Local search: normalizes accents (NFD), cedilla, case and spaces", () => {
  assert.equal(normalizeSearchText("  Língua   PORTUGUESA  "), "lingua portuguesa");
  assert.equal(normalizeSearchText("Licitação e Órgãos"), "licitacao e orgaos");
  assert.equal(normalizeSearchText("Regência\tVerbal\n"), "regencia verbal");
  assert.equal(normalizeSearchText("   "), "");
});

test("Local search: empty terms filter nothing", () => {
  assert.deepEqual(searchTerms(""), []);
  assert.deepEqual(searchTerms("   "), []);
  const items = [{ name: "A" }, { name: "B" }];
  const result = filterBySearch(items, "  ", (item) => [item.name]);
  assert.deepEqual(result, items);
  assert.notEqual(result, items, "devolve uma cópia, não a lista original");
});

test("Local search: every term must appear, in any order and field", () => {
  const haystack = searchHaystack(["Concordância verbal", "Língua Portuguesa → Concordância"]);
  assert.ok(matchesSearch(haystack, searchTerms("verbal LINGUA")));
  assert.ok(matchesSearch(haystack, searchTerms("concordancia")));
  assert.ok(!matchesSearch(haystack, searchTerms("verbal regencia")));
});

test("Local search: ignores null fields and accepts numbers (IDs)", () => {
  const items = [
    { id: 91, title: "Texto compartilhado", parent: null },
    { id: 92, title: null, parent: undefined },
  ];
  const fields = (item: (typeof items)[number]) => [item.title ?? "Sem título", item.parent, item.id, `#${item.id}`];
  assert.deepEqual(filterBySearch(items, "#92", fields).map((item) => item.id), [92]);
  assert.deepEqual(filterBySearch(items, "sem titulo", fields).map((item) => item.id), [92]);
  assert.deepEqual(filterBySearch(items, "COMPARTILHADO", fields).map((item) => item.id), [91]);
  assert.deepEqual(filterBySearch(items, "null", fields), []);
});

test("Local search: a term does not match across the boundary between fields", () => {
  const haystack = searchHaystack(["Direito", "Administrativo"]);
  assert.ok(!matchesSearch(haystack, ["direitoadministrativo"]));
  assert.ok(!matchesSearch(haystack, ["direito administrativo"]));
  assert.ok(matchesSearch(haystack, searchTerms("direito administrativo")));
});
