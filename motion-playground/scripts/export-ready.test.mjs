import test from "node:test";
import assert from "node:assert/strict";
import { waitForExportAssets } from "./export-ready.mjs";

test("素材加载异常原样传出，不能继续截图", async () => {
  const failure = new Error("图片加载失败：missing.png");
  await assert.rejects(waitForExportAssets({ evaluate: async () => { throw failure; } }), error => error === failure);
});

test("素材一直未就绪时明确失败", async () => {
  await assert.rejects(waitForExportAssets({ evaluate: async () => 2 }, 0), /素材加载超时.*2/);
});

test("等待加载完成后继续，不把仍在加载的图片当成完成", async () => {
  let checks = 0;
  await waitForExportAssets({ evaluate: async () => ++checks < 3 ? 1 : 0 }, 1000);
  assert.equal(checks, 3);
});

test("加载过程中出现的异常同样终止等待", async () => {
  let checks = 0;
  await assert.rejects(waitForExportAssets({ evaluate: async () => {
    if (++checks > 1) throw new Error("图片加载失败"); return 1;
  } }), /图片加载失败/);
});

test("旧导出页面缺少素材检测接口时明确要求更新", async () => {
  const previous = globalThis.window;
  globalThis.window = {};
  try { await assert.rejects(waitForExportAssets({ evaluate: async fn => fn() }), /导出页面需要更新/); }
  finally { if (previous === undefined) delete globalThis.window; else globalThis.window = previous; }
});
