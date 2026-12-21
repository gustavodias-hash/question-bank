import assert from "node:assert/strict";
import test from "node:test";
import { MAX_IMAGE_BYTES, validateImage } from "../lib/media-validation.ts";
import { compareMediaKeys } from "../lib/media-audit.ts";

const png=new Uint8Array([137,80,78,71,13,10,26,10,0,0]);
const jpeg=new Uint8Array([255,216,255,224,0,0]);
const webp=new Uint8Array([82,73,70,70,0,0,0,0,87,69,66,80]);

test("accepts PNG, JPEG and WEBP with a consistent extension and signature",()=>{
  assert.equal(validateImage("figura.png","image/png",png).extension,"png");
  assert.equal(validateImage("grafico.JPG","image/jpeg",jpeg).extension,"jpg");
  assert.equal(validateImage("grafico.jpeg","image/jpeg",jpeg).extension,"jpg");
  assert.equal(validateImage("figura.webp","image/webp",webp).extension,"webp");
});

test("the audit identifies orphan objects and metadata without a file",()=>{
  const result=compareMediaKeys(["questions/1/a.png","base-texts/2/b.webp"],["questions/1/a.png","questions/3/c.jpg"]);
  assert.deepEqual(result.objectsWithoutMetadata,["questions/3/c.jpg"]);
  assert.deepEqual(result.metadataWithoutObject,["base-texts/2/b.webp"]);
});

test("blocks MIME, fake extension, empty file, wrong signature and excess size",()=>{
  assert.match(validateImage("figura.svg","image/svg+xml",png).error||"",/PNG/);
  assert.match(validateImage("figura.jpg","image/png",png).error||"",/extensão/);
  assert.match(validateImage("figura.png","image/png",new Uint8Array()).error||"",/vazia/);
  assert.match(validateImage("figura.png","image/png",jpeg).error||"",/assinatura/);
  assert.match(validateImage("figura.png","image/png",new Uint8Array(MAX_IMAGE_BYTES+1)).error||"",/8 MB/);
});
