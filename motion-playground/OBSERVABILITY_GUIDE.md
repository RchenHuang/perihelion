# Overlay 测评与监控

这版先搭好可运行的框架，真实数据集、人工基准和模型改进实验随后补充。

## 先运行一次

在 `motion-playground` 启动原有工作台：

```sh
npm install
npm run dev
```

打开本机工作台，进入顶栏「测评与监控」，点击「运行框架示例」。可以查看六个样本的规则评分、下载报告、保存人工评分；「运行记录」展示它对应的执行链路。日常口播制作、审片、局部返工、导出和记忆学习自动记录。

预设示例的输出写在数据文件里，仅验证框架的评分和报告功能。通过率 100% 不表示真实 Agent 达到这个质量，也不能写进简历作为业务提升指标。

## 组成与接入位置

- 追踪使用官方 Langfuse / OpenTelemetry SDK，`server/observability.ts` 负责上下文、脱敏和本机记录。
- `WorkflowService` 每次后台操作建立独立链路，同一制作以 `runId` 关联；等待用户选择时结束当前操作，不把人工等待算成 Agent 执行时间。
- `AgentManager.executeJson` 记录实际角色、任务、后端、模型配置、输入摘要、交付与失败。inbox 附带 `traceparent`；这不意味着 CLI 内部已接入该上下文。
- `Models.complete` 记录直接 API 请求及供应商返回的原始用量。没有数据时标记不可用；CLI 用量暂时未知，订阅账号费用不换算成虚构的 API 账单。
- 记忆召回、学习、聊天管理，规则检查、关键帧渲染和透明图层渲染均有对应观测。
- `evals/core.mjs` 提供数据集校验、规则评分、执行接口和统一报告，Promptfoo 使用同一套接口。
- 本机页面来自 `src/observability/`，接口为 `/api/observability/`。

当前成功率是最近记录中“已完成／已完成和失败”的执行环节比例，不等于整条视频的满意率；取消、中断、示例和历史回放不计入。P95 是这批已完成或失败环节的耗时分位数，也不是完整视频端到端耗时。

## 三种测评模式

```sh
# 不调用模型，检查框架能否连通
npm run eval:smoke

# 首次使用时安装独立的可选工具，再运行相同示例与评分
npm run setup:promptfoo
npm run eval:promptfoo
npm run eval:view

# 对真实历史结果重新评分，不重新执行 Agent
npm run eval:run -- --mode replay --dataset /absolute/path/to/replay.json --experiment baseline

# 比较相同输入、评分标准和模式的两份报告
npm run eval:compare -- /absolute/path/to/before.json /absolute/path/to/after.json
```

每份报告保留运行模式、样本来源、实验标签、任务与评分定义的 SHA-256、逐项得分、失败原因和实际结果。示例、历史结果和真实运行必须分别标注。

## 数据文件

从 `evals/datasets/real.template.json` 复制一份，替换素材后使用。模板里的占位输入本身不可运行。

- `source`：`synthetic` 或 `real`，表示样本来源。
- `input`：现有 `WorkflowInput`，需要原文、字幕、时长、帧率、本机音频 URL、实际模板目录及本条要求。
- `selection`：真实实验中明确指定风格与候选的序号，不能临时手选后宣称是固定条件下比较。
- `export`：默认 `false`，到 `ready` 后结束；设置 `true` 才进行实际视频导出。
- `checks`：每项有 `name`、`path`、`op` 和所需 `value`。路径如 `status`、`doc.cards.0.params.title`；支持 `equals`、`contains`、`not-contains`、`length`、`min`、`max`、`exists`。
- 回放需增加 `recordedOutput` 和 `provenance.runId`，记录历史实际交付及来源。

通过与否取决于全部规则项；平均规则分按权重统计。缺失字段不能当作通过，调用异常进入失败结果，不会导致后面的样本被遗漏。语义和画面质量须结合人工评分，后续可扩展独立模型评分器并校准。

## 真实批量实验要隔离

正常工作台会记录日常使用，但真实批量测评入口拒绝操作日常服务。实验中的自动选卡和导出可能产生学习事件，必须在独立记忆目录执行。

在一个终端启动实验工作台：

```sh
OVERLAY_EVAL_ISOLATED=1 \
OVERLAY_MEMORY_DATA_DIR="$PWD/.memory-evals" \
OVERLAY_OBSERVABILITY_DIR="$PWD/.observability-evals" \
BROWSER=none npm run dev -- --host 127.0.0.1 --port 5178
```

在这个实验工作台中导入真实素材、配置记忆模型，并在「Agent 管理」显式配置四角色模型。CLI 使用已有本机登录，模型账号凭据不复制进测试集。然后：

```sh
OVERLAY_OBSERVABILITY_DIR="$PWD/.observability-evals" npm run eval:run -- --mode live --base http://127.0.0.1:5178 \
  --dataset /absolute/path/to/real.json --experiment prompt-v1
```

真实接入调用现有 `/api/workflow/create`、`action` 和 `run`，通过现有验证、独立 CLI 和真实渲染。默认不自动批准更换模板；需要人工确认、执行失败或审片未解决时，保留实际状态供评分。整体等待超时会请求取消已创建的任务。

每个实验使用明确的角色模型和选择策略，固定素材、模板库与初始记忆。运行前会记录初始记忆指纹；不同指纹的结果不能单独归因于提示词或模型。多次实验需恢复相同记忆种子；不同样本中的导出学习也可能改变后续条件。框架目前不自动重置数据库，也不声称逐 token 重放 CLI 会话。

## 本机存储与 Langfuse

Promptfoo 安装在独立的 `tools/promptfoo/`，不进入业务运行依赖。本机监控和内置测评不依赖它。

默认数据在 `.observability/`：`traces.jsonl` 为有大小上限的近期运行记录，`reports/` 为测评报告，`feedback.jsonl` 为人工评分。生产记忆仍在原有 `.memory/`。运行记录不进入 Git。

默认不会向 Langfuse 发送数据。要连接已有的本机 Langfuse 实例，可参照 `.env.observability.example` 设置服务端环境变量，并将 `OVERLAY_LANGFUSE_ENABLED` 设为 `1`。变量需要传给启动 Node 服务的进程，不使用 `VITE_` 前缀，也不进入浏览器。

本机页面不依赖 Docker。当前交付提供 Langfuse SDK 导出接入，独立 Langfuse 服务还需安装并启动；这次未部署该服务。[官方自托管说明](https://langfuse.com/self-hosting)

输入输出会限制长度与深度，凭据字段和图片 base64 会被屏蔽；完整媒体文件不会进入记录。监控写入失败会在页面提示，不改变原有业务结果。

## 验证与面试展示

```sh
npm run test:observability
npm run test:workflow
npm run test:agents
npm run test:render
npm run build
```

演示顺序：运行一次真实制作 → 在记录里定位某个阶段 → 查看输入、交付、状态和耗时 → 展示对应测试案例 → 修改一个因素 → 同条件重新测评 → 用报告比较质量与代价。

现阶段可以说明已实现可追溯执行、实验隔离、规则与人工评分、可复现报告。真实审片准确率、记忆污染率和模型改进幅度，必须等有标注数据后测量，不能用框架示例或程序测试数量替代。

## 可选工具的依赖状态

主应用依赖审计当前为零风险项。可选 Promptfoo 0.124.1 的扩展服务商／代理相关上游依赖仍有 10 项高风险审计项，目前没有适合本项目的无破坏修复；因此它被隔离在工具目录，默认不安装进业务应用。此次只使用本机自定义 provider，未启用相关代理和证书功能。后续更新该工具时需重新审计，不建议自动执行强制降级或升级。
