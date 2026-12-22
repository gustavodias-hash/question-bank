/* eslint-disable @typescript-eslint/no-explicit-any -- JSON payloads of two implementations are read loosely here. */
import assert from "node:assert/strict";

type Call = (path: string, method?: string, body?: object) => Promise<{ status: number; body: any }>;

const options = [{ label: "A", content: "Certo", position: 0 }, { label: "B", content: "Errado", position: 1 }];

const importText = `# QUESTÃO 1
IDIOMA: INGLES
ENUNCIADO:
Imported statement about graph traversal order
ALTERNATIVAS:
A) One
B) Two
GABARITO: A

# QUESTÃO 2
ENUNCIADO:
Enunciado importado sem o rótulo de idioma
ALTERNATIVAS:
A) Um
B) Dois
GABARITO: B

# QUESTÃO 3
IDIOMA: klingon
ENUNCIADO:
Terceira questão, com um idioma que não existe
ALTERNATIVAS:
A) Um
B) Dois
GABARITO: A
`;

/**
 * The language of a question from end to end: create, edit, duplicate, bulk edit, import and filter.
 * The same steps and the same expected values run on the real Worker (Miniflare) and on the demo
 * workspace, so both must give the same answers. Works in its own subject; messages in pt-BR.
 */
export async function questionLanguageScenario(call: Call) {
  const ok = async (path: string, method?: string, body?: object) => {
    const result = await call(path, method, body);
    assert.ok(result.status < 300, `${method ?? "GET"} ${path}: ${result.status} ${JSON.stringify(result.body)}`);
    return result.body;
  };
  const refused = async (message: string, path: string, method?: string, body?: object) => {
    const result = await call(path, method, body);
    assert.equal(result.status, 400, `${path}: ${JSON.stringify(result.body)}`);
    assert.equal(result.body.error, message);
  };
  const disciplineId = Number((await ok("settings/entities", "POST", { kind: "discipline", name: "QA idioma" })).entity.id);
  const input = (statement: string, extra: object = {}) => ({ statement, disciplineId, options, answerKey: "A", comment: "Comentário", sourceType: "Manual", ...extra });
  const languageOf = async (id: number) => (await ok(`questions/${id}`)).question.language as string;

  // Create: the default is pt-BR; an unknown value is refused.
  const portuguese = (await ok("questions", "POST", input("Primeira questão de idioma"))).question;
  const english = (await ok("questions", "POST", input("Second question about language", { language: "en" }))).question;
  assert.deepEqual([portuguese.language, english.language], ["pt-BR", "en"]);
  await refused("Idioma da questão inválido(a).", "questions", "POST", input("Question en français", { language: "fr" }));

  // Edit: changes when sent, stays when not mentioned.
  assert.equal((await ok(`questions/${portuguese.id}`, "PATCH", input("Primeira questão de idioma", { language: "en" }))).question.language, "en");
  assert.equal((await ok(`questions/${portuguese.id}`, "PATCH", input("Primeira questão de idioma"))).question.language, "en");
  assert.equal((await ok(`questions/${portuguese.id}`, "PATCH", input("Primeira questão de idioma", { language: "pt-BR" }))).question.language, "pt-BR");
  await refused("Idioma da questão inválido(a).", `questions/${portuguese.id}`, "PATCH", input("Primeira questão de idioma", { language: "EN" }));

  // Duplicate: the form sends the copied question as a new one.
  const copy = (await ok("questions", "POST", { ...(await ok(`questions/${english.id}`)).question, statement: "Second question about language (copy)" })).question;
  assert.equal(copy.language, "en");

  // Bulk edit.
  assert.equal((await ok("questions/bulk", "PATCH", { ids: [copy.id, english.id], action: "language", value: "pt-BR" })).affected, 2);
  assert.deepEqual([await languageOf(copy.id), await languageOf(english.id)], ["pt-BR", "pt-BR"]);
  await refused("Idioma inválido.", "questions/bulk", "PATCH", { ids: [copy.id], action: "language", value: "english" });
  await ok("questions/bulk", "PATCH", { ids: [copy.id, english.id], action: "language", value: "en" });

  // Import: the label, no label, and an unknown value (a warning in the review, not an error).
  const staged = (await ok("imports", "POST", { items: [{ name: "idioma.txt", type: "text/plain", text: importText }] })).imports[0];
  const [first, second, third] = staged.candidates;
  assert.deepEqual([first.language, second.language, third.language], ["en", "pt-BR", "pt-BR"]);
  assert.deepEqual([first, second, third].map((candidate) => candidate.warnings.includes("Idioma desconhecido — revisão necessária.")), [false, false, true]);
  const draft = (candidate: any, extra: object = {}) => ({ ...candidate, disciplineId, topicName: null, topicId: null, subtopic: null, subtopicId: null, difficulty: null, ...extra });
  await ok(`import-candidates/${first.id}`, "PATCH", draft(first));
  await ok(`import-candidates/${second.id}`, "PATCH", draft(second, { language: undefined }));
  await ok(`import-candidates/${third.id}`, "PATCH", draft(third, { language: "en" }));
  await refused("Idioma da questão inválido(a).", `import-candidates/${third.id}`, "PATCH", draft(third, { language: "xx" }));
  const reviewed = (await ok(`imports/${staged.id}`)).import.candidates;
  assert.deepEqual(reviewed.map((candidate: any) => candidate.language), ["en", "pt-BR", "en"]);
  assert.ok(!reviewed[2].warnings.includes("Idioma desconhecido — revisão necessária."), "the review settles the language");
  const importedIds: number[] = [];
  for (const ids of [[first.id, second.id], [third.id]]) {
    for (const result of (await ok(`imports/${staged.id}`, "PATCH", { action: "confirm", candidateIds: ids })).results) importedIds.push(Number(result.questionId));
  }
  assert.deepEqual(await Promise.all(importedIds.map(languageOf)), ["en", "pt-BR", "en"]);

  // The bank now has en: english, copy and two imported ones; pt-BR: portuguese and one imported.
  assert.deepEqual((await ok("meta")).languages, ["pt-BR", "en"]);
  const inEnglish = [english.id, copy.id, importedIds[0], importedIds[2]].sort((a, b) => a - b);
  const inPortuguese = [portuguese.id, importedIds[1]].sort((a, b) => a - b);
  const scope = `disciplineIds=${disciplineId}`;
  const listed = async (query: string) => (await ok(`questions?${scope}&pageSize=50${query}`)).questions.map((question: any) => Number(question.id)).sort((a: number, b: number) => a - b);
  assert.deepEqual(await listed("&languages=en"), inEnglish);
  assert.deepEqual(await listed("&languages=pt-BR"), inPortuguese);
  for (const query of ["", "&languages=", "&languages=pt-BR,en", "&languages=en&languages=pt-BR"]) assert.equal((await listed(query)).length, 6, query);
  assert.equal((await ok(`questions?${scope}&random=1&count=1&languages=en`)).total, 4);
  assert.deepEqual((await ok(`questions?${scope}&random=1&session=1&quantity=4&languages=en`)).ids.map(Number).sort((a: number, b: number) => a - b), inEnglish);
  assert.equal((await call(`questions?${scope}&random=1&session=1&quantity=3&languages=pt-BR`)).status, 409);
  assert.equal((await ok(`questions?${scope}&random=1&languages=pt-BR&exclude=${portuguese.id}`)).question.id, importedIds[1]);
  await refused("Filtro de idioma inválido.", `questions?${scope}&languages=en,fr`);

  // History and review: one wrong answer in each language.
  for (const questionId of [english.id, portuguese.id]) await ok("attempts", "POST", { questionId, selectedOption: "B", confidence: "Seguro" });
  const history = await ok(`attempts?disciplineId=${disciplineId}&languages=en`);
  assert.deepEqual([history.total, history.attempts.map((attempt: any) => [attempt.questionId, attempt.language])], [1, [[english.id, "en"]]]);
  assert.equal((await ok(`attempts?disciplineId=${disciplineId}`)).total, 2);
  await refused("Filtro de idioma inválido.", "attempts?languages=fr");
  const review = await ok(`review?disciplineId=${disciplineId}&languages=pt-BR`);
  assert.deepEqual([review.total, review.items.map((item: any) => [item.id, item.language])], [1, [[portuguese.id, "pt-BR"]]]);
  assert.equal((await ok(`review?disciplineId=${disciplineId}`)).total, 2);
  await refused("Filtro de idioma inválido.", "review?languages=fr");

  // Mock exams: both modes draw only from the chosen language, and say how many there are.
  const automatic = { mode: "automatic", disciplineIds: [disciplineId], quantity: 4, filters: { languages: ["en"] } };
  const custom = { mode: "custom", allocations: [{ disciplineId, quantity: 2 }], filters: { languages: ["pt-BR"] } };
  for (const [body, language, size] of [[automatic, "en", 4], [custom, "pt-BR", 2]] as const) {
    const { simulationId } = await ok("simulations", "POST", body);
    const { simulation } = await ok(`simulations/${simulationId}`);
    assert.deepEqual(simulation.questions.map((question: any) => question.language), Array(size).fill(language));
    assert.deepEqual(simulation.config.filters.languages, [language]);
    await ok(`simulations/${simulationId}?permanent=1`, "DELETE");
  }
  const short = await call("simulations", "POST", { ...automatic, quantity: 5 });
  assert.deepEqual([short.status, short.body.available], [409, 4]);
  const saved = async () => (await ok("simulations")).simulations.length;
  const before = await saved();
  assert.equal((await ok("simulations", "POST", { ...automatic, checkOnly: true })).available, 4);
  assert.equal((await call("simulations", "POST", { ...automatic, quantity: 5, checkOnly: true })).body.available, 4);
  assert.equal(await saved(), before, "a check saves nothing");
  await ok("simulations", "POST", { ...automatic, quantity: 6, filters: { languages: [] } });
  await refused("Filtro de idioma inválido.", "simulations", "POST", { ...automatic, filters: { languages: ["fr"] } });
  await refused("Filtro de idioma inválido.", "simulations", "POST", { ...automatic, filters: { languages: "en" } });

  // Clearing the filtered history respects the language.
  await refused("Filtro de idioma inválido.", "attempts", "DELETE", { mode: "filtered", disciplineId, languages: ["fr"], expectedCount: 1 });
  assert.equal((await ok("attempts", "DELETE", { mode: "filtered", disciplineId, languages: ["en"], expectedCount: 1 })).affected, 1);
  assert.deepEqual((await ok(`attempts?disciplineId=${disciplineId}`)).attempts.map((attempt: any) => attempt.language), ["pt-BR"]);

  // The dashboard and the classification queue carry the language of each statement.
  assert.ok((await ok("dashboard")).recentAttempts.some((attempt: any) => attempt.questionId === portuguese.id && attempt.language === "pt-BR"));
}
