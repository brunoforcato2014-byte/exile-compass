import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CalculationMode, CalculationService } from '../../core/calculation.service';
import { standaloneMode } from '../../core/runtime-mode';

const phaseNames: Record<string, string> = {
  'not-initialized': 'Not initialized',
  'downloading-runtime': 'Downloading runtime',
  'loading-game-data': 'Loading game data',
  'initializing-engine': 'Initializing engine',
  ready: 'Ready', calculating: 'Calculating', error: 'Error',
};

@Component({
  standalone: true,
  imports: [FormsModule],
  template: `<section class="content"><div class="hero"><div><span class="eyebrow">SETTINGS</span><h2>Engine preferences</h2></div></div>
    <div class="card form">
      <label>Calculation engine
        <select [ngModel]="engine.mode()" (ngModelChange)="choose($event)">
          @if (!standalone) { <option value="server">Server — Path of Building</option> }
          <option value="browser">Browser — Compass Core (Experimental)</option>
        </select>
      </label>
      @if (engine.mode() === 'browser') {
        <p role="status" aria-live="polite">{{ phaseNames[engine.browser.phase()] }}</p>
        @if (engine.browser.progress(); as progress) {
          @if (progress.totalBytes) {
            <p>{{ progress.asset }}: {{ progress.loadedBytes }} / {{ progress.totalBytes }} bytes</p>
            <progress [value]="progress.loadedBytes" [max]="progress.totalBytes"></progress>
          }
        }
        @if (engine.browser.distributionVersion()) { <small>Runtime {{ engine.browser.distributionVersion() }}</small> }
        @if (engine.browser.luaMemoryBytes() !== null) { <small>Lua: {{ engine.browser.luaMemoryBytes() }} bytes · WASM reserved: {{ engine.browser.wasmMemoryBytes() }} bytes</small> }
        @if (engine.browser.error()) { <p class="field-error" role="alert">{{ engine.browser.error() }}</p> }
        <div class="panel-actions">
          <button class="button button-secondary" type="button" (click)="initialize()">Initialize / Retry</button>
          <button class="button button-secondary" type="button" (click)="engine.browser.restart()">Restart engine</button>
          <button class="button button-secondary" type="button" (click)="clearCache()">Clear local cache</button>
        </div>
        @if (notice()) { <p role="status">{{ notice() }}</p> }
      } @else {
        <p>Path of Building calculations use the configured server.</p>
      }
    </div></section>`,
  styles: [`progress { width: 100%; accent-color: var(--accent); }
    .panel-actions { display: flex; gap: 8px; flex-wrap: wrap; }
    .form small { display: block; color: var(--muted); }
    .field-error { color: var(--negative); }`],
})
export class SettingsComponent {
  readonly engine = inject(CalculationService);
  readonly standalone = standaloneMode();
  readonly phaseNames = phaseNames;
  readonly notice = signal('');

  choose(value: CalculationMode): void { this.engine.setMode(value); this.notice.set(''); }
  async initialize(): Promise<void> {
    try { await this.engine.browser.initialize(); }
    catch { /* error is shown by the engine */ }
  }
  async clearCache(): Promise<void> {
    try { this.notice.set(await this.engine.browser.clearCache() ? 'Local cache cleared.' : 'No local cache found.'); }
    catch (cause) { this.notice.set(cause instanceof Error ? cause.message : String(cause)); }
  }
}
