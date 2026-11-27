import { MAX_SCENE_NODES } from './model.js';

const types = new Set(['paper', 'text', 'code', 'image', 'icon', 'metric', 'bars']);
const actions = new Set(['overview', 'focus', 'follow', 'group', 'unfold']);
const rows = (value: unknown) => typeof value === 'string' ? value.split(/\r?\n/).filter(row => row.trim()) : [];
const cleanId = (value: string) => value.trim().normalize('NFKC');

/** Validate source rows before parsing can sanitize or discard broken references. */
export function sceneParamErrors(params: Record<string, unknown>, duration?: number): string[] {
  const errors: string[] = [];
  const nodes = rows(params.nodes), edges = rows(params.edges), shots = rows(params.shots);
  const nodeIds = new Set<string>(), groups = new Set<string>(), nodeGroups = new Map<string, string>();
  const span = duration !== undefined && Number.isFinite(duration) && duration > 0 ? duration : undefined;
  const time = (raw: string | undefined, label: string, fallback = 0) => {
    const value = raw === undefined || raw.trim() === '' ? fallback : Number(raw);
    if (!Number.isFinite(value) || value < 0) errors.push(`${label}必须是非负秒数。`);
    else if (span !== undefined && value >= span) errors.push(`${label}必须位于本卡有效时长（${span}秒）内。`);
    return value;
  };
  if (typeof params.nodes !== 'string') errors.push('场景元素须为多行文本。');
  if (params.edges !== undefined && typeof params.edges !== 'string') errors.push('场景连线须为多行文本。');
  if (params.shots !== undefined && typeof params.shots !== 'string') errors.push('场景镜头须为多行文本。');
  if (nodes.length > MAX_SCENE_NODES) errors.push(`场景元素不能超过${MAX_SCENE_NODES}个。`);
  nodes.forEach((row, index) => {
    const fields = row.split('|');
    const [rawId = '', type = '', , , , , at, rawGroup = ''] = fields;
    const label = `场景元素第${index + 1}行`, nodeId = cleanId(rawId), group = rawGroup.trim();
    if (fields.length > 8) errors.push(`${label}字段过多，正文中请勿使用分隔符 |。`);
    if (!nodeId || !/^[\p{L}\p{N}_-]+$/u.test(nodeId)) errors.push(`${label}需要有效的稳定ID（文字、数字、_或-）。`);
    else if (nodeIds.has(nodeId)) errors.push(`${label}的ID“${nodeId}”重复。`);
    else nodeIds.add(nodeId);
    if (!types.has(type.trim())) errors.push(`${label}的类型“${type}”不支持。`);
    if (group) groups.add(group);
    nodeGroups.set(nodeId, group);
    time(at, `${label}出现时间`);
  });
  edges.forEach((row, index) => {
    const fields = row.split('|'), [rawFrom = '', rawTo = '', , at] = fields;
    const label = `场景连线第${index + 1}行`, from = cleanId(rawFrom), to = cleanId(rawTo);
    if (fields.length > 4) errors.push(`${label}字段过多。`);
    if (!nodeIds.has(from) || !nodeIds.has(to)) errors.push(`${label}引用了不存在的元素ID。`);
    else if (from === to) errors.push(`${label}的起点与终点不能相同。`);
    time(at, `${label}出现时间`);
  });
  if (params.cameraMode === 'script') shots.forEach((row, index) => {
    const fields = row.split('|'), [at = '', action = '', rawTarget = '', rawDuration] = fields.map(field => field.trim());
    const label = `场景镜头第${index + 1}行`, target = cleanId(rawTarget);
    if (fields.length > 4) errors.push(`${label}字段过多。`);
    if (!actions.has(action)) errors.push(`${label}的动作“${action}”不支持。`);
    if (!at) errors.push(`${label}需要开始秒数。`);
    const start = time(at, `${label}开始时间`);
    const transition = rawDuration === undefined || rawDuration === '' ? Number(params.shotDuration ?? .8) : Number(rawDuration);
    if (!Number.isFinite(transition) || transition < 0) errors.push(`${label}转位时长必须是非负秒数。`);
    else if (span !== undefined && Number.isFinite(start) && start + transition > span + .000001) errors.push(`${label}转位须在本卡有效时长内完成。`);
    const isNode = nodeIds.has(target), isGroup = groups.has(rawTarget);
    if (action === 'focus' || action === 'follow') {
      if (!isNode) errors.push(`${label}的聚焦／跟随目标必须是已有元素ID。`);
    } else if (action === 'group') {
      if (!isGroup && !(isNode && nodeGroups.get(target))) errors.push(`${label}的分组目标必须是已有分组名或该组元素ID。`);
    } else if (actions.has(action) && target !== 'all' && !isNode && !isGroup) errors.push(`${label}引用了不存在的镜头目标。`);
  });
  return errors;
}
