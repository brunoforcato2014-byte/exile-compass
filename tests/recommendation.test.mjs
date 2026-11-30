import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreRecommendation } from '../src/recommendations/engine.ts';
test('recommendation objectives produce deterministic scores',()=>{
  const before={CombinedDPS:100,TotalEHP:100,Life:100,HitChance:90,FireResist:75,ColdResist:75,LightningResist:75,ChaosResist:0,EffectiveBlockChance:20};
  const after={...before,CombinedDPS:130,TotalEHP:120,Life:110,HitChance:95,FireResist:80};
  assert.ok(scoreRecommendation(before,after,'damage')>0);
  assert.ok(scoreRecommendation(before,after,'defense')>0);
  assert.equal(scoreRecommendation(before,after,'costEfficiency',{},10),scoreRecommendation(before,after,'costEfficiency',{},10));
});
