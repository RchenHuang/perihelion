import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export interface MotionImportOptions {
  root: string;
  effectDir: string;
  warehouseRoot: string;
  signal?: AbortSignal;
  commitGuard?: () => void | Promise<void>;
}
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const own = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key);
const assetExtensions = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.woff', '.woff2', '.ttf', '.otf']);
const sourceExtensions = new Set(['.ts', '.tsx', '.css', '.json']);
const unsafeIdentifiers = new Set(['eval', 'Function', 'require', 'process', 'Buffer', 'globalThis', 'window', 'document', 'fetch', 'XMLHttpRequest', 'WebSocket', 'Worker', 'SharedWorker', 'localStorage', 'sessionStorage', 'indexedDB', 'navigator', 'Image', 'Audio', 'FontFace', 'EventSource', 'location', 'history', 'postMessage', 'importScripts', 'WebAssembly', 'dangerouslySetInnerHTML']);
const hostRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function inside(base: string, target: string) {
  const relative = path.relative(base, target);
  return !relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative);
}
function relativeFile(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value || value.includes('\\') || value.includes('\0') || path.isAbsolute(value) || /^[a-z][a-z\d+.-]*:/i.test(value) || value.split('/').some(part => part === '..' || part === '.')) throw new Error(`${label} 必须是动效目录内的相对路径`);
  return value;
}
function checkSignal(signal?: AbortSignal) { if (signal?.aborted) throw new Error('动效入库已取消'); }
function readFile(base: string, relative: string, max = 4_000_000): Buffer {
  const file = path.join(base, relative);
  if (!inside(base, file)) throw new Error(`路径越界：${relative}`);
  let current = base;
  for (const part of relative.split('/')) {
    current = path.join(current, part);
    const stat = fs.lstatSync(current);
    if (stat.isSymbolicLink()) throw new Error(`不允许符号链接：${relative}`);
  }
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > max) throw new Error(`产物文件过大或类型无效：${relative}`);
    return fs.readFileSync(fd);
  } finally { fs.closeSync(fd); }
}
function json(base: string, relative: string): unknown {
  try { return JSON.parse(readFile(base, relative).toString('utf8')); }
  catch (reason) { throw new Error(`${relative} 无法读取：${reason instanceof Error ? reason.message : 'JSON 无效'}`); }
}
function inventory(base: string): Set<string> {
  const files = new Set<string>();
  let entries = 0;
  const walk = (relative: string) => {
    for (const entry of fs.readdirSync(path.join(base, relative), { withFileTypes: true })) {
      if (++entries > 10_000) throw new Error('动效产物文件过多');
      const name = path.posix.join(relative, entry.name);
      if (entry.isSymbolicLink()) throw new Error(`不允许符号链接：${name}`);
      if (entry.isDirectory()) walk(name);
      else if (entry.isFile()) files.add(name);
      else throw new Error(`不支持的文件类型：${name}`);
    }
  };
  walk(''); return files;
}
function directories(base: string, relative: string) {
  let current = base;
  for (const part of relative.split('/').filter(Boolean)) {
    current = path.join(current, part);
    if (!fs.existsSync(current)) fs.mkdirSync(current);
    const stat = fs.lstatSync(current);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error(`宿主目录无效或包含符号链接：${relative}`);
  }
  return current;
}
function controls(raw: unknown, defaults: Record<string, unknown>) {
  if (!Array.isArray(raw) || raw.length > 200) throw new Error('controls.json 必须是控件数组');
  const keys = new Set<string>();
  for (const control of raw) {
    if (!object(control) || typeof control.key !== 'string' || !/^[A-Za-z][A-Za-z0-9_]*$/.test(control.key) || ['constructor', 'prototype', '__proto__'].includes(control.key) || keys.has(control.key) || !own(defaults, control.key) || typeof control.label !== 'string' || !control.label || !['text', 'textarea', 'range', 'select', 'toggle', 'color'].includes(String(control.type))) throw new Error('控件无效、重复或缺少对应默认参数');
    keys.add(control.key);
    if (control.type === 'range' && (![control.min, control.max, control.step].every(value => typeof value === 'number' && Number.isFinite(value)) || Number(control.min) >= Number(control.max) || Number(control.step) <= 0)) throw new Error(`范围控件无效：${control.key}`);
    if (control.type === 'select' && (!Array.isArray(control.options) || !control.options.length || control.options.some(option => !object(option) || typeof option.value !== 'string' || typeof option.label !== 'string'))) throw new Error(`选项控件无效：${control.key}`);
  }
  for (const key of ['offsetX', 'offsetY', 'scale']) if (!keys.has(key)) throw new Error(`缺少布局控件：${key}`);
  if (!raw.some(control => control.type === 'color')) throw new Error('缺少可编辑颜色控件');
  if (defaults.offsetX !== 0 || defaults.offsetY !== 0 || defaults.scale !== 1) throw new Error('布局默认值必须为 offsetX=0、offsetY=0、scale=1');
  return raw;
}
function verification(raw: unknown, files: Set<string>) {
  if (!object(raw) || !Array.isArray(raw.checks) || !raw.checks.length) throw new Error('verification.json 缺少实际检查记录');
  let evidence = 0, passed = 0;
  for (const check of raw.checks) {
    if (!object(check) || !['passed', 'failed', 'not_run'].includes(String(check.status))) throw new Error('验证检查状态无效');
    if (check.status === 'failed' || (check.critical === true || check.required === true) && check.status !== 'passed') throw new Error('动效存在失败或未完成的关键验证');
    if (check.status === 'passed') passed++;
    if (check.evidence !== undefined) {
      const items = Array.isArray(check.evidence) ? check.evidence : [check.evidence];
      for (const item of items) {
        const file = relativeFile(item, '验证证据');
        if (!files.has(file)) throw new Error(`验证证据不存在：${file}`);
        evidence++;
      }
    }
  }
  if (raw.status === 'failed' || !passed || !evidence) throw new Error('验证报告没有已通过的检查及实际证据文件');
}

/** Validate generated browser code without executing it or any package scripts. */
function runtimeFiles(base: string, entry: string, all: Set<string>) {
  const collected = new Map<string, Buffer>();
  const runtimeAssets = new Set<string>();
  let totalBytes = 0;
  const assetReference = (from: string, value: string) => {
    if (!assetExtensions.has(path.extname(value).toLowerCase())) return undefined;
    const local = path.posix.normalize(path.posix.join(path.posix.dirname(from), value));
    const rootRelative = value.replace(/^\.\//, '');
    return all.has(local) ? local : all.has(rootRelative) ? rootRelative : undefined;
  };
  const resolve = (from: string, specifier: string) => {
    if (!specifier.startsWith('./') && !specifier.startsWith('../')) throw new Error(`禁止外部依赖或绝对导入：${specifier}`);
    if (specifier.includes('\\') || specifier.includes('?') || specifier.includes('#')) throw new Error(`不支持的模块路径：${specifier}`);
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(from), specifier));
    if (target === '..' || target.startsWith('../') || target.startsWith('/')) throw new Error(`导入路径越界：${specifier}`);
    const candidate = [target, target + '.ts', target + '.tsx', path.posix.join(target, 'index.ts'), path.posix.join(target, 'index.tsx')].find(file => all.has(file));
    if (!candidate) throw new Error(`导入文件不存在：${specifier}`);
    return candidate;
  };
  const visit = (file: string) => {
    if (collected.has(file)) return;
    const ext = path.extname(file).toLowerCase();
    if (!sourceExtensions.has(ext) && !assetExtensions.has(ext)) throw new Error(`不支持的运行时文件：${file}`);
    const bytes = readFile(base, file, assetExtensions.has(ext) ? 32_000_000 : 4_000_000);
    totalBytes += bytes.length;
    if (totalBytes > 128_000_000 || collected.size > 1000) throw new Error('动效运行时产物超过大小或文件数量限制');
    collected.set(file, bytes);
    if (assetExtensions.has(ext)) { runtimeAssets.add(file); return; }
    const source = bytes.toString('utf8');
    if (ext === '.json') { JSON.parse(source); return; }
    if (ext === '.css') {
      if (/@import\b/i.test(source) || /(?:expression\s*\(|javascript:|behavior\s*:|\/Users\/|\/Volumes\/)/i.test(source)) throw new Error(`CSS 包含不支持的外部行为：${file}`);
      for (const match of source.matchAll(/url\(\s*(['"]?)([^)'"\s]+)\1\s*\)/g)) {
        const target = match[2];
        if (target.startsWith('#') || target.startsWith('data:')) continue;
        if (/^(?:[a-z]+:|\/)/i.test(target)) throw new Error(`CSS 素材必须位于产物目录：${target}`);
        visit(resolve(file, target.startsWith('.') ? target : './' + target));
      }
      return;
    }
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ext === '.tsx' ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const walk = (node: ts.Node) => {
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
        if (!ts.isStringLiteral(node.moduleSpecifier)) throw new Error('模块路径必须为静态字符串');
        const specifier = node.moduleSpecifier.text;
        if (specifier !== 'react' && specifier !== 'react/jsx-runtime') visit(resolve(file, specifier));
      }
      if (ts.isImportEqualsDeclaration(node) || ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword || ts.isMetaProperty(node)) throw new Error(`禁止动态模块加载：${file}`);
      if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && ts.isIdentifier(node.tagName) && ['script', 'iframe', 'object', 'embed', 'link', 'base', 'meta'].includes(node.tagName.text)) throw new Error(`不支持的运行时元素：${node.tagName.text}`);
      if (ts.isIdentifier(node) && unsafeIdentifiers.has(node.text)) throw new Error(`动效使用了不允许的浏览器或系统能力：${node.text}`);
      if (ts.isStringLiteralLike(node) && /(?:\/Users\/|\/Volumes\/|\bfile:\/\/|\bjavascript:)/i.test(node.text)) throw new Error(`动效包含开发机路径或脚本 URL：${file}`);
      if (ts.isStringLiteralLike(node)) {
        if (node.text.startsWith('/') || /^[a-z]:\\/i.test(node.text)) throw new Error(`动效包含绝对运行时路径：${file}`);
        if (/^https?:\/\//i.test(node.text) && !/^https?:\/\/www\.w3\.org\//i.test(node.text)) throw new Error(`动效不能依赖远程 URL：${file}`);
        const asset = assetReference(file, node.text);
        if (asset) visit(asset);
        else if (assetExtensions.has(path.extname(node.text).toLowerCase()) && !node.text.startsWith('data:')) throw new Error(`素材路径不存在或不便携：${node.text}`);
      }
      ts.forEachChild(node, walk);
    };
    walk(tree);
  };
  visit(entry); return { collected, runtimeAssets, assetReference };
}
function adapter(id: string, name: string, entry: string, exportName: string, duration: number, absolute = false) {
  const runtime = absolute ? path.join(hostRoot, 'src/effects/imported/runtime') : '../../imported/runtime';
  const types = absolute ? path.join(hostRoot, 'src/effects/types') : '../../types';
  return `import type { ComponentType, CSSProperties } from 'react';
import type { EffectDef, EffectProps } from ${JSON.stringify(types)};
import { numberParam, useImportedTime } from ${JSON.stringify(runtime)};
import type { ImportedParams } from ${JSON.stringify(runtime)};
import { ${exportName} as ImportedFrame } from ${JSON.stringify('./' + entry.replace(/\.tsx?$/, ''))};
import defaults from './params.default.json';
import controls from './controls.json';
const Frame = ImportedFrame as ComponentType<{params: ImportedParams; time: number}>;
function StudioMotion({params, playToken}: EffectProps<ImportedParams>) {
  const time = useImportedTime(params, playToken);
  // CardShell exposes global * card scale; the pure Frame already applies card scale.
  const cardScale = Number(params.scale) || 1;
  const style = { position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', transformOrigin: 'center',
    transform: \`translate(\${numberParam(params.offsetX, 0)}px, \${numberParam(params.offsetY, 0)}px) scale(calc(var(--hud-scale, 1) / \${cardScale}))\` } as CSSProperties;
  return <div className="hud studio-motion" style={style}><div style={{width:'100%',height:'100%','--hud-scale':1} as CSSProperties}><Frame params={{...defaults,...params,offsetX:0,offsetY:0}} time={time}/></div></div>;
}
export const effect: EffectDef<ImportedParams> = { id: ${JSON.stringify(id)}, name: ${JSON.stringify(name)},
  description: ${JSON.stringify(`独立动效入库 · 参考时长 ${duration}s；视觉效果以预览和人工确认为准`)},
  selfPosition: true, defaults, controls: controls as EffectDef<ImportedParams>['controls'], Component: StudioMotion };
export default effect;
`;
}
function compile(stage: string) {
  const declarations = path.join(stage, 'assets.d.ts');
  fs.writeFileSync(declarations, [...assetExtensions, '.css'].map(ext => `declare module '*${ext}' { const source: string; export default source; }`).join('\n'));
  const options: ts.CompilerOptions = { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, jsx: ts.JsxEmit.ReactJSX, strict: true, noEmit: true, skipLibCheck: true, resolveJsonModule: true, allowSyntheticDefaultImports: true, esModuleInterop: true, types: ['react'], typeRoots: [path.join(hostRoot, 'node_modules/@types')] };
  const host = ts.createCompilerHost(options);
  host.resolveModuleNames = (names, containing) => names.map(name => ts.resolveModuleName(name, name === 'react' || name.startsWith('react/') ? path.join(hostRoot, 'src', 'typecheck.tsx') : containing, options, host).resolvedModule);
  const program = ts.createProgram([path.join(stage, 'adapter.tsx'), declarations], options, host);
  const diagnostics = ts.getPreEmitDiagnostics(program).filter(diagnostic => diagnostic.category === ts.DiagnosticCategory.Error);
  if (diagnostics.length) throw new Error('动效受控类型检查失败：' + diagnostics.slice(0, 4).map(diagnostic => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')).join('；'));
  fs.rmSync(declarations);
}

export async function installMotionEffect({ root, effectDir, warehouseRoot, signal, commitGuard }: MotionImportOptions): Promise<{ id: string; name: string; directory: string }> {
  checkSignal(signal);
  root = path.resolve(root); warehouseRoot = path.resolve(warehouseRoot); effectDir = path.resolve(effectDir);
  if (!inside(warehouseRoot, effectDir) || effectDir === warehouseRoot) throw new Error('动效目录必须位于授权 warehouseRoot 内');
  if (!fs.lstatSync(warehouseRoot).isDirectory() || fs.lstatSync(warehouseRoot).isSymbolicLink()) throw new Error('warehouseRoot 不能是符号链接');
  for (let current = effectDir; current !== warehouseRoot; current = path.dirname(current)) if (fs.lstatSync(current).isSymbolicLink()) throw new Error('动效目录路径包含符号链接');
  const all = inventory(effectDir), manifest = json(effectDir, 'manifest.json');
  if (!object(manifest) || manifest.status !== 'complete' || typeof manifest.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(manifest.id) || typeof manifest.name !== 'string' || !manifest.name.trim() || manifest.name.length > 120) throw new Error('manifest 标识、名称或交付状态无效');
  if (!object(manifest.canvas) || manifest.canvas.width !== 1920 || manifest.canvas.height !== 1080 || manifest.canvas.transparent !== true) throw new Error('当前仅支持 1920×1080 透明动效');
  if (typeof manifest.duration_seconds !== 'number' || !Number.isFinite(manifest.duration_seconds) || manifest.duration_seconds <= 0 || manifest.duration_seconds > 3600) throw new Error('动效时长无效');
  if (!object(manifest.dependencies) || !own(manifest.dependencies, 'react') || Object.keys(manifest.dependencies).some(name => name !== 'react')) throw new Error('当前动效仅允许 React 依赖，不能安装其他依赖');
  const entry = relativeFile(manifest.entry, '入口'), paramsFile = relativeFile(manifest.params, '参数'), controlsFile = relativeFile(manifest.controls, '控件'), verificationFile = relativeFile(manifest.verification, '验证报告');
  if (!entry.startsWith('src/') || !/\.tsx?$/.test(entry) || typeof manifest.export_name !== 'string' || !/^[A-Za-z_$][\w$]*$/.test(manifest.export_name)) throw new Error('动效入口或具名导出无效');
  const defaults = json(effectDir, paramsFile);
  if (!object(defaults) || Object.keys(defaults).some(key => ['constructor', 'prototype', '__proto__'].includes(key) || key.startsWith('__'))) throw new Error('动效默认参数无效');
  const controlList = controls(json(effectDir, controlsFile), defaults);
  const report = json(effectDir, verificationFile); verification(report, all);
  const { collected, runtimeAssets, assetReference } = runtimeFiles(effectDir, entry, all);
  if (manifest.assets !== undefined && !Array.isArray(manifest.assets)) throw new Error('assets 必须是相对路径数组');
  for (const value of (manifest.assets as unknown[] | undefined) ?? []) {
    const file = relativeFile(value, '素材');
    if (!assetExtensions.has(path.extname(file).toLowerCase())) throw new Error(`不支持的素材类型：${file}`);
    collected.set(file, readFile(effectDir, file, 32_000_000)); runtimeAssets.add(file);
  }
  if (collected.size > 1000 || [...collected.values()].reduce((sum, bytes) => sum + bytes.length, 0) > 128_000_000) throw new Error('动效运行时产物超过大小或文件数量限制');
  const hash = crypto.createHash('sha256').update(JSON.stringify({ manifest, defaults, controls: controlList }));
  for (const [name, bytes] of [...collected].sort(([a], [b]) => a.localeCompare(b))) hash.update(name).update(bytes);
  const id = `studio-${manifest.id}-${hash.digest('hex').slice(0, 10)}`;
  const sourceParent = directories(root, 'src/effects/studio'), publicParent = directories(root, 'public/motion-imports');
  const directory = path.join(sourceParent, id), publicDirectory = path.join(publicParent, id);
  if (fs.existsSync(directory) || fs.existsSync(publicDirectory)) throw new Error(`动效已存在，禁止覆盖：${id}`);
  const stagingParent = directories(root, '.motion-import-staging');
  const stage = fs.mkdtempSync(path.join(stagingParent, 'import-')), stagedAssets = path.join(stage, '.public-assets');
  let lock: number | undefined, assetsCommitted = false, committed = false;
  const lockPath = path.join(sourceParent, `.${id}.lock`);
  try {
    lock = fs.openSync(lockPath, 'wx');
    const assetUrl = (file: string) => `/motion-imports/${id}/${file}`;
    const rewriteValue = (value: unknown): unknown => {
      if (typeof value === 'string' && /^(?:\/|[a-z]:\\|file:|https?:\/\/)/i.test(value)) throw new Error('运行参数不能包含绝对文件路径或远程依赖');
      if (typeof value === 'string' && runtimeAssets.has(value)) return assetUrl(value);
      if (Array.isArray(value)) return value.map(rewriteValue);
      if (object(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, rewriteValue(item)]));
      return value;
    };
    for (const [file, bytes] of collected) {
      directories(stage, path.posix.dirname(file) === '.' ? '' : path.posix.dirname(file));
      let output = bytes;
      if (/\.tsx?$/.test(file)) {
        const text = bytes.toString('utf8'), tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
        const replacements: Array<{ start: number; end: number; value: string }> = [];
        const walk = (node: ts.Node) => {
          const modulePath = node.parent && (ts.isImportDeclaration(node.parent) || ts.isExportDeclaration(node.parent)) && node.parent.moduleSpecifier === node;
          if (ts.isStringLiteralLike(node) && !modulePath) {
            const asset = assetReference(file, node.text);
            if (asset && runtimeAssets.has(asset)) replacements.push({ start: node.getStart(tree), end: node.end, value: JSON.stringify(assetUrl(asset)) });
          }
          ts.forEachChild(node, walk);
        };
        walk(tree);
        let rewritten = text;
        for (const edit of replacements.sort((a, b) => b.start - a.start)) rewritten = rewritten.slice(0, edit.start) + edit.value + rewritten.slice(edit.end);
        output = Buffer.from(rewritten);
      }
      fs.writeFileSync(path.join(stage, file), output);
      if (runtimeAssets.has(file)) {
        directories(stage, '.public-assets/' + path.posix.dirname(file));
        fs.writeFileSync(path.join(stagedAssets, file), bytes);
      }
    }
    // Asset imports and CSS url() remain relative for Vite. Plain parameter asset
    // references use the portable public namespace instead of a machine path.
    fs.writeFileSync(path.join(stage, 'params.default.json'), JSON.stringify(rewriteValue(defaults), null, 2));
    fs.writeFileSync(path.join(stage, 'controls.json'), JSON.stringify(controlList, null, 2));
    fs.writeFileSync(path.join(stage, 'import-verification.json'), JSON.stringify({ source: report, host: { status: 'passed', method: 'TypeScript compiler API; paths and dependencies checked without executing source', visual_review: 'required', alpha_video_export: 'not_run' } }, null, 2));
    fs.writeFileSync(path.join(stage, 'adapter.tsx'), adapter(id, manifest.name, entry, manifest.export_name, manifest.duration_seconds, true));
    compile(stage);
    fs.writeFileSync(path.join(stage, 'adapter.tsx'), adapter(id, manifest.name, entry, manifest.export_name, manifest.duration_seconds));
    checkSignal(signal); await commitGuard?.(); checkSignal(signal);
    if (fs.existsSync(directory) || fs.existsSync(publicDirectory)) throw new Error(`动效已存在，禁止覆盖：${id}`);
    if (fs.existsSync(stagedAssets)) { fs.renameSync(stagedAssets, publicDirectory); assetsCommitted = true; }
    // No await between the guard and publication: a stale task cannot publish
    // after another event-loop task changes its workflow version.
    fs.renameSync(stage, directory); committed = true;
    return { id, name: manifest.name, directory };
  } finally {
    if (lock !== undefined) { fs.closeSync(lock); fs.rmSync(lockPath, { force: true }); }
    if (!committed) { fs.rmSync(stage, { recursive: true, force: true }); if (assetsCommitted) fs.rmSync(publicDirectory, { recursive: true, force: true }); }
  }
}
