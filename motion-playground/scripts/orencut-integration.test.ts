import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {parseReceiptRows, receiptFrame, ReceiptFrame, orencutReceiptDef} from '../src/effects/imported/orencut/ReceiptScene';

test('every original OrenCut catalog entry resolves to its preview and source',()=>{
  const root=path.resolve('public/orencut');
  const catalog=JSON.parse(fs.readFileSync(path.join(root,'src/catalog.json'),'utf8')) as {id:string;slot:string;sources:{file:string}[]}[];
  assert.equal(catalog.length,33);assert.equal(new Set(catalog.map(c=>c.id)).size,33);
  for(const clip of catalog){
    assert.ok(fs.existsSync(path.join(root,'previews',clip.id+'.mp4')));
    assert.ok(fs.existsSync(path.join(root,'previews',clip.id+'.jpg')));
    for(const source of clip.sources){
      assert.ok(fs.existsSync(path.join(root,'source',clip.slot,source.file+'.html')));
      assert.ok(fs.existsSync(path.join(root,'src/scenes',clip.slot,source.file.replace(/^src\//,''))));
    }
  }
});

test('receipt scene has stable preview/seek state, preserves motion ordering, and scales timing',()=>{
  const initial=receiptFrame(0,9.33,4);const final=receiptFrame(9.33,9.33,4);
  assert.equal(initial.travel,0);assert.equal(initial.summary,0);assert.equal(final.travel,1);assert.equal(final.summary,1);
  assert.ok(receiptFrame(3.5,9.33,4).travel>0);assert.equal(receiptFrame(3.5,9.33,4).summary,0);
  assert.ok(receiptFrame(2,9.33,4).reveal.every(x=>x===1));
  assert.deepEqual(receiptFrame(4,9.33,4),receiptFrame(8,18.66,4));
  assert.deepEqual(receiptFrame(0,9.33,4),initial);
});

test('valid receipt rows automatically sum after editing and scene can omit background',()=>{
  const rows='A|example|1.8\nB|example|2.4\nC|example|3.2\nD|example|1.1';
  assert.equal(parseReceiptRows(rows).reduce((sum,row)=>sum+row.amount,0),8.5);
  assert.deepEqual(parseReceiptRows('negative|bad|-2\nmissing|bad|\nunknown|bad|NaN'),[]);
  const params={...orencutReceiptDef.defaults,rows:'A|custom|3\nB|custom|4.5',currency:'$',showBackground:false};
  const html=renderToStaticMarkup(createElement(ReceiptFrame,{params,time:9.33,duration:9.33}));
  assert.match(html,/data-total="7\.5"/);assert.match(html,/\$7\.5/);assert.doesNotMatch(html,/width="1920" height="1080" fill="#fbfbfb"/);
});
