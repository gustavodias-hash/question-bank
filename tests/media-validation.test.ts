import assert from "node:assert/strict";
import test from "node:test";
import { MAX_IMAGE_BYTES, validateImage } from "../lib/media-validation.ts";
import { compareMediaKeys } from "../lib/media-audit.ts";
import { ascii, gpsExif, hasBytes, makeJpeg, makePng, makeWebp, pngChunk } from "./helpers/images.ts";

const png=makePng(),jpeg=makeJpeg(),webp=makeWebp();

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

const stored=(name:string,mime:string,bytes:Uint8Array)=>{
  const result=validateImage(name,mime,bytes);
  assert.ok("bytes" in result&&result.bytes,result.error);
  return result as {bytes:Uint8Array;width:number;height:number};
};
const SECRETS=["SecretPhone","GPS","xmpmeta","my comment","hidden video"];
const assertClean=(bytes:Uint8Array)=>{for(const secret of SECRETS)assert.equal(hasBytes(bytes,secret),false,secret);assert.equal(hasBytes(bytes,gpsExif().subarray(64)),false,"GPS block");};

test("refuses giant images from the header alone, in the three formats",()=>{
  const error=/8\.000 px por lado e 40 megapixels/;
  const make=[["a.png","image/png",makePng],["a.jpg","image/jpeg",makeJpeg],["a.webp","image/webp",makeWebp]] as const;
  for(const [name,mime,build] of make){
    assert.match(validateImage(name,mime,build({width:8001,height:10})).error||"",error,`${name}: width`);
    assert.match(validateImage(name,mime,build({width:10,height:8001})).error||"",error,`${name}: height`);
    assert.match(validateImage(name,mime,build({width:6400,height:6251})).error||"",error,`${name}: 40.0064 megapixels`);
    const limit=stored(name,mime,build({width:8000,height:5000}));
    assert.deepEqual([limit.width,limit.height],[8000,5000],`${name}: exactly 40 megapixels`);
  }
  assert.match(validateImage("a.png","image/png",makePng({width:0xffffffff,height:0xffffffff})).error||"",error);
  for(const format of ["VP8L","VP8X"] as const)assert.match(validateImage("a.webp","image/webp",makeWebp({width:8001,format})).error||"",error,format);
});

test("removes EXIF, GPS, XMP, comments and trailing data, and keeps the picture",()=>{
  const exif=gpsExif();
  const png=stored("a.png","image/png",makePng({extra:[pngChunk("eXIf",exif),pngChunk("tEXt",ascii("Comment\0my comment")),pngChunk("gAMA",new Uint8Array(4))],trailing:ascii("hidden video")}));
  assertClean(png.bytes);
  assert.deepEqual(png.bytes,makePng({extra:[pngChunk("gAMA",new Uint8Array(4))]}));

  const icc=new Uint8Array([...ascii("ICC_PROFILE\0"),1,1,9]),adobe=new Uint8Array([...ascii("Adobe"),0,100,0,0,0,0,1]);
  const jpeg=stored("a.jpg","image/jpeg",makeJpeg({extra:[[0xe1,new Uint8Array([...ascii("Exif\0\0"),...exif])],[0xe1,ascii("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>")],[0xfe,ascii("my comment")],[0xed,ascii("Photoshop 3.0\0GPS")],[0xe2,icc],[0xee,adobe]],trailing:ascii("hidden video")}));
  assertClean(jpeg.bytes);
  assert.deepEqual(jpeg.bytes,makeJpeg({extra:[[0xe2,icc],[0xee,adobe]]}));

  const webp=stored("a.webp","image/webp",makeWebp({format:"VP8X",width:20,height:10,extra:[["EXIF",exif],["XMP ",ascii("<x:xmpmeta/>")]]}));
  assertClean(webp.bytes);
  const expected=makeWebp({format:"VP8X",width:20,height:10});expected[20]=0;
  assert.deepEqual(webp.bytes,expected,"no EXIF or XMP chunk, and their flags are cleared");
  for(const plain of [makePng(),makeJpeg()])assert.deepEqual(stored(plain[0]===137?"a.png":"a.jpg",plain[0]===137?"image/png":"image/jpeg",plain).bytes,plain);
});

test("a sideways phone photo keeps only its orientation",()=>{
  const exif=gpsExif(6);
  const jpeg=stored("a.jpg","image/jpeg",makeJpeg({extra:[[0xe1,new Uint8Array([...ascii("Exif\0\0"),...exif])]]})).bytes;
  const png=stored("a.png","image/png",makePng({extra:[pngChunk("eXIf",exif)]})).bytes;
  const webp=stored("a.webp","image/webp",makeWebp({format:"VP8X",extra:[["EXIF",exif]]})).bytes;
  const only=new Uint8Array([0x4d,0x4d,0,42,0,0,0,8,0,1,1,0x12,0,3,0,0,0,1,0,6,0,0,0,0,0,0]);
  for(const bytes of [jpeg,png,webp]){assertClean(bytes);assert.ok(hasBytes(bytes,only));}
  assert.ok(hasBytes(png,pngChunk("eXIf",only)),"valid checksum");
  // Cleaning a clean file changes nothing.
  assert.deepEqual(stored("a.jpg","image/jpeg",jpeg).bytes,jpeg);
});

test("refuses truncated or malformed files",()=>{
  const error=/incompleta ou corrompida/;
  const whole=makePng();
  for(const bytes of [whole.slice(0,whole.length-12),whole.slice(0,20),makePng({width:0})])assert.match(validateImage("a.png","image/png",bytes).error||"",error);
  assert.match(validateImage("a.jpg","image/jpeg",makeJpeg().slice(0,60)).error||"",error);
  assert.match(validateImage("a.jpg","image/jpeg",new Uint8Array([255,216,255,225,255,255])).error||"",error);
  assert.match(validateImage("a.webp","image/webp",makeWebp().slice(0,20)).error||"",error);
  // Every possible cut returns an answer instead of throwing.
  for(const [name,mime,bytes] of [["a.png","image/png",makePng({extra:[pngChunk("eXIf",gpsExif(6))]})],["a.jpg","image/jpeg",makeJpeg({extra:[[0xe1,new Uint8Array([...ascii("Exif\0\0"),...gpsExif(6)])]]})],["a.webp","image/webp",makeWebp({format:"VP8X",extra:[["EXIF",gpsExif(6)]]})]] as const)
    for(let cut=1;cut<bytes.length;cut++)validateImage(name,mime,bytes.slice(0,cut));
});
