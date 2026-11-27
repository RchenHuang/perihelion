/** 使用真实等待时间加载素材；页面错误必须让导出失败，不能当成已就绪。 */
export async function waitForExportAssets(page, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (true) {
    const pending = await page.evaluate(() => {
      if (typeof window.__pendingVidFrames !== "function") throw new Error("导出页面需要更新，请重启本地服务");
      return window.__pendingVidFrames();
    });
    if (!pending) return;
    if (Date.now() >= deadline) throw new Error(`素材加载超时：仍有 ${pending} 项未就绪，请检查图片或视频素材后重新导出`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
