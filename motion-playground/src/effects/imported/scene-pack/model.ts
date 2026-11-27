/** Scene coordinates are world-space top-left positions. Cameras point at a world-space center. */
export interface Box { x: number; y: number; width: number; height: number }
export type SceneLayout = 'horizontal' | 'vertical' | 'grouped'
export type NodeType = 'paper' | 'text' | 'code' | 'image' | 'icon' | 'metric' | 'bars'
export interface SceneNode extends Box {
  id: string
  type: NodeType
  title: string
  body: string
  icon: string
  src: string
  at: number
  group: string
}
export interface SceneEdge { from: string; to: string; label: string; at: number }
export type Params = Record<string, unknown>
interface Camera { x: number; y: number; zoom: number }
interface NodeState { opacity: number; emphasis: number }
type Action = 'overview' | 'focus' | 'follow' | 'group' | 'unfold'
interface Shot { at: number; action: Action; target: string; duration: number }

// The limit bounds model output and rendering work; it never silently replaces a scene with a fixed card count.
export const MAX_SCENE_NODES = 64
const widths: Record<NodeType, number> = { paper: 320, text: 360, code: 540, image: 440, icon: 150, metric: 300, bars: 420 }
const types = new Set(Object.keys(widths))
const actions = new Set(['overview', 'focus', 'follow', 'group', 'unfold'])
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))
const numeric = (value: unknown, fallback: number) => {
  if (value === '' || value == null) return fallback
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}
const string = (value: unknown) => typeof value === 'string' ? value : typeof value === 'number' ? String(value) : ''
const id = (value: unknown) => string(value).trim().normalize('NFKC').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '')
const ease = (v: number) => { const p = clamp(v, 0, 1); return p * p * (3 - 2 * p) }
const mix = (a: number, b: number, p: number) => a + (b - a) * p
const rows = (value: unknown) => typeof value === 'string' ? value.split(/\r?\n/).filter(row => row.trim()) : []

export function parseNodes(value: unknown): SceneNode[] {
  const used = new Set<string>()
  const result: SceneNode[] = []
  const input: unknown[] = Array.isArray(value) ? value : rows(value).map(row => {
    const [nodeId, type, title, body, icon, src, at, group] = row.split('|')
    return { id: nodeId, type, title, body, icon, src, at, group }
  })
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue
    const data = raw as Params
    const type = string(data.type).trim() as NodeType
    if (!types.has(type)) continue
    const base = id(data.id) || `node-${result.length + 1}`
    let nodeId = base
    for (let suffix = 2; used.has(nodeId); suffix++) nodeId = `${base}-${suffix}`
    used.add(nodeId)
    result.push({
      id: nodeId, type, title: string(data.title).trim(), body: string(data.body).trim().replace(/\\n/g, '\n'),
      icon: string(data.icon).trim(), src: string(data.src).trim(), at: Math.max(0, numeric(data.at, 0)),
      group: string(data.group).trim(), x: 0, y: 0, width: widths[type], height: 0,
    })
    if (result.length >= MAX_SCENE_NODES) break
  }
  return result
}

export function parseEdges(value: unknown, nodes: SceneNode[], layout: SceneLayout): SceneEdge[] {
  const nodeIds = new Set(nodes.map(node => node.id))
  const rawRows = rows(value)
  const input: unknown[] = Array.isArray(value) ? value : rawRows.map(row => {
    const [from, to, label, at] = row.split('|')
    return { from, to, label, at }
  })
  const blank = value == null || typeof value === 'string' && value.trim() === ''
  if (blank && layout !== 'grouped') {
    return nodes.slice(1).map((node, index) => ({ from: nodes[index].id, to: node.id, label: '', at: 0 }))
  }
  const seen = new Set<string>()
  const result: SceneEdge[] = []
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue
    const data = raw as Params
    const from = id(data.from), to = id(data.to)
    const key = `${from}\0${to}`
    if (from === to || !nodeIds.has(from) || !nodeIds.has(to) || seen.has(key)) continue
    seen.add(key)
    result.push({ from, to, label: string(data.label).trim(), at: Math.max(0, numeric(data.at, 0)) })
    if (result.length >= MAX_SCENE_NODES * 3) break
  }
  return result
}

function wrappedLines(text: string, width: number, fontSize: number): number {
  return text.split('\n').reduce((total, line) => {
    let lines = 1, occupied = 0
    for (const ch of line) {
      const size = fontSize * (/[\u0000-\u007f]/.test(ch) ? .57 : 1)
      if (occupied > 0 && occupied + size > width) { lines++; occupied = 0 }
      occupied += size
    }
    return total + lines
  }, 0)
}

function nodeHeight(node: SceneNode, fontSize: number): number {
  if (node.type === 'icon') return 180
  if (node.type === 'image') return node.body ? 340 : 300
  if (node.type === 'metric') return node.body ? 240 : 200
  if (node.type === 'bars') return 300
  const code = node.type === 'code'
  const lines = wrappedLines(node.body, widths[node.type] - (code ? 50 : 48), fontSize)
  return clamp((code ? 85 : 118) + lines * fontSize * 1.45, 190, 380)
}

function boundsOf(nodes: SceneNode[]): Box {
  if (!nodes.length) return { x: 960, y: 500, width: 0, height: 0 }
  const x = Math.min(...nodes.map(node => node.x))
  const y = Math.min(...nodes.map(node => node.y))
  return { x, y, width: Math.max(...nodes.map(node => node.x + node.width)) - x, height: Math.max(...nodes.map(node => node.y + node.height)) - y }
}

export function sceneLayout(input: SceneNode[], params: Params): { nodes: SceneNode[]; bounds: Box; layout: SceneLayout } {
  const requested = string(params.layout)
  const layout: SceneLayout = requested === 'horizontal' || requested === 'vertical' || requested === 'grouped'
    ? requested : input.some(node => node.group) || input.length > 4 ? 'grouped' : 'horizontal'
  const gap = clamp(numeric(params.nodeGap, 100), 32, 320)
  const fontSize = clamp(numeric(params.fontSize, 28), 16, 60)
  const nodes = input.map(node => ({ ...node, width: widths[node.type], height: nodeHeight(node, fontSize) }))
  if (layout === 'horizontal' || layout === 'vertical') {
    let cursor = 0
    for (const node of nodes) {
      node.x = layout === 'horizontal' ? cursor : -node.width / 2
      node.y = layout === 'vertical' ? cursor : -node.height / 2
      cursor += (layout === 'horizontal' ? node.width : node.height) + gap
    }
  } else if (nodes.some(node => node.group)) {
    const groups = new Map<string, SceneNode[]>()
    for (const node of nodes) {
      const key = node.group || '未分组'
      groups.set(key, [...groups.get(key) || [], node])
    }
    let x = 0
    for (const members of groups.values()) {
      const width = Math.max(...members.map(node => node.width))
      let y = 0
      for (const node of members) {
        node.x = x + (width - node.width) / 2
        node.y = y
        y += node.height + gap
      }
      x += width + gap
    }
  } else {
    const columns = Math.min(3, Math.ceil(Math.sqrt(nodes.length)))
    const cellWidth = Math.max(0, ...nodes.map(node => node.width))
    let y = 0
    for (let start = 0; start < nodes.length; start += columns) {
      const row = nodes.slice(start, start + columns)
      const height = Math.max(...row.map(node => node.height))
      row.forEach((node, column) => {
        node.x = column * (cellWidth + gap) + (cellWidth - node.width) / 2
        node.y = y + (height - node.height) / 2
      })
      y += height + gap
    }
  }
  const initial = boundsOf(nodes)
  const dx = 960 - initial.x - initial.width / 2, dy = 500 - initial.y - initial.height / 2
  for (const node of nodes) { node.x += dx; node.y += dy }
  return { nodes, bounds: boundsOf(nodes), layout }
}

function fit(bounds: Box, maximum = 1, padding = 0): Camera {
  return {
    x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2,
    zoom: Math.min(maximum, 1720 / Math.max(1, bounds.width + padding * 2), 820 / Math.max(1, bounds.height + padding * 2)),
  }
}

function shotMembers(shot: Shot, nodes: SceneNode[]): SceneNode[] {
  if (shot.action === 'overview' || shot.target === 'all' && shot.action === 'unfold') return nodes
  if (shot.action === 'focus' || shot.action === 'follow') return nodes.filter(node => node.id === id(shot.target))
  const namedGroup = nodes.filter(node => node.group && node.group === shot.target)
  if (namedGroup.length) return namedGroup
  const target = nodes.find(node => node.id === id(shot.target))
  if (target?.group) return nodes.filter(node => node.group === target.group)
  return shot.action === 'unfold' && target ? nodes : []
}

function planShots(params: Params, nodes: SceneNode[], bounds: Box, minZoom: number, shotDuration: number): Shot[] {
  const mode = string(params.cameraMode) || 'auto'
  if (mode === 'overview' || !nodes.length) return []
  if (mode !== 'script') {
    if (fit(bounds).zoom >= minZoom) return []
    const duration = Math.max(1, numeric(params.duration, 12))
    const ordered = [...nodes].sort((a, b) => a.at - b.at)
    const result: Shot[] = []
    if (ordered[0].at > 0) result.push({ at: 0, action: 'follow', target: ordered[0].id, duration: 0 })
    // A simultaneous entrance is one batch, not multiple competing shots at the same second.
    for (let start = 0; start < ordered.length;) {
      let end = start + 1
      while (end < ordered.length && ordered[end].at === ordered[start].at) end++
      const nextEntrance = ordered[end]?.at
      const from = ordered[start].at
      const until = nextEntrance ?? Math.max(from, duration - shotDuration)
      const count = end - start
      const spacing = (until - from) / Math.max(1, nextEntrance == null ? count - 1 : count)
      for (let index = start; index < end; index++) result.push({
        at: from + (index - start) * spacing, action: 'follow', target: ordered[index].id,
        duration: result.length === 0 ? 0 : shotDuration,
      })
      start = end
    }
    return result
  }
  const raw = rows(params.shots)
  if (!raw.length) return []
  return raw.flatMap(row => {
    const [at, action, target = '', duration] = row.split('|').map(part => part.trim())
    if (!actions.has(action) || !Number.isFinite(Number(at)) || at === '') return []
    const shot: Shot = { at: Math.max(0, Number(at)), action: action as Action, target, duration: clamp(numeric(duration, shotDuration), 0, 20) }
    return shotMembers(shot, nodes).length ? [shot] : []
  }).sort((a, b) => a.at - b.at)
}

/** Local motion boundaries, including camera plans generated by auto mode. */
export function sceneEventTimes(params: Params): number[] {
  const { nodes, bounds, layout } = sceneLayout(parseNodes(params.nodes), params)
  const enterDuration = clamp(numeric(params.enterDuration, .5), .01, 10)
  const shotDuration = clamp(numeric(params.shotDuration, .8), .01, 20)
  const minZoom = clamp(numeric(params.minReadableZoom, .65), .2, 1.5)
  const shots = planShots(params, nodes, bounds, minZoom, shotDuration)
  const events = nodes.flatMap(node => [node.at, node.at + enterDuration])
  shots.forEach((shot, index) => {
    events.push(shot.at, Math.min(shot.at + shot.duration, shots[index + 1]?.at ?? Infinity))
  })
  const byId = new Map(nodes.map(node => [node.id, node]))
  for (const edge of parseEdges(params.edges, nodes, layout)) {
    const start = Math.max(edge.at, byId.get(edge.from)!.at + enterDuration, byId.get(edge.to)!.at + enterDuration)
    events.push(start, start + Math.max(.25, shotDuration))
  }
  return [...new Set(events.filter(event => Number.isFinite(event) && event >= 0))].sort((a, b) => a - b)
}

/** Pure local-time evaluation makes reverse scrubbing and export frames identical to playback. */
export function sceneAt(params: Params, time: number): {
  nodes: SceneNode[]; edges: SceneEdge[]; layout: SceneLayout; bounds: Box; camera: Camera;
  nodeStates: Record<string, NodeState>; edgeProgress: number[]; activeTarget: string; readable: boolean;
} {
  const { nodes, bounds, layout } = sceneLayout(parseNodes(params.nodes), params)
  const edges = parseEdges(params.edges, nodes, layout)
  const t = Number.isFinite(time) ? Math.max(0, time) : 0
  const enterDuration = clamp(numeric(params.enterDuration, .5), .01, 10)
  const shotDuration = clamp(numeric(params.shotDuration, .8), .01, 20)
  const minZoom = clamp(numeric(params.minReadableZoom, .65), .2, 1.5)
  const shots = planShots(params, nodes, bounds, minZoom, shotDuration)
  const overview = fit(bounds)
  let fromCamera = overview, toCamera = overview
  let fromStates: Record<string, NodeState> = Object.fromEntries(nodes.map(node => [node.id, { opacity: 1, emphasis: 0 }]))
  let toStates = fromStates
  let startedAt = 0, transitionDuration = 0, activeTarget = 'all'
  const progressAt = (at: number) => transitionDuration <= 0 ? 1 : ease((at - startedAt) / transitionDuration)
  for (const shot of shots) {
    if (shot.at > t) break
    // Begin each shot from the actual interpolated pose, including when it interrupts another shot.
    const p = progressAt(shot.at)
    fromCamera = { x: mix(fromCamera.x, toCamera.x, p), y: mix(fromCamera.y, toCamera.y, p), zoom: mix(fromCamera.zoom, toCamera.zoom, p) }
    fromStates = Object.fromEntries(nodes.map(node => [node.id, {
      opacity: mix(fromStates[node.id].opacity, toStates[node.id].opacity, p),
      emphasis: mix(fromStates[node.id].emphasis, toStates[node.id].emphasis, p),
    }]))
    const members = shotMembers(shot, nodes)
    const focused = shot.action === 'focus' || shot.action === 'follow'
    toCamera = fit(boundsOf(members), focused ? 1.5 : 1, focused ? 100 : 0)
    const targets = new Set(members.map(node => node.id))
    const dimOthers = focused || shot.action === 'group'
    toStates = Object.fromEntries(nodes.map(node => [node.id, {
      opacity: dimOthers && !targets.has(node.id) ? .25 : 1,
      emphasis: focused && targets.has(node.id) ? 1 : shot.action === 'group' && targets.has(node.id) ? .35 : 0,
    }]))
    startedAt = shot.at
    transitionDuration = shot.duration
    activeTarget = shot.target || 'all'
  }
  const p = progressAt(t)
  const camera = { x: mix(fromCamera.x, toCamera.x, p), y: mix(fromCamera.y, toCamera.y, p), zoom: mix(fromCamera.zoom, toCamera.zoom, p) }
  const nodeStates = Object.fromEntries(nodes.map(node => [node.id, {
    opacity: ease((t - node.at) / enterDuration) * mix(fromStates[node.id].opacity, toStates[node.id].opacity, p),
    emphasis: mix(fromStates[node.id].emphasis, toStates[node.id].emphasis, p),
  }]))
  const byId = new Map(nodes.map(node => [node.id, node]))
  const edgeProgress = edges.map(edge => {
    const start = Math.max(edge.at, byId.get(edge.from)!.at + enterDuration, byId.get(edge.to)!.at + enterDuration)
    return ease((t - start) / Math.max(.25, shotDuration))
  })
  return { nodes, edges, layout, bounds, camera, nodeStates, edgeProgress, activeTarget, readable: camera.zoom >= minZoom }
}
