import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const source = resolve(process.env.POB_ASSETS_ROOT || 'D:/PathOfBuilding-dev/PathOfBuilding-dev/src');
const target = resolve('public/game-assets');
const artMapUrl = 'https://raw.githubusercontent.com/pobredux/poe-art/main/maps/poe1.json';

await mkdir(join(target, 'ascendants'), { recursive: true });
await mkdir(join(target, 'slots'), { recursive: true });
for (const name of ['marauder','ranger','witch','duelist','templar','shadow','scion','berserker','chieftain','juggernaut','deadeye','pathfinder','raider','warden','elementalist','necromancer','occultist','slayer','gladiator','champion','guardian','hierophant','inquisitor','assassin','saboteur','trickster','ascendant']) {
  await copyFile(join(source, 'Assets/ascendants', `${name}.jpeg`), join(target, 'ascendants', `${name}.jpeg`));
}
for (const name of ['weapon','helmet','weapon_2','body_armour','gloves','boots','belt','amulet','ring','quiver','shield','flask','jewel']) {
  await copyFile(join(source, 'Assets', `icon_${name}.png`), join(target, 'slots', `icon_${name}.png`));
}

const gems = await readFile(join(source, 'Data/Gems.lua'), 'utf8');
const colors = {};
for (const match of gems.matchAll(/\["(Metadata\/Items\/Gems\/[^\"]+)"\] = \{([\s\S]*?)\n\t\},/g)) {
  const requirements = ['reqStr', 'reqDex', 'reqInt'].map(field => Number(match[2].match(new RegExp(`\\b${field} = (\\d+)`))?.[1] || 0));
  const high = Math.max(...requirements);
  const color = high === 0 ? 'white' : ['red', 'green', 'blue'][requirements.indexOf(high)];
  colors[match[1]] = color;
  const gameId = match[2].match(/\bgameId = "([^"]+)"/)?.[1];
  if (gameId) colors[gameId] = color;
}
await writeFile(join(target, 'gem-colors.json'), JSON.stringify(colors));

const response = await fetch(artMapUrl);
if (!response.ok) throw new Error(`Art map download failed: ${response.status}`);
const map = await response.json();
await writeFile(join(target, 'art-map.json'), JSON.stringify({ bases: map.bases, uniques: map.uniques }));
console.log(`Private game assets ready: ${Object.keys(colors).length} gem colors, ${Object.keys(map.bases).length} bases, ${Object.keys(map.uniques).length} uniques.`);
