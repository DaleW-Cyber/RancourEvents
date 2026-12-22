import test from 'node:test';
import assert from 'node:assert/strict';
import {createCatalogue,filterOptions,addSetItem,uniqueValues} from '../public/hub/event-catalogue.js';
const sample={items:[
 {content:'Nex',item:'Nihil horn'},
 {content:'Nex',item:'Torva full helm'},
 {content:' nex ',item:'NIHIL HORN'},
 {content:'COX',item:'Twisted bow'},
 {content:'COX',item:'Dexterous prayer scroll'},
 {content:'#REF!',item:'#REF!'},
 {content:'',item:''}
],pets:[{name:'Nexling'},{name:'Olmlet'},{name:'—'}]};
test('catalogue deduplicates items and groups by selected content',()=>{
 const c=createCatalogue(sample);
 assert.deepEqual(c.contents,['COX','Nex']);
 assert.deepEqual(c.itemsFor('nex'),['Nihil horn','Torva full helm']);
 assert.ok(c.itemsFor('nex',true).includes('Twisted bow'));
 assert.ok(c.itemsFor('nex',true).includes('Olmlet'));
 assert.equal(c.itemsFor('custom').length,6);
 assert.equal(c.hasContent('custom'),false);
});
test('filter preserves saved selections outside the group or search',()=>{
 const c=createCatalogue(sample);
 const a=filterOptions(c.itemsFor('Nex'),'torva','Twisted bow');
 assert.deepEqual(a.values,['Twisted bow','Torva full helm']);assert.equal(a.matching,1);
 assert.deepEqual(filterOptions(c.allItems,'missing','Custom boss drop').values,['Custom boss drop']);
 assert.deepEqual(filterOptions([],'','Saved old item').values,['Saved old item']);
 assert.deepEqual(filterOptions(['Nex'],'NEX').values,['Nex']);
});
test('set picker trims and deduplicates chosen items, caps the requirements',()=>{
 const a=addSetItem([],'  Twisted bow ');
 assert.deepEqual(a,['Twisted bow']);assert.equal(addSetItem(a,'TWISTED BOW'),a);
 assert.equal(addSetItem(a,' '),a);assert.equal(addSetItem(a,'#REF!'),a);
 const full=Array.from({length:50},(_,i)=>'Item '+i);
 assert.equal(addSetItem(full,'Another'),full);
});
test('missing catalogue is safe and never discards custom choices',()=>{
 const c=createCatalogue(null);assert.deepEqual(c.contents,[]);assert.deepEqual(c.itemsFor('Nex'),[]);
 assert.deepEqual(uniqueValues(['N/A','—','X',' x ','#VALUE!']),['X']);
 assert.deepEqual(filterOptions(c.allItems,'','Custom').values,['Custom']);
});
