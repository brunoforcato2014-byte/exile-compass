import { TestBed } from '@angular/core/testing';
import { Subject, of } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AppState } from '../../core/app-state.service';
import { Build, Calculation } from '../../core/models';
import { BuildsComponent } from './builds.component';

describe('BuildsComponent async state', () => {
  let state: AppState;
  let component: BuildsComponent;
  const imports: Subject<Build>[] = [];
  const calculations: Subject<Calculation>[] = [];
  const buildLoads: Record<string, Subject<Build>> = {};
  const variantLoads: Record<string, Subject<any>> = {};
  const api = {
    importBuild: () => { const result = new Subject<Build>(); imports.push(result); return result; },
    getBuild: (id: string) => buildLoads[id] ?? of({ id, className: id, rawXml: '<xml />' }),
    variants: (id: string) => variantLoads[id] ?? of({ itemSets: [], skillSets: [], passiveTreeSpecs: [], configSets: [] }),
    calculate: () => { const result = new Subject<Calculation>(); calculations.push(result); return result; }
  };

  beforeEach(() => {
    imports.length = 0;
    calculations.length = 0;
    for (const key of Object.keys(buildLoads)) delete buildLoads[key];
    for (const key of Object.keys(variantLoads)) delete variantLoads[key];
    TestBed.configureTestingModule({ providers: [AppState, { provide: ApiService, useValue: api }] });
    state = TestBed.inject(AppState);
    component = TestBed.runInInjectionContext(() => new BuildsComponent());
  });

  it('ignores a stale import success after a newer current import', () => {
    component.importBuild('<first />', 'current');
    component.importBuild('<second />', 'current');
    imports[1].next({ id: 'new' });
    imports[0].next({ id: 'old' });
    expect(state.current()?.id).toBe('new');
    expect(state.builds().map(build => build.id)).toEqual(['new']);
  });

  it('ignores an import response after its input changes', () => {
    component.importBuild('<first />', 'current');
    component.updateText('current', '<second />');
    imports[0].next({ id: 'old' });
    expect(state.current()).toBeNull();
    expect(state.builds()).toEqual([]);
    expect(state.currentLoading()).toBe(false);
  });

  it('keeps target calculation when current selection changes', () => {
    state.current.set({ id: 'current', rawXml: '<xml />' });
    state.target.set({ id: 'target', rawXml: '<xml />' });
    component.calculate('target');
    component.calculate('current');
    calculations[0].next({ metrics: { CombinedDPS: 42 } });
    expect(state.targetCalculation()?.metrics['CombinedDPS']).toBe(42);
  });

  it('ignores stale calculation errors after a newer selection', () => {
    state.current.set({ id: 'current', rawXml: '<xml />' });
    component.calculate('current');
    component.calculate('current');
    calculations[0].error({ error: { error: 'old failure' } });
    expect(state.error()).toBe('');
    expect(state.currentCalculating()).toBe(true);
  });

  it('does not let an old build load replace a newer selection', () => {
    buildLoads['old'] = new Subject<Build>();
    component.select({ id: 'old' }, 'current');
    component.select({ id: 'new' }, 'current');
    buildLoads['old'].next({ id: 'old', className: 'Old' });
    expect(state.current()?.id).toBe('new');
  });

  it('does not show old variants or their errors after selecting a new build', () => {
    variantLoads['old'] = new Subject<any>();
    component.select({ id: 'old' }, 'current');
    component.select({ id: 'new' }, 'current');
    variantLoads['old'].error({ error: { error: 'old variant error' } });
    expect(state.current()?.id).toBe('new');
    expect(component.fieldError.current()).toBe('');
  });

  it('updates the selection immutably and ignores an older calculation', () => {
    state.current.set({ id: 'current', rawXml: '<xml />' });
    const before = state.currentSelection();
    component.calculate('current');
    component.variantChanged('current', 'itemSet', 'second');
    calculations[0].next({ metrics: { CombinedDPS: 1 } });
    calculations[1].next({ metrics: { CombinedDPS: 2 } });
    expect(before.itemSet).toBeUndefined();
    expect(state.currentSelection().itemSet).toBe('second');
    expect(state.currentCalculation()?.metrics['CombinedDPS']).toBe(2);
  });
});
