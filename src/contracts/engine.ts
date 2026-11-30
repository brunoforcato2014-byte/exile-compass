export type CalculationRequest = { xml:string; name?:string; customMods?:string; combat?:Record<string, unknown>; selections?:{itemSet?:string;skillSet?:string;passiveTree?:string;configSet?:string;config?:string}; };
export type CalculationResult = { name:string; metrics:Record<string,number>; requestedMods:string; selection?:CalculationRequest['selections']; engine:{source:'path-of-building';version:string|null}; };

