import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { AppState, BuildRole } from '../../core/app-state.service';
import { Build, BuildDraft, SavedBuild, VariantSelection } from '../../core/models';
import { CalculationService } from '../../core/calculation.service';
import { Subscription, defer, of } from 'rxjs';
import { importBrowserBuild } from '../../core/browser-build-importer';
import { standaloneMode } from '../../core/runtime-mode';
import { BuildIdentity } from '../../shared/build-identity.component';

type VariantKey = keyof VariantSelection;
const variantKeys: VariantKey[] = ['itemSet', 'skillSet', 'passiveTree', 'configSet'];
const lists: Record<VariantKey, keyof Build> = { itemSet: 'itemSets', skillSet: 'skillSets', passiveTree: 'passiveTreeSpecs', configSet: 'configSets' };

@Component({
  selector: 'app-builds',
  imports: [FormsModule, BuildIdentity],
  templateUrl: './builds.component.html',
  styleUrl: './builds.component.scss'
})
export class BuildsComponent {
  state = inject(AppState);
  private api = inject(ApiService);
  readonly calculationEngine = inject(CalculationService);
  readonly standalone = standaloneMode();
  private readonly active: Partial<Record<BuildRole, Subscription>> = {};
  readonly roles: BuildRole[] = ['current', 'target'];
  readonly text = { current: this.state.currentText, target: this.state.targetText };
  readonly fieldError = { current: signal(''), target: signal('') };

  build(role: BuildRole) { return (role === 'current' ? this.state.current : this.state.target)(); }
  draft(role: BuildRole) { return this.state.draft(role); }
  stage(role: BuildRole) { return (role === 'current' ? this.state.currentStage : this.state.targetStage)(); }
  calculation(role: BuildRole) { return (role === 'current' ? this.state.currentCalculation : this.state.targetCalculation)(); }
  importing(role: BuildRole) { return (role === 'current' ? this.state.currentImporting : this.state.targetImporting)(); }
  configurationId(role: BuildRole) { return (role === 'current' ? this.state.currentConfigurationId : this.state.targetConfigurationId)(); }
  name(role: BuildRole) { return (role === 'current' ? this.state.currentName : this.state.targetName)(); }
  format(value: number | undefined) { return value === undefined || value === null ? '—' : new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value); }
  available(draft: BuildDraft, key: VariantKey): any[] { return (draft.build[lists[key]] as any[] | undefined) ?? []; }
  action(role: BuildRole): string {
    const draft = this.draft(role);
    if (!draft) return '';
    if (draft.status === 'calculating') return 'Calculating…';
    if (draft.kind === 'import') return 'Finish & Calculate';
    const selectionChanged = variantKeys.some(key => draft.selection[key] !== (role === 'current' ? this.state.currentSelection : this.state.targetSelection)()[key]);
    if (!this.calculationEngine.compatible(this.calculation(role))) return 'Calculate with selected engine';
    return selectionChanged ? 'Apply & Calculate' : draft.name.trim() !== this.name(role) ? 'Save Changes' : 'Cancel';
  }

  startReplace(role: BuildRole) {
    this.fieldError[role].set('');
    this.state.beginReplace(role);
  }
  edit(role: BuildRole) {
    this.fieldError[role].set('');
    this.state.beginEdit(role);
  }
  cancel(role: BuildRole) {
    this.active[role]?.unsubscribe();
    this.active[role] = undefined;
    this.fieldError[role].set('');
    this.state.cancelDraft(role);
  }
  cancelReplace(role: BuildRole) { this.cancel(role); }
  updateText(role: BuildRole, value: string) {
    this.state.cancelImport(role);
    this.text[role].set(value);
  }
  private initialSelection(build: Build): VariantSelection {
    const result: VariantSelection = {};
    for (const key of variantKeys) {
      const values = (build[lists[key]] as any[] | undefined) ?? [];
      const original = build.selection?.[key];
      if (key === 'passiveTree' && values.length === 0) {
        result.passiveTree = original || '1';
        continue;
      }
      result[key] = values.some(item => String(item.id) === String(original)) ? original : values[0]?.id === undefined ? undefined : String(values[0].id);
    }
    return result;
  }
  importBuild(value: string, role: BuildRole) {
    const content = value.trim();
    if (!content) { this.fieldError[role].set('Paste a PoB code or XML before importing.'); return; }
    this.fieldError[role].set('');
    const revision = this.state.nextImportRevision(role);
    (role === 'current' ? this.state.currentImporting : this.state.targetImporting).set(true);
    const payload = content.startsWith('eN') || content.startsWith('eJ') ? { code: content } : { xml: content };
    const request = this.standalone ? defer(() => of(importBrowserBuild(content, payload.code ? 'pob-code' : 'xml'))) : this.api.importBuild(payload);
    request.subscribe({
      next: build => {
        if (!this.state.isCurrentImport(role, revision)) return;
        (role === 'current' ? this.state.currentImporting : this.state.targetImporting).set(false);
        const suggested = [build.className, build.ascendancy].filter(Boolean).join(' ') || 'Imported Build';
        this.state.beginDraft(role, { build, selection: this.initialSelection(build), name: suggested, kind: 'import', status: 'draft' });
        this.text[role].set('');
      },
      error: error => {
        if (!this.state.isCurrentImport(role, revision)) return;
        (role === 'current' ? this.state.currentImporting : this.state.targetImporting).set(false);
        const parseError = error.error instanceof SyntaxError || error.error?.error instanceof SyntaxError;
        const message = typeof error.error?.error === 'string' ? error.error.error : error.message || 'Import failed. Check the PoB code or XML.';
        this.fieldError[role].set(message === 'API unavailable in standalone mode' || parseError
          ? 'Reload this standalone page and import again. Copy your input before reloading.' : message);
      }
    });
  }
  file(event: Event, role: BuildRole) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const revision = this.state.nextImportRevision(role);
    (role === 'current' ? this.state.currentImporting : this.state.targetImporting).set(false);
    const reader = new FileReader();
    reader.onload = () => { if (this.state.isCurrentImport(role, revision)) this.text[role].set(String(reader.result || '')); };
    reader.onerror = () => { if (this.state.isCurrentImport(role, revision)) this.fieldError[role].set('Could not read the XML file.'); };
    reader.readAsText(file);
  }
  variantChanged(role: BuildRole, key: VariantKey, value: string) {
    const draft = this.draft(role);
    if (draft) this.state.updateDraft(role, { selection: { ...draft.selection, [key]: value } });
  }
  nameChanged(role: BuildRole, value: string) {
    if (this.draft(role)) this.state.updateDraft(role, { name: value });
  }
  confirm(role: BuildRole) {
    const draft = this.draft(role);
    if (!draft || draft.status === 'calculating') return;
    const name = draft.name.trim();
    if (!name || name.length > 120) { this.fieldError[role].set('Build name must contain 1 to 120 characters.'); return; }
    for (const key of variantKeys) {
      if (key === 'passiveTree' && this.available(draft, key).length === 0) continue;
      if (!this.available(draft, key).some(item => String(item.id) === draft.selection[key])) {
        this.fieldError[role].set(`Select a valid ${key}.`);
        return;
      }
    }
    this.fieldError[role].set('');
    const previous = (role === 'current' ? this.state.currentSelection : this.state.targetSelection)();
    const changed = variantKeys.some(key => draft.selection[key] !== previous[key]);
    if (draft.kind === 'edit' && !changed && this.calculationEngine.compatible(this.calculation(role))) {
      if (name !== this.name(role)) this.state.saveName(role, name);
      else this.state.cancelDraft(role);
      return;
    }
    const snapshot = Object.freeze({ build: structuredClone(draft.build), selection: Object.freeze({ ...draft.selection }), name });
    const revision = this.state.nextRevision(role);
    const engineRevision = this.calculationEngine.revision();
    const draftRevision = this.state.draftRevision()[role];
    this.state.setDraftStatus(role, 'calculating');
    (role === 'current' ? this.state.currentCalculating : this.state.targetCalculating).set(true);
    this.active[role] = this.calculationEngine.calculate(snapshot.build, snapshot.selection, snapshot.name).subscribe({
      next: result => {
        if (!this.state.isCurrent(role, revision) || !this.state.isCurrentDraft(role, draftRevision) ||
          engineRevision !== this.calculationEngine.revision()) return;
        (role === 'current' ? this.state.currentCalculating : this.state.targetCalculating).set(false);
        this.state.promote(role, { ...draft, ...snapshot }, result);
      },
      error: error => {
        if (!this.state.isCurrent(role, revision) || !this.state.isCurrentDraft(role, draftRevision) ||
          engineRevision !== this.calculationEngine.revision()) return;
        (role === 'current' ? this.state.currentCalculating : this.state.targetCalculating).set(false);
        const message = error.error?.error || error.message || 'Calculation failed';
        this.state.setDraftStatus(role, 'failed', message);
        this.fieldError[role].set(message);
      }
    });
  }
  select(saved: SavedBuild, role: BuildRole) {
    this.fieldError[role].set('');
    if (this.calculationEngine.compatible(saved.calculation)) this.state.restore(role, saved);
    else this.state.beginDraft(role, { build: saved.build, selection: { ...saved.selection },
      name: saved.name, kind: 'import', status: 'draft' });
  }
}
