import { NextRequest, NextResponse } from "next/server";
import { getD1 } from "@/db";
import { ensureDefaultDisciplines } from "@/db/defaults";
import { entityImpact, deleteEntity } from "@/lib/server/deletion";
import {
  cleanEntityName,
  entityLabels,
  normalizeEntityName,
  slugifyEntity,
  type EntityKind,
} from "@/lib/entities";

export const dynamic = "force-dynamic";

const catalogColumns = {
  board: ["board_id", "board"],
  organization: ["organization_id", "organization"],
  contest: ["contest_id", "contest"],
  role: ["role_id", "role"],
  difficulty: ["difficulty_id", "difficulty"],
} as const;

export function validKind(value: unknown): value is EntityKind {
  return ["discipline", "topic", "subtopic", "board", "organization", "contest", "role", "difficulty"].includes(String(value));
}

type ExistingEntity = { id: number; name: string; active: number; sortOrder: number; parentId?: number | null };
async function entityExists(kind: EntityKind, id: number) {
  const db = getD1();
  if (kind === "discipline") return db.prepare("SELECT id, name, active, sort_order AS sortOrder FROM disciplines WHERE id = ?").bind(id).first<ExistingEntity>();
  if (kind === "topic") return db.prepare("SELECT id, name, active, sort_order AS sortOrder, discipline_id AS parentId FROM topics WHERE id = ?").bind(id).first<ExistingEntity>();
  if (kind === "subtopic") return db.prepare("SELECT id, name, active, sort_order AS sortOrder, topic_id AS parentId FROM subtopics WHERE id = ?").bind(id).first<ExistingEntity>();
  return db.prepare("SELECT id, name, active, sort_order AS sortOrder FROM catalog_entities WHERE id = ? AND kind = ?").bind(id, kind).first<ExistingEntity>();
}

const MAX_SORT_ORDER = 100_000;
/** Ceiling of each catalog list; far above what a person registers by hand. */
const MAX_LISTED = 5000;

/** `id` and `related`: rows that point to each entry, added up once instead of once per entry. */
function related(sources: string[]) {
  return `(SELECT id, SUM(n) AS related FROM (${sources.map((source) => {
    const [table, column] = source.split(".");
    return `SELECT ${column} AS id, COUNT(*) AS n FROM ${table} WHERE ${column} IS NOT NULL GROUP BY ${column}`;
  }).join(" UNION ALL ")}) GROUP BY id)`;
}

/** Rows of a table that point to each catalog entry. D1 accepts at most 5 terms in a compound SELECT. */
const relatedCatalogs = (table: string) => `(${Object.entries(catalogColumns).map(([kind, [column]]) =>
  `SELECT '${kind}' AS kind, ${column} AS id, COUNT(*) AS n FROM ${table} WHERE ${column} IS NOT NULL GROUP BY ${column}`).join(" UNION ALL ")})`;

export async function GET(request: NextRequest) {
  try {
    if(request.nextUrl.searchParams.get("impact")==="1"){
      const kind=request.nextUrl.searchParams.get("kind"),id=Number(request.nextUrl.searchParams.get("id"));
      if(!validKind(kind))return NextResponse.json({error:"Categoria inválida."},{status:400});
      const impact=await entityImpact(kind,id);
      return impact?NextResponse.json({impact}):NextResponse.json({error:"Entidade não encontrada."},{status:404});
    }
    await ensureDefaultDisciplines();
    const db = getD1();
    const [disciplines, topics, subtopics, catalogs, imports, logCount] = await db.batch([
      db.prepare(`SELECT d.id, 'discipline' AS kind, d.name, d.normalized_name AS normalizedName,
        d.active, d.sort_order AS sortOrder, NULL AS parentId, NULL AS parentName,
        COALESCE(r.related, 0) AS relatedCount
        FROM disciplines d LEFT JOIN ${related(["questions.discipline_id", "import_candidates.discipline_id", "topics.discipline_id"])} r ON r.id=d.id
        ORDER BY d.sort_order, d.name LIMIT ${MAX_LISTED}`),
      db.prepare(`SELECT t.id, 'topic' AS kind, t.name, t.normalized_name AS normalizedName,
        t.active, t.sort_order AS sortOrder, t.discipline_id AS parentId, d.name AS parentName,
        COALESCE(r.related, 0) AS relatedCount
        FROM topics t JOIN disciplines d ON d.id=t.discipline_id
        LEFT JOIN ${related(["questions.topic_id", "import_candidates.topic_id", "subtopics.topic_id"])} r ON r.id=t.id
        ORDER BY d.name, t.sort_order, t.name LIMIT ${MAX_LISTED}`),
      db.prepare(`SELECT s.id, 'subtopic' AS kind, s.name, s.normalized_name AS normalizedName,
        s.active, s.sort_order AS sortOrder, s.topic_id AS parentId,
        d.name || ' → ' || t.name AS parentName,
        COALESCE(r.related, 0) AS relatedCount
        FROM subtopics s JOIN topics t ON t.id=s.topic_id JOIN disciplines d ON d.id=t.discipline_id
        LEFT JOIN ${related(["questions.subtopic_id", "import_candidates.subtopic_id"])} r ON r.id=s.id
        ORDER BY d.name, t.name, s.sort_order, s.name LIMIT ${MAX_LISTED}`),
      db.prepare(`SELECT e.id, e.kind, e.name, e.normalized_name AS normalizedName,
        e.active, e.sort_order AS sortOrder, NULL AS parentId, NULL AS parentName,
        COALESCE(q.n, 0) + COALESCE(c.n, 0) AS relatedCount
        FROM catalog_entities e
        LEFT JOIN ${relatedCatalogs("questions")} q ON q.kind=e.kind AND q.id=e.id
        LEFT JOIN ${relatedCatalogs("import_candidates")} c ON c.kind=e.kind AND c.id=e.id
        ORDER BY e.kind, e.sort_order, e.name LIMIT ${MAX_LISTED}`),
      db.prepare(`SELECT id, original_name AS originalName, status, detected_question_count AS candidateCount,
        imported_at AS importedAt, updated_at AS updatedAt,
        COALESCE(NULLIF(last_activity_at,''), updated_at) AS lastActivityAt,
        (SELECT COUNT(*) FROM import_candidates c WHERE c.import_id=imports.id AND c.review_state='Importada') AS confirmedCount
        FROM imports WHERE is_finalized=0 AND status NOT IN ('Importado','Efetivada')
        ORDER BY imported_at DESC LIMIT 100`),
      db.prepare("SELECT COUNT(*) AS count FROM technical_logs"),
    ]);
    return NextResponse.json({
      entities: [...(disciplines.results ?? []), ...(topics.results ?? []), ...(subtopics.results ?? []), ...(catalogs.results ?? [])],
      temporaryImports: imports.results ?? [],
      technicalLogCount: Number((logCount.results?.[0] as { count?: number } | undefined)?.count ?? 0),
    });
  } catch (error) {
    console.error("settings_entities_load_failed", error);
    return NextResponse.json({ error: "Não foi possível carregar as configurações." }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureDefaultDisciplines();
    const body = (await request.json()) as Record<string, unknown>;
    if (!validKind(body.kind)) return NextResponse.json({ error: "Categoria inválida." }, { status: 400 });
    const kind = body.kind;
    const name = cleanEntityName(body.name);
    const normalized = normalizeEntityName(name);
    const parentId = Number(body.parentId || 0);
    if (name.length < 2 || !normalized) return NextResponse.json({ error: "Informe um nome válido." }, { status: 400 });
    const db = getD1();
    if (kind === "topic" && (!parentId || !await db.prepare("SELECT id FROM disciplines WHERE id=? AND active=1").bind(parentId).first()))
      return NextResponse.json({error:"Selecione uma disciplina ativa antes de criar o assunto."},{status:400});
    if (kind === "subtopic" && (!parentId || !await db.prepare("SELECT t.id FROM topics t JOIN disciplines d ON d.id=t.discipline_id WHERE t.id=? AND t.active=1 AND d.active=1").bind(parentId).first()))
      return NextResponse.json({error:"Selecione um assunto ativo da disciplina antes de criar o subassunto."},{status:400});
    let existing: unknown;
    if (kind === "discipline") existing = await db.prepare("SELECT id FROM disciplines WHERE normalized_name=? OR slug=?").bind(normalized, slugifyEntity(name)).first();
    else if (kind === "topic") existing = parentId ? await db.prepare("SELECT id FROM topics WHERE discipline_id=? AND normalized_name=?").bind(parentId, normalized).first() : true;
    else if (kind === "subtopic") existing = parentId ? await db.prepare("SELECT id FROM subtopics WHERE topic_id=? AND normalized_name=?").bind(parentId, normalized).first() : true;
    else existing = await db.prepare("SELECT id FROM catalog_entities WHERE kind=? AND normalized_name=?").bind(kind, normalized).first();
    if (existing) return NextResponse.json({ error: parentId ? "Já existe uma entidade cadastrada com este nome." : kind === "topic" || kind === "subtopic" ? "Escolha a entidade superior." : "Já existe uma entidade cadastrada com este nome." }, { status: 409 });
    let entity;
    if (kind === "discipline") {
      entity = await db.prepare("INSERT INTO disciplines (name,slug,normalized_name,updated_at) VALUES (?,?,?,CURRENT_TIMESTAMP) RETURNING id,name").bind(name, slugifyEntity(name), normalized).first();
    } else if (kind === "topic") {
      entity = await db.prepare("INSERT INTO topics (discipline_id,name,normalized_name,updated_at) VALUES (?,?,?,CURRENT_TIMESTAMP) RETURNING id,name").bind(parentId, name, normalized).first();
    } else if (kind === "subtopic") {
      entity = await db.prepare("INSERT INTO subtopics (topic_id,name,normalized_name) VALUES (?,?,?) RETURNING id,name").bind(parentId, name, normalized).first();
    } else {
      entity = await db.prepare("INSERT INTO catalog_entities (kind,name,normalized_name) VALUES (?,?,?) RETURNING id,name").bind(kind, name, normalized).first();
    }
    await db.prepare("INSERT INTO technical_logs (category,message,metadata) VALUES ('Configuração',?,?)").bind(`${entityLabels[kind]} criada.`, JSON.stringify({ kind, id: entity?.id })).run();
    return NextResponse.json({ entity }, { status: 201 });
  } catch (error) {
    console.error("settings_entity_create_failed", error);
    return NextResponse.json({ error: "Não foi possível criar a entidade." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    if (!validKind(body.kind)) return NextResponse.json({ error: "Categoria inválida." }, { status: 400 });
    const kind = body.kind;
    const id = Number(body.id || 0);
    const action = String(body.action || "update");
    const source = id ? await entityExists(kind, id) : null;
    if (!source) return NextResponse.json({ error: "Entidade não encontrada." }, { status: 404 });
    const db = getD1();

    if (action === "toggle") {
      const active = body.active ? 1 : 0;
      const table = kind === "discipline" ? "disciplines" : kind === "topic" ? "topics" : kind === "subtopic" ? "subtopics" : "catalog_entities";
      await db.prepare(`UPDATE ${table} SET active=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`).bind(active, id).run();
      return NextResponse.json({ ok: true });
    }

    if (action === "merge") {
      const targetId = Number(body.targetId || 0);
      const target = targetId && targetId !== id ? await entityExists(kind, targetId) : null;
      if (!target) return NextResponse.json({ error: "Escolha uma entidade de destino válida." }, { status: 400 });
      const statements: D1PreparedStatement[] = [];
      if (kind === "discipline") {
        // Both trees in one batch, however many topics there are (D1 allows 50 queries per invocation).
        const [topicRows, subtopicRows] = await db.batch<{id:number;parentId:number;normalized_name:string}>([
          db.prepare("SELECT id,discipline_id AS parentId,normalized_name FROM topics WHERE discipline_id IN (?,?)").bind(id, targetId),
          db.prepare("SELECT s.id,s.topic_id AS parentId,s.normalized_name FROM subtopics s JOIN topics t ON t.id=s.topic_id WHERE t.discipline_id IN (?,?)").bind(id, targetId),
        ]);
        const topics = topicRows.results ?? [], subtopics = subtopicRows.results ?? [];
        for (const topic of topics.filter((entry) => Number(entry.parentId) === id)) {
          const equivalent = topics.find((entry) => Number(entry.parentId) === targetId && entry.normalized_name === topic.normalized_name);
          if (equivalent) {
            for (const child of subtopics.filter((entry) => entry.parentId === topic.id)) {
              const targetChild = subtopics.find((entry) => entry.parentId === equivalent.id && entry.normalized_name === child.normalized_name);
              if (targetChild) {
                statements.push(db.prepare("UPDATE questions SET subtopic_id=? WHERE subtopic_id=?").bind(targetChild.id, child.id));
                statements.push(db.prepare("UPDATE import_candidates SET subtopic_id=? WHERE subtopic_id=?").bind(targetChild.id, child.id));
                statements.push(db.prepare("DELETE FROM subtopics WHERE id=?").bind(child.id));
              } else statements.push(db.prepare("UPDATE subtopics SET topic_id=? WHERE id=?").bind(equivalent.id, child.id));
            }
            statements.push(db.prepare("UPDATE questions SET topic_id=? WHERE topic_id=?").bind(equivalent.id, topic.id));
            statements.push(db.prepare("UPDATE import_candidates SET topic_id=? WHERE topic_id=?").bind(equivalent.id, topic.id));
            statements.push(db.prepare("DELETE FROM topics WHERE id=?").bind(topic.id));
          } else statements.push(db.prepare("UPDATE topics SET discipline_id=? WHERE id=?").bind(targetId, topic.id));
        }
        statements.push(db.prepare("UPDATE questions SET discipline_id=? WHERE discipline_id=?").bind(targetId, id));
        statements.push(db.prepare("UPDATE import_candidates SET discipline_id=? WHERE discipline_id=?").bind(targetId, id));
        statements.push(db.prepare("DELETE FROM disciplines WHERE id=?").bind(id));
      } else if (kind === "topic") {
        const parent = await db.prepare("SELECT discipline_id FROM topics WHERE id=?").bind(targetId).first<{discipline_id:number}>();
        const children = (await db.prepare("SELECT id,name,topic_id AS parentId,normalized_name FROM subtopics WHERE topic_id IN (?,?)").bind(id, targetId).all<{id:number;name:string;parentId:number;normalized_name:string}>()).results ?? [];
        for (const child of children.filter((entry) => Number(entry.parentId) === id)) {
          const equivalent = children.find((entry) => Number(entry.parentId) === targetId && entry.normalized_name === child.normalized_name);
          if(equivalent) {
            statements.push(db.prepare("UPDATE questions SET subtopic_id=?,subtopic=? WHERE subtopic_id=?").bind(equivalent.id,equivalent.name,child.id));
            statements.push(db.prepare("UPDATE import_candidates SET subtopic_id=?,subtopic=? WHERE subtopic_id=?").bind(equivalent.id,equivalent.name,child.id));
            statements.push(db.prepare("DELETE FROM subtopics WHERE id=?").bind(child.id));
          } else statements.push(db.prepare("UPDATE subtopics SET topic_id=? WHERE id=?").bind(targetId,child.id));
        }
        statements.push(db.prepare("UPDATE questions SET discipline_id=?,topic_id=? WHERE topic_id=?").bind(parent!.discipline_id,targetId,id));
        statements.push(db.prepare("UPDATE import_candidates SET discipline_id=?,topic_id=?,topic_name=? WHERE topic_id=?").bind(parent!.discipline_id,targetId,target.name,id));
        statements.push(db.prepare("DELETE FROM topics WHERE id=?").bind(id));
      } else if (kind === "subtopic") {
        const parent = await db.prepare("SELECT s.topic_id,t.discipline_id,t.name FROM subtopics s JOIN topics t ON t.id=s.topic_id WHERE s.id=?").bind(targetId).first<{topic_id:number;discipline_id:number;name:string}>();
        statements.push(db.prepare("UPDATE questions SET discipline_id=?,topic_id=?,subtopic_id=?,subtopic=? WHERE subtopic_id=?").bind(parent!.discipline_id,parent!.topic_id,targetId,target.name,id));
        statements.push(db.prepare("UPDATE import_candidates SET discipline_id=?,topic_id=?,topic_name=?,subtopic_id=?,subtopic=? WHERE subtopic_id=?").bind(parent!.discipline_id,parent!.topic_id,parent!.name,targetId,target.name,id));
        statements.push(db.prepare("DELETE FROM subtopics WHERE id=?").bind(id));
      } else {
        const [fk, legacy] = catalogColumns[kind];
        statements.push(db.prepare(`UPDATE questions SET ${fk}=?, ${legacy}=? WHERE ${fk}=?`).bind(targetId, target.name, id));
        statements.push(db.prepare(`UPDATE import_candidates SET ${fk}=?, ${legacy}=? WHERE ${fk}=?`).bind(targetId, target.name, id));
        statements.push(db.prepare("DELETE FROM catalog_entities WHERE id=?").bind(id));
      }
      statements.push(db.prepare("INSERT INTO technical_logs (category,message,metadata) VALUES ('Configuração','Entidades mescladas.',?)").bind(JSON.stringify({ kind, sourceId: id, targetId })));
      await db.batch(statements);
      return NextResponse.json({ ok: true, message: "Entidades mescladas." });
    }

    if (action !== "update") return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
    // Full edit in one operation: name, status, display order and, for topics and subtopics, the parent.
    // Omitted fields keep their current value (an older client that only renames does not reset order or status).
    const name = cleanEntityName(body.name ?? source.name);
    const normalized = normalizeEntityName(name);
    if (name.length < 2 || !normalized) return NextResponse.json({ error: "Informe um nome válido, com pelo menos 2 caracteres." }, { status: 400 });
    const sortOrder = body.sortOrder === undefined ? Number(source.sortOrder ?? 0) : Number(body.sortOrder);
    if (!Number.isSafeInteger(sortOrder) || sortOrder < 0 || sortOrder > MAX_SORT_ORDER) return NextResponse.json({ error: `A ordem de exibição deve ser um número inteiro entre 0 e ${MAX_SORT_ORDER}.` }, { status: 400 });
    if (body.active !== undefined && typeof body.active !== "boolean" && body.active !== 0 && body.active !== 1) return NextResponse.json({ error: "Status inválido." }, { status: 400 });
    const active = body.active === undefined ? (source.active ? 1 : 0) : body.active ? 1 : 0;
    const currentParent = Number(source.parentId || 0);
    const parentId = kind === "topic" || kind === "subtopic" ? (body.parentId === undefined || body.parentId === null || body.parentId === "" ? currentParent : Number(body.parentId)) : 0;
    const parentChanged = (kind === "topic" || kind === "subtopic") && parentId !== currentParent;
    if ((kind === "topic" || kind === "subtopic") && (!Number.isSafeInteger(parentId) || parentId < 1)) return NextResponse.json({ error: kind === "topic" ? "Selecione a disciplina do assunto." : "Selecione o assunto do subassunto." }, { status: 400 });
    let topicParent: { discipline_id: number; name: string; active: number; disciplineActive: number } | null = null;
    if (kind === "topic") {
      const discipline = await db.prepare("SELECT id, active FROM disciplines WHERE id=?").bind(parentId).first<{ id: number; active: number }>();
      if (!discipline || (parentChanged && !discipline.active)) return NextResponse.json({ error: "Selecione uma disciplina ativa para o assunto." }, { status: 400 });
    } else if (kind === "subtopic") {
      topicParent = await db.prepare("SELECT t.discipline_id, t.name, t.active, d.active AS disciplineActive FROM topics t JOIN disciplines d ON d.id=t.discipline_id WHERE t.id=?").bind(parentId).first();
      if (!topicParent || (parentChanged && (!topicParent.active || !topicParent.disciplineActive))) return NextResponse.json({ error: "Selecione um assunto ativo, de uma disciplina ativa, para o subassunto." }, { status: 400 });
    }
    let duplicate: unknown;
    if (kind === "discipline") duplicate = await db.prepare("SELECT id FROM disciplines WHERE (normalized_name=? OR slug=?) AND id<>?").bind(normalized, slugifyEntity(name), id).first();
    else if (kind === "topic") duplicate = await db.prepare("SELECT id FROM topics WHERE discipline_id=? AND normalized_name=? AND id<>?").bind(parentId, normalized, id).first();
    else if (kind === "subtopic") duplicate = await db.prepare("SELECT id FROM subtopics WHERE topic_id=? AND normalized_name=? AND id<>?").bind(parentId, normalized, id).first();
    else duplicate = await db.prepare("SELECT id FROM catalog_entities WHERE kind=? AND normalized_name=? AND id<>?").bind(kind, normalized, id).first();
    if (duplicate) return NextResponse.json({ error: kind === "topic" ? "Já existe um assunto com este nome nesta disciplina." : kind === "subtopic" ? "Já existe um subassunto com este nome neste assunto." : "Já existe uma entidade cadastrada com este nome." }, { status: 409 });
    const statements: D1PreparedStatement[] = [];
    // Indexes of the statements that move questions, to report how many were updated.
    const questionMoves: number[] = [];
    if (kind === "discipline") {
      statements.push(db.prepare("UPDATE disciplines SET name=?,slug=?,normalized_name=?,active=?,sort_order=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(name, slugifyEntity(name), normalized, active, sortOrder, id));
    } else if (kind === "topic") {
      const children = "SELECT id FROM subtopics WHERE topic_id=?";
      statements.push(db.prepare("UPDATE topics SET discipline_id=?,name=?,normalized_name=?,active=?,sort_order=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(parentId, name, normalized, active, sortOrder, id));
      // Subtopics follow the topic through the topic_id FK; questions and candidates get the new discipline
      // (including those linked only through the subtopic) so discipline, topic and subtopic never disagree.
      questionMoves.push(statements.push(db.prepare("UPDATE questions SET discipline_id=?,updated_at=CURRENT_TIMESTAMP WHERE topic_id=? AND discipline_id<>?").bind(parentId, id, parentId)) - 1);
      questionMoves.push(statements.push(db.prepare(`UPDATE questions SET discipline_id=?,topic_id=?,updated_at=CURRENT_TIMESTAMP WHERE subtopic_id IN (${children}) AND (topic_id IS NULL OR topic_id<>? OR discipline_id<>?)`).bind(parentId, id, id, id, parentId)) - 1);
      statements.push(db.prepare("UPDATE import_candidates SET discipline_id=?,topic_name=?,updated_at=CURRENT_TIMESTAMP WHERE topic_id=?").bind(parentId, name, id));
      statements.push(db.prepare(`UPDATE import_candidates SET discipline_id=?,topic_id=?,topic_name=?,updated_at=CURRENT_TIMESTAMP WHERE subtopic_id IN (${children}) AND (topic_id IS NULL OR topic_id<>?)`).bind(parentId, id, name, id, id));
    } else if (kind === "subtopic") {
      statements.push(db.prepare("UPDATE subtopics SET topic_id=?,name=?,normalized_name=?,active=?,sort_order=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(parentId, name, normalized, active, sortOrder, id));
      questionMoves.push(statements.push(db.prepare("UPDATE questions SET discipline_id=?,topic_id=?,subtopic=?,updated_at=CURRENT_TIMESTAMP WHERE subtopic_id=?").bind(topicParent!.discipline_id, parentId, name, id)) - 1);
      statements.push(db.prepare("UPDATE import_candidates SET discipline_id=?,topic_id=?,topic_name=?,subtopic=?,updated_at=CURRENT_TIMESTAMP WHERE subtopic_id=?").bind(topicParent!.discipline_id, parentId, topicParent!.name, name, id));
    } else {
      const [fk, legacy] = catalogColumns[kind];
      statements.push(db.prepare("UPDATE catalog_entities SET name=?,normalized_name=?,active=?,sort_order=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND kind=?").bind(name, normalized, active, sortOrder, id, kind));
      statements.push(db.prepare(`UPDATE questions SET ${legacy}=? WHERE ${fk}=?`).bind(name, id));
      statements.push(db.prepare(`UPDATE import_candidates SET ${legacy}=? WHERE ${fk}=?`).bind(name, id));
    }
    statements.push(db.prepare("INSERT INTO technical_logs (category,message,metadata) VALUES ('Configuração',?,?)").bind("Cadastro atualizado.", JSON.stringify({ kind, id, parentChanged })));
    const results = await db.batch(statements);
    const movedQuestions = parentChanged ? questionMoves.reduce((total, index) => total + Number(results[index]?.meta?.changes ?? 0), 0) : 0;
    return NextResponse.json({ ok: true, parentChanged, movedQuestions, message: parentChanged ? `Cadastro atualizado; ${movedQuestions} questão(ões) acompanharam a nova hierarquia.` : "Cadastro atualizado." });
  } catch (error) {
    console.error("settings_entity_update_failed", error);
    return NextResponse.json({ error: "Não foi possível atualizar a entidade sem comprometer os relacionamentos." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const kindValue = request.nextUrl.searchParams.get("kind");
    const id = Number(request.nextUrl.searchParams.get("id") || 0);
    if (!validKind(kindValue)) return NextResponse.json({ error: "Categoria inválida." }, { status: 400 });
    const result=await deleteEntity(kindValue,id,request.nextUrl.searchParams.get("permanent")==="1");
    if(result.blocked)return NextResponse.json({error:"Confira os relacionamentos antes de excluir permanentemente.",impact:result.impact},{status:409});
    const unlinked=result.unlinkedQuestions;
    return NextResponse.json({ ok: true, unlinkedQuestions: unlinked, message: unlinked ? `Cadastro excluído; ${unlinked} questão(ões) desvinculada(s), nenhuma apagada.` : "Cadastro excluído." });
  } catch (error) {
    if (error instanceof Error && error.message === "Entidade não encontrada.") return NextResponse.json({ error: error.message }, { status: 404 });
    console.error("settings_entity_delete_failed", error);
    return NextResponse.json({ error: "A exclusão não foi concluída. Se havia imagens, consulte os relacionamentos antes de tentar novamente." }, { status: 500 });
  }
}
