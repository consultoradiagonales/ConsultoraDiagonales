const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { stripTypeScriptTypes } = require('node:module');
const root = require('node:path').resolve(__dirname, '..');
// Handler regression tests isolate the separately tested shared request perimeter.
const read = name => fs.readFileSync(require('node:path').join(root, name), 'utf8')
  .replace('import { serveSecure } from "../_shared/request-security.ts";', '')
  .replace(/serveSecure\("[^"]+", \d+, /g, 'Deno.serve(');
const origin = 'https://fmtjbfufuprkfwneokuk.supabase.co';
async function main() {
  let handler, uploaded;
  const noteId='a15e5cd8-ec1e-40a2-be0e-dbe3b46655ad';
  const database = { select() { return this; }, eq() { return this; }, async single() { return {data:{id:noteId,estado:'draft'}}; } };
  const mockClient = {from:()=>database,storage:{from(bucket){return {
    async upload(path,bytes,options){uploaded={bucket,path,bytes:Buffer.from(bytes),options};return {};},
    getPublicUrl(path){return {data:{publicUrl:`${origin}/storage/v1/object/public/${bucket}/${path}`}};}
  };}}};
  const context = {URL,Request,Response,File,FormData,TextDecoder,Uint8Array,crypto,
    mockClient,Deno:{env:{get:name=>name==='ADMIN_UPLOAD_KEY'?'test-key':origin},serve:fn=>{handler=fn;}}};
  vm.createContext(context);
  const source=read('supabase/functions/admin-upload-news-media/index.ts').replace('await import("https://esm.sh/@supabase/supabase-js@2")','({createClient:()=>mockClient})');
  vm.runInContext(stripTypeScriptTypes(source),context);
  const fixture=Buffer.from('<!doctype html><html><head><style>svg{width:100%}</style></head><body><svg><path d="M0 0L20 20"/></svg><script>window.chart=true</script></body></html>');
  function request(file,key='test-key',kind='html') {const form=new FormData();form.set('id',noteId);form.set('kind',kind);form.set('image',file);return new Request('https://test/upload',{method:'POST',headers:{'x-admin-key':key},body:form});}
  let result=await handler(request(new File([fixture],'note.html',{type:'text/html'})));
  assert.equal(result.status,200);assert.deepEqual(uploaded.bytes,fixture);assert.equal(uploaded.bucket,'radiografias');assert.match(uploaded.path,new RegExp(`^noticias-html/${noteId}/.+\\.html$`));
  assert.equal((await handler(request(new File([fixture],'note.html'),'wrong'))).status,401);
  assert.equal((await handler(request(new File([fixture],'note.exe')))).status,415);
  assert.equal((await handler(request(new File(['x'.repeat(100)],'note.html')))).status,415);
  assert.equal((await handler(request(new File([new Uint8Array(26*1024*1024)],'note.html')))).status,413);
  const png=Buffer.alloc(40);Buffer.from([137,80,78,71,13,10,26,10]).copy(png);
  assert.equal((await handler(request(new File([png],'image.png',{type:'image/png'}),'test-key','cover'))).status,200);
  assert.equal(uploaded.bucket,'noticias-media');
  const invalidIdForm=new FormData();invalidIdForm.set('id','../unsafe');invalidIdForm.set('kind','html');invalidIdForm.set('image',new File([fixture],'note.html',{type:'text/html'}));
  assert.equal((await handler(new Request('https://test/upload',{method:'POST',headers:{'x-admin-key':'test-key'},body:invalidIdForm}))).status,400);
  for(let index=0;index<24;index++) assert.equal((await handler(request(new File([png],'image.png',{type:'image/png'}),'test-key','cover'))).status,200);
  const limited=await handler(request(new File([png],'image.png',{type:'image/png'}),'test-key','cover'));
  assert.equal(limited.status,429);assert.ok(Number(limited.headers.get('Retry-After'))>0);
  const managed=read('supabase/functions/admin-manage-news/index.ts');
  vm.runInContext(stripTypeScriptTypes(managed.slice(managed.indexOf('type JsonRecord'),managed.indexOf('Deno.serve'))),vm.createContext({URL,Deno:context.Deno}));
  const norm={URL,Deno:context.Deno};vm.createContext(norm);vm.runInContext(stripTypeScriptTypes(managed.slice(0,managed.indexOf('Deno.serve'))),norm);
  const html={type:'html',url:`${origin}/storage/v1/object/public/radiografias/noticias-html/id/note.html`,filename:'note.html',text:'Artículo completo'};
  assert.equal(norm.normalizeContent([html])[0].url,html.url);
  assert.equal(norm.plainTextFromContent([html]),html.text);
  assert.throws(()=>norm.normalizeContent([{...html,url:'https://example.com/note.html'}]));
  assert.throws(()=>norm.normalizeContent([{...html,url:''}]));
  assert.throws(()=>norm.normalizeContent([html,{type:'paragraph',text:'extra'}]));
  assert.equal(norm.normalizeContent([{...html,url:''}],true)[0].type,'html');
  assert.equal(norm.normalizeContent([{type:'paragraph',text:'Anterior'}])[0].text,'Anterior');
  const view={window:{location:{origin:'https://consultoradiagonales.com.ar'}},URL,Blob,TextDecoder,Uint8Array,fetch:async()=>new Response(fixture)};
  vm.createContext(view);vm.runInContext(read('assets/js/report-html-view.js'),view);
  const blob=await view.window.CDReportHtml.originalHtmlBlobUrl('https://example.com/note.html');
  const shell=await (await fetch(blob)).text();URL.revokeObjectURL(blob);
  assert.doesNotMatch(shell,/allow-same-origin/,'uploaded documents must stay in an opaque origin');
  const inner=shell.match(/srcdoc="([^"]*)"/)[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&amp;/g,'&');
  assert.ok(inner.startsWith(fixture.toString()),'the uploaded document is preserved byte for byte');
  let accessHandler;
  let state='draft';
  const accessClient={from(){return {select(){return this;},eq(){return this;},async maybeSingle(){return {data:{id:'note-id',estado:state,contenido:[html],pdf_storage_path:'legacy.pdf'}};}};},storage:{from(){return {async download(){return {data:new Blob([fixture])};}};}}};
  const accessContext={URL,Response,Request,TextDecoder,Blob,mockClient:accessClient,Deno:{env:context.Deno.env,serve:fn=>{accessHandler=fn;}}};
  vm.createContext(accessContext);
  vm.runInContext(stripTypeScriptTypes(read('supabase/functions/news-access/index.ts').replace('await import("https://esm.sh/@supabase/supabase-js@2")','({createClient:()=>mockClient})')),accessContext);
  const accessUrl='https://test/news-access?news=note-id&target=html';
  assert.equal((await accessHandler(new Request(accessUrl))).status,404);
  let response=await accessHandler(new Request(accessUrl,{headers:{'x-admin-key':'test-key'}}));
  assert.equal(response.status,200);assert.deepEqual(Buffer.from(await response.arrayBuffer()),fixture);
  state='featured';response=await accessHandler(new Request(accessUrl));
  assert.equal(response.status,200);assert.deepEqual(Buffer.from(await response.arrayBuffer()),fixture);
  assert.match(response.headers.get('Content-Security-Policy'),/sandbox/);
  response=await accessHandler(new Request('https://test/news-access?news=note-id'));
  assert.equal(response.headers.get('Content-Type'),'application/pdf');
  const publications=read('assets/js/news-publications.js');
  const resolver=publications.slice(publications.indexOf('async function resolveArticle'),publications.indexOf('function imageForItem'));
  assert.doesNotMatch(resolver,/contenido\s*:/,'publishing must keep the uploaded HTML block, never flatten it to text');
  console.log('PASS: original bytes, SVG/scripts, upload validation, draft access control, public HTML, legacy PDF/images/paragraphs, isolated viewer.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
