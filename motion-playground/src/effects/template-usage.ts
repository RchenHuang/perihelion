import type { IconSlot } from './icon-assets.js';
/** 已核对组件源码的表达能力；选卡与审片共用，不从英文名字推断能力。 */
export interface TemplateCapability {
  iconSlots?: IconSlot[];
  /** 按主要布局和运动分组；用于识别不同模板之间的视觉重复，不是用途白名单。 */
  visualFamily?: string;
  relations: string[];
  description: string;
  contentKeys: string[];
  timingKeys: string[];
  numericKeys?: string[];
  itemTextKeys?: string[];
  /** 存放 | 分隔条目的一整个参数；区别于多个独立 itemTextKeys 字段。 */
  itemListKey?: string;
  fixedItemCount?: number;
  phases?: { enabledBy: string; contentKeys: string[]; timingKeys: string[] }[];
  usageExamples?: {
    label: string;
    sourceExample: string;
    expression: string;
    parameterOverrides: Record<string, unknown>;
  }[];
  limits?: string[];
}

export const TEMPLATE_CAPABILITIES: Record<string, TemplateCapability> = {
  'media-showcase': {
    visualFamily: 'media-workspace', relations: ['enumeration', 'process', 'comparison'],
    description: '截图或录屏作为可替换界面素材，依次呈现悬浮推近、三图标、黄框聚焦、换页、状态展开及前景人物向实拍叠化；也可只用其中一组动作。',
    contentKeys: ['mediaASrc', 'mediaBSrc', 'presenterSrc', 'outroSrc', 'icon1Src', 'icon2Src', 'icon3Src', 'platform1', 'platform2', 'platform3', 'callout', 'detailCallout', 'statusText'],
    timingKeys: ['duration', 'mediaAIn', 'mediaBIn', 'presenterIn', 'outroIn'],
    usageExamples: [
      { label: '界面演示', sourceExample: '先展示工作区，再强调标题与详情，最后回到人物讲解。', expression: '用本期截图或录屏展示对应区域；未提供的素材不编造。', parameterOverrides: { mode: 'sequence', duration: 8.8, callout: '工作区总览', detailCallout: '标题与详情', statusText: '' } },
      { label: '单独强调一个区域', sourceExample: '重点看这个界面的标题和详情。', expression: '只运行双区强调，黄框位置按实际截图调整。', parameterOverrides: { mode: 'highlight', duration: 5, detailCallout: '标题与详情', showPresenter: false } },
    ],
    limits: ['整屏场景；background=transparent 可作为叠加层。mode 选择整套或六个独立动作，时间轴内按卡片起止时长缩放节奏。', '图片和视频都需上传真实素材；新增模板槽支持手工上传，自动选卡沿用本期素材访问约束。视频槽静音循环；起播秒数分别可调。', '黄框坐标是素材显示区域的百分比，需要按新界面手动对齐；不会自动识别标题或账号位置。', '前景人物不自动抠像。独立人物优先使用透明PNG；普通视频保留原背景，透明视频的导出透明度未承诺。', '状态是用户填写的演示文字，不表示模板实际登录账号或完成发布；结尾素材为空时保持当前场景。'],
  },

  'stat-proof': {
    visualFamily: 'metric-number',
    relations: ['metric', 'ratio'],
    description: '巨号数字从零计数到目标，配合前后缀、标题和来源注脚；适合突出有依据的数量、比例或金额。',
    contentKeys: ['kicker', 'kickerZh', 'value', 'prefix', 'suffix', 'footEn', 'footZh'], timingKeys: ['countMs'],
    usageExamples: [
      { label: '素材数量', sourceExample: '我目前积累了 24 个动效。', expression: '强调当前数量，不虚构历史走势或额外增长。', parameterOverrides: { kicker: '动效库', kickerZh: '当前积累', value: '24', prefix: '', suffix: ' 个', footEn: '', footZh: '当前素材数量', countMs: 1200 } },
      { label: '单个比例', sourceExample: '这次任务的通过率是 82%。', expression: '显示已给出的比例，数字动画只是入场。', parameterOverrides: { kicker: '通过率', kickerZh: '', value: '82', prefix: '', suffix: '%', footEn: '', footZh: '本次任务', countMs: 1600 } },
      { label: '已知金额', sourceExample: '本次花费是 20 元。', expression: '用金额和明确口径突出一次花费。', parameterOverrides: { kicker: '本次花费', kickerZh: '', value: '20', prefix: '¥', suffix: '', footEn: '', footZh: '单位：元', countMs: 1000 } },
    ],
    limits: ['value 是单个数字；从零计数不是实际时间序列，不应把它说明为历史增长。', '非整数目标显示一位小数，不能承诺任意小数精度；countMs 要给足卡片时长并留阅读时间。', '数字、单位、+ 或 % 等前后缀和来源必须有依据，默认示例注脚必须替换或清空。'],
  },
  odometer: {
    visualFamily: 'metric-number',
    relations: ['metric'],
    description: '各位数字以机械滚轮方式转到同一个整数目标，配合单位与短说明，强调数量或整数里程碑。',
    contentKeys: ['kicker', 'value', 'unit', 'label'], timingKeys: [], numericKeys: ['value'],
    usageExamples: [
      { label: '库中数量', sourceExample: '动效库有 24 个模板。', expression: '用数字滚轮强调当前模板数量。', parameterOverrides: { kicker: '动效库', value: 24, unit: '个', label: '现有模板' } },
      { label: '文件数量', sourceExample: '这次导出了 2 份 MOV。', expression: '显示已完成导出的文件数量，不把导出设想画成完成结果。', parameterOverrides: { kicker: '本次导出', value: 2, unit: '份', label: 'MOV 文件' } },
      { label: '整数耗时', sourceExample: '这次任务耗时 45 秒。', expression: '显示一次测得的总时长，不作为实时倒计时。', parameterOverrides: { kicker: '任务耗时', value: 45, unit: '秒', label: '本次测量' } },
    ],
    limits: ['编辑器数值范围 0–99999，组件会取非负整数；不适合小数、负数或完整历史趋势。', '数字滚轮的基础动画与位数错开固定，没有 countMs、itemTimesMs 或实时计时接口。', '单位与说明需要本期依据；出现动画不表示实际累计过程。'],
  },
  'ring-metric': {
    visualFamily: 'metric-ring',
    relations: ['ratio', 'metric'],
    description: '环形进度绘制到 value/max，中心数字同时计数；适合已知分母的比例、进度或评分。',
    contentKeys: ['kicker', 'value', 'max', 'unit', 'label'], timingKeys: [],
    usageExamples: [
      { label: '百分比', sourceExample: '本次通过率为 82%。', expression: '满值设为 100，圆环对应已给出的比例。', parameterOverrides: { kicker: '通过率', value: 82, max: 100, decimals: 0, unit: '%', label: '本次任务' } },
      { label: '任务完成进度', sourceExample: '8 项任务中已经完成 4 项。', expression: '环表示 4/8，中心保留完成数量。', parameterOverrides: { kicker: '完成进度', value: 4, max: 8, decimals: 0, unit: '/8', label: '已完成 4 项' } },
      { label: '已知评分', sourceExample: '评分为 4.5 分，满分 5 分。', expression: '显示给出的评分和上限，不新增评价。', parameterOverrides: { kicker: '评分', value: 4.5, max: 5, decimals: 1, unit: '分', label: '满分 5 分' } },
    ],
    limits: ['圆环含比例含义，必须知道 value 与 max 的关系；单个数量没有分母时优先用纯数字模板。', '编辑器 value 0–100、max 1–1000、decimals 0–2；环比例被截到 0–1，不能用越界环夸大比例。', '基础计数约 1100 毫秒，环动画固定，无独立绘制时长或逐项时间。'],
  },
  'rank-bars': {
    visualFamily: 'data-bars',
    relations: ['comparison', 'enumeration', 'metric'],
    description: '多条同尺度横条生长并显示整数计数，最大值自动强调；可比较真实同口径数据，不限定为排行榜。',
    contentKeys: ['title', 'rows', 'suffix'], timingKeys: [],
    usageExamples: [
      { label: '分类数量', sourceExample: '库中有 10 个文字模板、8 个数据模板和 6 个标注模板。', expression: '用同单位横条比较类别数量，最大值强调不代表质量更好。', parameterOverrides: { title: '模板分类数量', rows: '文字,10|数据,8|标注,6', suffix: ' 个' } },
      { label: '同口径成绩', sourceExample: '同一测试中，A 得 90 分，B 得 80 分，C 得 70 分。', expression: '比较同一测试分数，保留对象和单位。', parameterOverrides: { title: '同一测试成绩', rows: 'A,90|B,80|C,70', suffix: ' 分' } },
      { label: '操作耗时', sourceExample: '三次测量耗时分别为 30、20 和 10 秒。', expression: '按原文顺序显示测量值，最大值不等于最佳表现。', parameterOverrides: { title: '操作耗时', rows: '测量一,30|测量二,20|测量三,10', suffix: ' 秒' } },
    ],
    limits: ['rows 格式为 名称,数值，以 | 分条；保持输入顺序，不会自动排序。', '最大值自动高亮；数字显示四舍五入整数，不适合负数、精确小数或不同单位混合比较。', '条目基础间隔固定 140 毫秒，数字计数约 1400 毫秒；没有独立逐项时间，条目过多需检查画面。'],
  },
  'growth-curve': {
    visualFamily: 'data-curve',
    relations: ['trend'],
    description: '曲线从左到右描画，数据点与渐变面积逐渐出现，同时显示峰值；表达真实有顺序的多点趋势。',
    contentKeys: ['kicker', 'kickerZh', 'points', 'unit', 'caption'], timingKeys: ['drawMs'],
    usageExamples: [
      { label: '素材积累', sourceExample: '一月有 5 个动效，二月 12 个，三月 24 个。', expression: '按真实月份展示素材数量变化。', parameterOverrides: { kicker: '素材数量', kickerZh: '按月积累', points: '一月 5|二月 12|三月 24', unit: '个', caption: '各月记录', drawMs: 1600 } },
      { label: '耗时变化', sourceExample: '同一流程的三次记录分别为 12、8、6 秒。', expression: '可显示下降趋势，名称 Growth 不限制为上涨。', parameterOverrides: { kicker: '流程耗时', kickerZh: '三次记录', points: '第一次 12|第二次 8|第三次 6', unit: '秒', caption: '同一流程', drawMs: 1600 } },
      { label: '周期波动', sourceExample: '前三天的请求量为 10、6、12 次。', expression: '保留真实波动，不改成一路上涨。', parameterOverrides: { kicker: '请求量', kickerZh: '', points: '第一天 10|第二天 6|第三天 12', unit: '次', caption: '前三天记录', drawMs: 1800 } },
    ],
    limits: ['points 格式为 标签 非负数值，以 | 分点；需要至少两个真实有序数据点，不能根据一个数字虚构历史。', '横轴按点序号等距排布，不按日期间隔缩放；平滑连线只是一种显示插值，不是实际采样证据。', '右上数字是最高值，不一定是最终值；drawMs 后另需约 300 毫秒完成峰值计数，无逐点独立时间。'],
  },
  'versus-card': {
    visualFamily: 'comparison-pair',
    relations: ['comparison'],
    description: '两张卡从两侧并置，中间显示 VS；可对比选项、做法与优缺点，winner 决定是否压暗另一侧。',
    contentKeys: ['aKicker', 'aTitle', 'aSub', 'bKicker', 'bTitle', 'bSub'], timingKeys: [],
    usageExamples: [
      { label: '中性方案比较', sourceExample: '清单展示操作，终端展示输入要求，两种方式各有用途。', expression: '比较表达目的，不擅自评出胜负。', parameterOverrides: { aKicker: '方案 A', aTitle: '清单', aSub: '展示操作', bKicker: '方案 B', bTitle: '终端', bSub: '展示输入要求', winner: 'none' } },
      { label: '明确取舍', sourceExample: '这一段我更喜欢终端输入，不用清单。', expression: '只在原文已有偏好时强调对应侧。', parameterOverrides: { aKicker: '本段选择', aTitle: '终端输入', aSub: '更喜欢', bKicker: '另一种做法', bTitle: '清单', bSub: '本段不用', winner: 'a' } },
      { label: '两种使用流程', sourceExample: '一种做法是直接改参数，另一种是重新提取。', expression: '呈现真实备选做法，不添加优劣判断。', parameterOverrides: { aKicker: '做法一', aTitle: '修改参数', aSub: '调整现有素材', bKicker: '做法二', bTitle: '重新提取', bSub: '从参考重建', winner: 'none' } },
    ],
    limits: ['固定两个对象与中央 VS，不是多项列表、因果图或数字自动计算。', 'winner 默认 a，会压暗另一侧；原文没有取舍时必须设置 none。', '两侧基础入场相差约 140 毫秒，没有独立时间参数，文案过长需检查布局。'],
  },
  'cost-drop': {
    visualFamily: 'comparison-pair',
    relations: ['comparison', 'trend'],
    description: '同一对象与单位的前后数值、横条和变化比例一起展示；既能表达下降，也能表达上升或不变。',
    contentKeys: ['title', 'kicker', 'originalLabel', 'newLabel', 'metricLabel', 'originalCost', 'newCost', 'unit', 'description'],
    timingKeys: ['animationMs'], numericKeys: ['originalCost', 'newCost'],
    usageExamples: [
      { label: '成本下降', sourceExample: '同一任务的成本从 100 元降到 10 元。', expression: '使用同一口径前后值，由组件计算降幅。', parameterOverrides: { title: '同一任务成本', kicker: '前后对比', originalLabel: '修改前', newLabel: '修改后', metricLabel: '成本', originalCost: '100', newCost: '10', unit: '元', description: '同一任务', decimals: 0 } },
      { label: '耗时减少', sourceExample: '同一流程耗时从 20 秒降到 8 秒。', expression: '替换指标标签，保留同一流程与秒单位。', parameterOverrides: { title: '流程耗时', kicker: '前后对比', originalLabel: '优化前', newLabel: '优化后', metricLabel: '耗时', originalCost: '20', newCost: '8', unit: '秒', description: '同一流程', decimals: 0 } },
      { label: '数量增加', sourceExample: '我的动效库从 12 个模板增加到 24 个。', expression: '表达同一素材库的增加，不因 CostDrop 名称限制为成本下降。', parameterOverrides: { title: '动效库规模', kicker: '前后对比', originalLabel: '之前', newLabel: '现在', metricLabel: '数量', originalCost: '12', newCost: '24', unit: '个', description: '同一动效库', decimals: 0 } },
    ],
    limits: ['只适用于同一对象、同一计量口径的前后变化；两个不同对象的数量不得伪装成变化。', '数值为非负，变化幅度分母为 originalCost；原值为 0 时显示无法计算比例，不可补造百分比。', 'animationMs 控制主要变化时长，无逐项时间；标签可改，箭头与变化结果仍保留前后含义。'],
  },
  'vector-applications': {
    visualFamily: 'card-grid',
    relations: ['enumeration', 'metric', 'entity'],
    description: '四项玻璃小卡并列入场，之后可显示对象到数量的映射与累计数字；阶段可单独关闭，四项不表示四步因果流程。',
    contentKeys: ['ragTitle', 'ragEnglish', 'agentTitle', 'agentEnglish', 'searchTitle', 'searchEnglish', 'recommenderTitle', 'recommenderEnglish', 'banner', 'docLabel', 'docValue', 'docUnit', 'enterpriseLabel', 'enterpriseCount', 'enterpriseUnit'],
    timingKeys: ['itemTimesMs', 'stepMs', 'bannerAt', 'gridDimAt', 'docAt', 'enterpriseAt', 'countMs'], numericKeys: ['enterpriseCount'], fixedItemCount: 4,
    itemTextKeys: ['ragTitle', 'agentTitle', 'searchTitle', 'recommenderTitle'],
    phases: [
      { enabledBy: 'showGrid', contentKeys: ['ragTitle', 'ragEnglish', 'agentTitle', 'agentEnglish', 'searchTitle', 'searchEnglish', 'recommenderTitle', 'recommenderEnglish'], timingKeys: ['itemTimesMs', 'stepMs', 'gridDimAt'] },
      { enabledBy: 'showBanner', contentKeys: ['banner'], timingKeys: ['bannerAt'] },
      { enabledBy: 'showDocument', contentKeys: ['docLabel', 'docValue', 'docUnit'], timingKeys: ['docAt'] },
      { enabledBy: 'showEnterprise', contentKeys: ['enterpriseLabel', 'enterpriseCount', 'enterpriseUnit'], timingKeys: ['enterpriseAt', 'countMs'] },
    ],
    usageExamples: [
      { label: '四种应用并列', sourceExample: '向量可以用于知识库、Agent 记忆、搜索和推荐。', expression: '只启用四框列举，不添加文档与数量阶段。', parameterOverrides: { showGrid: true, showBanner: false, showDocument: false, showEnterprise: false, ragTitle: '知识库', ragEnglish: '', agentTitle: 'Agent 记忆', agentEnglish: '', searchTitle: '搜索', searchEnglish: '', recommenderTitle: '推荐', recommenderEnglish: '', itemTimesMs: '0,1000,2000,3000', gridDimAt: 12 } },
      { label: '文档对应数量', sourceExample: '这一份文档对应几百条向量。', expression: '只显示一个对象到数量的映射，保留模糊数量。', parameterOverrides: { showGrid: false, showBanner: false, showDocument: true, showEnterprise: false, docLabel: '1 份文档', docValue: '几百条', docUnit: '向量', docAt: 0 } },
      { label: '知识库总量', sourceExample: '这个知识库累计有一百万条向量。', expression: '只启用总量计数，不把另一份文档当作同一对象的起点。', parameterOverrides: { showGrid: false, showBanner: false, showDocument: false, showEnterprise: true, enterpriseLabel: '知识库累计', enterpriseCount: '1000000', enterpriseUnit: '条向量', enterpriseAt: 0, countMs: 1800 } },
    ],
    limits: ['四框数量固定为四，图标固定为书、脑、搜索与闪光，不能任意增减或更换；其他列举内容需核对图标含义。', 'showBanner 依赖 showGrid；关闭未使用阶段，避免默认文案和数字污染本期内容。', 'itemTimesMs 必须有四个非负递增毫秒值；缺省入场为 0、0.7、1.8、3 倍 stepMs，并非等间隔。', '文档输出是文字，累计数字是 0–一万亿的非负整数，计数在 enterpriseAt 后约 0.9 秒才开始；不证明实际历史增长。'],
  },
  'full-chain': {
    visualFamily: 'branch-diagram',
    relations: ['entity', 'enumeration', 'metric'],
    description: '一个中心胶囊与固定三层玻璃数据行通过分支连线关联，分别计数，第二层可显示平台图标，支持圆形退场。',
    contentKeys: ['title', 'subtitle', 'agentTitle', 'agentIconSrc', 'row1Title', 'row1Subtitle', 'row1Value', 'row1Unit', 'row1IconSrc', 'row2Title', 'row2Subtitle', 'row2Value', 'row2Unit', 'row2IconSrc', 'row3Title', 'row3Subtitle', 'row3Value', 'row3Unit', 'row3IconSrc', 'platformIcons'],
    timingKeys: ['duration', 'topicAt', 'agentAt', 'row1At', 'row1CountAt', 'row1CountDuration', 'row2At', 'row2CountAt', 'row2CountDuration', 'row3At', 'row3CountAt', 'row3CountDuration', 'chainAt', 'chainDuration', 'branchesAt', 'branchStagger', 'irisAt', 'irisDuration'],
    usageExamples: [
      { label: '服务覆盖的三类对象', sourceExample: '这项服务关联 100 个用户、3 个平台和 20 个商家。', expression: '中心服务关联三类对象，各类数字分别显示，不作同一指标增长。', parameterOverrides: { title: '服务关联', subtitle: '三类对象', agentTitle: '这项服务', row1Title: '用户', row1Subtitle: '', row1Value: '100', row1Unit: '个', row1Decimals: 0, row2Title: '平台', row2Subtitle: '', row2Value: '3', row2Unit: '个', row2Decimals: 0, row3Title: '商家', row3Subtitle: '', row3Value: '20', row3Unit: '个', row3Decimals: 0, platformIcons: '', iris: false, duration: 12 } },
      { label: '工作区协作对象', sourceExample: '这个工作区关联 8 名用户、2 个团队和 5 家供应商。', expression: '用三层分支体现中心与三类对象的关联，不把三行串成执行因果。', parameterOverrides: { title: '工作区关联', subtitle: '协作对象', agentTitle: '工作区', row1Title: '用户', row1Subtitle: '', row1Value: '8', row1Unit: '名', row1Decimals: 0, row2Title: '团队', row2Subtitle: '', row2Value: '2', row2Unit: '个', row2Decimals: 0, row3Title: '供应商', row3Subtitle: '', row3Value: '5', row3Unit: '家', row3Decimals: 0, platformIcons: '', iris: false, duration: 12 } },
    ],
    limits: ['固定中心加三行结构，各行数字会显示，不能通过不存在的开关删层、隐藏数字或改成任意长度列表。', '连线从中心分支到三行，不是第一行→第二行→第三行；原文没有中心关联时不可强加关系。', '默认图标为机器人、用户、楼宇和商店；含义不匹配时须提供真实可访问的替代图标，不自动生成图标。第二层外部图标最多六个。', '各 At 和 Duration 为卡内秒数；duration 是组件存活时长，另需匹配时间轴长度。iris 可关闭；平台图标自身入场时序来自固定源配置，未开放单独控件。', '资产或字体未加载会阻止正常画面，不能把默认平台图标、数字或来源说明当作本期事实。'],
  },
  'market-evidence': {
    visualFamily: 'data-bars',
    relations: ['comparison', 'metric'],
    description: '左侧主数字与多项变化条形计数，右侧证据图片玻璃卡入场；适合已知同口径变化数据及来源说明，不局限股票市场。',
    contentKeys: ['chartTitle', 'chartSubtitle', 'chartSource', 'headlineValue', 'headlineUnit', 'headlineLabel', 'headlineIconSrc', 'rows', 'evidenceTitle', 'evidenceSubtitle', 'evidenceSource', 'evidenceImageSrc'],
    timingKeys: ['duration', 'chartHeaderAt', 'chartHeadlineAt', 'chartRowsAt', 'chartRowStagger', 'chartCountDuration', 'evidenceAt', 'evidenceEnterDuration'],
    usageExamples: [
      { label: '有依据的市场变化', sourceExample: '本期整体上涨 4%，A 下跌 5%，B 下跌 3%；来源是本期市场记录。', expression: '各对象变化分别显示，来源卡只显示已给出的说明；证据图片需要用户另行提供。', parameterOverrides: { chartTitle: '本期市场变化', chartSubtitle: '同一统计期间', chartSource: '本期市场记录', headlineValue: '4', headlineDecimals: 0, headlineUnit: '%', headlineLabel: '整体上涨', headlineIconSrc: '', rows: 'A|-5|0|%|#ff4b59||\nB|-3|0|%|#ff4b59||', evidenceTitle: '来源说明', evidenceSubtitle: '本期市场变化', evidenceSource: '本期市场记录', evidenceImageSrc: '', chartMaxMagnitude: '5', duration: 12 } },
      { label: '性能变化记录', sourceExample: '整体耗时降低 20%，导入耗时降低 25%，渲染耗时降低 15%；来自同一测试记录。', expression: '按同口径耗时变化显示负百分比，保留对象，不把下降解释为失败。', parameterOverrides: { chartTitle: '耗时变化', chartSubtitle: '同一测试口径', chartSource: '测试记录', headlineValue: '-20', headlineDecimals: 0, headlineUnit: '%', headlineLabel: '整体耗时', headlineIconSrc: '', rows: '导入|-25|0|%|#3996ff||\n渲染|-15|0|%|#3996ff||', evidenceTitle: '测试记录', evidenceSubtitle: '耗时变化', evidenceSource: '同一测试口径', evidenceImageSrc: '', chartMaxMagnitude: '25', duration: 12 } },
    ],
    limits: ['固定图表与证据卡组合，没有阶段关闭开关；不能假装只是一张通用证据图片卡。rows 最多六行。', 'rows 每行格式 名称|数值|小数位|单位|颜色|图标路径|最终显示，逗号不能代替 |；空图标使用内置建筑图形。', '主数字为正时自动带 +，横条长度按变化绝对值绘制且在 chartMaxMagnitude 饱和，负号由文字表达，不是向左的负数坐标轴。', '各时间控件为卡内秒数；行入场只能用 chartRowsAt 加统一 chartRowStagger，没有 itemTimesMs 或逐行任意时间。', '图片需用户提供真实可访问来源；evidenceImageSrc 空时仅有说明框，不证明已核验报告。默认示例图和股票图标不能用作新数据的证据。', 'duration 到点会隐藏组件，与时间轴卡片长度独立；图表和证据位置、字号可调但不会自动防遮挡。'],
  },
  'chapter-bar': {
    visualFamily: 'top-navigation',
    relations: ['sequence', 'enumeration'],
    description: '顶部横向章节导航，根据章节起始秒高亮当前章节，并显示整条填充或章内进度线；可作为多种主画面的辅助层。',
    contentKeys: ['chapters'], timingKeys: ['chapters'],
    usageExamples: [
      { label: '章节地图', sourceExample: '0 秒介绍问题，4 秒讲解决方法，8 秒开始总结。', expression: '用三个章节名显示讲述位置。', parameterOverrides: { chapters: '问题 0|方法 4|总结 8', showProgress: true, progMode: 'line' } },
      { label: '演示流程导航', sourceExample: '0 秒导入，4 秒修改，8 秒导出。', expression: '导航跟随真实操作阶段，不把进度当作任务执行结果。', parameterOverrides: { chapters: '导入 0|修改 4|导出 8', showProgress: true, progMode: 'fill' } },
      { label: '无进度的主题索引', sourceExample: '这一期在 0 秒、4 秒和 8 秒分别讨论内容、样式和复用。', expression: '只保留主题位置提示，关闭进度动画。', parameterOverrides: { chapters: '内容 0|样式 4|复用 8', showProgress: false } },
    ],
    limits: ['chapters 格式为 名称 起始秒，以 | 分隔；时间是整条视频绝对秒数，不是卡内偏移。', '要全片常驻必须让卡片覆盖全片；最后一章进度终点使用卡片结束时间，不识别真实播放任务进度。', '固定顶部横向布局，不提供逐项时间 itemTimesMs 或自动分章；章节过多、名称过长需预览检查。'],
  },
  'caption-track': {
    visualFamily: 'bottom-caption',
    relations: ['other'],
    description: '底部按时间切换的中文字幕，可附英文小字、关键词高亮与描边；属于字幕辅助层，不替代主要信息画面。',
    contentKeys: ['lines'], timingKeys: ['lines'],
    usageExamples: [
      { label: '中文字幕', sourceExample: '0–4 秒说“这是一个动效”，4–8 秒说“可以反复复用”。', expression: '按已确认字幕的原文和起止秒显示，关闭英文。', parameterOverrides: { lines: '0|4|这是一个动效|\n4|8|可以反复复用|', showEn: false } },
      { label: '关键词强调', sourceExample: '0–4 秒说“可以修改颜色和位置”。', expression: '原文不变，只用星号标注关键词。', parameterOverrides: { lines: '0|4|可以修改*颜色*和*位置*|', showEn: false } },
      { label: '已提供的双语字幕', sourceExample: '0–4 秒的字幕为“开始制作”，已提供英文字幕“Start creating”。', expression: '显示输入提供的两种字幕；不声称组件自行翻译。', parameterOverrides: { lines: '0|4|开始制作|Start creating', showEn: true, strokeOn: true, strokeW: 3 } },
    ],
    limits: ['每行格式是 起始秒|结束秒|中文|英文，时间为整条视频绝对秒数；需使用换行分隔字幕。', '组件只显示已给出的字幕，不做语音识别、翻译或字词时间对齐。', '口播制作中的原字幕被锁定，不得通过候选替换或组合卡修改原文、时间，或重复添加第二层字幕。'],
  },
  'quote-lockup': {
    visualFamily: 'text-panel',
    relations: ['quotation', 'conclusion', 'definition'],
    description: '带引号与横线的玻璃文字卡，短句逐行揭示后停留；可展示真实引用、原文支持的主张或总结。',
    contentKeys: ['quote', 'author'], timingKeys: [],
    usageExamples: [
      { label: '核心主张', sourceExample: '我认为，可信的信息必须能被追溯。', expression: '保留观点主体，署名未知时留空。', parameterOverrides: { quote: '可信的信息，|必须能被追溯。', author: '' } },
      { label: '已有署名的引用', sourceExample: '资料中李老师说：“先讲清楚，再做漂亮。”', expression: '展示原文引用与已提供署名。', parameterOverrides: { quote: '先讲清楚，|再做漂亮。', author: '— 李老师' } },
      { label: '章节结论', sourceExample: '一个动效替换内容、调整样式，就能反复使用。', expression: '把已说出的结论提炼为两行，避免虚构来源。', parameterOverrides: { quote: '替换内容，调整样式。|一个动效，反复使用。', author: '' } },
    ],
    limits: ['quote 用 | 手动分行；基础逐行间隔为 150 毫秒，无独立逐行时间。', '引号和署名容易被理解为引用，署名必须有依据；普通说明可将 author 留空。', '整张卡保留到该卡结束，不自动逐句换页，长文本需预览检查。'],
  },
  'punch-pill': {
    visualFamily: 'inline-chips',
    relations: ['conclusion', 'quotation', 'other'],
    description: '带彩色圆点的单句胶囊弹入并停留，用短标签强调问题、结果或一句重要提醒。',
    contentKeys: ['text'], timingKeys: [],
    usageExamples: [
      { label: '抛出问题', sourceExample: '能不能把它变成可复用的素材？', expression: '突出问题，不重复整句字幕。', parameterOverrides: { text: '能否反复复用？', position: 'top-right' } },
      { label: '结果提示', sourceExample: '修改后可以渲染成透明视频。', expression: '用结果名补充口播，不伪造已完成状态。', parameterOverrides: { text: '输出：透明视频', position: 'bottom' } },
      { label: '必要限制', sourceExample: '这一步需要人工确认。', expression: '保留人工确认的限定。', parameterOverrides: { text: '需要人工确认', position: 'top-left' } },
    ],
    limits: ['只支持一段 text，不支持列表、逐词打字或卡内换句。', '底部或左右上角定位；同底部字幕组合时需错开位置并检查遮挡。', '基础弹入节奏固定，文本宜短；不支持 text 中的星号高亮语法。'],
  },
  'term-card': {
    visualFamily: 'text-panel',
    relations: ['definition', 'entity'],
    description: '玻璃名词卡展示术语、可选英文与一句定义；也可解释文件角色或一个功能概念。',
    contentKeys: ['en', 'term', 'def'], timingKeys: [],
    usageExamples: [
      { label: '术语解释', sourceExample: '透明视频指保留透明通道的视频。', expression: '用名词和一句定义帮助理解。', parameterOverrides: { en: '', term: '透明视频', def: '保留透明通道的视频' } },
      { label: '文件角色', sourceExample: 'TSX 是画面组件。', expression: '把文件扩展名作为术语，不虚构内部实现。', parameterOverrides: { en: 'TSX', term: '画面组件', def: '定义这套动效的画面组件' } },
      { label: '功能说明', sourceExample: '预览功能让你检查渲染后的画面。', expression: '用功能名和用途构成解释卡。', parameterOverrides: { en: '', term: '预览', def: '检查渲染后的画面' } },
    ],
    limits: ['固定一个术语与一段定义，不是多项列表或自动百科检索。', '左右侧定位，文案与英文必须来自原文或忠实提炼；未知英文可以留空。', '没有逐项时间参数，长定义不会自动分页，需检查字数和画面空间。', '玻璃底来自主题半透明渐变，没有 glass/glassAlpha 控件；共享样式关闭背景模糊，透明 MOV 不会自动磨砂下方视频。'],
  },
  'ui-callout': {
    visualFamily: 'region-callout',
    relations: ['entity', 'definition', 'other'],
    description: '一个圆角区域框、水平引线和短标签，圈出已知画面中的按钮、字段或目标区域。',
    contentKeys: ['label'], timingKeys: [],
    usageExamples: [
      { label: '按钮标注', sourceExample: '点击画面中的导入按钮。', expression: '圈住真实按钮，并提示其用途；位置需根据实际画面设置。', parameterOverrides: { label: '导入素材', ringW: 180, ringH: 80, side: 'right' } },
      { label: '目标范围', sourceExample: '这次只提取纸稿和标红区域。', expression: '标注用户指定目标，不圈选未提供的内容。', parameterOverrides: { label: '纸稿与标红', ringW: 400, ringH: 280, side: 'left' } },
      { label: '配置字段', sourceExample: '这里修改颜色参数。', expression: '标注实际配置字段，与另一张说明卡配合。', parameterOverrides: { label: '颜色参数', ringW: 240, ringH: 100, side: 'right' } },
    ],
    limits: ['只画一组静态定位的框、引线和标签，不自动识别或跟踪目标，不提供多个圈。', 'ringW/ringH 控制框尺寸，offsetX/offsetY 要结合实际画面定位；未提供背景时不能声称已圈准。', '引线长度固定，标签方向只能左右；背景目标移动时需人工核对，长标签可能遮挡。'],
  },
  'blur-text': {
    visualFamily: 'kinetic-type',
    relations: ['quotation', 'conclusion', 'enumeration', 'other'],
    description: '短词块由模糊逐渐变清晰并留下，星号包围的关键词使用强调色；支持词块独立出现时间与可选玻璃底板，可与实际卡片层组合表达。',
    contentKeys: ['text'], timingKeys: ['staggerMs', 'itemTimesMs'], itemListKey: 'text',
    usageExamples: [
      { label: '重点揭示', sourceExample: '我关注的是文字标红和玻璃卡片弹出。', expression: '这层将关键词标红；实际玻璃卡片弹出需另配已有卡片层，不把描述文字当作实际卡片演示。', parameterOverrides: { text: '文字*标红*', staggerMs: 420, accent: 'alert', itemTimesMs: '0', glass: 'none' } },
      { label: '短标签列举', sourceExample: '这个文件包可以改文案、颜色和位置。', expression: '三个短关键词按示例时点出现；正式时点须来自本期字幕或标明估算。', parameterOverrides: { text: '文案|颜色|位置', staggerMs: 600, itemTimesMs: '0,1200,2700', glass: 'dark', glassAlpha: 0.6 } },
      { label: '总结重点', sourceExample: '让复杂的事讲清楚。', expression: '分成短词块突出最终关键词。', parameterOverrides: { text: '复杂的事|*讲清楚*', staggerMs: 420 } },
    ],
    limits: ['text 用 | 分词块，*关键词* 用于高亮；itemTimesMs 是相对卡片起点的非负递增毫秒值，数量须与非空词块一致。', '有效逐项时刻按实际时间轴累积显示，回拖可还原；无时序或时序非法时保留旧 200 毫秒起步加统一 staggerMs 的动画，旧模式计时上限约 20 秒。', 'glass 为 none、dark、light，glassAlpha 控制深浅底不透明度；它是整组词块的底板，不是每个词块独立弹出的玻璃卡。', '文字浮现不能冒充扫笔或真实操作；显式时点不等于已完成词级对齐，估算要标明，长文需检查空间。'],
  },
  'type-shift': {
    visualFamily: 'kinetic-type',
    relations: ['conclusion', 'quotation', 'enumeration', 'other'],
    description: '多行文字先错落入场，再重排为清晰层级；可表现主题聚焦、短要点整理或结论强调。',
    contentKeys: ['lines'], timingKeys: ['shiftAtMs'],
    usageExamples: [
      { label: '结论聚焦', sourceExample: '替换内容、调整样式，才能反复复用。', expression: '重排后把已有结论放大，不新增结论。', parameterOverrides: { lines: '替换内容|调整样式|*反复复用', shiftAtMs: 1600 } },
      { label: '主题整理', sourceExample: '今天讲文案、颜色和位置。', expression: '短词先错落再整齐，让同级关系保持不变。', parameterOverrides: { lines: '*本期主题|文案|颜色|位置', shiftAtMs: 1800 } },
      { label: '观点定格', sourceExample: '先讲清楚，再做漂亮。', expression: '版式变化突出原有观点。', parameterOverrides: { lines: '先讲清楚|*再做漂亮', shiftAtMs: 1200 } },
    ],
    limits: ['lines 用 | 分行；行首 * 表示大标题，行首 — 或 - 表示小字，不能套用 *关键词* 闭合高亮语法。', '各行基础入场间隔固定 160 毫秒，shiftAtMs 只控制整组重排，无逐行独立时间。', '内部计时上限约 12 秒；重排改变排版，不更换文字，不等于真实内容修改。'],
  },
  'entity-chips': {
    visualFamily: 'inline-chips',
    relations: ['entity', 'enumeration', 'definition'],
    description: '最多三块黑白名牌横向滑入，含名称、身份与侧注；可标记人物、机构、项目或文件对象。',
    contentKeys: ['chips', 'note'], timingKeys: ['stepMs'],
    usageExamples: [
      { label: '项目与人物', sourceExample: '张老师负责示例项目的讲解。', expression: '用两块名牌建立对象与角色，角色来自原文。', parameterOverrides: { chips: 'light|示例项目|讲解对象\ndark|张老师|讲解者', note: '' } },
      { label: '文件对象', sourceExample: 'TSX 负责画面，CSS 负责样式，TS 负责参数定义。', expression: '把文件作为同级实体名牌，不添加完成状态。', parameterOverrides: { chips: 'light|TSX|画面\ndark|CSS|样式\nlight|TS|参数定义', note: '' } },
      { label: '工具分工', sourceExample: '动效在 Overlay Studio 制作，再放进 Kdenlive 剪辑。', expression: '固定两种工具的名称和原文分工，不夸大自动集成。', parameterOverrides: { chips: 'light|Overlay Studio|动效制作\ndark|Kdenlive|剪辑', note: '' } },
    ],
    limits: ['chips 每行一块，格式为 light/dark|名称|身份，最多显示前三块；与其他模板的 | 分条不同。', 'stepMs 控制统一入场间隔，没有 itemTimesMs；名牌只保持到该卡结束。', '组件不会识别或跟踪真人位置，也不会验证身份；名称、身份和侧注必须有原文依据。'],
  },
  'focus-card': {
    visualFamily: 'camera-layout',
    relations: ['enumeration', 'definition', 'other'],
    description: '全画面底色配合口播落位框与另一侧的要点；可把人物画面缩入左右侧，为其他动效留出空间。',
    contentKeys: ['items', 'camSrc'], timingKeys: ['stepMs'],
    usageExamples: [
      { label: '人物加要点', sourceExample: '我来讲三个可修改项：文案、颜色、位置。', expression: '人物框在左，右侧逐项出现短要点；实际人物视频由用户提供。', parameterOverrides: { side: 'left', items: '文案|颜色|位置', showRing: true, camSrc: '' } },
      { label: '留白用于组合', sourceExample: '人物放右侧，左侧展示文件类型。', expression: '让人物框落在右侧，左侧保持空白，供现有名牌或章节卡叠加。', parameterOverrides: { side: 'right', items: '', showRing: true, camSrc: '' } },
      { label: '背景转为讲解版式', sourceExample: '这一段需要把口播缩到左侧，旁边展示“如何复用”。', expression: '用一条要点辅助讲解；没有视频源时只显示落位框。', parameterOverrides: { side: 'left', items: '如何复用', showRing: true, bg: 'mist', camSrc: '' } },
    ],
    limits: ['此模板包含全画面底色，可能遮住原背景，不是纯透明小标签；组合时需考虑图层顺序。', '没有 camSrc 时只画落位框，不会生成真人；烤入口播需要实际可访问的 H264 视频并核对正式导出。', 'items 用 | 分条，基础入场时间为 520 + i × stepMs 毫秒；没有逐项独立时间。', '左右人物框可调尺寸与偏移；组件没有人物检测、自动跟踪或自动避让能力。'],
  },
  'terminal-3d': {
    visualFamily: 'terminal-typing',
    relations: ['sequence', 'enumeration', 'definition'],
    description: '倾斜终端浮窗内连续逐字输入，可展示指令、配置或有原文依据的日志；不执行命令。用途不限于真正的命令行，给 AI 的修改要求也能作为输入示意。',
    contentKeys: ['file', 'lines'],
    timingKeys: ['cps'],
    usageExamples: [
      {
        label: '给 AI 的修改要求',
        sourceExample: '告诉 AI：换成我的文案，标红改成紫色，再往右挪一点。',
        expression: '把三项修改要求当作输入示意逐字打出，不添加已完成或成功输出。',
        parameterOverrides: { file: '给 AI 的修改要求', lines: '> 更换文案|> 标红改为紫色|> 向右移动一点', cps: 16 },
      },
      {
        label: '真实命令说明',
        sourceExample: '运行 npm run dev，启动本地预览。',
        expression: '打出原文支持的命令，并用注释说明作用。',
        parameterOverrides: { file: '启动本地预览', lines: '$ npm run dev|# 启动本地预览', cps: 20 },
      },
      {
        label: '配置片段展示',
        sourceExample: '这是配置示例：颜色设为紫色，水平偏移设为 120。',
        expression: '以配置片段表现具体修改值；这些值仅用于该示例，不可搬到其他口播中。',
        parameterOverrides: { file: '配置示例', lines: '# 配置示例|accent: "violet"|offsetX: 120', cps: 20 },
      },
    ],
    limits: [
      'lines 用 | 分行，cps 是所有字符统一的每秒打字速度；无逐行时间、逐行暂停或 itemTimesMs。',
      '打字时长约为字符数 ÷ cps ÷ 有效动画倍速，必须能在卡片时长内打完并留阅读时间；内部动画计时上限约 30 秒。',
      '固定终端倾斜与语法配色，不能自由修改每行颜色。长内容会滚动，需预览核对。',
      '✓ 和 ✗ 只是显示符号，不代表真的执行过；成功、失败、处理结果必须有原文依据。',
    ],
  },
  'step-timeline': {
    visualFamily: 'stacked-list',
    relations: ['enumeration', 'sequence'],
    description: '标题下的玻璃条目沿竖向虚线导轨滑入，可表达并列文件角色、章节或讲解路径。组件没有箭头、强制编号或执行状态，不能仅因 Timeline 名称认定它暗示因果。',
    contentKeys: ['title', 'steps'],
    timingKeys: ['itemTimesMs'],
    itemListKey: 'steps',
    usageExamples: [
      {
        label: '并列文件角色',
        sourceExample: 'TSX 是画面组件，CSS 控制样式，TS 保存参数定义。',
        expression: '用同级短条目解释三种文件，不添加执行或依赖关系。',
        parameterOverrides: { title: '一个*文件包*', steps: 'TSX · 画面组件|CSS · 样式|TS · 参数定义', revealed: 3, itemTimesMs: '0,1600,3200', glass: 'dark', glassAlpha: 0.6 },
      },
      {
        label: '章节大纲',
        sourceExample: '这一期分为开场、核心内容和总结。',
        expression: '展示章节结构，保留标题与章节名。',
        parameterOverrides: { title: '本期*章节*', steps: '开场|核心内容|总结', revealed: 3 },
      },
      {
        label: '讲解路径',
        sourceExample: '先分析参考，再重建组件，最后生成预览。',
        expression: '按原文顺序展示过程，只有原文支持时才把条目理解为步骤。',
        parameterOverrides: { title: '制作*过程*', steps: '分析参考|重建组件|生成预览', revealed: 3 },
      },
    ],
    limits: [
      'steps 用 | 分条；revealed 决定最多前 N 条显示文字，其余保留空框，编辑器范围 0–6，不表示任务完成。',
      'itemTimesMs 是相对卡片起点的非负递增毫秒值，数量须与非空章节一致；整行按给定时点滑入并保留，未到时点不可见。时点来自字幕或标明估算，不自动生成词级对齐。',
      '无时序或时序非法时保留原有 240 毫秒基础间隔；glass=theme 保留原玻璃样式，也可选 none、dark、light，glassAlpha 只影响深浅底。',
      '标题支持 *关键词* 高亮和强调色；条目颜色按蓝、青、紫循环，不能自由指定每项颜色。',
    ],
  },
  checklist: {
    visualFamily: 'stacked-list',
    relations: ['sequence', 'enumeration'],
    description: '带勾选框的条目依次入场，checked 决定前 N 项为已完成，其余为空框。适合有完成依据的验收，或 checked=0 的待办；入场不等于完成。',
    contentKeys: ['title', 'items'],
    timingKeys: ['itemTimesMs', 'stepMs'],
    usageExamples: [
      {
        label: '已完成任务',
        sourceExample: '录音、字幕和预览都已经完成。',
        expression: '三项显示完成勾选，状态有原文依据。',
        parameterOverrides: { title: '已完成', items: '录音|字幕|预览', checked: 3 },
      },
      {
        label: '待办操作',
        sourceExample: '接下来要导入录音，校对字幕，再生成预览。',
        expression: '以空勾选框列出待办，避免把接下来的任务画成已经完成。',
        parameterOverrides: { title: '接下来', items: '导入录音|校对字幕|生成预览', checked: 0 },
      },
      {
        label: '核对进度',
        sourceExample: '文案已核对，配色和位置还没有检查。',
        expression: '仅第一项打勾，其余保持空框。',
        parameterOverrides: { title: '核对进度', items: '文案|配色|位置', checked: 1 },
      },
    ],
    limits: [
      'items 用 | 分条；checked 是固定的前 N 项状态，编辑器范围 0–8，播放中不会自动增加。',
      'itemTimesMs 指定相对卡片起点的逐项入场毫秒数，缺省使用 stepMs；它不控制打勾时刻。',
      '普通并列知识点未必适合带完成含义的勾选；没有完成证据时不得使用默认 checked 状态。',
      '强调色统一控制勾选，不支持任意逐项颜色。',
    ],
  },
  'pin-board': {
    visualFamily: 'stacked-list',
    relations: ['enumeration', 'sequence', 'definition', 'conclusion'],
    description: '角落的短要点逐项弹出并累积，适合文件作用、功能条件和章节回顾，不只用于结论。条目保留到这张卡结束，不表示完成状态。',
    contentKeys: ['title', 'subtitle', 'items'],
    timingKeys: ['itemTimesMs', 'stepMs'],
    usageExamples: [
      {
        label: '文件作用',
        sourceExample: 'TSX 是画面组件，CSS 控制样式，TS 保存参数定义。',
        expression: '把文件类型及作用提炼为角落短要点，逐项累积。',
        parameterOverrides: { title: '文件包', subtitle: '', items: 'TSX · 画面|CSS · 样式|TS · 参数定义' },
      },
      {
        label: '可修改的属性',
        sourceExample: '同一个动效可以改文案、颜色和位置。',
        expression: '用三个短标签补充口播，不重复完整字幕。',
        parameterOverrides: { title: '可以修改', subtitle: '', items: '文案|颜色|位置' },
      },
      {
        label: '章节回顾',
        sourceExample: '替换内容、修改样式，就能反复复用。',
        expression: '保留本段核心要点供回看，不新增未说过的总结内容。',
        parameterOverrides: { title: '复用', subtitle: '', items: '替换内容|修改样式|反复使用' },
      },
    ],
    limits: [
      'title 和 subtitle 可空，items 用 | 分条，宜用短要点；长文和大量条目需预览检查空间。',
      'itemTimesMs 指定相对卡片起点的逐项入场毫秒数；缺省为 400 + 条目索引 × stepMs。',
      '条目仅在该卡持续时间内累积保留，不能自动跨全片常驻或逐项退场。',
      '强调色控制副标题；要点牌面配色固定，不支持任意逐项颜色。',
    ],
  },
};
