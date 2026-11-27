# 数据与自动化评测工作台

入口：顶部「测评与监控」→「数据与回归」。平台复用已有实验与改进、Agent 执行器、记忆控制及渲染链路，不要求另外部署数据库服务。

## 正常使用

1. 正常研究、写稿、修改、动效编排和审片。新执行任务会保存任务编号、实际输入与产物、来源版本和反馈；不会自动扫描以前的个人稿件。采集失败会显示错误，但不会把已经完成的业务任务改成失败。
2. 在「任务与来源」查看证据，填写保留理由、用途和分组，加入待审核样本。已有项目可以明确保存**当前**快照；当前快照不能冒充过去任务的原始输入。
3. 在「标注与审核」定义必须满足的字段条件、独立质量标准和依据。模型建议与人工标注分开记录；必须明确审核最新版本。修订不覆盖历史，旧审核不会自动批准新版本。整理样本与审核答案不会确认长期用户偏好。
4. 在「数据集版本」选择已审核样本，填写版本名和可选来源截止时间，发布固定版本。发布清单保存样本、来源、标注、父版本和分组；同项目、同录音及相近样本不能跨开发、验证和测试组。优化用途要求三组独立材料；回归用途可只包含需要检查的分组。
5. 「用此版本安排回归」可运行历史回放，或使用当前已经合法配置的模型重新执行。回放只能检验已有产物及评分流程，不能证明新策略有效。真实实验可选基线、仅长期记忆、仅参考、共同使用四组；共同研究、观点和本期要求保持一致。
6. 在「回归队列」查看尝试、错误、时长预算、恢复点，取消或恢复任务。中断会复用原实验和剩余预算，不能通过恢复重置次数或费用预算。
7. 在「基线对比」选择同一固定数据与评分标准的两次实验，查看硬约束、独立评分覆盖、逐任务逐维度质量、耗时、费用和 token 覆盖。可下载 JSON、HTML、JUnit。事实或授权失败不能被高平均分抵消；没有评分、费用或实际模型证据会保留未知。

「送到实验与改进」可进入已有多轮优化：开发组提出候选，验证组选优，保留测试只用于最终检查。已曝光测试不能重新用于本轮优化；回归用途的数据集不能进入优化器。采用策略需要真实独立门禁证据，合成资料不能批准采用。采用与回退仍需用户明确操作。

## 来源、隐私与保留

- 实际制作、真实模型实验、历史回放、程序资料分别统计。程序资料即使调用了模型，仍保留合成来源，不会变成个人效果证据。
- 元数据与追加记录保存在本机 SQLite，内容保存在 SHA-256 寻址的私有 JSON 文件中。输入使用可恢复快照，不仅是 hash；模型、提示词、研究、记忆、参考与模板来源随任务/实验保存。
- 自动处理常见凭据字段、邮件和手机号，不能保证消除自由文本中的全部敏感信息；发布前需查看实际证据。素材路径保存在私有快照，证据 API 不提供任意路径文件读取。
- 证据详情可以限制读取、恢复读取、设置到期或删除内容。限制后，已有实验的公开接口也隐藏相关快照与产物，后续执行/优化/采用会拒绝读取。不可变来源、处理历史及已有私有实验存档仍保留；**这不是对原始稿件、素材、备份、外部 trace 或所有磁盘副本的彻底擦除**。
- 数据服务仅允许本机合法 Host/Origin/连接；开发服务器禁止直接静态读取私有目录。不是多人远程 SaaS 的账号与权限系统，不应直接暴露到公网。
- 实验执行禁用生产学习，评测标签不进入记忆；缺少来源时间或记忆时间的历史资料需人工审查，不能仅凭程序校验认定不存在泄漏。

## 命令与隔离验证

日常启动方式不变。默认由应用内部队列执行；独立工作进程时，应用设置 `OVERLAY_PLATFORM_WORKER=external`，再运行：

```sh
npm run platform:worker -- --data-dir /absolute/private-memory/data-platform --url http://127.0.0.1:5177
```

应用与 worker 必须指向同一队列。应用是 QualityLab 的唯一写入者；独立 worker 通过本机受租约保护的接口执行，不另开一套 Lab。进程退出后的租约恢复、预算、幂等身份和旧结果隔离由队列管理。

```sh
npm run test:platform
npm run test:quality-lab
npm run build
npm run quality:gate -- --synthetic-fixture --out reports/synthetic
npm run quality:gate -- --baseline baseline.json --candidate candidate.json --require-live --out reports/comparison
```

门禁退出码：0 通过，1 失败/上游阻断，2 输入无效。完整规则见 [QUALITY_GATES.md](./QUALITY_GATES.md)。GitHub 工作流位于**仓库根目录** `.github/workflows/quality-platform.yml`，应用工作目录是 `motion-playground`。自动 CI 只使用隔离程序资料，不持有生产模型密钥、不自动采用策略、不宣称模型效果提升。

浏览器验收必须使用新建隔离存储：

```sh
OVERLAY_PLATFORM_TEST_MODE=1 OVERLAY_NO_OPEN=1 \
OVERLAY_MEMORY_DATA_DIR=/absolute/test-runtime/memory \
OVERLAY_OBSERVABILITY_DIR=/absolute/test-runtime/observability \
OVERLAY_LANGFUSE_ENABLED=0 npm run dev -- --host 127.0.0.1 --port 5196 --strictPort

npm run test:platform:browser -- --url http://127.0.0.1:5196 \
  --data-dir /absolute/test-runtime/memory/data-platform --out reports/browser
```

该脚本在 Chromium 中操作实际页面和 React 表单，通过真实本机接口检查标注、审核、发布与队列结果；仅创建清晰标记的 SYNTHETIC 资料。它不调用模型，不代替人工质量标注。

## 可选 AI 视觉测试

Midscene `@midscene/web` 固定为 1.17.5，与主应用依赖隔离：

```sh
npm run setup:visual-tests
npm run test:platform:visual -- --url http://127.0.0.1:5196 --out reports/visual
```

使用进程环境中已经配置的 `MIDSCENE_MODEL_NAME` 和合法认证；不会寻找凭据、切换账号或购买能力。没有模型时退出码为 2，结果 `unavailable`，各步骤 `not_run`。实际运行只读视觉场景，禁止业务写请求与跨站导航，保存步骤截图和 SDK 报告；不能替代事实、授权和真实 MOV alpha 检查。目前验收环境没有视觉模型，不能声称 AI 视觉已通过。

## 参考机制

采用 [Coze Loop](https://github.com/coze-dev/coze-loop) 的数据集/评估器/实验分离、[Langfuse](https://github.com/langfuse/langfuse) 的生产证据与人工标注关联、[Microsoft Scope](https://github.com/microsoft/scope) 的条件依赖与阻断状态、[Data-Juicer](https://github.com/datajuicer/data-juicer) 的处理与去重思路、[promptfoo](https://github.com/promptfoo/promptfoo) 的持续回归报告，以及 [Midscene](https://github.com/web-infra-dev/midscene) 的可选视觉适配。除明确列出的 SDK 外是结合本项目实现这些机制，没有部署上述整套平台，也不使用它们的品牌或样例指标证明本项目效果。
