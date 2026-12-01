export interface BrowserVariantSelection {
  itemSet?: string;
  skillSet?: string;
  passiveTree?: string;
  configSet?: string;
  config?: string;
}
export function resolveVariantXml(xml: string, selected?: BrowserVariantSelection): {
  xml: string;
  selection: { itemSet: string; skillSet: string; passiveTree: string; configSet: string };
};
