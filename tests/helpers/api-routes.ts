import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import type { Question, ImportDetail, ImportCandidate, SimulationDetail, ManagedEntity } from "../../lib/types.ts";

export type ApiBody = {error:string;entity:{id:number};entities:ManagedEntity[];question:Question;imports:ImportDetail[];import:ImportDetail;simulation:SimulationDetail;simulations:Array<{id:number}>;simulationId:number;linked:number;matched:number;impact:{name:string;dependencies:Array<{label:string;count:number}>;requiresPermanent:boolean;preservesQuestions?:boolean};affected:number;total:number;ids:number[];distribution:Array<{disciplineId:number;quantity:number}>;results:Array<{id:number;reason?:string}>;baseText:{id:number;title:string;content:string};baseTexts:Array<{id:number;title:string;questionCount:number}>;title:string};

// Executes the actual route handlers against an isolated, in-memory SQLite DB.
// Uses the existing Drizzle migrations; no remote binding, HTTP or production QA.
export function fixture() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys=ON");
  for (const file of readdirSync("drizzle").filter((file)=>file.endsWith(".sql")).sort()) sqlite.exec(readFileSync(`drizzle/${file}`,"utf8"));
  let failure: RegExp | null = null;
  // Every statement of the last call, for EXPLAIN QUERY PLAN.
  let statements: Array<{ sql: string; args: unknown[] }> = [];
  let queryCount = 0;
  // D1 bills a db.batch() as one query against the 50-per-invocation limit: count those separately.
  let d1Queries = 0, inBatch = false;
  function prepare(sql: string, args: unknown[] = []) {
    function execute() {
      queryCount++;statements.push({sql,args});
      if(!inBatch) d1Queries++;
      if(failure?.test(sql)) { failure=null; throw new Error("QA injected storage failure"); }
      // Match D1's SQL-error boundary (including errors deliberately raised by
      // transactional guards); a raw node:sqlite error has a different envelope.
      let results: Record<string, unknown>[];
      try { results=sqlite.prepare(sql).all(...args as []); }
      catch(error) { throw new Error(`D1_ERROR: ${error instanceof Error ? error.message : String(error)}: SQLITE_ERROR`); }
      const meta=sqlite.prepare("SELECT changes() AS changes,last_insert_rowid() AS last_row_id").get();
      return {results,meta,success:true};
    }
    return {bind:(...values:unknown[])=>prepare(sql,values), first:async()=>execute().results[0]??null, all:async()=>execute(), run:async()=>execute(), execute};
  }
  const d1 = {prepare, batch:async(statements:ReturnType<typeof prepare>[])=>{
    d1Queries++;inBatch=true;
    sqlite.exec("BEGIN");
    try { const result=statements.map((statement)=>statement.execute());sqlite.exec("COMMIT");return result; }
    catch(error){sqlite.exec("ROLLBACK");throw error;}
    finally{inBatch=false;}
  }};
  const cache = new Map<string,unknown>();
  const nativeRequire = createRequire(import.meta.url);
  function load(file:string):Record<string, (...args:unknown[])=>Promise<Response>> {
    const path=resolve(file.replace(/^app\/api\//,"worker/domain/api/"));
    if(cache.has(path)) return cache.get(path) as ReturnType<typeof load>;
    const compiledModule={exports:{}};
    cache.set(path,compiledModule.exports);
    const source=ts.transpileModule(readFileSync(path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
    const localRequire=(name:string):unknown=>{
      if(name==="@/db" || (path.replaceAll("\\","/").endsWith("/db/defaults.ts") && name==="./index")) return {getD1:()=>d1};
      if(name==="next/server") return {NextResponse:{json:(value:unknown,init?:ResponseInit)=>Response.json(value,init)}};
      if(name.startsWith("@/")||name.startsWith(".")) {
        const sourcePath=resolve(name.startsWith("@/")?process.cwd():dirname(path),name.startsWith("@/")?name.slice(2):name);
        return load(sourcePath.endsWith(".ts")?sourcePath:sourcePath+".ts");
      }
      return nativeRequire(name);
    };
    runInNewContext(source,{module:compiledModule,exports:compiledModule.exports,require:localRequire,console:{error:()=>{}},crypto:globalThis.crypto,TextEncoder,URL,Response,Map,Set,Date});
    return compiledModule.exports;
  }
  async function call(route:string,method:string,body?:unknown,id?:number,query="") {
    queryCount=0;d1Queries=0;statements=[];
    const handler=load(route)[method];
    const response=await handler({json:async()=>body,nextUrl:new URL(`http://qa.local/${id??""}${query}`)},{params:Promise.resolve({id:String(id)})});
    return {status:response.status,body:await response.json() as ApiBody,queries:queryCount,d1Queries,statements};
  }
  async function entity(kind:string,name:string,parentId?:number) {
    const result=await call("app/api/settings/entities/route.ts","POST",{kind,name,parentId});
    assert.equal(result.status,201,JSON.stringify(result.body));return Number(result.body.entity.id);
  }
  const options=[{label:"A",content:"Certo",position:0},{label:"B",content:"Errado",position:1}];
  async function question(disciplineId:number,extra:Record<string,unknown>={}) {
    const result=await call("app/api/questions/route.ts","POST",{statement:"QA descartável",disciplineId,options,answerKey:"A",...extra});
    assert.equal(result.status,201,JSON.stringify(result.body));return result.body.question;
  }
  async function imported(text:string) {
    const result=await call("app/api/imports/route.ts","POST",{items:[{name:"QA.txt",type:"text/plain",text}]});
    assert.equal(result.status,201,JSON.stringify(result.body));return result.body.imports[0];
  }
  return {sqlite,call,entity,question,imported,options,fail:(pattern:RegExp)=>{failure=pattern;}};
}
