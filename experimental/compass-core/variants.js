// Mirrors the selection and validation rules in src/builds/variants.ts for browser XML.
export function resolveVariantXml(xml, selected = {}) {
  const document = new DOMParser().parseFromString(xml, 'application/xml');
  if (document.querySelector('parsererror') || document.documentElement.nodeName !== 'PathOfBuilding') {
    throw new Error('Invalid Path of Building XML');
  }
  const root = document.documentElement;
  function child(parent, name) {
    return [...parent.children].find(element => element.tagName === name);
  }
  const entries = [
    ['Items', 'ItemSet', 'activeItemSet', 'itemSet'],
    ['Skills', 'SkillSet', 'activeSkillSet', 'skillSet'],
    ['Tree', 'Spec', 'activeSpec', 'passiveTree'],
    ['Config', 'ConfigSet', 'activeConfigSet', 'configSet'],
  ];
  const selection = {};
  for (const [sectionName, entryName, attribute, key] of entries) {
    const section = child(root, sectionName);
    if (!section) throw new Error(`${sectionName} section missing`);
    const options = [...section.children].filter(element => element.tagName === entryName);
    const value = String(selected[key] ?? (key === 'configSet' ? selected.config : undefined)
      ?? section.getAttribute(attribute) ?? (key === 'passiveTree' ? '1' : ''));
    if (!value) throw new Error(`${key} selection is required`);
    const known = options.some((element, index) => (element.getAttribute('id') ?? String(index + 1)) === value);
    if (options.length && !known) throw new Error(`Unknown ${key}: ${value}`);
    section.setAttribute(attribute, value);
    selection[key] = value;
  }
  return { xml: new XMLSerializer().serializeToString(document), selection };
}
