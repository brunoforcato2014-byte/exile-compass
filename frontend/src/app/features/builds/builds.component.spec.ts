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
    expect(component.fieldError.current()).toBe('');
    expect(state.currentCalculating()).toBe(true);
  });

  it('keeps an active calculation valid when replacement is cancelled', () => {
    state.current.set({ id: 'existing', rawXml: '<xml />' });
    component.calculate('current');
    component.startReplace('current');
    component.cancelReplace('current');
    calculations[0].next({ metrics: { CombinedDPS: 50 } });
    expect(state.currentCalculation()?.metrics['CombinedDPS']).toBe(50);
    expect(state.currentCalculating()).toBe(false);
  });

  it('keeps an active calculation valid while editing replacement text', () => {
    state.current.set({ id: 'existing', rawXml: '<xml />' });
    component.calculate('current');
    component.startReplace('current');
    component.updateText('current', '<replacement />');
    calculations[0].next({ metrics: { TotalEHP: 70 } });
    expect(state.currentCalculation()?.metrics['TotalEHP']).toBe(70);
    expect(state.currentCalculating()).toBe(false);
  });

  it('preserves the existing build and calculation when replacement import fails', () => {
    const existing = { id: 'existing', rawXml: '<xml />' };
    const result = { metrics: { CombinedDPS: 80 } };
    state.current.set(existing);
    state.currentCalculation.set(result);
    component.startReplace('current');
    component.importBuild('<replacement />', 'current');
    imports[0].error({ error: { error: 'Invalid XML' } });
    expect(state.current()).toBe(existing);
    expect(state.currentCalculation()).toBe(result);
    expect(state.currentLoading()).toBe(false);
    expect(component.fieldError.current()).toBe('Invalid XML');
  });

  it('ignores an old calculation after replacement succeeds', () => {
    state.current.set({ id: 'existing', rawXml: '<xml />' });
    component.calculate('current');
    component.startReplace('current');
    component.importBuild('<replacement />', 'current');
    imports[0].next({ id: 'replacement' });
    calculations[0].next({ metrics: { CombinedDPS: 999 } });
    expect(state.current()?.id).toBe('replacement');
    expect(state.currentCalculation()).toBeNull();
    expect(state.currentCalculating()).toBe(true);
    calculations[1].next({ metrics: { CombinedDPS: 100 } });
    expect(state.currentCalculation()?.metrics['CombinedDPS']).toBe(100);
  });

  it('keeps target independent while current replacement is edited and cancelled', () => {
    state.current.set({ id: 'current', rawXml: '<xml />' });
    state.target.set({ id: 'target', rawXml: '<xml />' });
    component.calculate('current');
    component.calculate('target');
    component.startReplace('current');
    component.updateText('current', '<replacement />');
    component.cancelReplace('current');
    calculations[1].next({ metrics: { CombinedDPS: 123 } });
    expect(state.targetCalculation()?.metrics['CombinedDPS']).toBe(123);
    expect(state.targetCalculating()).toBe(false);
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

  it('ignores an old instance import success after a new instance starts importing', () => {
    const newer = TestBed.runInInjectionContext(() => new BuildsComponent());
    component.importBuild('<old />', 'current');
    newer.importBuild('<new />', 'current');
    imports[1].next({ id: 'new' });
    imports[0].next({ id: 'old' });
    expect(state.current()?.id).toBe('new');
    expect(state.builds().map(build => build.id)).toEqual(['new']);
    expect(state.currentImporting()).toBe(false);
  });

  it('ignores an old instance import error after a new instance starts importing', () => {
    const newer = TestBed.runInInjectionContext(() => new BuildsComponent());
    component.importBuild('<old />', 'target');
    newer.importBuild('<new />', 'target');
    imports[0].error({ error: { error: 'old failure' } });
    expect(component.fieldError.target()).toBe('');
    expect(state.targetImporting()).toBe(true);
    imports[1].error({ error: { error: 'new failure' } });
    expect(newer.fieldError.target()).toBe('new failure');
    expect(state.targetImporting()).toBe(false);
  });

  it('invalidates a pending import when BuildsComponent is recreated', () => {
    component.importBuild('<old />', 'current');
    TestBed.runInInjectionContext(() => new BuildsComponent());
    imports[0].next({ id: 'old' });
    expect(state.current()).toBeNull();
    expect(state.currentImporting()).toBe(false);
    expect(state.builds()).toEqual([]);
  });

  it('ignores stale file read success and error across component instances', () => {
    const originalReader = globalThis.FileReader;
    const readers: FakeReader[] = [];
    class FakeReader {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      result: string | null = null;
      constructor() { readers.push(this); }
      readAsText() {}
    }
    globalThis.FileReader = FakeReader as unknown as typeof FileReader;
    try {
      const newer = TestBed.runInInjectionContext(() => new BuildsComponent());
      const event = { target: { files: [new Blob(['<xml />'])] } } as unknown as Event;
      component.file(event, 'current');
      newer.file(event, 'current');
      readers[1].result = '<new />';
      readers[1].onload?.();
      readers[0].result = '<old />';
      readers[0].onload?.();
      readers[0].onerror?.();
      expect(newer.text.current()).toBe('<new />');
      expect(component.text.current()).toBe('');
      expect(component.fieldError.current()).toBe('');
    } finally {
      globalThis.FileReader = originalReader;
    }
  });

  it('does not let import cancellation turn off an active build load', () => {
    buildLoads['existing'] = new Subject<Build>();
    component.select({ id: 'existing' }, 'current');
    component.startReplace('current');
    component.importBuild('<replacement />', 'current');
    component.cancelReplace('current');
    expect(state.currentLoading()).toBe(true);
    expect(state.currentImporting()).toBe(false);
  });

  it('keeps build loading active when a replacement import fails', () => {
    buildLoads['existing'] = new Subject<Build>();
    component.select({ id: 'existing' }, 'target');
    component.startReplace('target');
    component.importBuild('<replacement />', 'target');
    imports[0].error({ error: { error: 'Invalid XML' } });
    expect(state.targetLoading()).toBe(true);
    expect(state.targetImporting()).toBe(false);
    expect(state.target()?.id).toBe('existing');
  });
});
