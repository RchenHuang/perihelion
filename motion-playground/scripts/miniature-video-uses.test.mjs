import test from 'node:test';import assert from 'node:assert/strict';import {collectVideoUses} from './video-uses.mjs';
test('new row media slots include local enter, source in, row rate and both speed scopes',()=>{
 const cards=[['miniature-frame-scene',{frames:'/a.mov|2||0|0|100|100|3|1.5'}],['miniature-story-cards',{cards:'t|en|a|1|none|2||||/b.mov|3|1.5'}],['miniature-metric-cards',{cards:'t|file|1|张|n|2|2|2|||/c.mov|3|1.5'}],['miniature-detail-board',{items:'/d.mov|t|2|3|1.5'}]].map(([kind,params])=>({kind,start:5,end:9,params:{...params,speed:2}}));
 const uses=collectVideoUses({cards},12,1.5);for(const file of ['/a.mov','/b.mov','/c.mov','/d.mov'])assert.equal(uses.get(file),18);
});
test('huge number reuses mediaIn and presenter slots keep their own source offset',()=>{const uses=collectVideoUses({cards:[{kind:'miniature-chapter-number',start:0,end:4,params:{videoSrc:'/person.mov',mediaIn:20}},{kind:'miniature-frame-scene',start:1,end:4,params:{presenterSrc:'/face.mov',presenterIn:10}}]},4);assert.equal(uses.get('/person.mov'),24);assert.equal(uses.get('/face.mov'),14)});
