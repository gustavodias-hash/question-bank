import assert from "node:assert/strict";
import test from "node:test";
import { docxStructuralOwner, extractFile } from "../lib/client-file-extract.ts";

test("only explicit structural delimiters allow a DOCX figure association",()=>{
  assert.deepEqual(docxStructuralOwner("# QUESTÃO 25"),{kind:"question",number:"25"});
  assert.deepEqual(docxStructuralOwner("# QUESTAO 130"),{kind:"question",number:"130"});
  assert.deepEqual(docxStructuralOwner("# TEXTO-BASE 4"),{kind:"baseText",number:"4"});
  assert.deepEqual(docxStructuralOwner("# TEXTO BASE 1"),{kind:"baseText",number:"1"});
  assert.deepEqual(docxStructuralOwner("# QUESTION 25"),{kind:"question",number:"25"});
  assert.deepEqual(docxStructuralOwner("# PASSAGE 4"),{kind:"baseText",number:"4"});
  assert.deepEqual(docxStructuralOwner("# BASE TEXT 1"),{kind:"baseText",number:"1"});
  assert.equal(docxStructuralOwner("# QUESTION"),null);
  assert.equal(docxStructuralOwner("A) Observe a figura ao lado"),null);
  assert.equal(docxStructuralOwner("questão 1"),null);
  assert.equal(docxStructuralOwner("# TEXTO-BASE"),null);
});

test("TXT rejects bytes outside UTF-8 before replacing characters",async()=>{
  await assert.rejects(()=>extractFile(new File([new Uint8Array([0x51,0xe7,0xe3,0x6f])],'latin1.txt',{type:'text/plain'})),/Salve o TXT em UTF-8/);
});
