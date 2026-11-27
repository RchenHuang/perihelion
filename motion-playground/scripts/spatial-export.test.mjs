import {test} from 'node:test';
import assert from 'node:assert/strict';
import {collectVideoUses} from './video-uses.mjs';
test('景深图层里的视频被收集，保留起播、逐层延迟和倍速',()=>{
 const doc={cards:[{kind:'spatial-media-stage',start:20,end:30,params:{speed:2,layers:'/demo/a.mp4|A|4|4||0|0|100|100|50|1.5\n/demo/b.mov|B|0|||0|0|100|100|3|1\n/demo/still.png|图|0'}}]};
 const found=collectVideoUses(doc,40,1);
 assert.equal(found.get('/demo/a.mp4'),74);assert.equal(found.get('/demo/b.mov'),23);assert.equal(found.has('/demo/still.png'),false);
});
test('人物后巨字的底视频按照mediaIn抽帧，前景PNG清单不当视频处理',()=>{
 const found=collectVideoUses({cards:[{kind:'spatial-behind-title',start:5,end:8,params:{videoSrc:'/demo/person.mp4',mediaIn:100,manifestSrc:'/person-cutouts/test/manifest.json'}}]},8);
 assert.ok(found.get('/demo/person.mp4')>=103);assert.equal(found.size,1);
});
