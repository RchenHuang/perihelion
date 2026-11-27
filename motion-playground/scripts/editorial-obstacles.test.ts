import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {obstacleItems, obstacleLayout} from '../src/effects/imported/editorial-pack/obstacles/model.js';
import {editorialObstaclesDef as def} from '../src/effects/imported/editorial-pack/obstacles/EditorialObstacles.js';
Reflect.set(globalThis,'React',React);
const render=(time:number,params:Record<string,unknown>={})=>renderToStaticMarkup(React.createElement(def.Component,{params:{...def.defaults,...params,__t:100+time,__start:100},playToken:0}));
test('障碍可增减重排，全部删除只留下主体，布局没有固定三项上限',()=>{
 for(const count of [0,1,3,6,12]) {
  const items=Array.from({length:count},(_,i)=>`条目${i}|${i*.1}`).join('\n');
  assert.equal(obstacleItems(items).length,count);
  assert.equal((render(3,{items}).match(/data-obstacle-item=/g)??[]).length,count);
  const layout=obstacleLayout(count,1500,210,170);
  assert.ok(layout.total<=1500 && layout.cardWidth>=0);
 }
 assert.deepEqual(obstacleItems('C|2\nA|0').map(item=>item.title),['C','A']);
});
test('按口播时点显现主体并退开卡片，回拖恢复相同画面',()=>{
 const first=render(2),later=render(8);
 assert.match(first,/data-progress="0.0000"/);
 assert.match(later,/data-progress="1.0000"/);
 assert.match(later,/data-obstacle-item="1" opacity="0"/);
 assert.equal(render(2),first);
});
test('主文字、边框和主体颜色真实进入输出，图片显现与内置描画分开',()=>{
 const colored=render(8,{textColor:'#ffccaa',outlineColor:'#aa33ff',subjectColor:'#22cc88'});
 for(const color of ['#ffccaa','#aa33ff','#22cc88'])assert.ok(colored.includes(color));
 const image=render(8,{subjectSrc:'/demo/real-subject.png'});
 assert.match(image,/data-motion-image/);
 assert.match(image,/<image href="\/demo\/real-subject.png"/);
 assert.doesNotMatch(render(8,{subjectSrc:''}),/<image href=/);
});
