// A study bank the size of a few years of use, as plain SQL that runs both in
// node:sqlite and in a local D1. Every row comes from a counter, so two runs
// always produce the same data and measurements can be compared.

export type StudySize = { disciplines: number; questions: number; attempts: number; simulations: number };

export const LARGE_BANK: StudySize = { disciplines: 6, questions: 3000, attempts: 20000, simulations: 120 };

const series = (count: number) => `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${count})`;
const pick = (values: string[], expression: string) =>
  `CASE ${expression} % ${values.length} ${values.map((value, index) => `WHEN ${index} THEN '${value}'`).join(" ")} END`;

/** Statements in dependency order; run them one by one on an empty, migrated database. */
export function studyDataSql({ disciplines, questions, attempts, simulations }: StudySize): string[] {
  const days = (expression: string) => `datetime('now', '-' || (${expression}) || ' minutes')`;
  const perExam = 30;
  return [
    `${series(disciplines)} INSERT INTO disciplines (id, name, slug, normalized_name, sort_order) SELECT i, 'Disciplina ' || i, 'disciplina-' || i, 'disciplina ' || i, i FROM n`,
    `${series(90)} INSERT INTO topics (id, discipline_id, name, normalized_name, sort_order) SELECT i, 1 + i % ${disciplines}, 'Assunto ' || i, 'assunto ' || i, i FROM n`,
    `${series(270)} INSERT INTO subtopics (id, topic_id, name, normalized_name, sort_order) SELECT i, 1 + i % 90, 'Subassunto ' || i, 'subassunto ' || i, i FROM n`,
    `${series(100)} INSERT INTO catalog_entities (id, kind, name, normalized_name, sort_order) SELECT i, ${pick(["board", "organization", "contest", "role", "difficulty"], "i")}, 'Cadastro ' || i, 'cadastro ' || i, i FROM n`,
    `${series(60)} INSERT INTO base_texts (id, title, content) SELECT i, 'Texto ' || i, replace(hex(zeroblob(600)), '00', 'texto ') FROM n`,
    `${series(questions)} INSERT INTO questions (id, statement, base_text_id, discipline_id, topic_id, subtopic_id, subtopic, answer_key, comment, board_id, organization_id, contest_id, role_id, difficulty_id, year, source_type, status, classification_method, classification_review_required, created_at, updated_at)
      SELECT i, 'Enunciado ' || i || ' ' || replace(hex(zeroblob(120)), '00', 'palavra '), CASE WHEN i % 10 = 0 THEN 1 + i % 60 END,
        1 + (1 + i % 90) % ${disciplines}, 1 + i % 90, 1 + i % 270, 'Subassunto ' || (1 + i % 270), substr('ABCDE', 1 + i % 5, 1), CASE WHEN i % 3 = 0 THEN 'Comentário ' || i END,
        5 * (1 + i % 19), 5 * (i % 19) + 1, 5 * (i % 19) + 2, 5 * (i % 19) + 3, 5 * (i % 19) + 4, 2010 + i % 16,
        ${pick(["Oficial", "Manual", "Material externo"], "i")}, CASE WHEN i % 50 = 0 THEN 'Anulada' ELSE 'Ativa' END,
        CASE WHEN i % 7 = 0 THEN 'Automática' ELSE 'Manual' END, i % 20 = 0, ${days(`(${questions} - i) * 300`)}, ${days(`(${questions} - i) * 200`)} FROM n`,
    `${series(questions * 5)} INSERT INTO question_options (question_id, label, content, position) SELECT 1 + (i - 1) / 5, substr('ABCDE', 1 + (i - 1) % 5, 1), 'Alternativa ' || i, (i - 1) % 5 FROM n`,
    `${series(simulations)} INSERT INTO simulations (id, title, status, total_questions, correct_count, gross_percent, mastery_percent, created_at) SELECT i, 'Simulado ' || i, CASE WHEN i % 10 = 0 THEN 'Em andamento' ELSE 'Finalizado' END, ${perExam}, 20, 66, 60, ${days(`(${simulations} - i) * 7000`)} FROM n`,
    `${series(simulations * perExam)} INSERT INTO simulation_questions (simulation_id, question_id, position, selected_option, confidence, answered_at) SELECT 1 + (i - 1) / ${perExam}, 1 + (i * 7) % ${questions}, (i - 1) % ${perExam}, 'A', 'Seguro', ${days("i")} FROM n`,
    `${series(attempts)} INSERT INTO attempts (question_id, selected_option, confidence, result, is_correct, session_type, answered_at)
      SELECT 1 + (i * 13) % ${questions}, 'A', ${pick(["Seguro", "Seguro", "Dúvida", "Chute", "Seguro"], "i")}, ${pick(["ACERTO SEGURO", "ERRO", "ACERTO COM DÚVIDA", "ACERTO POR CHUTE", "ACERTO SEGURO"], "i")}, i % 5 <> 1,
        ${pick(["Estudo", "Caderno", "Revisão recomendada"], "i")}, ${days(`(${attempts} - i) * 40`)} FROM n`,
    `${series(Math.floor(questions / 20))} INSERT INTO question_review_marks (question_id) SELECT i * 20 FROM n`,
    `${series(Math.floor(questions / 10))} INSERT INTO media_assets (question_id, object_key, original_name, mime_type, size_bytes) SELECT i * 10, 'questions/' || i, 'figura.png', 'image/png', 1000 FROM n`,
    `${series(30)} INSERT INTO imports (id, original_name, file_type, size, status, detected_question_count, is_finalized) SELECT i, 'prova-' || i || '.txt', 'text/plain', 1000, 'Concluída', 40, i > 2 FROM n`,
    `${series(1200)} INSERT INTO import_candidates (import_id, statement, review_state) SELECT 1 + (i - 1) / 40, 'Candidata ' || i, ${pick(["Pendente", "Revisada", "Importada"], "i")} FROM n`,
    `${series(40)} INSERT INTO access_log (country, browser) SELECT 'BR', 'Chrome 143 · Windows' FROM n`,
  ];
}
