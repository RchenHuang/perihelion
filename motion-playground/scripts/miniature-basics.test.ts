import test from 'node:test';import assert from 'node:assert/strict';
import {wobbleAt} from '../src/effects/imported/miniature-pack/basics/model';
import {frameGeometry,parseFrames,presenterGeometry} from '../src/effects/imported/miniature-pack/stage/model';
import {dragRowPatch} from '../src/components/row-drag';
test('whole-image wobble is reversible, bounded, and zero amplitude can stop translation',()=>{const first=wobbleAt(3.2,9,2,.2,3);wobbleAt(9,9,2,.2,3);assert.deepEqual(wobbleAt(3.2,9,2,.2,3),first);assert.ok(Math.abs(first.x)<=9);assert.equal(Math.abs(wobbleAt(2,0,0,.3,0).x),0)});
test('frames accept arbitrary counts, local video clip/rate and absent exit',()=>{const f=parseFrames(Array.from({length:7},(_,i)=>`/a.mov|${i}||0|0|600|400|8|2`).join('\n'));assert.equal(f.length,7);assert.equal(f[6].clip,8);assert.equal(f[6].rate,2);assert.equal(f[6].leave,Infinity)});
test('vertical exchange fully moves old panel out and new panel reaches its exact location',()=>{assert.equal(frameGeometry(3,0,2,.5,'vertical',800).y,-800);assert.equal(frameGeometry(3,2,99,.5,'vertical',800).y,0);assert.equal(frameGeometry(1,2,99,.5,'vertical',800).opacity,0)});
test('presenter ends exactly at chosen corner and rewinds',()=>{const a={x:960,y:700,size:800},b={x:1700,y:150,size:160};assert.deepEqual(presenterGeometry(5,1,1,a,b),{...b,round:50,q:1});assert.deepEqual(presenterGeometry(0,1,1,a,b),{...a,round:0,q:0})});
test('node drag persists exact selected row without corrupting media or neighbouring rows',()=>{const rows='0|书山|book|100|200\n\n1|台灯|lamp|300|400';assert.equal(dragRowPatch(rows,1,3,4,42,-21),'0|书山|book|100|200\n\n1|台灯|lamp|342|379');assert.equal(dragRowPatch(rows,3,3,4,10,10),rows)});

test('clearing media never creates an empty pending export image',async()=>{const React=await import('react');(globalThis as any).React=React;const {renderToStaticMarkup}=await import('react-dom/server');const {MiniatureMedia}=await import('../src/effects/imported/miniature-pack/basics');assert.equal(renderToStaticMarkup(React.createElement(MiniatureMedia,{src:'',time:0,style:{}})),'');});
