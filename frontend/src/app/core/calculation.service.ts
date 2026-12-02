import { Injectable, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { AppState, BuildRole } from './app-state.service';
import { BrowserCalculationEngine } from './browser-calculation-engine.service';
import { Build, Calculation, VariantSelection } from './models';
import { ServerCalculationEngine } from './server-calculation-engine.service';
import { standaloneMode } from './runtime-mode';

export type CalculationMode = 'server' | 'browser';
const preferenceKey = 'exile-compass-calculation-engine';

@Injectable({ providedIn: 'root' })
export class CalculationService {
  private readonly state = inject(AppState);
  readonly server = inject(ServerCalculationEngine);
  readonly browser = inject(BrowserCalculationEngine);
  readonly mode = signal<CalculationMode>(this.savedMode());
  readonly revision = signal(0);

  private savedMode(): CalculationMode {
    if (standaloneMode()) return 'browser';
    try { return localStorage.getItem(preferenceKey) === 'browser' ? 'browser' : 'server'; }
    catch { return 'server'; }
  }

  setMode(mode: CalculationMode): void {
    if (standaloneMode() && mode === 'server') return;
    if (this.mode() === mode) return;
    this.mode.set(mode);
    this.revision.update(value => value + 1);
    try { localStorage.setItem(preferenceKey, mode); } catch { /* unavailable storage */ }
    this.browser.restart();
    for (const role of ['current', 'target'] as BuildRole[]) {
      if (this.state.draft(role)) this.state.updateDraft(role, {});
      else if ((role === 'current' ? this.state.current : this.state.target)()) this.state.beginEdit(role);
      (role === 'current' ? this.state.currentCalculation : this.state.targetCalculation).set(null);
    }
  }

  compatible(calculation: Calculation | null | undefined): boolean {
    if (!calculation) return false;
    const strategy = calculation.engine?.strategy ?? 'server';
    const accuracy = calculation.engine?.accuracy ?? 'legacy';
    if (strategy !== this.mode() || accuracy !== 'legacy') return false;
    if (strategy === 'browser') {
      const current = this.browser.distributionVersion();
      return Boolean(current && calculation.engine?.distributionVersion === current &&
        calculation.engine?.cacheIdentity === `browser:${current}:legacy`);
    }
    return true;
  }

  calculate(build: Build, selection: VariantSelection, name: string): Observable<Calculation> {
    return this.mode() === 'browser'
      ? this.browser.calculate(build, selection, name)
      : this.server.calculate(build, selection, name);
  }
}
