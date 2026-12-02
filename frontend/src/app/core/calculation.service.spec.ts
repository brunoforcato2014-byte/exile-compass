import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { AppState } from './app-state.service';
import { CalculationService } from './calculation.service';

describe('Calculation engine preference', () => {
  beforeEach(() => {
    localStorage.removeItem('exile-compass-calculation-engine');
    TestBed.configureTestingModule({ providers: [AppState, provideHttpClient()] });
  });

  it('defaults to server and persists the experimental browser choice', () => {
    const service = TestBed.inject(CalculationService);
    expect(service.mode()).toBe('server');
    service.setMode('browser');
    expect(localStorage.getItem('exile-compass-calculation-engine')).toBe('browser');
    expect(service.revision()).toBe(1);
    expect(service.compatible({ metrics: {}, engine: { strategy: 'server', accuracy: 'legacy' } })).toBe(false);
    service.setMode('server');
    expect(service.compatible({ metrics: {}, engine: { strategy: 'server', accuracy: 'legacy' } })).toBe(true);
  });

  it('keeps a matching browser result compatible while the worker is recycled', () => {
    const service = TestBed.inject(CalculationService);
    service.setMode('browser');
    service.browser.distributionVersion.set('release-one');
    service.browser.phase.set('not-initialized');
    const result = { metrics: {}, engine: { strategy: 'browser' as const, accuracy: 'legacy' as const,
      distributionVersion: 'release-one', cacheIdentity: 'browser:release-one:legacy' } };
    expect(service.compatible(result)).toBe(true);
    expect(service.compatible({ ...result, engine: { ...result.engine, distributionVersion: 'release-two' } })).toBe(false);
  });
});
