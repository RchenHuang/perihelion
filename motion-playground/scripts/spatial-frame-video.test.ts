import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import * as React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {FrameVideo,localVideoTime} from '../src/effects/imported/spatial-pack/FrameVideo';
(globalThis as unknown as {React:typeof React}).React=React;
test('新视频层由场景时钟定帧，暂停时不会自行播放导致人物错位',()=>{
 const html=renderToStaticMarkup(createElement(FrameVideo,{src:'/demo/clip.mp4',time:.9,clip:1.2,start:5,rate:2,fps:24,style:{width:1920}}));
 assert.ok(html.includes('data-fx-clip="1.2"'));assert.ok(html.includes('data-t-start="5"'));assert.ok(!html.includes('autoplay'));
});
test('定帧视频支持素材偏移、循环和尾帧，并可回拖重建',()=>{
 assert.equal(localVideoTime(.5,1,4,false),1.5);assert.equal(localVideoTime(4,1,4,true),2);
 assert.equal(localVideoTime(100,0,4,false),3.999);assert.equal(localVideoTime(-2,0,4,false),0);
});
