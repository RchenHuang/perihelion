import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MAX_SCENE_NODES, parseEdges, parseNodes, sceneAt, sceneEventTimes, sceneLayout } from '../src/effects/imported/scene-pack/model.ts'
import type { SceneNode } from '../src/effects/imported/scene-pack/model.ts'

const makeNodes = (count: number) => Array.from({ length: count }, (_, index) => `${index === count - 1 ? 'result' : `node-${index}`}|${['paper', 'code', 'text', 'image', 'metric', 'bars', 'icon'][index % 7]}|标题 ${index}|可替换内容\\n第二行|||0|`).join('\n')
const overlap = (a: SceneNode, b: SceneNode) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y

test('node parsing preserves variable counts, explicit emptiness and stable unique ids', () => {
  assert.deepEqual(parseNodes(''), [])
  assert.deepEqual(parseNodes(undefined), [])
  assert.deepEqual(parseNodes('bad input'), [])
  assert.equal(parseNodes('a|paper|A|one\\ntwo')[0].body, 'one\ntwo')
  assert.deepEqual(parseNodes('a|text|A\na|text|B\na-2|text|C').map(node => node.id), ['a', 'a-2', 'a-2-2'])
  assert.equal(parseNodes(makeNodes(90)).length, MAX_SCENE_NODES)
  for (const count of [1, 3, 6, 12]) assert.equal(parseNodes(makeNodes(count)).length, count)
})

for (const layout of ['horizontal', 'vertical', 'grouped'] as const) {
  for (const count of [1, 3, 6, 12]) {
    test(`${layout}: ${count} mixed nodes keep their dimensions without overlap`, () => {
      const result = sceneLayout(parseNodes(makeNodes(count)), { layout })
      assert.equal(result.nodes.length, count)
      for (const [index, node] of result.nodes.entries()) {
        assert.ok(node.width >= 150 && node.height >= 180)
        for (const other of result.nodes.slice(index + 1)) assert.equal(overlap(node, other), false)
        assert.ok(node.x >= result.bounds.x && node.y >= result.bounds.y)
        assert.ok(node.x + node.width <= result.bounds.x + result.bounds.width + 1e-6)
        assert.ok(node.y + node.height <= result.bounds.y + result.bounds.height + 1e-6)
      }
      if (count === 12 && layout === 'horizontal') assert.ok(result.bounds.width > 1920)
      if (count === 12 && layout === 'vertical') assert.ok(result.bounds.height > 1080)
    })
  }
}

test('grouped columns keep named groups together and do not invent relations', () => {
  const nodes = parseNodes('a|paper|A||||0|研究\nb|code|B||||0|产出\nc|text|C||||0|研究')
  const { nodes: placed } = sceneLayout(nodes, { layout: 'grouped' })
  assert.equal(placed[0].x + placed[0].width / 2, placed[2].x + placed[2].width / 2)
  assert.ok(placed[2].y > placed[0].y)
  assert.deepEqual(parseEdges('', placed, 'grouped'), [])
  assert.equal(parseEdges('', placed, 'horizontal').length, 2)
  assert.deepEqual(parseEdges([], placed, 'horizontal'), [])
})

test('edges accept valid explicit relations and ignore malformed, duplicate or missing endpoints', () => {
  const nodes = parseNodes('a|paper|A\nb|text|B')
  assert.deepEqual(parseEdges('a|b|生成|2\na|b|重复|1\nb|b\na|missing\nmalformed', nodes, 'grouped'), [{ from: 'a', to: 'b', label: '生成', at: 2 }])
})

test('edge drawing waits for both endpoint entrances and explicit edge time', () => {
  const params = { nodes: 'a|paper|A||||0\nb|text|B||||3', edges: 'a|b||4', enterDuration: .5 }
  assert.equal(sceneAt(params, 3.49).edgeProgress[0], 0)
  assert.equal(sceneAt(params, 4).edgeProgress[0], 0)
  assert.ok(sceneAt(params, 4.4).edgeProgress[0] > 0)
  assert.equal(sceneAt({ ...params, edges: 'a|b' }, 3.5).edgeProgress[0], 0)
  assert.equal(sceneAt(params, 4).nodeStates.b.opacity, 1)
})

test('busy auto camera follows readable targets instead of shrinking the whole scene', () => {
  const params = { nodes: makeNodes(12), layout: 'horizontal', cameraMode: 'auto', duration: 12 }
  for (let time = 0; time <= 12; time += .1) {
    const state = sceneAt(params, time)
    assert.ok(state.camera.zoom >= .65)
    assert.equal(state.readable, true)
  }
  assert.equal(sceneAt(params, 0).activeTarget, 'node-0')
  assert.equal(sceneAt(params, 12).activeTarget, 'result')
  assert.notEqual(sceneAt(params, 0).camera.x, sceneAt(params, 12).camera.x)
})

test('auto camera follows node entrance times when they differ', () => {
  const nodes = Array.from({ length: 6 }, (_, index) => `n${index}|code|${index}||||${index * 2}`).join('\n')
  assert.equal(sceneAt({ nodes, layout: 'horizontal' }, 4.5).activeTarget, 'n2')
  const delayed = nodes.replaceAll(/\|\|(\d+)$/gm, (_match, at) => `||${Number(at) + 5}`)
  assert.equal(sceneAt({ nodes: delayed, layout: 'horizontal' }, 0).readable, true)
})

test('auto camera gives simultaneous peers separate shots before the next entrance', () => {
  const nodes = 'a|code|A||||0\nb|code|B||||0\nc|code|C||||0\nd|code|D||||6'
  const params = { nodes, layout: 'horizontal', duration: 12, minReadableZoom: .8 }
  assert.equal(sceneAt(params, 0).activeTarget, 'a')
  assert.equal(sceneAt(params, 2.5).activeTarget, 'b')
  assert.equal(sceneAt(params, 4.5).activeTarget, 'c')
  assert.equal(sceneAt(params, 6.5).activeTarget, 'd')
  const delayed = { ...params, nodes: nodes.replaceAll(/\|\|(\d+)$/gm, (_match, at) => `||${Number(at) + 3}`) }
  assert.equal(sceneAt(delayed, 0).activeTarget, 'a')
  assert.equal(sceneAt(delayed, 4).activeTarget, 'a')
  assert.equal(sceneAt(delayed, 5.5).activeTarget, 'b')
})

test('paper and code heights account for actual CJK and ASCII wrapping at the chosen font size', () => {
  const nodes = parseNodes('paper|paper|标题|这是需要按照中文实际字宽计算换行的内容这是一段足够长的正文用于验证高度\ncode|code|演示代码|const result = await summarize(sourceDocuments, requirements);')
  const small = sceneLayout(nodes, { fontSize: 20 }).nodes
  const large = sceneLayout(nodes, { fontSize: 32 }).nodes
  assert.ok(large[0].height > small[0].height)
  assert.ok(large[1].height > small[1].height)
  assert.ok(large[0].height >= 118 + 4 * 32 * 1.45)
  assert.equal(large[0].width, 320)
  assert.equal(large[1].width, 540)
})

test('camera and emphasis remain continuous when a new shot interrupts movement', () => {
  const params = { nodes: makeNodes(6), layout: 'horizontal', cameraMode: 'script', shots: '0|overview|all|0\n1|focus|node-0|3\n2|focus|result|2\n5|unfold|all|1' }
  for (const boundary of [1, 2, 4, 5, 6]) {
    const before = sceneAt(params, boundary - 1e-7), after = sceneAt(params, boundary + 1e-7)
    assert.ok(Math.abs(before.camera.x - after.camera.x) < .01)
    assert.ok(Math.abs(before.camera.zoom - after.camera.zoom) < .001)
    assert.ok(Math.abs(before.nodeStates['node-0'].opacity - after.nodeStates['node-0'].opacity) < .001)
  }
  const unfolded = sceneAt(params, 6)
  assert.equal(unfolded.nodes.length, 6)
  for (const state of Object.values(unfolded.nodeStates)) assert.equal(state.opacity, 1)
})

test('seeking is deterministic and a missing target leaves the preceding camera unchanged', () => {
  const params = { nodes: makeNodes(3), cameraMode: 'script', shots: '0|overview|all|0\n1|focus|result|.8\n3|focus|missing|.8' }
  const wanted = sceneAt(params, 2)
  sceneAt(params, 10)
  sceneAt(params, .3)
  assert.deepEqual(sceneAt(params, 2), wanted)
  assert.deepEqual(sceneAt(params, 4).camera, wanted.camera)
})

test('clearing scripted shots retains overview without inventing focus or unfold actions', () => {
  const params = { nodes: makeNodes(3), cameraMode: 'script', shots: '' }
  const overview = sceneAt({ ...params, cameraMode: 'overview' }, 3)
  for (const time of [3, 8]) {
    const result = sceneAt(params, time)
    assert.equal(result.activeTarget, 'all')
    assert.deepEqual(result.camera, overview.camera)
    for (const state of Object.values(result.nodeStates)) {
      assert.equal(state.emphasis, 0)
      assert.equal(state.opacity, 1)
    }
  }
})

test('motion event times include distributed auto shots, explicit shots and endpoint-delayed edges', () => {
  const auto = sceneEventTimes({ nodes: makeNodes(6), layout: 'horizontal', duration: 12 })
  const near = (events: number[], value: number) => events.some(event => Math.abs(event - value) < 1e-7)
  assert.ok(near(auto, 2.24))
  assert.ok(near(auto, 3.04))
  assert.ok(near(auto, 11.2))
  assert.ok(near(auto, 12))
  const explicit = sceneEventTimes({
    nodes: 'a|paper|A||||0\nb|paper|B||||3', layout: 'grouped',
    edges: 'a|b||2', cameraMode: 'script', shots: '1|focus|a|3\n2|focus|b|.5',
  })
  assert.deepEqual(explicit, [0, .5, 1, 2, 2.5, 3, 3.5, 4.3])
  assert.deepEqual(sceneEventTimes({ nodes: '', cameraMode: 'script', shots: '1|focus|missing|2' }), [])
})

test('empty and invalid input yield finite cameras without fabricated nodes', () => {
  for (const params of [{}, { nodes: '' }, { nodes: 'bad', nodeGap: NaN, duration: Infinity }, { nodes: [], cameraMode: 'script', shots: 'oops' }]) {
    const result = sceneAt(params, NaN)
    assert.equal(result.nodes.length, 0)
    assert.ok(Object.values(result.camera).every(Number.isFinite))
    assert.deepEqual(result.edges, [])
  }
})
