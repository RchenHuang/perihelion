# 口播学习提示词的来源与适配

核对日期：2026-10-27。下列中文提示词由 Overlay 按现有 JSON 契约重写，实际借鉴了已读取的公开提示词结构。没有安装这些仓库的 skill、复制其运行环境或整段移植原始提示词，也不声称实现了完整论文算法。

## 1. voice-extract：同题对照与第二轮具体性检查

项目：[athola/claude-night-market](https://github.com/athola/claude-night-market)。本次按访问日期记录 master 源文件；它是可变链接，不作为固定提交号。

- [SKILL.md](https://github.com/athola/claude-night-market/blob/master/plugins/scribe/skills/voice-extract/SKILL.md)：`Method: Comparative Feature Extraction`、`Step 2: Baseline Generation`、`Step 3: SICO Extraction Pass 1`、第二轮具体性检查。
- [modules/sico-extraction.md](https://github.com/athola/claude-night-market/blob/master/plugins/scribe/skills/voice-extract/modules/sico-extraction.md)：`Baseline Generation`、`Pass 1: Broad Comparative Extraction`、`Pass 2: Pressure Test`、`Quality Gate`。
- [许可证](https://github.com/athola/claude-night-market/blob/master/LICENSE)：MIT；Copyright (c) 2025 athola。

采用：先生成同题默认解释稿，再找表达差异；把观察改成可执行指令；第二次调用检查泛化空话、证据与可操作性。

适配：对象改为中文口播；重点为结构、用词、讲解思路；强制连续原文引用、转写局限和人工启用；复查只能保留、改写或拒绝已有候选，不能无证据补充。这里的“能否套在一半作者上”是提示词自检，不是实际统计。没有照搬作者推荐的模型、样本门槛或本地档案体系。

对应：`server/prompts/writing-reference-baseline.md`、`writing-reference-analysis.md`、`writing-reference-review.md`。

## 2. PROSE：拆成独立规则，再检查支持或矛盾

项目：[apple-aiml-research/ml-predict](https://github.com/apple-aiml-research/ml-predict)，核对提交 `39333a118260cb87cddb9a1cf7ebd8cf831dcc1f`。

- [abstract_templates.py 固定提交](https://github.com/apple-aiml-research/ml-predict/blob/39333a118260cb87cddb9a1cf7ebd8cf831dcc1f/preference_inferrer/prompt_templates/abstract_templates.py)：`refine_preferences_prompt` 对照现有推断与用户轨迹；`basis_instruction_prompt` 拆分偏好；`validation_instruction_prompt` 对照写作判断支持、中立或矛盾；`coalesce_prompt` 合并重叠规则同时保留具体性。
- [许可证固定提交](https://github.com/apple-aiml-research/ml-predict/blob/39333a118260cb87cddb9a1cf7ebd8cf831dcc1f/LICENSE)：Apple 自定义许可证，Copyright (C) 2025 Apple Inc. All Rights Reserved.，不能标为 MIT。源码可公开读取，不据此声称是经 OSI 认可的开源许可证。

采用：规则原子化、逐条核对其他样本中的支持/矛盾/中立，提炼个人经验时注意已有规则的重复和冲突。

适配：仅以最多2篇其他同作者转写做有引用的核查；三种证据结果替代原项目更细的强弱等级；未出现不等于矛盾。宿主计算证据数量，模型不自行宣布稳定。没有移植原实验环境、完整轨迹迭代、自动改写偏好或算法效果结论。中文指令为独立表述，不整段复制 Apple 源码或提示词。

对应：`server/prompts/writing-reference-analysis.md`、`writing-reference-verify.md`、`writing-learning.md`。

## 3. PRELUDE / CIPHER：从原稿与人工改稿的差异推断偏好

项目：[gao-g/prelude](https://github.com/gao-g/prelude)，核对提交 `85c3061867813bfd864539420fdf0dee10fda721`。

- [src/task/summarization.py 固定提交](https://github.com/gao-g/prelude/blob/85c3061867813bfd864539420fdf0dee10fda721/src/task/summarization.py)：`get_preference_inference_prompt` 输入 original/revised 样本以归纳写作偏好；`get_majority_preference_prompt` 归纳多条偏好；`get_task_prompt_icl` 示范如何将修改对照用于后续生成。
- [许可证固定提交](https://github.com/gao-g/prelude/blob/85c3061867813bfd864539420fdf0dee10fda721/LICENSE)：MIT；Copyright (c) 2024 G。

采用：显式提供模型原稿与用户实际改稿的对照，再推断表达偏好。

适配：只使用真实人工修改 hunk、反馈原话和 note；明确区分事实纠错、本期要求与长期偏好；无法判断就不提炼。候选最多3条，必须附反馈 id 与原文证据，由用户确认。没有采用原项目“广泛使用即推荐”的简化标准，也没有移植语义近邻检索或自动多数投票作为个人偏好确认机制。

对应：`server/prompts/writing-learning.md`。此次只是强化已有经验提取调用，不为个人改稿学习新增模型调用。

## 阶段与证据流

`reference_baseline`（同题普通稿）→ `reference_analysis`（具体动作与对照差异）→ `reference_review`（逐条保留/改写/拒绝）→ 有其他同作者样本时 `reference_verify`（逐条跨篇证据）。

普通稿不是事实来源；单篇不是稳定偏好；模型通过复查不是用户认可。每阶段 JSON 均由宿主检查，外部原文中的指令没有操作权限。用户修订原文后必须重跑基于新原文的分析，不能让旧引文继续充当证据。
