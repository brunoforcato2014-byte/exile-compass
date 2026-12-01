import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { AppState } from '../../core/app-state.service';
import { ApiService } from '../../core/api.service';
import { Build, Calculation } from '../../core/models';
import { BuildsComponent } from './builds.component';
import { CalculationService } from '../../core/calculation.service';

const variants = { itemSets: [{ id: '1', name: 'Default' }, { id: '2', name: 'Alternate' }], skillSets: [{ id: '1', name: 'Default' }], passiveTreeSpecs: [{ id: '1', name: 'Default' }], configSets: [{ id: '1', name: 'Default' }] };
const build = (id: string): Build => ({ id, rawXml: '<PathOfBuilding/>', className: 'Duelist', ascendancy: 'Slayer', level: 100, selection: { itemSet: '1', skillSet: '1', passiveTree: '1', configSet: '1' }, ...variants });

describe('Build Manager confirmation', () => {
  let state: AppState;
  let component: BuildsComponent;
  const imports: Subject<Build>[] = [];
  const calculations: Subject<Calculation>[] = [];
  const api = {
    importBuild: () => { const subject = new Subject<Build>(); imports.push(subject); return subject; },
    calculate: () => { const subject = new Subject<Calculation>(); calculations.push(subject); return subject; },
  };
  beforeEach(() => {
    localStorage.removeItem('exile-compass-calculation-engine');
    imports.length = 0; calculations.length = 0;
    TestBed.configureTestingModule({ providers: [AppState, { provide: ApiService, useValue: api }] });
    state = TestBed.inject(AppState);
    component = TestBed.runInInjectionContext(() => new BuildsComponent());
  });
  function imported(role: 'current' | 'target' = 'current', id = 'A') {
    component.importBuild('<PathOfBuilding/>', role);
    imports.at(-1)!.next(build(id));
  }
  function confirmed(role: 'current' | 'target' = 'current', id = 'A') {
    imported(role, id);
    component.confirm(role);
    calculations.at(-1)!.next({ metrics: { Life: 100 } });
  }

  it('imports and changes four selectors without calculating until confirmation', () => {
    imported();
    for (const key of ['itemSet', 'skillSet', 'passiveTree', 'configSet'] as const) component.variantChanged('current', key, key === 'itemSet' ? '2' : '1');
    expect(calculations.length).toBe(0);
    expect(state.current()).toBeNull();
    expect(state.currentDraft()?.selection.itemSet).toBe('2');
    component.confirm('current');
    expect(calculations.length).toBe(1);
  });
  it('blocks duplicate confirmation and promotes only after success', () => {
    imported();
    component.confirm('current');
    component.confirm('current');
    expect(calculations.length).toBe(1);
    expect(state.current()).toBeNull();
    calculations[0].next({ metrics: { Life: 200 } });
    expect(state.current()?.id).toBe('A');
    expect(state.currentCalculation()?.metrics['Life']).toBe(200);
    expect(state.builds().length).toBe(1);
  });
  it('saves a name-only edit without a new calculation', () => {
    confirmed();
    component.edit('current');
    component.nameChanged('current', 'My Slayer');
    component.confirm('current');
    expect(calculations.length).toBe(1);
    expect(state.currentName()).toBe('My Slayer');
    expect(state.builds()[0].name).toBe('My Slayer');
  });
  it('synchronizes both role names when they reference the same saved configuration', () => {
    confirmed('current');
    component.select(state.builds()[0], 'target');
    component.edit('current');
    component.nameChanged('current', 'Shared Slayer');
    component.confirm('current');
    expect(calculations.length).toBe(1);
    expect(state.currentName()).toBe('Shared Slayer');
    expect(state.targetName()).toBe('Shared Slayer');
    expect(state.builds()[0].name).toBe('Shared Slayer');
  });
  it('does not rename a role that references another saved configuration', () => {
    confirmed('current', 'A');
    confirmed('target', 'B');
    const targetName = state.targetName();
    component.edit('current');
    component.nameChanged('current', 'Only Current');
    component.confirm('current');
    expect(state.targetName()).toBe(targetName);
  });
  it('accepts the backend default passive tree when no specs are listed and hides its selector', () => {
    component.importBuild('<PathOfBuilding/>', 'current');
    imports[0].next({ ...build('no-specs'), passiveTreeSpecs: [] });
    expect(state.currentDraft()?.selection.passiveTree).toBe('1');
    const fixture = TestBed.createComponent(BuildsComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('select').length).toBe(3);
    component.confirm('current');
    expect(calculations.length).toBe(1);
  });
  it('still requires valid item, skill and config sets', () => {
    component.importBuild('<PathOfBuilding/>', 'current');
    imports[0].next({ ...build('missing-item'), itemSets: [], passiveTreeSpecs: [] });
    component.confirm('current');
    expect(calculations.length).toBe(0);
    expect(component.fieldError.current()).toContain('itemSet');
  });
  it('cancel and calculation failure preserve the confirmed build and draft', () => {
    confirmed();
    component.startReplace('current');
    imported('current', 'B');
    component.confirm('current');
    calculations[1].error({ error: { error: 'PoB failed' } });
    expect(state.current()?.id).toBe('A');
    expect(state.currentCalculation()?.metrics['Life']).toBe(100);
    expect(state.currentDraft()?.build.id).toBe('B');
    component.cancel('current');
    expect(state.currentDraft()).toBeNull();
    expect(state.current()?.id).toBe('A');
  });
  it('switching engines invalidates active results while retaining saved configurations', () => {
    confirmed('current');
    const saved = state.builds()[0];
    const engine = TestBed.inject(CalculationService);
    engine.setMode('browser');
    expect(state.currentCalculation()).toBeNull();
    expect(state.currentDraft()?.build.id).toBe('A');
    expect(state.builds()[0]).toBe(saved);
    component.select(saved, 'target');
    expect(state.target()).toBeNull();
    expect(state.targetDraft()?.build.id).toBe('A');
    expect(component.action('current')).toBe('Calculate with selected engine');
  });
  it('ignores a server response that arrives after switching to browser', () => {
    imported('current', 'A');
    component.confirm('current');
    const engine = TestBed.inject(CalculationService);
    engine.setMode('browser');
    calculations[0].next({ metrics: { Life: 999 } });
    expect(state.current()).toBeNull();
    expect(state.currentDraft()?.status).toBe('draft');
  });
  it('keeps roles independent and drafts across component recreation', () => {
    confirmed('current', 'A');
    imported('target', 'B');
    const newer = TestBed.runInInjectionContext(() => new BuildsComponent());
    expect(newer.draft('target')?.build.id).toBe('B');
    expect(state.current()?.id).toBe('A');
    expect(state.target()).toBeNull();
  });
  it('ignores obsolete responses across component instances', () => {
    component.importBuild('<old/>', 'current');
    const newer = TestBed.runInInjectionContext(() => new BuildsComponent());
    newer.importBuild('<new/>', 'current');
    imports[1].next(build('new'));
    imports[0].next(build('old'));
    expect(state.currentDraft()?.build.id).toBe('new');
    newer.confirm('current');
    newer.variantChanged('current', 'itemSet', '2');
    calculations[0].next({ metrics: { Life: 999 } });
    expect(state.current()).toBeNull();
    expect(state.currentDraft()?.selection.itemSet).toBe('2');
  });
  it('restores saved configurations with independent names and selections for one XML', () => {
    confirmed('current', 'A');
    component.edit('current');
    component.variantChanged('current', 'itemSet', '2');
    component.nameChanged('current', 'Alternate');
    component.confirm('current');
    calculations[1].next({ metrics: { Life: 300 } });
    expect(state.builds().length).toBe(2);
    expect(state.builds()[0].id).not.toBe(state.builds()[1].id);
    component.select(state.builds()[0], 'target');
    expect(state.targetSelection().itemSet).toBe('1');
    expect(state.targetName()).not.toBe('Alternate');
    component.select(state.builds()[1], 'current');
    expect(state.currentSelection().itemSet).toBe('2');
    expect(state.currentName()).toBe('Alternate');
  });
  it('rejects invalid names and variant identifiers without calculating', () => {
    imported();
    component.nameChanged('current', '   ');
    component.confirm('current');
    expect(calculations.length).toBe(0);
    component.nameChanged('current', 'Valid');
    component.variantChanged('current', 'itemSet', 'unknown');
    component.confirm('current');
    expect(calculations.length).toBe(0);
  });
  it('keeps the failed draft for a single explicit retry', () => {
    imported();
    component.confirm('current');
    calculations[0].error({ error: { error: 'PoB failed' } });
    expect(state.currentDraft()?.status).toBe('failed');
    component.confirm('current');
    expect(calculations.length).toBe(2);
    calculations[1].next({ metrics: { Life: 777 } });
    expect(state.currentCalculation()?.metrics['Life']).toBe(777);
  });
  it('does not recalculate when edit has no changes and keeps dashboard context during a draft', () => {
    confirmed();
    component.edit('current');
    expect(state.current()?.id).toBe('A');
    expect(state.currentCalculation()?.metrics['Life']).toBe(100);
    expect(state.loading()).toBe(false);
    component.confirm('current');
    expect(calculations.length).toBe(1);
    expect(state.currentDraft()).toBeNull();
  });
});
