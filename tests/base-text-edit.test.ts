import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { prepareBaseTextEdit } from "../lib/base-text-edit.ts";

const original={id:91,title:"Texto original",content:"Primeira linha\n\n  Outra linha — 中文",questionCount:5};

test("editing the title keeps the content out of the PATCH and needs no confirmation",()=>{
  const change=prepareBaseTextEdit(original,{title:"  Novo título  ",content:original.content});
  assert.deepEqual(change.payload,{id:91,title:"Novo título"});
  assert.equal(change.contentChanged,false);assert.equal(change.questionCount,5);
});

test("editing the content preserves shared spaces, Unicode and paragraphs literally",()=>{
  const content="  Os investimentos chegam a R$ 118 milhões.\n\n\n  Próximo parágrafo — 中文\n";
  const change=prepareBaseTextEdit(original,{title:original.title,content});
  assert.deepEqual(change.payload,{id:91,content});
  assert.equal(change.contentChanged,true);assert.equal(change.questionCount,5);
});

test("title and content change together, without a new ID",()=>{
  const change=prepareBaseTextEdit(original,{title:" Revisado ",content:"Novo\n\nTexto"});
  assert.deepEqual(change.payload,{id:91,title:"Revisado",content:"Novo\n\nTexto"});
  assert.equal(change.hasChanges,true);
  assert.equal(prepareBaseTextEdit(original,{title:original.title,content:original.content}).hasChanges,false);
});

test("the editor requires confirmation for content and keeps the draft if the PATCH fails",()=>{
  const source=readFileSync("components/settings/base-text-settings.tsx","utf8");
  assert.match(source,/change\.contentChanged&&!confirmContent\)\{setConfirmContent\(true\);return;\}/);
  assert.match(source,/editing\.original\.questionCount/);
  assert.match(source,/if\(!response\.ok\)throw new Error/);
  assert.match(source,/catch\(reason\)\{setError\(/);
  assert.match(source,/saving\.current\)return;/);
  assert.match(source,/saving\.current=true;setBusy\(true\)/);
  assert.match(source,/finally\{saving\.current=false;setBusy\(false\);\}/);
  assert.match(source,/setViewing\(\{ \.\.\.original,title:/);
  assert.match(source,/bank-base-texts-changed/);
});
