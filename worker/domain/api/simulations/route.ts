import { NextRequest, NextResponse } from "next/server";
import { TIMER_MODES } from "@/lib/canonical-values";
import { getD1 } from "@/db";
import { listSimulations } from "@/lib/server/simulations";
import { balancedCounts,selectedIds } from "@/lib/study-selection";
import { parseQuestionLanguages } from "@/lib/question-language";

export const dynamic = "force-dynamic";

type Allocation = { disciplineId: number; topicId:number|null; subtopicId:number|null; quantity: number };
type SimulationFilters = {
  languages?: string[];
  sourceMode?: string;
  boardIds?: number[];
  organizationIds?: number[];
  contestIds?: number[];
  roleIds?: number[];
  difficultyIds?: number[];
  years?: number[];
  neverAnswered?: boolean;
  previouslyWrong?: boolean;
  answeredOnly?: boolean;
  markedReview?: boolean;
  withComment?: boolean;
  classifiedOnly?: boolean;
  excludeAnnulled?: boolean;
};

type SimulationRequest = {
  mode?: "automatic" | "custom";
  disciplineIds?: unknown[];
  quantity?: unknown;
  allocations?: Array<{ disciplineId?: unknown; topicId?:unknown; subtopicId?:unknown; quantity?: unknown }>;
  filters?: SimulationFilters;
  allowPartial?: boolean;
  /** Answers with the availability and saves nothing. */
  checkOnly?: boolean;
  timerMode?: string;
  timeLimitSeconds?: number;
  title?: string;
};

function clean(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** Conditions for the questions of the given subjects that the filters accept. */
function eligibility(filters: SimulationFilters, disciplineIds: number[]) {
  const conditions = ["q.discipline_id IN (SELECT value FROM json_each(?))", "q.answer_key IS NOT NULL", "q.status != 'Desatualizada'"];
  const bindings: string[] = [JSON.stringify(disciplineIds)];
  if (filters.excludeAnnulled !== false) conditions.push("q.status != 'Anulada'");
  if (filters.sourceMode === "official") {
    conditions.push("q.source_type = 'Oficial'");
  } else if (filters.sourceMode === "official-external") {
    conditions.push("q.source_type IN ('Oficial', 'Material externo')");
  }
  // JSON list (one parameter per filter): D1 accepts at most 100 parameters per query.
  for(const [column,ids] of [["board_id",filters.boardIds],["organization_id",filters.organizationIds],["contest_id",filters.contestIds],["role_id",filters.roleIds],["difficulty_id",filters.difficultyIds],["year",filters.years]] as const){
    if(ids?.length){conditions.push(`q.${column} IN (SELECT value FROM json_each(?))`);bindings.push(JSON.stringify(ids));}
  }
  if (filters.languages?.length) {
    conditions.push("q.language IN (SELECT value FROM json_each(?))");
    bindings.push(JSON.stringify(filters.languages));
  }
  if (filters.neverAnswered) {
    conditions.push("NOT EXISTS (SELECT 1 FROM attempts a WHERE a.question_id = q.id)");
  }
  if (filters.answeredOnly) {
    conditions.push("EXISTS (SELECT 1 FROM attempts a WHERE a.question_id = q.id)");
  }
  if (filters.previouslyWrong) {
    conditions.push("EXISTS (SELECT 1 FROM attempts a WHERE a.question_id = q.id AND a.result = 'ERRO')");
  }
  if (filters.markedReview) {
    conditions.push("EXISTS (SELECT 1 FROM question_review_marks m WHERE m.question_id = q.id)");
  }
  if (filters.withComment) {
    conditions.push("length(trim(COALESCE(q.comment, q.explanation, ''))) > 0");
  }
  if (filters.classifiedOnly) {
    conditions.push("q.classification_review_required = 0");
  }
  return { conditions, bindings };
}

export async function GET(request: NextRequest) {
  try {
    const limit = Number(request.nextUrl.searchParams.get("limit") || 50);
    const offset = Number(request.nextUrl.searchParams.get("offset") || 0);
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1) {
      return NextResponse.json({ error: "Paginação inválida." }, { status: 400 });
    }
    return NextResponse.json({ simulations: await listSimulations(limit, offset) });
  } catch (error) {
    console.error("simulations_load_failed", error);
    return NextResponse.json(
      { error: "Não foi possível carregar os simulados." },
      { status: 503 },
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as SimulationRequest;
    const filters = (body.filters || {}) as SimulationFilters;
    if (filters.neverAnswered && filters.answeredOnly) return NextResponse.json({ error: "Escolha apenas um filtro de histórico." }, { status: 400 });
    if (filters.languages !== undefined) {
      const languages = Array.isArray(filters.languages) ? parseQuestionLanguages(filters.languages.map(String)) : null;
      if (!languages) return NextResponse.json({ error: "Filtro de idioma inválido." }, { status: 400 });
      filters.languages = languages;
    }
    const db = getD1();
    for(const [key,kind] of [["boardIds","board"],["organizationIds","organization"],["contestIds","contest"],["roleIds","role"],["difficultyIds","difficulty"],["years","year"]] as const){
      const raw=filters[key];
      if(raw!==undefined){
        const ids=Array.isArray(raw)?selectedIds(raw.map(String)):null;
        if(!ids||kind==="year"&&ids.some((year)=>year<1000||year>9999))return NextResponse.json({error:"Seleção de filtros inválida."},{status:400});
        // One query per catalog kind, not per ID (D1 per-invocation query limit).
        if(kind!=="year"&&ids.length&&Number((await db.prepare("SELECT COUNT(*) AS n FROM catalog_entities WHERE kind=? AND active=1 AND id IN (SELECT value FROM json_each(?))").bind(kind,JSON.stringify(ids)).first<{n:number}>())?.n)!==ids.length)
          return NextResponse.json({error:"Um filtro de catálogo está inativo ou não existe."},{status:400});
        filters[key]=ids;
      }
    }
    const allocationMap = new Map<string, Allocation>();
    let inputAllocations = Array.isArray(body.allocations) ? body.allocations : [];
    if (body.mode === "automatic") {
      const selected = Array.isArray(body.disciplineIds) ? body.disciplineIds.map(Number) : [];
      if (selected.length > 100 || selected.some((id)=>!Number.isSafeInteger(id)||id<1) || new Set(selected).size!==selected.length)
        return NextResponse.json({error:"Seleção de disciplinas inválida."},{status:400});
      const active = await db.prepare("SELECT id,name FROM disciplines WHERE active=1 ORDER BY sort_order,name").all<{id:number;name:string}>();
      const disciplines = (active.results??[]).filter((entry)=>!selected.length||selected.includes(Number(entry.id)));
      if (!disciplines.length || (selected.length && disciplines.length!==selected.length))
        return NextResponse.json({error:"Uma disciplina selecionada está inativa ou não existe."},{status:400});
      const {conditions,bindings}=eligibility(filters,disciplines.map((entry)=>Number(entry.id)));
      const counted=await db.prepare(`SELECT q.discipline_id AS disciplineId,COUNT(*) AS total FROM questions q WHERE ${conditions.join(" AND ")} GROUP BY q.discipline_id`).bind(...bindings).all<{disciplineId:number;total:number}>();
      const totals=new Map((counted.results??[]).map((row)=>[Number(row.disciplineId),Number(row.total)]));
      const availability=disciplines.map((entry)=>totals.get(Number(entry.id))??0);
      const desired=Number(body.quantity);
      const counts=balancedCounts(availability,desired);
      if (!counts) return NextResponse.json({error:"Há menos questões disponíveis que a quantidade solicitada.",insufficient:disciplines.map((entry,index)=>({disciplineId:Number(entry.id),disciplineName:entry.name,quantity:Math.ceil(desired/disciplines.length),available:availability[index]})).filter((entry)=>entry.available<entry.quantity),available:availability.reduce((n,v)=>n+v,0)},{status:409});
      inputAllocations=disciplines.flatMap((entry,index)=>counts[index]?[{disciplineId:Number(entry.id),topicId:null,subtopicId:null,quantity:counts[index]}]:[]);
    } else if (body.mode && body.mode!=="custom") return NextResponse.json({error:"Modo de simulado inválido."},{status:400});
    for (const entry of inputAllocations) {
      const disciplineId = Number(entry.disciplineId);
      const topicId=Number(entry.topicId)||null;
      const subtopicId=Number(entry.subtopicId)||null;
      const quantity = Math.floor(Number(entry.quantity));
      if (disciplineId > 0 && quantity > 0) {
        const key=`${disciplineId}:${topicId||0}:${subtopicId||0}`;
        const previous=allocationMap.get(key);
        allocationMap.set(key,{disciplineId,topicId,subtopicId,quantity:(previous?.quantity||0)+quantity});
      }
    }
    const allocations: Allocation[] = [...allocationMap.values()];
    const requestedTotal = allocations.reduce((sum, item) => sum + item.quantity, 0);
    if (!allocations.length || requestedTotal > 100) {
      return NextResponse.json(
        { error: "Defina entre 1 e 100 questões distribuídas por disciplina." },
        { status: 400 },
      );
    }

    // A fixed number of queries however many scopes were asked for (D1 allows 50 per invocation): the
    // catalog entries in one batch, then every eligible question once, already in the order of the draw.
    const idList = (values: Array<number | null>) => JSON.stringify([...new Set(values.filter(Boolean))]);
    const disciplineIds = [...new Set(allocations.map((entry) => entry.disciplineId))];
    const { conditions, bindings } = eligibility(filters, disciplineIds);
    const [disciplineRows, topicRows, subtopicRows, eligibleRows] = await db.batch<Record<string, unknown>>([
      db.prepare("SELECT id,name FROM disciplines WHERE active=1 AND id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(disciplineIds)),
      db.prepare("SELECT id,discipline_id AS disciplineId FROM topics WHERE active=1 AND id IN (SELECT value FROM json_each(?))").bind(idList(allocations.map((entry) => entry.topicId))),
      db.prepare("SELECT s.id,t.discipline_id AS disciplineId,t.id AS topicId FROM subtopics s JOIN topics t ON t.id=s.topic_id WHERE s.active=1 AND t.active=1 AND s.id IN (SELECT value FROM json_each(?))").bind(idList(allocations.map((entry) => entry.subtopicId))),
      db.prepare(`
        SELECT q.id, q.discipline_id AS disciplineId, q.topic_id AS topicId, q.subtopic_id AS subtopicId
        FROM questions q
        WHERE ${conditions.join(" AND ")}
        ORDER BY EXISTS (SELECT 1 FROM attempts a WHERE a.question_id = q.id), RANDOM()
      `).bind(...bindings),
    ]);
    const byId = (result: D1Result<Record<string, unknown>>) => new Map((result.results ?? []).map((row) => [Number(row.id), row]));
    const disciplinesById = byId(disciplineRows), topicsById = byId(topicRows), subtopicsById = byId(subtopicRows);

    const availability: Array<Allocation & { available: number; disciplineName: string }> = [];
    const selected: Array<{ questionId: number; disciplineId: number }> = [];
    let eligible = eligibleRows.results ?? [];
    for (const allocation of allocations) {
      const { disciplineId, topicId, subtopicId, quantity } = allocation;
      const subtopic = subtopicId ? subtopicsById.get(subtopicId) : null;
      if (subtopicId && (!subtopic || Number(subtopic.disciplineId) !== disciplineId || Number(subtopic.topicId) !== topicId)) return NextResponse.json({error:"O subassunto não pertence ao assunto e à disciplina selecionados."},{status:400});
      if (topicId && Number(topicsById.get(topicId)?.disciplineId) !== disciplineId) return NextResponse.json({error:"O assunto não pertence à disciplina selecionada ou está inativo."},{status:400});
      const discipline = disciplinesById.get(disciplineId);
      if (!discipline) {
        return NextResponse.json({ error: "Uma das disciplinas está inativa ou não existe." }, { status: 400 });
      }
      const inScope = eligible.filter((row) => Number(row.disciplineId) === disciplineId && (!topicId || Number(row.topicId) === topicId) && (!subtopicId || Number(row.subtopicId) === subtopicId));
      availability.push({ ...allocation, available: inScope.length, disciplineName: String(discipline.name) });
      // Overlapping scopes never draw the same question twice.
      const drawn = new Set(inScope.slice(0, quantity));
      eligible = eligible.filter((row) => !drawn.has(row));
      selected.push(...[...drawn].map((row) => ({ questionId: Number(row.id), disciplineId })));
    }

    const insufficient = availability.filter((item) => item.available < item.quantity);
    if (insufficient.length && body.allowPartial !== true) {
      return NextResponse.json(
        {
          error: "Não há questões suficientes para a configuração escolhida.",
          insufficient,
          availability,
        },
        { status: 409 },
      );
    }
    if (!selected.length) {
      return NextResponse.json(
        { error: "Nenhuma questão atende aos filtros informados.", availability },
        { status: 400 },
      );
    }
    if (body.checkOnly === true) return NextResponse.json({ available: selected.length, availability });

    const timerModes = new Set<string>(TIMER_MODES);
    const timerMode = timerModes.has(String(body.timerMode))
      ? String(body.timerMode)
      : "Sem cronômetro";
    const timeLimitSeconds = timerMode === "Tempo limite"
      ? Math.min(Math.max(Number(body.timeLimitSeconds) || 0, 60), 86_400)
      : null;
    const config = {
      allocations,
      filters: { ...filters, excludeAnnulled: filters.excludeAnnulled !== false },
      availability,
    };
    const insertSimulation = db
      .prepare(`
        INSERT INTO simulations (
          title, config_json, timer_mode, time_limit_seconds, total_questions
        ) VALUES (?, ?, ?, ?, ?) RETURNING id
      `)
      .bind(
        clean(body.title),
        JSON.stringify(config),
        timerMode,
        timeLimitSeconds,
        selected.length,
      )
      ;
    const [inserted] = await db.batch([
      insertSimulation,
      ...selected.map((item,position)=>db.prepare(`INSERT INTO simulation_questions (simulation_id,question_id,position)
        VALUES ((SELECT MAX(id) FROM simulations),?,?)`).bind(item.questionId,position)),
    ]);
    const simulationId = Number((inserted.results?.[0] as {id:number}|undefined)?.id);

    return NextResponse.json(
      { simulationId, totalQuestions: selected.length, availability, partial: insufficient.length > 0 },
      { status: 201 },
    );
  } catch (error) {
    console.error("simulation_create_failed", error);
    return NextResponse.json(
      { error: "Não foi possível criar o simulado." },
      { status: 500 },
    );
  }
}
