export interface Build { id:string; className?:string; ascendancy?:string; level?:number; rawXml?:string; raw?:any; selection?:VariantSelection; itemCatalog?:any[]; itemSets?:any[]; skillSets?:any[]; passiveTreeSpecs?:any[]; configSets?:any[]; items?:any[]; gems?:any[]; warnings?:string[] }
export interface VariantSelection { itemSet?:string; skillSet?:string; passiveTree?:string; configSet?:string }
export interface Calculation { metrics:Record<string,number>; engine?:{version?:string|null; source?:string; strategy?:'server'|'browser'; accuracy?:'legacy'|'corrected'; distributionVersion?:string; cacheIdentity?:string}; selection?:VariantSelection }
export interface BuildDraft { build:Build; selection:VariantSelection; name:string; kind:'import'|'edit'; status:'draft'|'calculating'|'failed'; error?:string }
export interface SavedBuild { id:string; build:Build; name:string; selection:VariantSelection; calculation:Calculation }
export interface ImportResult extends Build {}
export interface Comparison { mode:string; structural:any; metrics?:{current:Record<string,number>;target:Record<string,number>;differences:any[]}; currentSelection?:VariantSelection; targetSelection?:VariantSelection }
export interface SimulationResult { originalMetrics:Record<string,number>; simulatedMetrics:Record<string,number>; metricDifferences:any[]; structuralChanges:any; alerts:string[]; unmetRequirements:string[]; xml:string }
export interface RecommendationResult { baseline:Record<string,number>; targetMetrics:Record<string,number>; recommendations:any[]; unpricedRecommendations:any[]; candidateCount:number; processedCandidates?:number; warnings:string[]; progress?:number }
