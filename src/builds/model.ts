export type RawXmlNode = { name:string; attributes:Record<string,string>; children:RawXmlNode[]; text?:string };
export type BuildVariantSelection = { itemSet?:string; skillSet?:string; passiveTree?:string; config?:string; configSet?:string };
export interface BuildItem { id?:string; slot:string; name?:string; baseName?:string; sockets?:string[]; raw:RawXmlNode; mods:{prefixes:string[];suffixes:string[];implicits:string[];enchantments:string[];all?:string[]}; }
export interface BuildGem { id?:string; name?:string; skillId?:string; level?:number; quality?:number; enabled?:boolean; links?:string[]; raw:RawXmlNode; }
export interface PassiveTree { id?:string; name?:string; className?:string; ascendancy?:string; nodes:string[]; masteries:Record<string,string>; sockets?:Record<string,string>; raw:RawXmlNode; }
export interface CombatConfig { id?:string; name?:string; values:Record<string,string>; raw:RawXmlNode; }
export interface ItemSet { id?:string; name?:string; items:string[]; raw:RawXmlNode }
export interface SkillSet { id?:string; name?:string; skills:string[]; raw:RawXmlNode }
export interface ConfigSet { id?:string; name?:string; configs:string[]; raw:RawXmlNode }
export interface Build { id:string; source:'pob-code'|'xml'; rawXml:string; version?:string; className?:string; ascendancy?:string; level?:number; itemCatalog:BuildItem[]; items:BuildItem[]; gems:BuildGem[]; passiveTree:PassiveTree; jewels:BuildItem[]; flasks:BuildItem[]; configs:CombatConfig[]; itemSets:ItemSet[]; skillSets:SkillSet[]; passiveTreeSpecs:PassiveTree[]; configSets:ConfigSet[]; selection:BuildVariantSelection; calculations?:Record<string,number>; raw:RawXmlNode; warnings:string[]; }
export interface BuildComparison { identical:boolean; equipment:{slot:string; current?:BuildItem; target?:BuildItem}[]; modifierDifferences:{slot:string; category:string; current:string[]; target:string[]}[]; passives:{onlyCurrent:string[]; onlyTarget:string[]}; masteries:{onlyCurrent:string[]; onlyTarget:string[]}; gems:{onlyCurrent:string[]; onlyTarget:string[]; linkDifferences:string[]}; jewels:{onlyCurrent:string[]; onlyTarget:string[]}; configs:{onlyCurrent:string[]; onlyTarget:string[]}; calculated:{key:string; current?:number; target?:number}[]; warnings:string[]; }

