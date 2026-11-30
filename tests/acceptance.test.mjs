import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importBuild } from '../src/builds/importer.ts';
import { resolveBuildVariant } from '../src/builds/variants.ts';
import { compareBuilds } from '../src/builds/compare.ts';
import { runCalculation } from '../src/engine/runner.ts';

const base = readFileSync(new URL('./fixtures/simple.xml', import.meta.url), 'utf8');
function twoVariantXml() {
  let xml = base.replace('<Items activeItemSet="1"', '<Items activeItemSet="1"');
  xml = xml.replace(/<\/ItemSet>\s*<TradeSearchWeights\/>/, '</ItemSet><ItemSet id="2" title="Boss Variant"><Slot itemId="2" name="Body Armour"/></ItemSet><TradeSearchWeights/>');
  xml = xml.replace(/<\/SkillSet>\s*<\/Skills>/, '</SkillSet><SkillSet id="2"><Skill enabled="true" slot="Body Armour"><Gem gemId="Metadata/Items/Gems/SkillGemSunder" skillId="Sunder" nameSpec="Sunder" level="1" quality="0" enabled="true"/></Skill></SkillSet></Skills>');
  xml = xml.replace(/<\/Spec>\s*<\/Tree>/, '</Spec><Spec title="Boss Tree" classId="4" ascendClassId="1" nodes="476" masteryEffects="{2841,64875}"><Sockets><Socket nodeId="476" itemId="1"/></Sockets></Spec></Tree>');
  xml = xml.replace(/<\/ConfigSet>\s*<\/Config>/, '</ConfigSet><ConfigSet id="2" title="Boss"><Input name="enemyLevel" number="85"/></ConfigSet></Config>');
  return xml;
}

test('acceptance flow resolves two variants without mutating the original', () => {
  const original = importBuild(twoVariantXml());
  const first = resolveBuildVariant(original, { itemSet: '1', skillSet: '1', passiveTree: '1', configSet: '1' });
  const second = resolveBuildVariant(original, { itemSet: '2', skillSet: '2', passiveTree: '2', configSet: '2' });
  assert.equal(original.selection.itemSet, '1');
  assert.equal(first.build.items[0]?.id, '6');
  assert.equal(second.build.items[0]?.id, '2');
  assert.equal(first.build.gems[0]?.skillId, 'MoltenShell');
  assert.equal(second.build.gems[0]?.skillId, 'Sunder');
  assert.equal(second.build.passiveTree.id, '2');
  assert.equal(second.build.configs[0]?.id, '2');
  const comparison = compareBuilds(first.build, second.build);
  assert.equal(comparison.identical, false);
});

test('Docker acceptance calculation is opt-in and controlled', { skip: !process.env.RUN_POB_INTEGRATION }, async () => {
  const build = importBuild(twoVariantXml());
  const first = resolveBuildVariant(build, { itemSet: '1', skillSet: '1', passiveTree: '1', configSet: '1' });
  const second = resolveBuildVariant(build, { itemSet: '2', skillSet: '2', passiveTree: '2', configSet: '2' });
  const options = { docker: process.env.DOCKER ?? 'C:/Program Files/Docker/Docker/resources/bin/docker.exe', pobRoot: process.env.POB_ROOT ?? 'D:/PathOfBuilding-dev/PathOfBuilding-dev', image: process.env.POB_IMAGE ?? 'ghcr.io/pathofbuildingcommunity/pathofbuilding-tests:latest', timeoutMs: 120000, maxConcurrent: 1 };
  const a = await runCalculation({ xml: first.xml, selections: first.selection }, options);
  const b = await runCalculation({ xml: second.xml, selections: second.selection }, options);
  assert.ok(typeof a.metrics.Life === 'number');
  assert.ok(typeof b.metrics.Life === 'number');
  assert.deepEqual(build.selection, { itemSet: '1', skillSet: '1', passiveTree: '1', config: '1', configSet: '1' });
});


