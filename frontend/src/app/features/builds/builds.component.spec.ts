import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AppState } from '../../core/app-state.service';
import { Build, Calculation } from '../../core/models';
import { BuildsComponent } from './builds.component';

const build = (id: string): Build => ({
  id, rawXml: '<PathOfBuilding/>', className: id,
  selection: { itemSet: '1', skillSet: '1', passiveTree: '1', configSet: '1' },
  itemSets: [{ id: '1' }], skillSets: [{ id: '1' }], passiveTreeSpecs: [{ id: '1' }], configSets: [{ id: '1' }],
});

describe('Build Manager async isolation', () => {
  let state: AppState;
  let component: BuildsComponent;
  const imports: Subject<Build>[] = [];
  const calculations: Subject<Calculation>[] = [];
  const api = {
    importBuild: () => { const result = new Subject<Build>(); imports.push(result); return result; },
    calculate: () => { const result = new Subject<Calculation>(); calculations.push(result); return result; },
  };
  beforeEach(() => {
    imports.length = 0; calculations.length = 0;
    TestBed.configureTestingModule({ providers: [AppState, { provide: ApiService, useValue: api }] });
    state = TestBed.inject(AppState);
    component = TestBed.runInInjectionContext(() => new BuildsComponent());
  });
  function confirm(role: 'current'|'target', id: string) {
    component.importBuild('<xml/>', role);
    imports.at(-1)!.next(build(id));
    component.confirm(role);
    calculations.at(-1)!.next({ metrics: { Life: 100 } });
  }

  it('ignores a stale import success after a newer import', () => {
    component.importBuild('<first/>', 'current');
    component.importBuild('<second/>', 'current');
    imports[1].next(build('new'));
    imports[0].next(build('old'));
    expect(state.currentDraft()?.build.id).toBe('new');
    expect(state.current()).toBeNull();
    expect(state.builds()).toEqual([]);
  });
  it('ignores a response after import input changes', () => {
    component.importBuild('<first/>', 'current');
    component.updateText('current', '<second/>');
    imports[0].next(build('old'));
    expect(state.currentDraft()).toBeNull();
    expect(state.currentText()).toBe('<second/>');
  });
  it('explains how to recover when a static standalone page answers an API import', () => {
    component.importBuild('<first/>', 'current');
    imports[0].error({ error: { error: 'API unavailable in standalone mode' } });
    expect(component.fieldError.current()).toMatch(/Reload.*standalone/i);
    expect(state.currentDraft()).toBeNull();
  });
  it('explains an HTML response parsed as JSON instead of showing a syntax error', () => {
    component.importBuild('<first/>', 'target');
    imports[0].error({ error: { error: new SyntaxError('Unexpected token \'<\''), text: '<!doctype html>' }, message: 'Http failure during parsing' });
    expect(component.fieldError.target()).toMatch(/Reload.*standalone/i);
  });
  it('ignores an old instance import success and error', () => {
    component.importBuild('<old/>', 'current');
    const newer = TestBed.runInInjectionContext(() => new BuildsComponent());
    newer.importBuild('<new/>', 'current');
    imports[1].next(build('new'));
    imports[0].error({ error: { error: 'old failure' } });
    expect(state.currentDraft()?.build.id).toBe('new');
    expect(component.fieldError.current()).toBe('');
  });
  it('ignores obsolete file reads across instances', () => {
    const original = globalThis.FileReader;
    const readers: any[] = [];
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
      const event = { target: { files: [new Blob(['<xml/>'])] } } as unknown as Event;
      component.file(event, 'target');
      newer.file(event, 'target');
      readers[1].result = '<new/>'; readers[1].onload?.();
      readers[0].result = '<old/>'; readers[0].onload?.();
      expect(state.targetText()).toBe('<new/>');
    } finally { globalThis.FileReader = original; }
  });
  it('cancels replacement without changing the confirmed context', () => {
    confirm('current', 'A');
    const before = state.currentCalculation();
    component.startReplace('current');
    component.importBuild('<replacement/>', 'current');
    component.cancel('current');
    imports[1].next(build('B'));
    expect(state.current()?.id).toBe('A');
    expect(state.currentCalculation()).toBe(before);
    expect(state.currentDraft()).toBeNull();
  });
  it('ignores an old calculation after a replacement draft arrives', () => {
    component.importBuild('<old/>', 'current');
    imports[0].next(build('A'));
    component.confirm('current');
    component.startReplace('current');
    component.importBuild('<new/>', 'current');
    imports[1].next(build('B'));
    calculations[0].next({ metrics: { Life: 999 } });
    expect(state.current()).toBeNull();
    expect(state.currentDraft()?.build.id).toBe('B');
  });
  it('cancels the active calculation subscription without promoting its result', () => {
    component.importBuild('<old/>', 'current');
    imports[0].next(build('A'));
    component.confirm('current');
    expect(calculations[0].observers.length).toBe(1);
    component.cancel('current');
    expect(calculations[0].observers.length).toBe(0);
    calculations[0].next({ metrics: { Life: 999 } });
    expect(state.current()).toBeNull();
  });
  it('keeps target confirmed while current is replaced and fails', () => {
    confirm('target', 'T');
    component.importBuild('<current/>', 'current');
    imports[1].next(build('C'));
    component.confirm('current');
    calculations[1].error({ error: { error: 'PoB unavailable' } });
    expect(state.target()?.id).toBe('T');
    expect(state.targetCalculation()?.metrics['Life']).toBe(100);
    expect(state.current()).toBeNull();
    expect(state.currentDraft()?.status).toBe('failed');
  });
});
