import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AgentCatalog, sanitizeCodexMetadata, sanitizePiMetadata } from './agent-catalog.js';
import { codexProxyArgs } from './codex-chat.js';

function fixture(t: { after(fn: () => void): void }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-catalog-'));
  const executable = path.join(root, 'codex-fixture');
  const capture = path.join(root, 'capture.json');
  const startup = path.join(root, 'startup.json');
  fs.writeFileSync(executable, `#!/usr/bin/env node
const fs=require('fs'), readline=require('readline');
if(process.argv.includes('--with-api-key')){
 let input='';process.stdin.on('data',value=>input+=value);process.stdin.on('end',()=>{fs.writeFileSync(${JSON.stringify(capture)},JSON.stringify({args:process.argv.slice(2),input}));process.stdout.write('Logged in successfully');process.exit(0);});
}else if(process.argv.includes('app-server')){
 fs.writeFileSync(${JSON.stringify(startup)},JSON.stringify({args:process.argv.slice(2)}));
 const lines=readline.createInterface({input:process.stdin});lines.on('line',line=>{const request=JSON.parse(line);if(!request.id)return;let result={};
 if(request.method==='account/read')result={account:{type:'chatgpt',planType:'plus',email:'fixture@example.test',accessToken:'NEVER_RETURN_THIS'}};
 if(request.method==='model/list')result={data:[{id:request.params.cursor?'model-2':'model-1',displayName:'Fixture model',inputModalities:['text','image']}],nextCursor:request.params.cursor?null:'page-2'};
 process.stdout.write(JSON.stringify({id:request.id,result})+'\\n');});
}else process.exit(0);
`, { mode: 0o700 });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const catalog = new AgentCatalog({ dir: root, executable: runtime => runtime === 'codex' ? executable : undefined });
  return { root, catalog, capture, startup };
}

test('Pi 目录仅公开模型能力和凭据存在状态，不返回密钥或自定义头', () => {
  const result = sanitizePiMetadata({ apiKey: 'SECRET', providers: [{ id: 'deepseek', name: 'DeepSeek', configured: true, apiKey: true, actualApiKey: 'SECRET' }], models: [{ id: 'model-1', name: 'Model', provider: 'deepseek', input: ['text'], supportsImages: false, apiKey: 'SECRET', headers: { Authorization: 'SECRET' } }] });
  assert.equal(result.account.status, 'configured'); assert.equal(result.models[0].supportsImages, false);
  assert.ok(!JSON.stringify(result).includes('SECRET'));
  assert.equal(sanitizePiMetadata({ providers: [], models: [{ id: 'line\nbreak', provider: 'p' }] }).models.length, 0);
});

test('Codex 账号与模型能力只保留公开字段，不泄露 OAuth 凭据', () => {
  const result = sanitizeCodexMetadata({ account: { type: 'chatgpt', planType: 'plus', email: 'fixture@example.test', accessToken: 'SECRET' } }, [{ id: 'model-1', displayName: 'Model', inputModalities: ['text', 'image'], apiKey: 'SECRET' }]);
  assert.equal(result.account.label, 'ChatGPT · plus'); assert.equal(result.models[0].supportsImages, true);
  assert.ok(!JSON.stringify(result).includes('SECRET'));
});

test('从 Codex 官方 RPC 获取当前账号与分页目录，缓存重复读取', async t => {
  const { catalog, startup } = fixture(t);
  const result = await catalog.metadata();
  assert.equal(result.codex.models.length, 2); assert.equal(result.codex.account.status, 'configured');
  assert.ok(!JSON.stringify(result).includes('NEVER_RETURN_THIS'));
  assert.equal(await catalog.metadata(), result);
  assert.deepEqual(JSON.parse(fs.readFileSync(startup, 'utf8')).args, ['app-server', ...codexProxyArgs()]);
});

test('API Key 只经 stdin 提交，命令参数和返回值不包含密钥', async t => {
  const { catalog, capture } = fixture(t);
  assert.equal(await catalog.codexApiKey('FIXTURE_SECRET_KEY'), undefined);
  const input = JSON.parse(fs.readFileSync(capture, 'utf8'));
  assert.deepEqual(input.args, [...codexProxyArgs(), 'login', '--with-api-key']); assert.equal(input.input, 'FIXTURE_SECRET_KEY\n');
  assert.ok(!JSON.stringify(input.args).includes('FIXTURE_SECRET_KEY'));
  await assert.rejects(catalog.codexApiKey('bad\nkey'), /有效 API Key/);
});

test('CLI 刷新失败时从本机缓存保留目录，明确登录状态未知', async t => {
  const { root } = fixture(t), cache = path.join(root, 'models_cache.json');
  fs.writeFileSync(cache, JSON.stringify({ models: [{ slug: 'cached-model', display_name: 'Cached model', visibility: 'list', input_modalities: ['text', 'image'] }, { slug: 'hidden-model', visibility: 'hide' }], identity: { sensitive: 'SECRET' } }));
  const catalog = new AgentCatalog({ dir: root, codexCache: cache, executable: runtime => runtime === 'codex' ? '/bin/false' : undefined });
  const result = await catalog.metadata();
  assert.equal(result.codex.models.length, 1); assert.equal(result.codex.models[0].id, 'cached-model');
  assert.equal(result.codex.stale, true); assert.equal(result.codex.account.status, 'unknown');
  assert.ok(!JSON.stringify(result).includes('SECRET'));
});
