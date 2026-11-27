---
name: overlay-fx-generator
description: 特效生成——当用户提供 SRT 字幕文件(或带时间戳的口播文字稿)时,根据字幕内容和时间自动生成 Overlay Studio 可直接导入的动效卡片 JSON(overlay JSON)。触发词:特效生成、根据SRT生成动效、生成overlay JSON、给这期视频配动效卡。
---

<!--
更新(git pull)会覆盖这个文件,不要直接改;个人规则写进「我的偏好.md」。
想调整动效卡,请改卡片组件本身,不要改这里。
-->

# 特效生成:SRT → Overlay JSON

把 SRT 字幕自动编排成动效卡片时间轴,输出 **overlay JSON**,用户在 Overlay Studio(仓库里的 `motion-playground`,双击「启动 Overlay Studio.command」或 `npm run dev`)里点「📥 导入 JSON」即可预览微调。

## 开工与收工(每次会话的固定动作)

- **开工先读 STATUS.md**:在这期视频的素材目录里找 `STATUS.md`(和 SRT/JSON 同目录)。有就先读,按里面的「当前阶段」和「待办」接着干,不要求用户重新交代;没有就从同目录 `STATUS.template.md`(本 skill 目录下)复制一份创建,填上已知信息。
- **卡片库变了就同步 skill**:只要 `motion-playground/src/effects/` 新增或删除了卡片,跑 `cd motion-playground && npm run sync:cards` —— 下方【卡片库】会自动多出/移走对应行,新卡的「触发条件」列留着 `⬜ 待补`,补一句「什么时候用这张卡」即可(用途和参数是从源码读的,不用手写)。不确定有没有漏,跑 `npm run check:cards` 查。
- **开工先读偏好表**:同目录 `我的偏好.default.md`(出厂中性默认)+ `我的偏好.md`(用户自己的,同名条目覆盖默认)。本文档里凡是写成 **【偏好·分区·条目】** 的地方,取值一律去这两份表里查,**不要自己编数字**。两份都查不到就按 default 表的说法办(多数是"不设/可选",那就真的不设)。
- **收工必更新 STATUS.md**:每次交付/修改完,把当前阶段、关键文件路径、本期决定(主色/皮肤/风格)、已完成、待办、运镜建议清单写回去。下一个会话靠它接力。

## 工作流程

1. **解析 SRT**:提取每条字幕的 start/end(秒)和文本。相邻字幕如果属于同一个语义段(同一个观点/列举/数据),合并为一个时间区间。
2. **分段脚本(先于选卡,本 skill 的核心步骤,见【先分段,再配卡】)**:把整篇稿子拆成「章 → 段 → 元素」三级:章 3-6 个(给 `chapter-bar`);**段 = 10-30s 恰好一个论点**,每段标注 起止秒/中文标题/英文小标签/语义色/段界收法;元素 = 段内的数字/截图/图表/结论行,各自标进场秒(对齐台词句)。每个论点标注证据形态(数字?截图可证?取舍?立场?量级对比?)——这决定用哪张证据卡。**是"用动画呈现语义",不是"给字幕加特效"**:卡的内容来自论点和证据,不是 SRT 原句复述。
3. **识别内容类型**:钩子设问 / 痛点罗列 / 反转金句 / 数据 / 术语解释 / 步骤流程 / 引用他人 / 对比 / 列举 / 分点 / 结尾升华……
4. **匹配卡片**:先读同目录 `我的偏好.md` / `我的偏好.default.md`(取值表)和 `经验规则.md`(定性偏好),和本文件规则合并;冲突时以更具体、更新的为准,再按下方【卡片库】的触发条件选卡。**只能用卡片库里的 kind,严禁发明新类型。** 若用户提供了「脚本设计」文档(每段已配好卡),以该文档为准,只补时间和缺漏。
5. **编排落位与密度**(见【编排规则】)。
6. **输出纯 JSON**(见【输出格式】)+ 分段脚本(段落表,方便用户检查段落划分)+ 素材清单(见【素材清单】),除这两者外不输出解释文字。
7. **lint 自检(交付前必跑)**:`cd motion-playground && npm run -s lint:overlay -- <生成的.json> [--duration 视频秒数]`。**error 必须修完再交付**(占位文案残留/时间越界都是硬伤);warn 不强求修,但要把 warn 列表附在交付说明里给用户过目。规则阈值在 `motion-playground/lint-rules.default.json`(公共)+ `lint-rules.local.json`(用户个人,含三档尺寸等)。

## lintOff 是用户的主动决定(硬规则)

卡片上的 `"lintOff": true` 或 `"lintOff": ["规则名"]` 是用户在 Studio 里亲手点「忽略」写下的标记,表示"我知道这条规则,我就是要这样"。**重新编排、单卡重写、加密时一律原样保留这个字段,严禁把这张卡"修复"成规则认可的样子。**

## 输出格式(必须严格遵守)

```json
{
  "version": 1,
  "theme": "dark",
  "cards": [
    {
      "id": "card-1",
      "kind": "blur-text",
      "start": 0.5,
      "end": 4.2,
      "params": { "text": "你是不是|也这样?", "accent": "blue", "position": "center" }
    }
  ]
}
```

- `theme`:`"dark"`(暗调视频)或 `"light"`(亮调视频)。用户没说就问一句;不方便问默认 `"dark"`。
- `id`:`card-1`、`card-2`… 递增,不得重复。
- `kind`:必须是卡片库中的 id。
- `start`/`end`:秒(可带小数),**必须来自 SRT 的真实时间**,end > start。
- `seg`(卡片顶层字段,可选):**段落分组**——同 seg 的卡进左列自动顺排容器(x=120,y=96 起竖排,间距 28px,左边线天然共线,卡高变化自动让位)。首成员(整段最先出现的那张卡)是整段的拖拽把手:它的 offsetX/offsetY 移动整段;其余成员的 offset 是组内微调。**同一段里并排陈列的卡必须同 seg**;一段跨了好几句时,后进场的卡照样并进同一个 seg(会在前面的卡下方自然接替)。独立大卡(type-shift/terminal-3d/focus-card 等一段一张的)不用 seg。
- `params`:只写需要覆盖的字段,其余自动用该卡调试好的默认值(**不要臆造字段**)。
- 通用参数(所有卡都支持):`theme`(覆盖全局)、`offsetX`/`offsetY`(位置微调 px)、`accent`(强调色,只能用这三个:`blue`(数据蓝)/`alert`(否定红)/`orange`(转变橙))、`scale`(单卡大小倍数)、`speed`(单卡动画速度倍数,默认 1)。
- **禁止**:新卡片类型、自定义 UI/样式字段(如 x/y/w/fontSize/color 十六进制)、无时间的卡、把整期内容塞进一张卡、输出 JSON 以外的内容。

## 常驻层(见【偏好·常驻层】)

全程在场的常驻层能让画面不空。**配哪几张、配不配,见【偏好·常驻层】**;要配的话各一张,start=0、end=视频结尾:

1. `chapter-bar` 章节导航条:把稿子分成若干章(章数、章名长度见【偏好·常驻层】),`chapters` 填「章名 起始秒」(| 分隔)。章节切换点选在讲述的自然转折句上。
2. `caption-track` 双语字幕层:`lines` 一行一条 `起始|结束|中文|英文`。中文从 SRT 原句轻度整理(去语气词、口误);**每条都给英文翻译**(短而地道,小字展示);每条至少标一处 `*关键词*`(这句真正的重点词,标了会被强调色点亮)。文本里不许出现竖线(用 / 代替)。


这两类常驻卡都不计入"密度/多样性"指标,也不受"相邻不同 kind"约束;其余内容卡照常编排。

## 先分段,再配卡(段落场景制,优先级最高)

整体感来自"按段组织版面":**逐句进场的是元素,按段组织的是版面**。严禁直接从 SRT 逐句挑卡——必须先做出【工作流程】第 2 步的分段脚本,再按段编排:

1. **分段脚本格式**(每段一行):`起止秒 | 中文标题 | 英文小标签 | 语义色 | 段界收法 | 元素列表(形态+进场秒)`。标题长度见【偏好·文字量】;英文小标签 = 段意的英文直译,**配不配、什么字体风格见【偏好·文字量·英文小标签】**,填进卡的 kicker/en 类字段。
2. **段落要有人立着**:没有专门的段头卡,这件事交给常驻的 `chapter-bar`——一张从 0 拉到片尾,`chapters` 参数按「章节名 起始秒」写全本期段落,讲到哪推进到哪。段落开场想再重一点,可以让 `stat-proof` 的 kicker 或一张 `type-shift` 承担立题,但不必每段都加。
3. **一段一结构(整体感的来源,最重要)**:同段的卡可填 `seg` 字段共线顺排(**用不用见【偏好·结构·seg】**)。没有专门的段头卡,**段落感由常驻的 `chapter-bar` 承担**——顶部章节导航从头到尾在场,讲到哪一段就推进到哪一格,观众永远知道现在在哪。一段的标准结构是**主卡 + 钉板**两件:段内**最多一张"标志性主卡"**承担这段的主要画面(terminal-3d/focus-card/巨字这类,一段一张);零散要点用 `pin-board` 钉在角落陪跑整段,讲过不撤。**数字和数据用专卡而不是堆文字**:一出现数字/比例/趋势,直接上 ring-metric / odometer / stat-proof 这类"动画在演语义"的卡,别用纯文字讲数字。**严禁一段叠四五张各自为政的小卡**(每张卡底板/字号/宽度都不同,offset 对得再齐也是乱的)——整体感来自 chapter-bar 的统一节奏,不来自堆卡。段内只进不出:元素踩台词进场,停到段尾。
4. **段界统一清场**:段落结束时同段所有卡一起退场(共用 end);或整段交给全屏卡(`focus-card`,或用户自己导入的录屏底)换景。**换景频率见【偏好·结构】**,给观众喘息。
5. **一段一色**:段内所有卡 `accent` 一致 = 该段主色(色义约定见【偏好·颜色】)。
6. **来源行是证据的标配**:证据卡必须带出处(`stat-proof` 的 footZh、`pin-board` 的 subtitle、`quote-lockup` 的 author),格式仿 mono 来源行:`SOURCE·OpenAI官方·2026.6` / `NEWS·7/14·一个人手搓` / `CASE·博主自述`。没有出处的截图不算证据。
7. **双列对照排版**(GLOBAL vs CHINA 式):段意本身是左右对照(国外vs国内/旧vs新/A派vs B派)时,拆成两个同时间窗的 seg 分组——左组正常(默认落左列),右组的段头填【偏好·落位·双列对照的右列 offsetX】整组挪到人物右侧,两列各自顺排、同段同色,中缝可放一颗结论药丸(punch-pill center)。
8. **留白段**:密段之间安排"只有段头、什么都不堆"的空段(时长见【偏好·结构】)。不是每段都要厚,呼吸感来自疏密交替。

## 编排规则

- **宁多毋缺(第一原则)**:Studio 里删一张卡只要按一下 Delete,缺一张卡却要重新对时间——所以**拿不准要不要配卡的段落,一律配上**。宁可用户删除三成,不要让用户补一张。
- **密度**:每分钟张数见【偏好·密度与节奏·密度区间】,跟着语义走——讲到新名词、新数字、新动作、新情绪、新例子就出新东西。目标是**每隔【偏好·密度与节奏·新动作间隔】有一个新动作**(新卡进场,或卡内下一条弹出;两者都算)。留白只给真正的叙述过渡,上限见【偏好·密度与节奏·留白上限】。
- **多样性(硬指标)**:
  - 相邻两张卡**不许同 kind**(常驻章节卡除外);
  - 每 60 秒内要用到的不同分组数、全片 kind 种类数下限、同种卡重复上限,**都见【偏好·多样性】**(偏好表写「不设」就真的不设,别自己补一个)。
- **同屏可以叠 3-4 张,但要"逐条累积"而不是同时炸出**:
  - 每个章节可给一张**常驻章节卡**(如 `step-timeline`/`punch-pill` 放角落,整章不消失,期间其他卡来来去去);
  - 常驻卡之外再叠几张轮换内容卡(上限见【偏好·多样性·同屏叠卡】),落位错开(left/right/bottom/top),进场时间彼此错开的最小间隔见【偏好·多样性·同屏进场错开】;
  - 同一落位同一时刻只许一张可见;**段落结束时同段全体清场(共用 end),再重新开始累积**(见【先分段,再配卡】)。
  - 标注"独占全屏"的卡(focus-card)仍然不与其他卡同屏。
- **落位避人(硬约束)**:人物在画面中间,卡不许盖脸。**有没有固定主轴、哪类内容落哪儿,见【偏好·落位】** —— 偏好表没规定的,按卡片自身建议的 position 落位,别自己发明一套。
- **时长**:各档时长见【偏好·密度与节奏】。内容卡一律跟着讲述时长走,不要套固定值。
- **节奏**:开头 0-5s 必须有一张钩子卡;每个"总结/反转/金句/数字"时刻都配卡。
- **让在场的卡活着(卡内逐条)**:节奏感来自"卡内容在动",不是狂加新卡。超过 8s 的卡一律选能逐条推进的:`pin-board` 逐条钉要点、`checklist` 逐项打勾、`step-timeline` 讲到哪章亮哪章、`focus-card` 要点逐条弹入。别让一张卡一次全亮然后干等。
- **一个论点养一条线索,别撒一把卡**:一个论点占住整段,信息按讲述节奏依次进场——`chapter-bar` 推进到本段立题 → 数据专卡出数字 → `pin-board` 钉住结论要点,钉过的不撤场。厚度感来自累积,不来自卡数。讲人/公司时先钉 `entity-chips` 名牌再展开;讲证据用 `stat-proof` 给数字、`quote-lockup` 给出处。

## 图形优先(重要:防 PPT 化)

动效是**视觉伴奏**,不是把字幕再打一遍。按这个优先级选卡:

1. **证据优先(最高)**:观点要用数字和真素材背书,不要用文字复述——里程碑/成绩用 `stat-proof`(滚动计数);比例/达成度用 `ring-metric`;整数规模用 `odometer`;取舍、二选一用 `versus-card`;要演示的界面让用户「导入视频」把录屏铺成底,再用 `ui-callout` 圈出要讲的那块。
2. **数字可视化**:一出现数字就用 `odometer`/`ring-metric`/`stat-proof`——大数字 + 一行小注,不写整句。
3. **图标/图形结构**:并列列举 → `pin-board`(要点逐条钉住,讲过不撤);流程/步骤 → `step-timeline`(章节大纲)或 `checklist`(逐项打勾);二选一 → `versus-card`;文件/代码/和 AI 的拉扯对话 → `terminal-3d`。
4. **实物图/截图/录屏**:引用他人的话 → `quote-lockup`(逐行揭示 + 署名);演示界面/网页/代码 → 没有专门的录屏运镜卡,让用户在 Studio 里「导入视频」把录屏铺成底,再用 `ui-callout` 圈出要讲的区域;讲界面某个区域 → `ui-callout` 圈出来。聊天记录、群消息这类长文字,让用户录屏或截图铺底,绝不要打成文字卡。
5. **纯文字卡是最后的选择**:只给钩子/反转/金句时刻(`punch-pill`/`blur-text`/`type-shift`/`quote-lockup`),占比上限见【偏好·文字量】。

文字量红线:
- **禁止把 SRT 原句整句搬上卡**(硬约束),必须提炼成词块。**字数上限见【偏好·文字量】** —— 偏好表没给数字,就守住「明显短于口播原句」这条底线。
- 需要长内容时选"图"的形态(截图/封面/引用卡),不选"段落"。
- **卡内节奏必须卡点(重要)**:凡是"逐条/逐步出现"的卡(checklist、step-timeline、pin-board、focus-card、blur-text、type-shift 等),它的节奏参数(`stepMs`/`staggerMs`/`shiftAtMs`/`countMs`)**必须用 SRT 实际时长推算,不许用默认值**:
  - 计算:`节奏参数 ≈ (对应 SRT 段总时长(秒) × 1000) ÷ 条目数`,再按第一条出现所需的进场时间略减 10%。
  - 例:三个痛点分别在 15.1s / 19.1s / 24.6s 开口讲,段落到 27.9s 结束 → 每条约 (27.9−15.1)/3 ≈ 4.3s → `stepMs: 4200`。
  - 条目间隔明显不均匀时,优先把卡拆成时间不同的多张小卡,或选不分条的卡型。
- **颜色分工**:同一期里同一语义永远同色,这是硬要求。**但「哪个色代表哪种语义」是设计约定,见【偏好·颜色·色义约定】** —— 偏好表没规定就整期用同一个 accent,千万别每张卡一个色。

## 通用参数(所有卡都支持)

- `dimAt`(秒,时间轴绝对时间):**讲过变浅+缩小**。到点后整卡压暗并缩小(幅度见【偏好·让位与压暗】,偏好表没给就用组件默认值),同 seg 顺排的卡缩放时(zoom 参与布局,下方内容自动上移补位,不会被挤出屏幕),但不退场;整个话题结束才用 `end` 退场。`dimMode` 可选让位方式:`both`(默认,变浅+缩小)/`fade`(只变浅)/`shrink`(只缩小),一般不用填。编排时给每张证据/论点卡都填:值 = 下一个话题开始的秒数。这是"组合感"的关键——旧信息在场但让位,观众随时能回看已讲过的论据。

## 新增五卡：语义图标与焦点填写

- `semantic-feature-stack`、`focus-agenda` 和 `guided-setup-steps` 使用 `icon1`、`icon2`、`icon3`；`storage-contrast` 使用 `leftIcon`、`rightIcon`。`keyword-impact` 没有图标字段，不要为它编造图标参数。
- 图标有三种来源：`auto` 按本条文案匹配内置关键词规则；AI也可以按已知内容直接填写该卡 select 目录里的内置名称；用户真实上传图片后，由对应 `icon1Src`/`icon2Src`/`icon3Src` 或 `leftIconSrc`/`rightIconSrc` 优先覆盖。想恢复内置图标，先清空对应 Src。
- 内置名称以当前 controls 的 select 为准，例如 `cat`、`waveform`、`camera`、`search`、`database`、`target`、`question`、`coins`、`scale`。AI只能选已有名字，或填写用户提供/上传接口实际返回的图片地址；不要编造品牌图标、素材地址或网络URL。
- `auto` 是本地关键词匹配与现有SVG渲染，不是模型训练，也不代表后台执行过AI选图。自选位图自身颜色不能被强调色重新绘制。
- 三项目录 `focusIndex=0` 表示全亮不选中，1/2/3选中对应项。`focusSchedule` 每行写 `局部秒|序号`，例如 `6.7|1`、`10|2`、`13|3`、`16|0`。存在有效行时整表优先；空白或全无效时用 `focusAt` 与 `focusIndex`。支持换行或分号分隔，同秒最后一行优先。
- 新卡的入场、聚焦和逐条时间是**卡片局部秒数**。正式编排须由本期真实字幕或明确口播时间换算，不能把参考视频时刻或独立演示时间套给本期。

## OrenCut 复杂场景参考库

`motion-playground/public/orencut/` 收录 33 个原始静音片段、目录、源码及其原生 Skill。先看 `SKILL.md`、`src/catalog.json` 和 `previews/<编号>.mp4`，需要改编时按 `slot` 找 `src/scenes/<slot>/` 下的源文件。页面的「OrenCut 场景库」也可复制对应创作任务。

- `orencut-receipt` 是当前已注册的可编辑场景。`rows` 每行 `项目|说明|非负金额`，最多6项，同单位、可相加；自动累加。`duration` 用本卡实际时长，关闭 `showBackground` 可保留透明背景。仅在预算、费用、合法总量等需要合计的段落使用，不能相加模型分数或不同口径单价。示例文案及数值必须替换或明确标注。
- OrenCut 其他编号属于参考设计，不能把编号写成未知 kind，也不能把原始示例的文案、媒体或数值当成这期真实素材。现有模板表达不了时，另行交给动效 Agent 阅读源文件并改编为可验证的新模板后再注册；不自动执行代码或修改原始库。

## 卡片库(63 种,只能用这些 kind)

<!-- CARDS:AUTO-BEGIN 由 `npm run sync:cards` 从 registry.ts 生成。
     新增卡片后跑一次,表里会自动多一行;「触发条件」列写着「⬜ 待补」的需要人工补一句。
     已有行的文案会原样保留,放心精修。 -->

### 场景 · 叙事
| kind | 用途 | 触发条件 | 关键 params |
|---|---|---|---|
| `adaptive-scene` | 可增减元素的连续场景 · 横向流程、纵向步骤与自由分组 · 镜头聚焦、跟随、拉远和展开 | 同段需要可增减元素、连续聚焦或展开关系时；按口播选横向/纵向/分组，元素多用跟随镜头 | `nodes`(场景元素（可增减、重排和替换素材）)、`layout`(布局结构)、`cameraMode`(镜头方式)、`edges`(元素连线（留空可自动串联流程）)、`shots`(镜头清单（绑定元素，换内容后仍可复用）)、`duration`(场景时长（匹配时间轴卡片长度）)、`nodeGap`(元素之间的留白)、`enterDuration`(元素入场时长)、`shotDuration`(默认镜头转位时长)、`minReadableZoom`(自动镜头最低阅读比例)、`fontFamily`(字体)、`fontSize`(正文字号)、`panelColor`(深色卡片底色)、`textColor`(深色卡片文字)、`mutedColor`(次要文字颜色)、`paperColor`(纸卡底色)、`paperTextColor`(纸卡文字)、`accentColor`(图标与连线强调色)、`highlightColor`(重点标记色)、`localScale`(整体大小)、`offsetX`(整体水平微调)、`offsetY`(整体垂直微调) |

### OrenCut 场景
| kind | 用途 | 触发条件 | 关键 params |
|---|---|---|---|
| `orencut-receipt` | 连续全画面场景 · 逐项列账、累计数值、账单左移与总结揭示 · 可编辑项目及外观 | 多项同单位费用或数值需要逐项揭示并合计；独占画面，按口播调整场景时长 | `title`(账单标题)、`subtitle`(账单说明)、`rows`(账单项目（最多6项）)、`currency`(单位前缀)、`decimals`(小数位)、`conclusion`(右侧结论标题)、`summary`(总结卡标题)、`source`(口径 / 来源说明)、`duration`(场景时长)、`showBackground`(使用全屏背景)、`backgroundColor`(背景色)、`paperColor`(账单色)、`textColor`(主文字)、`mutedColor`(次要文字)、`accentColor`(强调色)、`summaryColor`(总结卡底色)、`localScale`(整体缩放)、`offsetX`(水平位置)、`offsetY`(垂直位置) |

### 微缩叙事
| kind | 用途 | 触发条件 | 关键 params |
|---|---|---|---|
| `miniature-glass-badge` | 双行标题与头像胶囊 · 亮边玻璃入场 · 可替换文字与颜色 | 介绍本期短片、章节或作者身份，需要头像与双行小标题组成透明玻璃名牌，并有附注说明时；头像使用本期素材。 | `title`(主标题)、`subtitle`(小标题)、`note`(下方附注)、`avatarSrc`(头像)、`x`(横坐标)、`y`(纵坐标)、`width`(宽度)、`fontSize`(标题字号)、`subtitleSize`(小字字号)、`noteSize`(附注字号)、`opacity`(玻璃底色不透明度)、`blur`(玻璃虚化)、`borderWidth`(亮边宽度)、`enterAt`(开始秒)、`enterDuration`(入场时长)、`exitAt`(退出秒)、`exitDuration`(退场时长)、`textColor`(标题色)、`secondaryColor`(小字色)、`noteColor`(附注色)、`glassColor`(玻璃底色)、`borderColor`(亮边色) |
| `miniature-image-wobble` | 任意图片与录屏整体轻晃、浮动和透视摇摆 · 可向上撤场 | 截图、封面或录屏需要整体轻晃、漂浮、透视摇摆并向上撤场时；只复用整图运动，图片内部文字仍需在原素材中修改。 | `mediaSrc`(图片或录屏)、`objectFit`(素材适配)、`mediaIn`(录屏起播秒)、`amplitude`(浮动幅度)、`rotation`(平面摇摆角度)、`tilt`(透视摇摆角度)、`frequency`(每秒摆动次数)、`perspective`(透视距离)、`x`(左边位置)、`y`(顶部位置)、`width`(宽度)、`height`(高度)、`radius`(圆角)、`borderWidth`(边框粗细)、`enterAt`(入场秒)、`enterDuration`(入场时长)、`exitAt`(撤场秒)、`exitDuration`(撤场时长)、`exitRise`(向上撤场距离)、`borderColor`(边框色)、`panelColor`(底板色) |
| `miniature-chapter-number` | 可改任意数字与侧标题 · 复用工作台人物分离 · 巨字虚实入场 | 章节切换需要巨大编号或文字、侧标题，并让人物遮住巨字时；先上传本期人物，在工作台生成与起播点和时长匹配的前景。 | `sideTitle`(侧边标题)、`sideSubtitle`(侧边副题)、`labelColor`(侧标题颜色)、`text`(巨字内容)、`videoSrc`(原始人物视频／图片)、`mediaIn`(素材起播秒)、`duration`(片段时长（添加到时间轴前设置）)、`cutoutFps`(人物分离帧率)、`manifestSrc`(人物前景)、`showVideo`(导出包含原始视频背景)、`textColor`(大字颜色)、`fontFamily`(字体名称)、`fontSize`(大字字号)、`textX`(大字中心横坐标)、`textY`(大字顶部位置)、`textWidth`(大字最大宽度)、`tracking`(字距)、`titleAt`(巨字入场秒)、`enterDuration`(巨字显现时长)、`enterBlur`(入场虚化像素)、`enterDistance`(入场上移距离)、`startScale`(入场初始大小)、`exitAt`(退场开始秒)、`exitDuration`(退场时长)、`labelAt`(侧标题出现秒)、`labelX`(侧标题X)、`labelY`(侧标题Y)、`labelSize`(侧标题字号)、`subtitleSize`(侧副题字号) |
| `miniature-frame-scene` | 纸边图片换景、标签介绍和录屏推近 · 人物前景缩到角落头像 | 真实图片或录屏需要纸边画框换景、标签介绍和局部推近，或人物从前景缩到角落头像时；替换本期素材并按画面设置阶段时间。 | `frames`(画框素材（可增减与排序）)、`labels`(介绍标签（可直接拖动）)、`transition`(画框衔接方式)、`objectFit`(画面适配)、`showPresenter`(显示人物画中画)、`presenterSrc`(人物图片／视频)、`presenterMode`(人物样式)、`presenterManifestSrc`(分离人物前景)、`cutoutFps`(人物分离帧率)、`transitionDuration`(换景时长)、`transitionDistance`(换景移动距离)、`pushAt`(镜头推近秒)、`pushDuration`(推近时长)、`pushZoom`(推近倍率)、`tiltY`(窗口透视角度)、`tiltZ`(窗口倾斜)、`borderWidth`(纸边宽度)、`radius`(画框圆角)、`labelSize`(标签字号)、`presenterIn`(人物素材起播秒)、`duration`(片段时长)、`presenterMoveAt`(人物开始缩小秒)、`presenterMoveDuration`(人物缩小时长)、`presenterStartX`(人物初始中心X)、`presenterStartY`(人物初始中心Y)、`presenterStartSize`(人物初始大小)、`presenterX`(人物结束中心X)、`presenterY`(人物结束中心Y)、`presenterSize`(角落头像大小)、`paperColor`(纸边色)、`contentColor`(素材留白底色)、`textColor`(金牌文字色)、`accentColor`(金牌色)、`labelColor`(深色标签底色) |
| `miniature-conveyor-flow` | 微缩流程 · 可增减步骤与上方指令卡 · 镜头推进、齿轮与皮带联动 | 多步流程需要以传送带、旋转齿轮和步骤牌表达，上方还要对应的可编辑指令卡、关键词与依次聚焦时；步骤和指令时点按本期讲述重排。 | `steps`(步骤、截图与联动指令（可增减重排）)、`showTitle`(显示场景标题)、`title`(场景标题)、`eyebrow`(英文眉题)、`showNumbers`(步骤自动编号)、`showFutureSteps`(先压暗显示未来步骤)、`showCommands`(显示上方指令卡)、`commandTitle`(指令卡标题)、`commandEyebrow`(指令卡英文标签)、`cameraMode`(镜头方式)、`missingGear`(显示缺齿轮状态)、`haltOnMissing`(缺齿轮时停止皮带和齿轮)、`missingLabel`(缺齿轮说明)、`showBackdrop`(显示场景背景（关闭即透明）)、`fontFamily`(文字字体)、`focusAt`(镜头开始聚焦秒)、`restoreAt`(镜头拉回全景秒)、`cameraDuration`(镜头转位时长)、`focusZoom`(聚焦镜头大小)、`cameraX`(手动镜头水平中心偏移)、`cameraZoom`(手动镜头大小)、`rotationSpeed`(齿轮每秒旋转角度)、`futureOpacity`(未来步骤可见度)、`stepGap`(步骤中心间距)、`cardWidth`(步骤牌宽度)、`cardHeight`(步骤牌高度)、`stepY`(步骤牌顶部)、`beltY`(传送带高度)、`stepTitleSize`(步骤标题字号)、`stepSubtitleSize`(步骤副标题字号)、`commandY`(指令卡顶部)、`commandWidth`(指令卡宽度)、`commandHeight`(指令卡高度)、`commandFontSize`(指令正文字号)、`commandTitleSize`(指令标题字号)、`commandTilt`(指令卡倾角)、`titleSize`(场景标题字号)、`eyebrowSize`(眉题字号)、`enterDuration`(整场入场时长)、`stepEnterDuration`(步骤入场时长)、`commandEnterDuration`(指令卡入场时长)、`localScale`(整体大小)、`offsetX`(整体水平微调)、`offsetY`(整体垂直微调)、`shadowOpacity`(阴影深浅)、`backgroundColor`(背景上方颜色)、`floorColor`(背景下方颜色)、`paperColor`(步骤和指令纸色)、`paperEdgeColor`(纸张边缘与分隔线)、`textColor`(标题与正文颜色)、`mutedColor`(副题与英文颜色)、`goldColor`(齿轮滑轮和图标底色)、`gearEdgeColor`(齿轮暗边与孔位)、`iconColor`(步骤图标颜色)、`panelColor`(齿轮箱底色)、`beltColor`(皮带与刻槽颜色)、`beltStripeColor`(皮带上表面颜色)、`legColor`(支架颜色)、`missingColor`(缺齿轮标记颜色)、`highlightColor`(指令强调底色)、`highlightTextColor`(指令强调文字色)、`shadowColor`(阴影颜色) |
| `miniature-map-board` | 可拖动地图节点 · 地点增减、图标文字替换与整图切换 | 地点需要以可拖动节点排在纸上地图中，或用真实地图整图替换并继续叠加地点标记时；节点名称、图标和位置由本期内容提供。 | `nodes`(地图节点（可增减、可在画布拖动）)、`mapImageSrc`(替换整张地图图片)、`nodesOnImage`(整图上继续叠加可拖动节点)、`imageFit`(整图适配)、`iconSize`(地图图标大小)、`labelSize`(地点名字号)、`nodeDuration`(节点显现时长)、`iconColor`(原生地图图标颜色)、`labelColor`(地点名称颜色)、`title`(地图标题（可空）)、`showTitle`(显示纸卡上方标题)、`titleColor`(标题颜色)、`titleSize`(标题字号)、`boardWidth`(纸卡宽度)、`boardHeight`(纸卡高度)、`paperColor`(暖纸底色)、`paperHighlight`(内框高光色)、`borderColor`(纸边颜色)、`cornerColor`(四角装饰颜色)、`showBackdrop`(显示深色背景（关闭即透明）)、`backdropColor`(背景颜色)、`enterDuration`(整体入场时长)、`startScale`(整体入场起始比例)、`offsetX`(水平微调)、`offsetY`(垂直微调)、`localScale`(整体大小) |
| `miniature-paper-rail` | 卡片任意增减 · 中央提亮与横移 · 地图、图片及多视图分项出现 | 地图、角色多视图或多张素材需要轮播横移、中央提亮、侧卡压暗，并让各视图依次出现时；每项图片可替换，通用人物只是示意。 | `cards`(轮播纸卡（任意增减）)、`viewItems`(角色多视图（每项可独立换素材）)、`showTitles`(显示纸卡下方名称)、`moveDuration`(横移切换时长)、`cardGap`(纸卡间距)、`sideScale`(侧卡大小比例)、`sideOpacity`(侧卡可见度)、`viewColumns`(视图每行数量（0自动）)、`viewDuration`(单项视图显现时长)、`viewLabelSize`(视图说明字号)、`figureColor`(通用人物颜色)、`figureAccent`(通用人物围巾颜色)、`titleColor`(纸卡名称颜色)、`titleSize`(纸卡名字号)、`nodes`(地图节点（可增减、可在画布拖动）)、`mapImageSrc`(替换整张地图图片)、`nodesOnImage`(整图上继续叠加可拖动节点)、`imageFit`(整图适配)、`iconSize`(地图图标大小)、`labelSize`(地点名字号)、`nodeDuration`(节点显现时长)、`iconColor`(原生地图图标颜色)、`labelColor`(地点名称颜色)、`boardWidth`(纸卡宽度)、`boardHeight`(纸卡高度)、`paperColor`(暖纸底色)、`paperHighlight`(内框高光色)、`borderColor`(纸边颜色)、`cornerColor`(四角装饰颜色)、`showBackdrop`(显示深色背景（关闭即透明）)、`backdropColor`(背景颜色)、`enterDuration`(整体入场时长)、`startScale`(整体入场起始比例)、`offsetX`(水平微调)、`offsetY`(垂直微调)、`localScale`(整体大小) |
| `miniature-story-cards` | 开始转折结束卡列 · 逐行激活与图标联动 · 依次缩回来源点 | 故事的开始、转折、结束或其他叙事节点需要并排成卡，卡内逐行激活、图标联动，随后缩回来源点时；节点数量与回收节奏可按新稿调整。 | `cards`(叙事卡片（可增减排序）)、`x`(卡列左边位置)、`y`(卡列顶部位置)、`width`(卡列总宽度)、`cardHeight`(单卡高度)、`gap`(卡片间距)、`columns`(每排卡数（0为自动）)、`fontSize`(正文基准字号)、`gridCells`(点亮网格数量)、`gridDuration`(网格点亮时长)、`highlightDuration`(单行点亮过渡)、`enterDuration`(卡片入场时长)、`enterRise`(入场上移距离)、`exitAt`(统一开始回收秒)、`exitStagger`(逐卡回收错开)、`exitDuration`(缩小回收时长)、`sourceScale`(回到来源时比例)、`sourceX`(统一来源X)、`sourceY`(统一来源Y)、`panelColor`(米白卡片底色)、`textColor`(主要文字和图标色)、`accent`(金色强调与聚焦色)、`mutedColor`(未点亮文字色)、`borderColor`(卡片边线色)、`shadowColor`(卡片阴影色)、`radius`(卡片圆角)、`shadowOpacity`(阴影深浅)、`objectFit`(整图与录屏适配)、`videoLoop`(循环短录屏)、`localScale`(整体大小)、`offsetX`(整体水平微调)、`offsetY`(整体垂直微调) |
| `miniature-metric-cards` | 来源点飞出 · 阶梯展开横排 · 问号变数值文字 · 金边聚焦 | 编号卡需要从来源点飞出、先阶梯堆叠再展开横排，问号揭示为给定数字或文字并用金边逐张聚焦时；数据必须来自本期证据。 | `cards`(编号卡片（可增减排序）)、`focusEvents`(追加焦点时间表（可回到任意卡）)、`placeholder`(揭示前占位符号)、`x`(卡列左边位置)、`y`(卡列顶部位置)、`width`(卡列总宽度)、`cardHeight`(单卡高度)、`gap`(卡片间距)、`columns`(每排卡数（0为自动）)、`flyDuration`(来源点飞出时长)、`spreadAt`(展开为横排秒)、`spreadDuration`(阶梯展开时长)、`sourceScale`(来源缩略卡比例)、`sourceX`(统一来源X)、`sourceY`(统一来源Y)、`stairX`(阶梯水平错开)、`stairY`(阶梯垂直错开)、`centerX`(阶梯中心X)、`centerY`(阶梯中心Y)、`revealDuration`(数字或文字揭示时长)、`valueSize`(主数字基准字号)、`focusScale`(聚焦卡放大比例)、`focusStroke`(金边粗细)、`focusGap`(金边与卡片距离)、`dimOthersAt`(非焦点卡开始压暗秒)、`dimOpacity`(非焦点卡保留亮度)、`panelColor`(米白卡片底色)、`textColor`(主要文字和图标色)、`accent`(金色强调与聚焦色)、`mutedColor`(未点亮文字色)、`borderColor`(卡片边线色)、`shadowColor`(卡片阴影色)、`radius`(卡片圆角)、`shadowOpacity`(阴影深浅)、`objectFit`(整图与录屏适配)、`videoLoop`(循环短录屏)、`localScale`(整体大小)、`offsetX`(整体水平微调)、`offsetY`(整体垂直微调) |
| `miniature-detail-board` | 从任意卡弹出多图板 · 图文逐项显示 · 缩回并交接下一卡 | 讲到某张卡时需要从其位置弹出多图详情板，图文逐项展示，最后缩回并描边交给下一张卡时；使用本期图片或录屏并校准来源卡与锚点。 | `title`(详情板标题)、`badge`(标题前编号（可留空）)、`eyebrow`(右上英文眉题)、`items`(图文素材（可增减排序）)、`boardSrc`(整张详情板替换（可选）)、`boardIn`(整板视频起播秒)、`boardRate`(整板视频倍速)、`anchorMode`(弹出来源)、`anchorCount`(来源卡列总卡数)、`anchorIndex`(从第几张卡弹出)、`anchorLayoutX`(来源卡列左边X)、`anchorLayoutY`(来源卡列顶部Y)、`anchorLayoutWidth`(来源卡列总宽)、`anchorCardHeight`(来源卡片高度)、`anchorGap`(来源卡片间距)、`anchorColumns`(来源每排卡数（0为自动）)、`anchorX`(手动锚点中心X)、`anchorY`(手动锚点中心Y)、`sourceWidth`(来源缩略板宽度)、`sourceHeight`(来源缩略板高度)、`openAt`(开始展开秒)、`openDuration`(放大展开时长)、`closeAt`(开始缩回秒)、`closeDuration`(缩回时长)、`x`(展开后左边X)、`y`(展开后顶部Y)、`width`(展开后宽度)、`height`(展开后高度)、`itemColumns`(每排图片数（0为自动）)、`itemGap`(图片间距)、`itemDuration`(单图显现时长)、`titleSize`(详情板标题字号)、`captionSize`(图片说明字号)、`imagePanel`(图片留白底色)、`dimOthers`(展开时压暗后方画面)、`dimColor`(后方压暗颜色)、`dimOpacity`(后方压暗深度)、`showHandoff`(缩回后给下一卡描边)、`handoffIndex`(交接给第几张卡)、`handoffHold`(交接框停留时长)、`panelColor`(米白卡片底色)、`textColor`(主要文字和图标色)、`accent`(金色强调与聚焦色)、`mutedColor`(未点亮文字色)、`borderColor`(卡片边线色)、`shadowColor`(卡片阴影色)、`radius`(卡片圆角)、`shadowOpacity`(阴影深浅)、`objectFit`(整图与录屏适配)、`videoLoop`(循环短录屏)、`localScale`(整体大小)、`offsetX`(整体水平微调)、`offsetY`(整体垂直微调) |

### 空间演示
| kind | 用途 | 触发条件 | 关键 params |
|---|---|---|---|
| `spatial-month-dots` | 月份／天数可编辑 · 光点逐颗点亮 · 深色玻璃月历 | 需要用月份天数或点阵累计表示使用频率与进度时；年月自动算天数，也可手动指定总量，填写真实已完成数量 | `year`(年份)、`month`(月份（1–12）)、`title`(中文标题)、`filled`(点亮天数／数量)、`manualTotal`(手动指定总数)、`total`(手动总数（1–366）)、`unit`(底部单位)、`autoHeading`(自动显示英文年月)、`heading`(自定义眉题)、`countAlong`(底部数字随点亮累计) |
| `spatial-behind-title` | 超大字虚实入场 · 工作台内分离人物前景 · 字在人后 | 需要超大字置于人物身后时；先在Studio上传自己的片段并分离前景，预览遮挡后再添加，换素材或处理区间须重分离 | `text`(巨字内容)、`videoSrc`(原始人物视频／图片)、`mediaIn`(素材起播秒)、`duration`(片段时长（添加到时间轴前设置）)、`cutoutFps`(人物分离帧率)、`manifestSrc`(人物前景)、`showVideo`(导出包含原始视频背景)、`textColor`(大字颜色)、`fontFamily`(字体名称) |
| `spatial-media-stage` | 录屏提取 · 多媒体层前后换焦、退后淡出和独立清晰前景 | 需要完整截图或录屏退后淡出、下一素材进入前景、放大和后方虚化时；按图层分别提供素材并设置换焦时间，截图内部文字不可直接改 | `showLabels`(显示素材名称标签)、`objectFit`(图片和录屏适配)、`videoLoop`(循环短视频素材)、`enterDuration`(入场时长)、`focusDuration`(前后换焦时长)、`exitDuration`(退后淡出时长)、`focusZoom`(焦点图层放大)、`retreatScale`(后方图层缩小)、`backgroundBlur`(后方图层模糊)、`backgroundOpacity`(后方图层可见度)、`depthDistance`(后退景深距离)、`foregroundDepth`(前景向镜头靠近)、`depthShiftX`(后退时水平移动)、`depthShiftY`(后退时垂直移动)、`enterScale`(入场起始比例)、`enterRise`(入场起始下移)、`exitScale`(退场结束比例)、`exitRise`(退场垂直移动)、`perspective`(镜头透视距离)、`showPointer`(显示模拟指针)、`pointer`(指针行程与点击)、`pointerColor`(指针颜色)、`pointerOutline`(指针描边颜色)、`clickColor`(点击光圈颜色)、`pointerScale`(指针大小)、`clickRadius`(点击光圈范围)、`radius`(素材圆角)、`borderWidth`(素材边线粗细)、`borderColor`(素材边线颜色)、`panelColor`(素材留白底色)、`textColor`(名称标签文字色)、`accentColor`(名称标签强调色)、`labelSize`(名称标签字号)、`shadowColor`(景深阴影颜色)、`shadowOpacity`(景深阴影深浅)、`shadowBlur`(景深阴影柔和度)、`shadowY`(景深阴影下移)、`localScale`(整体大小)、`offsetX`(整体水平微调)、`offsetY`(整体垂直微调) |
| `spatial-chat-demo` | 录屏提取 · 可编辑角色列表、独聊群聊、数据消息与资料卡放大 | 需要可编辑的角色对话、群聊回复、数据卡、角色资料放大和提示词输入时；增删角色和消息，切换与模拟点击按本期局部时间编排 | `roles`(角色与群聊（可增删重排）)、`switchSchedule`(按秒切换会话)、`messages`(消息与数据卡（可增删重排）)、`sidebarTitle`(左栏小标题)、`emptyTitle`(无角色时标题)、`composerPlaceholder`(输入栏提示文字)、`showProfile`(显示右侧资料卡)、`profileRole`(资料卡角色编号)、`profileName`(资料卡姓名（空则跟随角色）)、`profileAvatarSrc`(资料卡替换大头像)、`profileEyebrow`(资料卡英文小标签)、`profilePromptLabel`(职责输入框标题)、`profilePrompt`(逐字输入的职责提示词)、`profileNote`(资料卡底部说明)、`profileAt`(资料卡从右侧出现秒)、`profileZoomAt`(资料卡放大秒)、`profileTypeAt`(提示词开始输入秒)、`profileCps`(提示词每秒输入字数)、`profileEnterDuration`(资料卡入场时长)、`profileZoomDuration`(资料卡放大时长)、`showPointer`(显示模拟指针与点击光圈)、`pointer`(模拟指针行程（可增删）)、`pointerColor`(模拟指针颜色)、`clickColor`(点击光圈颜色)、`backdropOpacity`(窗口外背景不透明度（0透明）) |
| `spatial-device-scene` | 多角色电脑、云端、逐字终端与跨设备连线 · 素材和数量可改 | 需要多个角色各自电脑、云端环境、终端权限或电脑手机连线时；工位数量和图形素材可改，终端仅模拟显示，不执行命令 | `mode`(演示场景)、`devices`(角色工位（可增减）)、`commands`(终端演示文字)、`showBackdrop`(显示场景背景（关闭即透明）)、`darkCloud`(云端使用深色背景)、`showKey`(终端显示权限钥匙) |

### 青紫叙事
| kind | 用途 | 触发条件 | 关键 params |
|---|---|---|---|
| `editorial-countdown` | 录屏提取 · 自定秒数和速度 · 青紫圆环与末秒提醒 | 有明确倒数或限时等待，需要自定秒数与速度时；正常秒速设为1，缩时演示可提高速度，卡片时长应覆盖倒数结束 | `seconds`(起始秒数（0–3600，直接输入）)、`countdownRate`(计时速度（1＝真实秒速）)、`startAt`(开始倒数的局部秒数)、`holdAtZero`(倒数结束后停留 00)、`padNumbers`(数字补零（01 / 02）)、`warningSeconds`(剩余几秒使用提醒色)、`label`(数字下方小字)、`showDot`(显示圆环端点)、`textColor`(数字颜色)、`cyanColor`(圆环青色端)、`purpleColor`(圆环紫色端)、`warningColor`(末秒提醒颜色)、`labelColor`(小字颜色)、`trackColor`(圆环底轨颜色)、`trackOpacity`(底轨透明度)、`centerX`(圆环中心横坐标)、`centerY`(圆环中心纵坐标)、`size`(圆环直径)、`strokeWidth`(圆环线宽)、`fontFamily`(字体（输入本机已安装字体）)、`fontWeight`(数字字重)、`numberSize`(数字字号)、`numberTracking`(数字字距)、`labelSize`(小字字号)、`labelTracking`(小字字距)、`labelGap`(数字与小字间距)、`contentOffsetY`(圆环内文字垂直微调)、`enterAt`(入场局部秒数)、`enterDuration`(淡入时长（0＝静态）)、`localScale`(整体大小)、`offsetX`(整体水平微调)、`offsetY`(整体垂直微调) |
| `editorial-title` | 录屏提取 · 紧凑眉题或双行大字 · 白青紫文字与细线 | 需要紧凑中英眉题或白青／白紫双行重点文字时；可关闭入场保持静态，所有文字、字号与颜色可编辑 | `layout`(标题排版)、`align`(大字标题对齐)、`eyebrow`(顶部英文眉题（可留空）)、`line1`(第一行主文)、`line2`(第二行强调文（可留空）)、`metaAccent`(底部强调标签（如 EP.02）)、`footnote`(底部说明（可留空）)、`showRule`(显示青紫细线)、`textColor`(第一行颜色)、`emphasisColor`(第二行颜色)、`eyebrowColor`(英文眉题颜色)、`metaAccentColor`(底部标签颜色)、`footnoteColor`(底部说明颜色)、`ruleStartColor`(细线起始颜色)、`ruleEndColor`(细线结束颜色)、`fontFamily`(主文字体（输入本机字体）)、`englishFontFamily`(英文字体（输入本机字体）)、`fontWeight`(主文字重)、`titleSize`(第一行字号)、`emphasisSize`(第二行字号)、`titleTracking`(主文字距)、`lineHeight`(主文行高)、`lineGap`(两行间距)、`eyebrowSize`(英文眉题字号)、`eyebrowTracking`(英文眉题字距)、`eyebrowGap`(眉题与主文间距)、`footnoteSize`(底部文字字号)、`footnoteTracking`(底部文字字距)、`footnoteGap`(底注上方间距)、`metaGap`(底部两项间距)、`ruleHeight`(细线粗细)、`ruleWidth`(细线相对宽度)、`ruleGap`(主文与细线间距)、`x`(标题左边横坐标)、`y`(标题上边纵坐标)、`width`(文字区域宽度)、`enterAt`(入场局部秒数)、`enterDuration`(淡入时长（0＝静态）)、`rise`(淡入上移距离)、`localScale`(整体大小)、`offsetX`(整体水平微调)、`offsetY`(整体垂直微调) |
| `editorial-network` | 录屏提取 · 成员列出、环绕聚拢、职责连线与中心权限示意 | 需要表现多个成员围绕一个中心协作、逐项职责或中心权限时；成员可增减，局部时间安排转位和强调，可与独立标题、画中画叠加 | `nodes`(成员（可增删与重排）)、`centerTitle`(中心名称)、`centerSubtitle`(中心副题)、`centerIcon`(中心图标)、`centerImageSrc`(中心替换图片)、`layout`(关系布局)、`orbitAt`(自动演示：聚拢环绕秒)、`sidesAt`(自动演示：左右职责秒)、`layoutDuration`(布局转位时长)、`focusSchedule`(职责强调时间表（可增删）)、`focusDuration`(强调渐变时长)、`showConnections`(显示中心到成员的连线)、`connectAt`(连线开始秒)、`lineDuration`(连线描画时长)、`lineWidth`(连线粗细)、`lineOpacity`(连线不透明度)、`showPermissions`(启用权限示意阶段)、`lockAt`(中心钥匙／成员锁出现秒)、`permissionDuration`(钥匙与锁入场时长)、`permissionNote`(权限阶段说明（留空隐藏）)、`accent`(未指定颜色的成员色)、`textColor`(名称文字颜色)、`mutedColor`(副题文字颜色)、`memberIconColor`(成员图标颜色)、`centerColor`(中心圆底色)、`centerIconColor`(中心图标颜色)、`lockColor`(成员锁颜色)、`keyColor`(中心钥匙颜色)、`permissionTextColor`(权限说明颜色)、`nodeSize`(成员圆直径)、`centerSize`(中心圆直径)、`nameSize`(成员名字号)、`subtitleSize`(副题字号)、`centerNameSize`(中心名字号)、`permissionTextSize`(权限说明字号)、`centerAt`(中心额外入场秒)、`enterDuration`(成员与中心入场时长) |
| `editorial-gate-flow` | 录屏提取 · 白亮点逐站推进、门前停留；步骤与闸门自由增减 | 需要展示逐站推进或流程被多个闸门阻隔时；步骤可增减、重排与指定抵达秒数，不需要障碍隐喻时关闭闸门 | `title`(标题第一行)、`highlightTitle`(标题强调行)、`eyebrow`(英文小眉题)、`showTitle`(显示标题)、`steps`(流程步骤（可增减、排序）)、`showGates`(显示闸门（关闭即普通流程）)、`gatePause`(每道门前停留)、`enterDuration`(整体入场时长)、`drawAt`(轨道开始绘制)、`drawDuration`(轨道绘制时长)、`nodeStagger`(节点入场间隔)、`note`(底部说明)、`noteHighlight`(底部补充)、`showNote`(显示底部说明)、`noteAt`(底部说明出现秒)、`accentColor`(强调文字与已走轨道色)、`gateColor`(闸门颜色)、`textColor`(主要文字色)、`mutedColor`(未到节点文字色)、`trackColor`(未走轨道色)、`dotColor`(亮点颜色)、`flowX`(流程左边位置)、`flowY`(流程上边位置)、`flowWidth`(流程宽度)、`stepGap`(步骤理想间距（不足自动换行）)、`rowGap`(多行之间的间距)、`labelSize`(步骤字号)、`titleX`(标题水平位置)、`titleY`(标题垂直位置)、`titleSize`(标题字号)、`titleWidth`(标题折行宽度)、`eyebrowSize`(眉题字号)、`letterSpacing`(眉题字距)、`gateWidth`(闸门宽度)、`gateHeight`(闸门高度)、`gateStroke`(闸门线粗)、`lineWidth`(轨道线粗)、`nodeRadius`(节点圆圈半径)、`dotRadius`(亮点半径)、`noteSize`(说明字号)、`noteGap`(说明与流程的间距)、`fontFamily`(中文字体名称)、`localScale`(整体大小)、`offsetX`(整体水平微调)、`offsetY`(整体垂直微调) |
| `editorial-obstacles` | 青紫叙事 · 多项限制退开 · 中心图形描画显现 | 需要用多项限制退开、主体显现表达突破时；条目可增减，中心内置图形可描画，换图片仅淡入，应按新文意选择主体和时序 | `eyebrow`(英文眉题（留空隐藏）)、`title`(首段白色标题)、`emphasis`(首段强调标题)、`nextTitle`(后段白色标题（可留空）)、`nextEmphasis`(后段强调标题（可留空）)、`items`(障碍卡片（可增减）)、`subject`(中心图形)、`subjectSrc`(替换中心图片)、`changeAt`(切换后段标题秒)、`revealAt`(中心图形出现秒)、`releaseAt`(障碍退开秒)、`drawDuration`(中心图形描画时长)、`releaseDuration`(障碍退开时长)、`enterDuration`(卡片入场时长)、`textColor`(主文字颜色)、`accent`(首段强调色)、`secondAccent`(后段强调色)、`eyebrowColor`(眉题颜色)、`outlineColor`(障碍边框颜色)、`panelColor`(障碍填充颜色)、`panelOpacity`(障碍填充透明度)、`subjectColor`(中心线条颜色)、`titleAlign`(首段标题对齐)、`centerSecondTitle`(后段标题居中)、`titleSize`(标题字号)、`itemSize`(障碍卡片字号)、`width`(总宽度)、`cardWidth`(单张卡片最大宽度)、`cardHeight`(障碍卡片高度)、`cardGap`(障碍间距)、`cardY`(障碍顶部)、`subjectY`(中心图形高度)、`subjectScale`(中心图形大小)、`offsetX`(水平微调)、`offsetY`(垂直微调) |

### 案例组件
| kind | 用途 | 触发条件 | 关键 params |
|---|---|---|---|
| `case-progress` | 录屏提取 · 小标题与可增减编号 · 推进后自动打勾 | 多个案例或章节需要可增减编号导航，按各项切入秒自动点亮当前项并将前项变成打勾时；编号、文字和切换时间均可编辑。 | `title`(小标题)、`eyebrow`(英文眉题)、`logoText`(徽标文字)、`logoSrc`(替换徽标图片)、`showHeading`(显示左侧标题徽标)、`steps`(案例编号（可增减）)、`currentStep`(手动预览第几项（0＝按时间）)、`padNumbers`(保留 01 / 02 格式)、`accent`(编号与眉题颜色)、`textColor`(标题文字颜色)、`mutedColor`(未讲编号颜色)、`circleSize`(编号圆圈大小)、`circleGap`(编号间距)、`headerGap`(编号与标题间距)、`glow`(当前编号光晕)、`enterDuration`(标题入场时长) |
| `case-info-strip` | 录屏提取 · 小标题＋数量级 · 框与数据可切换、增减及混排 | 小标题后需要数量级、小框或二者混排时；每块可选择框或数据并增删重排，流程箭头可关闭，单项时间相对卡片起点。 | `title`(左侧小标题（留空隐藏）)、`titleIcon`(小标题图标)、`blocks`(内容块（框／数据自由混排）)、`showArrows`(框之间显示流程箭头)、`accent`(图标与强调文字颜色)、`textColor`(主文字颜色)、`mutedColor`(补充文字颜色)、`panelColor`(小框底色)、`borderColor`(小框边线颜色)、`width`(内容行最大宽度（超出换行）)、`gap`(内容块间距)、`rowGap`(换行间距)、`titleSize`(小标题字号)、`metricSize`(数量级字号)、`boxSize`(内容框字号)、`enterDuration`(小标题入场时长)、`itemDuration`(内容块入场时长) |
| `case-media` | 录屏提取 · 圆角画中画 · 可更换图片或录屏 | 案例说明需要真实截图或录屏放进圆角展示窗时；替换默认示意素材，起播点、倍速、尺寸与入场均可调整。 | `mediaSrc`(图片或视频素材)、`objectFit`(素材适配)、`mediaIn`(视频起播秒)、`mediaRate`(视频倍速)、`focalX`(素材水平焦点)、`focalY`(素材垂直焦点)、`width`(展示窗宽度)、`height`(展示窗高度)、`mediaY`(展示窗顶部)、`radius`(圆角)、`borderWidth`(边线粗细)、`borderColor`(边线颜色)、`panelColor`(展示窗底色)、`enterAt`(入场秒)、`enterDuration`(入场时长)、`startScale`(入场起始比例)、`rise`(入场上移距离) |

### 录屏提取
| kind | 用途 | 触发条件 | 关键 params |
|---|---|---|---|
| `semantic-feature-stack` | 语义图标条列 · 可改文案、图标、颜色、位置与节奏 | 列举三个功能、输入方式或能力要点，需要左侧图标条列按讲解依次出现并保留时；图标只表达语义，不表示功能已经执行。 | `title1`/`title2`/`title3`(各条标题)、`english1`/`english2`/`english3`(各条英文)、`icon1`/`icon2`/`icon3`(auto或内置名)、`icon1Src`/`icon2Src`/`icon3Src`(真实上传图片优先)、`item1At`/`item2At`/`item3At`(局部入场秒)、`enterDuration`、`accent`、`textColor`、`position`、`offsetX`/`offsetY`/`scale` |
| `keyword-impact` | 特点大字强调 · 可改文字、颜色、位置与节奏 | 口播给出了明确特点或短结论，需要大字从较大尺寸收缩落定、突出关键词时；主词取自本期已知内容，不替用户编评价、数字或百分比。 | `keyword`(主词)、`subtitle`(辅助短句)、`showSubtitle`、`showHeader`、`headerEyebrow`/`headerSubtitle`(眉题)、`delay`(局部等待秒)、`enterDuration`/`fadeDuration`、`startScale`、`accent`/`textColor`、`fontSize`、`offsetX`/`offsetY`/`scale` |
| `focus-agenda` | 三项焦点目录 · 可改文案、图标、颜色、位置与节奏 | 先展示三个议题，再按讲述选中当前一项、让其余项变暗作为陪衬时；0表示全亮，1/2/3对应焦点，变暗不代表删除或否定，聚焦时刻按本期讲解安排。 | `title1`/`title2`/`title3`、`english1`/`english2`/`english3`、`icon1`/`icon2`/`icon3`(auto或内置名)、`icon1Src`/`icon2Src`/`icon3Src`(上传优先)、`accent1`/`accent2`/`accent3`、`item1At`/`item2At`/`item3At`、`focusIndex`(0无焦点/1–3选中)、`focusAt`(局部秒)、`focusSchedule`(每行 秒\|序号，有效表优先)、`focusTransition`、`focusDip`、`inactiveOpacity`、`heading`/`subheading`、`showHeading`/`hideHeadingOnFocus`、`offsetX`/`offsetY`/`scale` |
| `storage-contrast` | 双列递进对照 · 可改文案、图标、颜色、位置与节奏 | 讲两种方法、存储方式或方案的已知差异，需要左右两列逐步展开对照时；列标题和差异来自本期材料，不把示意文案当成真实产品结论。 | `leftTitle`/`rightTitle`、`leftRows`/`rightRows`(每行 短标签\|内容)、`leftIcon`/`rightIcon`(auto或内置名)、`leftIconSrc`/`rightIconSrc`(上传优先)、`leftAt`/`rightAt`、`leftTimes`/`rightTimes`(逗号分隔局部秒)、`enterDuration`、`kicker`/`header`、`showHeader`、`accent`/`textColor`/`mutedColor`、`position`、`offsetX`/`offsetY`/`scale` |
| `guided-setup-steps` | 开通步骤导轨 · 可改文案、图标、颜色、位置与节奏 | 讲解三个按顺序完成的开通或配置步骤，需要圆环编号、图标与短竖线按口播推进并保留时；两段短竖线不贯穿整列，步骤来自本期已确认材料，不表示后台已经实际执行开通、认证或付款。 | `headerEyebrow`/`headerSubtitle`、`showHeader`、`number1`/`number2`/`number3`、`title1`/`title2`/`title3`、`english1`/`english2`/`english3`、`icon1`/`icon2`/`icon3`(auto或内置名)、`icon1Src`/`icon2Src`/`icon3Src`(真实上传优先)、`headerAt`、`item1At`/`item2At`/`item3At`、`line1At`/`line2At`、`lineDuration`、`lineLength`(默认70，圆心到末端)、`showLines`、`accent`/`lineColor`/`textColor`、`icon1Color`/`icon2Color`/`icon3Color`、`offsetX`/`offsetY`/`scale` |
| `image-pop-focus` | 录屏提取 · 图片弹出聚焦 · 可改文字、颜色、位置与节奏 | 需要把本期截图或图片从来源附近弹出、放大聚焦再缩回时；先提供真实素材，默认示意图不作证据，时间按口播调整 | `imageSrc`(替换图片素材路径)、`showCaption`(显示可编辑标题说明)、`title`(标题)、`subtitle`(说明)、`accent`(聚焦高光与强调线)、`borderColor`(图片外框)、`panelColor`(卡片底色)、`textColor`(标题颜色)、`mutedColor`(说明颜色)、`position`(落位)、`offsetX`(水平偏移)、`offsetY`(垂直偏移)、`scale`(整体大小)、`width`(图片宽度)、`enterAt`(弹出起点)、`enterDuration`(放大入场时长)、`exitAt`(缩回起点)、`exitDuration`(缩回时长)、`tilt`(起始倾角)、`glow`(聚焦光晕)、`showSourceOutline`(显示来源虚线框)、`duration`(持续时长) |
| `timeline-card-deal` | 录屏提取 · 选卡排入时间轴 · 可改文字、颜色、位置与节奏 | 需要演示按内容挑选多张素材卡并排入时间轨道，且要说明文字、逐行下划线与卡片依次入槽时；卡名和时间展示已知编排，不代表真正执行选卡 | `headline1`(说明第一行)、`headline2`(说明第二行)、`cards`(卡片列表)、`cardTimes`(每张卡起始秒)、`timelineLabel`(轨道小标题)、`selectedIndex`(高亮卡序号（从0开始）)、`selectedTime`(高亮卡时间文字)、`showHeading`(显示说明框)、`showGuides`(显示时间槽虚线)、`accent`(槽位与选中光晕)、`underlineColor`(文字下划线)、`textColor`(卡片文字与刻度)、`headingTextColor`(说明文字)、`panelColor`(轨道底色)、`paperColor`(说明框底色)、`borderColor`(外框颜色)、`position`(落位)、`offsetX`(水平偏移)、`offsetY`(垂直偏移)、`scale`(整体大小)、`enterDuration`(轨道入场时长)、`headingAt`(说明框出现秒)、`underlineAt`(下划线开始秒)、`cardEnterDuration`(单卡入场时长)、`duration`(持续时长) |
| `badge-rise` | 录屏提取 · 标签顶出 · 可改文字、颜色、位置与节奏 | 介绍一个功能、模式或短提示，需要小标签从下方向上顶出并回弹时；只提供标签及图标，不把它当作画中画运镜本身 | `title`(徽标标题)、`subtitle`(徽标说明)、`accent`(顶部条带与画中画图标)、`panelColor`(标签底色)、`textColor`(标题与图标框)、`mutedColor`(说明文字)、`position`(落位)、`offsetX`(水平偏移)、`offsetY`(垂直偏移)、`scale`(整体大小)、`width`(标签宽度)、`enterAt`(顶出起点)、`enterDuration`(顶出时长)、`rise`(顶出高度)、`overshoot`(回弹幅度)、`duration`(持续时长) |
| `pip-camera` | 录屏提取 · 画中画运镜 · 可改文字、颜色、位置与节奏 | 需要让真实口播或演示素材从大画面缩向右侧、再落到底部，为主内容让位时；替换本期图片或录屏，并按实际媒体设置起播点与阶段时间 | `mediaMode`(素材模式)、`mediaSrc`(图片或视频素材路径)、`posterSrc`(视频未接适配器时的海报路径)、`objectFit`(素材适配)、`focalX`(素材水平焦点)、`focalY`(素材垂直焦点)、`mediaIn`(素材起播秒数)、`mediaRate`(素材倍速)、`rightX`(右下窗左边)、`rightY`(右下窗顶部)、`rightWidth`(右下窗宽)、`rightHeight`(右下窗高)、`radius`(右下窗圆角)、`bottomWidth`(底部窗宽)、`bottomHeight`(底部窗高)、`bottomY`(底部窗顶部)、`bottomRadius`(底部窗圆角)、`shrinkAt`(开始缩框)、`shrinkDuration`(首段缩框时长)、`settleDuration`(继续缩框时长)、`dockAt`(移至底部时刻)、`dockDuration`(底部转位时长)、`borderColor`(边框颜色)、`borderWidth`(边框粗细)、`shadowColor`(阴影颜色)、`offsetX`(水平微调)、`offsetY`(垂直微调)、`scale`(整体大小) |
| `bottom-step-rail` | 录屏提取 · 底部四步流程 · 可改文字、颜色、位置与节奏 | 同一段需要顺序讲解不超过四步，并在底部用连线轨道逐项保留步骤时；文案来自本期内容，出现时点按口播安排，避开原有字幕 | `steps`(四步标题/说明（每行一步）)、`stepAt`(各步局部秒数（/分隔）)、`revealDuration`(逐步显现时长)、`enterDuration`(面板入场时长)、`width`(整体宽)、`height`(面板高)、`railY`(底部面板顶部)、`radius`(玻璃圆角)、`position`(快捷落位)、`accent`(线环与步骤强调色)、`textColor`(标题及说明颜色)、`panelColor`(玻璃面板色)、`panelOpacity`(玻璃填充不透明度)、`trackColor`(未推进轨道颜色)、`stepFontSize`(STEP字号)、`titleFontSize`(标题字号)、`descriptionFontSize`(说明字号)、`offsetX`(水平微调)、`offsetY`(垂直微调)、`scale`(整体大小) |
| `terminal-agenda` | 录屏提取 · 终端目录聚焦 · 可改文字、颜色、位置与节奏 | 需要左侧常驻的多步骤目录，讲到当前步骤时展开命令、强调放大并在讲完后标记完成时；最多四步，命令和完成状态仅作流程演示 | `file`(窗口标题)、`steps`(步骤与命令)、`stepStarts`(步骤开始秒数)、`finishAt`(全部完成时刻)、`introZoom`(开场局部放大倍数)、`zoomDuration`(放大归位时长)、`focusZoom`(切步骤强调放大)、`focusDuration`(步骤强调时长)、`commandCps`(命令逐字速度)、`accent`(当前步骤青色)、`successColor`(已完成绿色)、`commandColor`(命令蓝色)、`textColor`(当前文字色)、`mutedColor`(未来步骤文字)、`panelColor`(窗口底色)、`activePanelColor`(展开区域底色)、`borderColor`(窗口边线)、`panelOpacity`(窗口不透明度)、`width`(窗口宽度)、`height`(窗口高度)、`fontSize`(步骤文字大小)、`position`(整体落位)、`offsetX`(水平偏移)、`offsetY`(垂直偏移)、`scale`(整体大小) |
| `terminal-check-lines` | 录屏提取 · 逐字命令打勾 · 可改文字、颜色、位置与节奏 | 需要展示短指令或核对项逐字出现、文字打完后逐行打勾时；最多六行，按实际讲述设置开始和完成时点，不会执行命令 | `title`(任务标题)、`file`(终端标题)、`lines`(命令行文字)、`lineStarts`(各行开始秒数)、`checkTimes`(各行打勾时刻)、`cps`(逐字速度)、`width`(卡片宽度)、`fontSize`(命令字号)、`lineGap`(命令行距)、`showWindowBar`(显示终端标题栏)、`enterDuration`(淡入时长)、`accent`(左侧强调线)、`commandColor`(逐字命令蓝色)、`successColor`(完成勾选绿色)、`textColor`(标题文字)、`panelColor`(面板底色)、`borderColor`(窗口边线)、`panelOpacity`(面板不透明度)、`position`(整体落位)、`offsetX`(水平偏移)、`offsetY`(垂直偏移)、`scale`(整体大小) |
| `cost-compare-bars` | 录屏提取 · 长短条对比 · 可改文字、颜色、位置与节奏 | 需要用上下长短条先后出现来对比两种工作方式、再突出结论时；默认长度仅为视觉示意，真实比例必须来自同口径数据，不从截图柱长反推token或成本 | `eyebrow`(眉题)、`subtitle`(说明)、`topLabel`(上条标题)、`topKicker`(上条英文)、`topNote`(上条尾注)、`bottomLabel`(下条标题)、`bottomKicker`(下条英文)、`bottomNote`(下条尾注)、`emphasis`(强调文案)、`emphasisKicker`(强调英文)、`topLength`(上条视觉长度（非测量数据）)、`bottomLength`(下条视觉长度（非测量数据）)、`topStart`(上条出现秒数)、`bottomStart`(下条出现秒数)、`emphasisStart`(强调句出现秒数)、`barDuration`(条形生长时长)、`accent`(下条与强调句颜色)、`textColor`(上条与正文颜色)、`mutedColor`(说明与英文颜色)、`trackColor`(轨道颜色)、`width`(条形宽度)、`fontSize`(正文大小)、`showIllustrationNote`(标注非实测数据)、`position`(整体落位)、`offsetX`(水平偏移)、`offsetY`(垂直偏移)、`scale`(整体大小) |

### 我的动效
| kind | 用途 | 触发条件 | 关键 params |
|---|---|---|---|
| `media-showcase` | 可换图片和录屏 · 界面推拉、图标弹出、黄框强调、换页、状态展开与人物叠化 | 需要将截图或录屏做成界面推拉、区域强调、换页、图标状态和人物叠化时；使用真实素材，黄框按新界面位置调整 | — |
| `cost-drop` | 成本下降对比 · 数值变化、柱条缩短与自动计算降幅 | 有优化前后两项费用或价格、需要展示降本比例时；必须使用字幕或用户提供的真实数值，不凭降幅倒推费用 | `theme`(画面主题)、`title`(标题)、`originalCost`(原成本（非负数字）)、`newCost`(新成本（非负数字）)、`unit`(单位)、`decimals`(小数位)、`description`(说明 / 数据来源)、`accent`(强调色)、`position`(落位)、`animationMs`(动画时长) |
| `vector-applications` | 向量应用与规模 · 四宫格逐项入场、文档映射和大数累计 | 同一段先列举四类应用，再展示文档拆分和企业数量规模时；目标数量使用用户或字幕提供的数值，完整默认节奏需约15秒 | `ragTitle`(知识库 · 中文)、`ragEnglish`(知识库 · 英文)、`agentTitle`(记忆 · 中文)、`agentEnglish`(记忆 · 英文)、`searchTitle`(搜索 · 中文)、`searchEnglish`(搜索 · 英文)、`recommenderTitle`(推荐 · 中文)、`recommenderEnglish`(推荐 · 英文)、`banner`(底部英文标语)、`docLabel`(文档标签)、`docValue`(文档对应数值)、`docUnit`(文档数值单位)、`enterpriseLabel`(企业标签)、`enterpriseCount`(企业目标数量（非负整数）)、`enterpriseUnit`(企业数量单位)、`accent`(图标和数字颜色)、`backgroundAlpha`(标签背景透明度)、`dimOpacity`(上方内容变暗后透明度)、`stepMs`(卡片入场间隔基准)、`bannerAt`(标语入场时间)、`gridDimAt`(上方内容变暗时间)、`docAt`(文档映射入场时间)、`enterpriseAt`(企业规模入场时间)、`countMs`(企业数字累计时长)、`position`(落位) |
| `full-chain` | 三层链路玻璃卡 · 数字计数、平台图标、分支连线 | 三类对象或三个环节逐层出现，需要数字计数、平台图标和链路连线 | `title`(左上标题)、`subtitle`(左上副标题)、`agentTitle`(主胶囊标题)、`agentIconSrc`(主胶囊图标路径（空为内置）)、`row1Title`(第1层标题)、`row1Subtitle`(第1层来源说明)、`row1Value`(第1层最终数字)、`row1Unit`(第1层单位)、`row1Decimals`(第1层小数位)、`row1Color`(第1层颜色)、`row1At`(第1层入场)、`row1CountAt`(第1层计数开始)、`row1CountDuration`(第1层计数时长)、`row1IconSrc`(第1层图标路径（空为内置）)、`row2Title`(第2层标题)、`row2Subtitle`(第2层来源说明)、`row2Value`(第2层最终数字)、`row2Unit`(第2层单位)、`row2Decimals`(第2层小数位)、`row2Color`(第2层颜色)、`row2At`(第2层入场)、`row2CountAt`(第2层计数开始)、`row2CountDuration`(第2层计数时长)、`row2IconSrc`(第2层图标路径（空为内置）)、`row3Title`(第3层标题)、`row3Subtitle`(第3层来源说明)、`row3Value`(第3层最终数字)、`row3Unit`(第3层单位)、`row3Decimals`(第3层小数位)、`row3Color`(第3层颜色)、`row3At`(第3层入场)、`row3CountAt`(第3层计数开始)、`row3CountDuration`(第3层计数时长)、`row3IconSrc`(第3层图标路径（空为内置）)、`platformIcons`(第二层平台图标)、`panelColor`(玻璃底色)、`panelOpacity`(玻璃不透明度)、`textColor`(主文字色) |
| `market-evidence` | 市场数据 + 证据玻璃卡 · 条形计数与报告入场 | 口播比较多项数据，同时需要显示来源报告或截图证据 | `chartTitle`(图表标题)、`chartSubtitle`(图表副标题)、`chartSource`(图表来源)、`headlineValue`(主数字)、`headlineDecimals`(主数字小数位)、`headlineUnit`(主数字单位)、`headlineLabel`(主数字说明)、`headlineIconSrc`(主数字图标路径)、`rows`(对比数据（每行一项）)、`evidenceTitle`(证据标题)、`evidenceSubtitle`(证据副标题)、`evidenceSource`(证据来源)、`evidenceImageSrc`(证据图片路径)、`chartX`(图表水平位置)、`chartY`(图表垂直位置)、`chartScale`(图表缩放)、`chartTitleColor`(图表标题色)、`chartPositiveColor`(图表主数字色)、`chartTextColor`(图表文字色)、`chartHeaderAt`(图表标题入场)、`chartHeadlineAt`(图表主数字入场)、`chartRowsAt`(图表数据入场)、`chartRowStagger`(图表数据间隔)、`chartCountDuration`(图表计数时长)、`chartMaxMagnitude`(图表条形刻度上限)、`evidenceX`(证据水平位置)、`evidenceY`(证据垂直位置)、`evidenceWidth`(证据宽度)、`evidenceHeight`(证据高度)、`evidenceAt`(证据入场)、`evidenceEnterDuration`(证据入场时长)、`evidencePanelColor`(证据玻璃底色)、`evidencePanelOpacity`(证据玻璃不透明度)、`evidenceTextColor`(证据文字色)、`evidenceAccentColor`(证据强调色)、`fontFamily`(字体名称)、`fontScale`(字号倍率)、`localScale`(整体缩放)、`offsetX`(水平偏移) |

### 常驻层(每期必配,画面没有一帧「没人管」)
| kind | 用途 | 触发条件 | 关键 params |
|---|---|---|---|
| `chapter-bar` | 章节导航条,贴顶全宽全程在场 | 每期一张,start=0 到视频结尾 | `chapters`(「章名 起始秒」`\|`分隔)、`accent`、`showProgress` |
| `pin-board` | 要点钉板 · 讲过的要点逐条钉在角落,全程不消失 | 一段里有 2-4 条短要点要「讲过也不撤」,钉在角落陪跑整段;只放短句不放数据行 | `theme`(底色(此卡独立生效))、`position`(落位)、`title`(章节标题(可空))、`subtitle`(强调副题(可空))、`items`(要点(/ 分隔,逐条落钉))、`stepMs`(每条落钉间隔(卡点用))、`accent`(强调色(副题)) |
| `caption-track` | 双语字幕层,底部居中全程在场 | 每期一张,start=0 到视频结尾 | `lines`(一行一条`起始\|结束\|中文\|英文`,中文夹`*关键词*`)、`accent`、`showEn` |

### 证据实证(语义可视化核心,优先选用)
| kind | 用途 | 触发条件 | 关键 params |
|---|---|---|---|
| `stat-proof` | 数字实证,巨号滚动计数 | 里程碑/成绩/金额:"三万粉达成" | `kicker`(EN等宽)、`kickerZh`、`value`、`prefix`/`suffix`、`footEn`/`footZh`、`countMs`(卡点)、`position` |

### 数据指标(有具体数字时用,别拿它讲概念)
| kind | 用途 | 触发条件 | 关键 params |
|---|---|---|---|
| `ring-metric` | 指标环 | 单个比例指标(圆环更醒目) | `kicker`、`value`、`max`、`unit`、`label`、`position`(left/right/center) |
| `odometer` | 翻牌计数器 | 单个整数的里程表滚轮 | `kicker`、`value`(整数)、`unit`、`label`、`position` |
| `rank-bars` | 数据排名条 | 多项数据对比排名:"A 42%、B 21%" | `title`、`rows`(`名称,数值`用`\|`分隔)、`suffix`、`position`(left/right) |
| `growth-curve` | 增长曲线:平滑曲线动画画出+渐变面积,峰值滚动计数 | "越攒越多/一路上涨"的复利叙事(粉丝数、资产库存、收入) | `kicker`/`kickerZh`、`points`(「标签 数值」`\|`分隔)、`unit`、`drawMs`(画完时长,卡点)、`caption`(数据口径)、`position` |

### 对比取舍(两个东西对撞/否定一个立一个)
| kind | 用途 | 触发条件 | 关键 params |
|---|---|---|---|
| `versus-card` | VS 对比卡 | 二选一对撞:"主动 vs 被动" | `aKicker`/`aTitle`/`aSub`、`bKicker`/`bTitle`/`bSub`、`winner`(a/b/none) |

### 金句观点(口播最常用,一句话一张)
| kind | 用途 | 触发条件 | 关键 params |
|---|---|---|---|
| `quote-lockup` | 金句定格卡 | 多行金句逐行揭示(毛玻璃卡) | `quote`(`\|`分行)、`author`、`accent`(默认blue)、`side`(left/right) |
| `punch-pill` | 金句药丸 | 短金句/设问定格:"你怎么选?" | `text`、`position`(bottom/top-left/top-right) |

### 步骤流程(有先后顺序的过程)
| kind | 用途 | 触发条件 | 关键 params |
|---|---|---|---|
| `step-timeline` | 竖排章节卡 | 本期章节/教程大纲 | `title`(`*关键词*`)、`steps`(`\|`分隔)、`revealed`(讲到第几章)、`position`(left/right) |
| `checklist` | 步骤打勾 | 流程逐项完成 | `title`、`items`(`\|`分隔)、`checked`(已完成数)、`stepMs`(每项间隔,按SRT算)、`position`(left/right) |

### 教程标注(讲界面、解释术语、给提示)
| kind | 用途 | 触发条件 | 关键 params |
|---|---|---|---|
| `term-card` | 术语解释卡 | 出现术语要解释:Plan模式、MVP… | `en`(英文)、`term`、`def`(一句话定义)、`position`(left/right) |
| `ui-callout` | 界面标注 | 讲解界面某区域:"项目入口在这里" | `label`、`ringW`/`ringH`(圈大小)、`side`、`offsetX`/`offsetY`(挪到目标位置) |

### 文字进场(纯文字的进场方式,内容轻时用)
| kind | 用途 | 触发条件 | 关键 params |
|---|---|---|---|
| `blur-text` | 模糊浮现 | 情绪/走心句,词块从虚焦中浮现 | `text`(`\|`分隔,`*关键词*`可夹在句中)、`staggerMs`、`position`(center/top/bottom) |
| `type-shift` | 排版流 | 结尾升华/多行金句 | `lines`(`\|`分隔;`*`开头=大标,`—`开头=小字)、`shiftAtMs`、`position` |

### 人物锚定(效果直接「碰」人物,会盖住脸,交付时提醒抠像)
| kind | 用途 | 触发条件 | 关键 params |
|---|---|---|---|
| `entity-chips` | 实体名牌:白牌(机构)+黑牌(人物·头衔)依次滑入后常驻,可带侧注(股票代码/身份) | 讲到具体的人/公司/产品时钉一排名牌锚定,整段讨论期间不撤,观众随时知道"在说谁" | `chips`(一行一块:`light/dark\|名称\|身份或EN`,最多3块)、`note`(侧注 上行`\|`下行)、`stepMs`、`accent`(黑牌身份行颜色)、`position` |

### 场景 · 运镜(独占全屏,勿与其他卡同屏,时长跟整段走)
| kind | 用途 | 触发条件 | 关键 params |
|---|---|---|---|
| `focus-card` | 人物聚焦运镜 | 抛出本段 2-3 个要点/议题的时刻:口播缩进一侧圆角框,另一侧要点逐条弹入(或留白叠其他卡) | `bg`(cream米色/mist雾白/dark暗色)、`side`(left/right;right=口播缩右、左侧留白可叠动效卡)、`items`(`\|`分隔,每条≤8字;空=留白)、`stepMs`(每条间隔,按SRT算)、`showRing`(默认true)、`camSrc`(留空;传口播后运镜烤进导出)。**独占全屏(留白侧可叠内容卡),常 8-15s** |

### 场景 · B-roll(全屏背景板,只配 B-roll 段落)
| kind | 用途 | 触发条件 | 关键 params |
|---|---|---|---|
| `terminal-3d` | 3D 终端打字机 | 讲命令行/代码执行过程;**模拟和 AI 的拉扯对话**("改→不对→再改→✗还是不对"逐字打出,痛点共鸣神器,可当人物背景板:剪映智能抠像把人叠回终端上层) | `file`(标题栏)、`lines`(`\|`分隔;`$`提示符/用户`-`参数 `"字符串"` `#`注释 `❯`执行 `✓`成功 `✗`失败红)、`cps`(按卡片时长算:总字数÷时长)、`position` |
<!-- CARDS:AUTO-END -->

## 示例(输入 → 输出)

输入 SRT 片段:
```
1
00:00:00,500 --> 00:00:03,800
你有没有这样的感觉,明明每天都在学习

2
00:00:03,800 --> 00:00:07,200
总依旧觉得一无所获

3
00:00:07,200 --> 00:00:12,000
收藏了,不等于学习了。摄取了,不等于内化了
```

输出(只输出 JSON,无其他文字):
```json
{
  "version": 1,
  "theme": "dark",
  "cards": [
    {
      "id": "card-1",
      "kind": "blur-text",
      "start": 0.5,
      "end": 7.2,
      "params": {
        "text": "明明每天|都在学习|却依旧觉得|*一无所获*",
        "staggerMs": 800,
        "accent": "blue",
        "position": "center"
      }
    },
    {
      "id": "card-2",
      "kind": "versus-card",
      "start": 7.2,
      "end": 12.0,
      "params": {
        "aKicker": "你以为",
        "aTitle": "收藏了 = 学习了",
        "bKicker": "其实",
        "bTitle": "收藏 ≠ 内化",
        "winner": "b"
      }
    }
  ]
}
```

## 指定卡片(用户点单,优先级最高)

用户可以在给 SRT 的同时**指定某段话用某张卡**,支持三种写法(可混用、可一次点多单):

- **按原话**:「"收藏了不等于学习了"这句用 versus-card」→ 在 SRT 里全文检索这句话(允许近似匹配),用它所在字幕条的真实起止时间。
- **按时间**:「2:10-2:25 用 versus-card」→ 直接用给定区间(换算成秒)。
- **按内容描述**:「讲三个痛点那段用 pin-board」「演示 Obsidian 那段铺录屏底 + `ui-callout` 圈注」→ 先在 SRT 里定位该语义段,再套卡。

处理规则:
1. **点单必须服从**:指定的段落用指定的 kind,即使【图形优先】会选别的卡;其余没点单的段落照常自动编排。
2. 内容仍要按该卡的形态**重新提炼**(词块/条目/节奏参数照【卡内节奏必须卡点】用 SRT 推算),不是把原话搬上去。
3. 点单的卡与自动编排的卡冲突时(同屏同落位/与独占全屏卡重叠),**挪自动卡,不动点单卡**。
4. 指定的 kind 不在卡片库里时,不要硬造:回复一句说明,并推荐 1-2 个最接近的卡让用户选。
5. 找不到指定的那句话/那个时间段时,先问,不要猜。

## 加密(只增不改)

当用户给出**已调好的 overlay JSON + SRT** 并要求「加密/再丰盛一点/多出些卡」时:

1. **已有的卡一张不动**(id/时间/参数原样保留)——那是用户手调过的。
2. 只在**空隙和薄弱段**插入新卡:先扫出 >3s 没有新动作的时间段,按【编排规则】的密度和多样性往里补。
3. 新卡 id 从现有最大编号继续递增,不与旧卡同落位同时刻,不紧邻同 kind。
4. 输出整份 JSON(旧卡 + 新卡,按 start 排序),并附一句:新增了几张、集中在哪些时间段。

## 单卡重写(换卡)

当用户给出**已有的 overlay JSON** 并要求「把 card-X 换成 <kind>」时:

1. 只动那一张卡:`id`、`start`、`end` 原样保留;`theme`/`accent`/`offsetX`/`offsetY`/`scale`/`speed` 尽量沿用。
2. **内容必须重写,不是搬字**:回到 SRT 里该卡时间段(start–end)的原话,按新 kind 的形态重新组织(条目数、格式、节奏参数都按新卡该有的样子来,节奏仍按【卡内节奏必须卡点】规则用 SRT 推算)。
3. 其他卡一律不动,输出**整份 JSON**。
4. 没给 SRT 时先要 SRT;实在没有,就基于旧卡文字改写,但要说明是降级处理。

## 学一下(从用户的修改沉淀个人偏好)

**不自动跑**。用户在 Studio 导出后说「学一下」才执行。
**这是用户长出自己风格的唯一通道** —— 出厂的 `我的偏好.default.md` 是中性的,
不跑这一步,他每期都在用别人的取值。用户第一次导出时 Studio 会提示他这件事,
但如果他问起「怎么让它更像我的风格」,答案就是这一节。

执行步骤:

1. **拿素材**:读 `motion-playground/exports/review-logs/` 里**最新**的 `*-review-log.json`——Studio 每次导出 JSON/MOV 时自动落盘,含 `origin`(AI 初选编排)和 `final`(用户调完的终选)。用户也可以直接丢两份 JSON。
2. **逐卡 diff**,归类:被删的卡 / 新增的卡 / 换了 kind 的卡 / 挪了时间的卡 / 改了参数的卡(位置/大小/节奏/文字/颜色)。
3. **抽象可泛化的偏好**,不记流水账:同类修改出现 ≥2 次才算倾向;只出现一次的,先问是不是巧合。对比"AI 为何这么编 vs用户为何这么改"。
4. **逐条确认**:这是**正当例外**(这期特殊,不学)还是**改规则**(以后都这样)?只写"已确认"的。
5. 确认的结论**按性质分两个文件写**,每条都带出处 `(学于 <视频名> YYYY-MM-DD;已确认)`:
   - **能填进取值表的**(密度几张/分钟、字数上限、落位主轴、色义映射、时长档、开关要不要开……)
     → 写进同目录 **`我的偏好.md`**,对应 `我的偏好.default.md` 里的同名条目。
     没有 `我的偏好.md` 就照 default 表的分区结构新建一份。**不要改 `我的偏好.default.md`**(升级会覆盖)。
   - **只能用一句话说清的定性规则**(哪类卡降权、什么情况下换什么打法、他为什么这么改)
     → 写进同目录 **`经验规则.md`**。
   与既有条目冲突时,提醒用户二选一,别两条都留着。
   机器可判的阈值(驻留秒数、scale 档位、空白间隔、底板叠层、块级标题落位)顺手同步一份到
   `motion-playground/lint-rules.local.json`,这样 lint 也跟着他的标准查。
6. 写完提醒:如果你在多个 Agent 里都装了这个 skill,记得同步过去。

## 素材清单(交付时必附)

凡编排里用了带素材位的卡(`focus-card` 的 camSrc),或整段要铺录屏底的地方,交付 JSON 时**必须附一份素材清单**:每张卡一行,写「卡 id · 时间 · 需要用户补什么录屏/截图(具体到'B站后台涨粉曲线'这种程度)」。没有素材清单的编排,这些卡会空着上片。

## 交付方式

生成后把 JSON 存为 `<视频名>-overlay.json` 交给用户,并提示:「在 Overlay Studio 点 📥 导入 JSON 预览,点卡片可微调参数,改完 📤 导出保存」。
