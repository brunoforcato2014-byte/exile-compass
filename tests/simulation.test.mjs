import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importBuild } from '../src/builds/importer.ts';
import { resolveBuildVariant } from '../src/builds/variants.ts';
import { applySimulationOperations } from '../src/simulations/engine.ts';
const xml=readFileSync(new URL('./fixtures/simple.xml',import.meta.url),'utf8');
test('simulation operations modify a copy and preserve the source',()=>{const b=importBuild(xml); const v=resolveBuildVariant(b,b.selection); const changed=applySimulationOperations(v.xml,v.selection,[{type:'removeItem',slot:'Helmet'},{type:'changeGemLevel',skillId:'Sunder',level:20},{type:'customMods',value:'+300 to Accuracy Rating'}]); assert.notEqual(changed.xml,v.xml); assert.equal(b.rawXml,xml);});
test('invalid simulation operation fails before returning XML',()=>{const b=importBuild(xml); const v=resolveBuildVariant(b,b.selection); assert.throws(()=>applySimulationOperations(v.xml,v.selection,[{type:'removeItem',slot:'Does Not Exist'}]),/slot not found/);});
