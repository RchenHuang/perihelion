import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { DouKService } from './douk-service.js';
import type { DouKOptions } from './douk-service.js';
function fixture(t: {after(fn:()=>void):void}, behavior: (child: EventEmitter & {stdout:PassThrough;stderr:PassThrough;kill:()=>void}, args:string[])=>void) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'douk-test-')); fs.mkdirSync(path.join(dir,'src/application'),{recursive:true}); fs.writeFileSync(path.join(dir,'src/application/main_server.py'),''); fs.mkdirSync(path.join(dir,'.venv/bin'),{recursive:true}); fs.writeFileSync(path.join(dir,'.venv/bin/python'),'');
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true})); let killed=false;
  const spawn=((_command:string,args:string[],options:{shell:boolean})=>{assert.equal(options.shell,false); const child=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stderr:new PassThrough(),kill:()=>{killed=true;}}); queueMicrotask(()=>behavior(child,args));return child;}) as DouKOptions['spawn'];
  return {dir,service:new DouKService({root:dir,spawn,timeoutMs:25}),killed:()=>killed};
}
test('DouK通过独立参数调用且只接收本次输出目录内的真实视频',async t=>{
  const f=fixture(t,(child,args)=>{const out=args[args.indexOf('--output')+1],file=path.join(out,'clip.mp4');fs.writeFileSync(file,'fixture');child.stdout.write('OVERLAY_DOUK_RESULT:'+JSON.stringify({ok:true,path:file,title:'参考',author:'作者',sourceUrl:'https://www.douyin.com/video/123'})+'\n');child.emit('close',0);});
  const result=await f.service.download({url:'https://v.douyin.com/ABC/',outputDir:path.join(f.dir,'output')}); assert.equal(result.title,'参考');assert.ok(result.path.startsWith(fs.realpathSync(path.join(f.dir,'output'))+path.sep));
});
test('DouK拒绝越界结果和失败返回；错误不泄露下载器原始日志',async t=>{
  const f=fixture(t,(child)=>{const file=path.join(f.dir,'outside.mp4');fs.writeFileSync(file,'fixture');child.stdout.write('private vendor log\nOVERLAY_DOUK_RESULT:'+JSON.stringify({ok:true,path:file})+'\n');child.emit('close',0);});
  await assert.rejects(f.service.download({url:'https://v.douyin.com/ABC/',outputDir:path.join(f.dir,'output')}),/路径/);
  const bad=fixture(t,child=>{child.stderr.write('private cookie');child.emit('close',1);});await assert.rejects(bad.service.download({url:'https://v.douyin.com/ABC/',outputDir:path.join(bad.dir,'output')}),/未交付/);
});
test('DouK取消与超时会停止本次子进程，已取消请求不启动下载',async t=>{
  const f=fixture(t,()=>{}), controller=new AbortController(); const pending=f.service.download({url:'https://v.douyin.com/ABC/',outputDir:path.join(f.dir,'output'),signal:controller.signal});controller.abort(); await assert.rejects(pending,/取消/);assert.equal(f.killed(),true);
  const timeout=fixture(t,()=>{}); await assert.rejects(timeout.service.download({url:'https://v.douyin.com/ABC/',outputDir:path.join(timeout.dir,'output')}),/超时/);assert.equal(timeout.killed(),true);
  await assert.rejects(f.service.download({url:'https://v.douyin.com/ABC/',outputDir:path.join(f.dir,'output'),signal:controller.signal}));
});

test('作者主页按单页读取，返回固定字段并使用服务端生成的作品链接',async t=>{
  const f=fixture(t,(child,args)=>{assert.ok(args[0].endsWith('douk-author.py'));assert.equal(args[args.indexOf('--cursor')+1],'123');child.stdout.write('OVERLAY_DOUK_RESULT:'+JSON.stringify({ok:true,author:'作者',profileUrl:'https://www.douyin.com/user/MS4wLjABAA_fixture',items:[{id:'7644347037009366326',title:'用途介绍',url:'https://evil.example',createdAt:1700000000,durationSeconds:296,isImagePost:false,pinned:true}],hasMore:true,nextCursor:'456'})+'\n');child.emit('close',0);});
  const r=await f.service.listAuthor({url:'分享 https://v.douyin.com/author/',cursor:'123'});assert.equal(r.items[0].url,'https://www.douyin.com/video/7644347037009366326');assert.equal(r.hasMore,true);assert.equal(r.author,'作者');
  await assert.rejects(f.service.listAuthor({url:'https://v.douyin.com/author/',cursor:'invalid'}),/分页/);
});
test('作者列表拒绝无效作品及非主页链接，分页游标不前进时停止翻页',async t=>{
  const f=fixture(t,child=>{child.stdout.write('OVERLAY_DOUK_RESULT:'+JSON.stringify({ok:true,author:'作者',profileUrl:'https://www.douyin.com/user/MS4wLjABAA_fixture',items:[{id:'7644347037009366326',title:'用途',createdAt:1700000000,durationSeconds:60,isImagePost:false,pinned:false}],hasMore:true,nextCursor:'0'})+'\n');child.emit('close',0);});
  assert.equal((await f.service.listAuthor({url:'https://v.douyin.com/author/'})).hasMore,false);
  for(const url of ['https://evil.example/user/name','https://www.douyin.com/video/7644347037009366326','https://www.douyin.com/user/a'])await assert.rejects(f.service.listAuthor({url}),/主页/);
  const bad=fixture(t,child=>{child.stdout.write('OVERLAY_DOUK_RESULT:'+JSON.stringify({ok:true,author:'作者',profileUrl:'https://www.douyin.com/user/MS4wLjABAA_fixture',items:[{id:'invalid'}],hasMore:false,nextCursor:'0'})+'\n');child.emit('close',0);});await assert.rejects(bad.service.listAuthor({url:'https://v.douyin.com/author/'}),/信息/);
});
