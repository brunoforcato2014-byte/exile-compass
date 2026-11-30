import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { AppState, BuildRole, VariantLists } from '../../core/app-state.service';
import { Build, VariantSelection } from '../../core/models';

type VariantKey = keyof VariantSelection;

@Component({
  selector: 'app-builds',
  imports: [FormsModule],
  templateUrl: './builds.component.html',
  styleUrl: './builds.component.scss'
})
export class BuildsComponent {
  state = inject(AppState);
  private api = inject(ApiService);
  readonly roles: BuildRole[] = ['current', 'target'];
  readonly replacing = { current: signal(false), target: signal(false) };
  readonly text = { current: signal(''), target: signal('') };
  readonly fieldError = { current: signal(''), target: signal('') };

  constructor() {
    for (const role of this.roles) this.state.cancelImport(role);
  }

  build(role: BuildRole) { return (role === 'current' ? this.state.current : this.state.target)(); }
  variants(role: BuildRole) { return (role === 'current' ? this.state.currentVariants : this.state.targetVariants)(); }
  selection(role: BuildRole) { return (role === 'current' ? this.state.currentSelection : this.state.targetSelection)(); }
  calculation(role: BuildRole) { return (role === 'current' ? this.state.currentCalculation : this.state.targetCalculation)(); }
  importing(role: BuildRole) { return (role === 'current' ? this.state.currentImporting : this.state.targetImporting)(); }
  loadingBuild(role: BuildRole) { return (role === 'current' ? this.state.currentLoading : this.state.targetLoading)(); }
  calculating(role: BuildRole) { return (role === 'current' ? this.state.currentCalculating : this.state.targetCalculating)(); }
  format(value: number | undefined) { return value === undefined || value === null ? '—' : new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value); }

  startReplace(role: BuildRole) {
    this.replacing[role].set(true);
    this.text[role].set('');
    this.fieldError[role].set('');
  }

  cancelReplace(role: BuildRole) {
    this.replacing[role].set(false);
    this.text[role].set('');
    this.fieldError[role].set('');
    this.state.cancelImport(role);
  }

  updateText(role: BuildRole, value: string) {
    this.state.cancelImport(role);
    this.text[role].set(value);
  }

  importBuild(value: string, role: BuildRole) {
    const content = value.trim();
    if (!content) { this.fieldError[role].set('Paste a PoB code or XML before importing.'); return; }
    this.fieldError[role].set('');
    const revision = this.state.nextImportRevision(role);
    (role === 'current' ? this.state.currentImporting : this.state.targetImporting).set(true);
    const payload = content.startsWith('eN') || content.startsWith('eJ') ? { code: content } : { xml: content };
    this.api.importBuild(payload).subscribe({
      next: build => {
        if (!this.state.isCurrentImport(role, revision)) return;
        (role === 'current' ? this.state.currentImporting : this.state.targetImporting).set(false);
        this.state.addBuild(build);
        this.state.resetRole(role);
        this.text[role].set('');
        this.replacing[role].set(false);
        this.state.notify('Build imported');
        this.select(build, role);
      },
      error: error => {
        if (!this.state.isCurrentImport(role, revision)) return;
        (role === 'current' ? this.state.currentImporting : this.state.targetImporting).set(false);
        this.fieldError[role].set(error.error?.error || 'Import failed. Check the PoB code or XML.');
      }
    });
  }

  file(event: Event, role: BuildRole) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const revision = this.state.nextImportRevision(role);
    (role === 'current' ? this.state.currentImporting : this.state.targetImporting).set(false);
    const reader = new FileReader();
    reader.onload = () => {
      if (!this.state.isCurrentImport(role, revision)) return;
      this.text[role].set(String(reader.result || ''));
    };
    reader.onerror = () => {
      if (this.state.isCurrentImport(role, revision)) this.fieldError[role].set('Could not read the XML file.');
    };
    reader.readAsText(file);
  }

  select(build: Build, role: BuildRole) {
    this.state.cancelImport(role);
    const revision = this.state.nextRevision(role);
    this.fieldError[role].set('');
    (role === 'current' ? this.state.current : this.state.target).set(build);
    (role === 'current' ? this.state.currentVariants : this.state.targetVariants).set(null);
    (role === 'current' ? this.state.currentSelection : this.state.targetSelection).set({});
    (role === 'current' ? this.state.currentCalculation : this.state.targetCalculation).set(null);
    (role === 'current' ? this.state.currentLoading : this.state.targetLoading).set(true);
    (role === 'current' ? this.state.currentCalculating : this.state.targetCalculating).set(false);
    this.replacing[role].set(false);
    this.api.getBuild(build.id).subscribe({
      next: full => {
        if (!this.state.isCurrent(role, revision)) return;
        (role === 'current' ? this.state.current : this.state.target).set(full);
        this.api.variants(build.id).subscribe({
          next: variants => {
            if (!this.state.isCurrent(role, revision)) return;
            (role === 'current' ? this.state.currentVariants : this.state.targetVariants).set(variants);
            (role === 'current' ? this.state.currentLoading : this.state.targetLoading).set(false);
            this.setSelection(role, this.initialSelection(full.selection, variants));
          },
          error: error => this.failLoad(role, revision, error, 'Failed to load variants')
        });
      },
      error: error => this.failLoad(role, revision, error, 'Failed to load build')
    });
  }

  private initialSelection(selection: VariantSelection | undefined, variants: VariantLists): VariantSelection {
    const valid = (key: VariantKey, list: any[]) => list?.some(item => String(item.id) === selection?.[key]) ? selection?.[key] : undefined;
    return {
      itemSet: valid('itemSet', variants.itemSets),
      skillSet: valid('skillSet', variants.skillSets),
      passiveTree: valid('passiveTree', variants.passiveTreeSpecs),
      configSet: valid('configSet', variants.configSets)
    };
  }

  private failLoad(role: BuildRole, revision: number, error: any, fallback: string) {
    if (!this.state.isCurrent(role, revision)) return;
    (role === 'current' ? this.state.currentLoading : this.state.targetLoading).set(false);
    this.fieldError[role].set(error.error?.error || fallback);
  }

  variantChanged(role: BuildRole, key: VariantKey, value: string) {
    const selection = { ...this.selection(role), [key]: value || undefined };
    (role === 'current' ? this.state.currentSelection : this.state.targetSelection).set(selection);
    this.calculate(role);
  }

  private setSelection(role: BuildRole, selection: VariantSelection) {
    (role === 'current' ? this.state.currentSelection : this.state.targetSelection).set({ ...selection });
    this.calculate(role);
  }

  calculate(role: BuildRole) {
    const build = this.build(role);
    if (!build) return;
    const revision = this.state.nextRevision(role);
    (role === 'current' ? this.state.currentCalculation : this.state.targetCalculation).set(null);
    (role === 'current' ? this.state.currentCalculating : this.state.targetCalculating).set(true);
    this.api.calculate(build, this.selection(role)).subscribe({
      next: result => {
        if (!this.state.isCurrent(role, revision)) return;
        (role === 'current' ? this.state.currentCalculation : this.state.targetCalculation).set(result);
        (role === 'current' ? this.state.currentCalculating : this.state.targetCalculating).set(false);
      },
      error: error => {
        if (!this.state.isCurrent(role, revision)) return;
        (role === 'current' ? this.state.currentCalculating : this.state.targetCalculating).set(false);
        this.fieldError[role].set(error.error?.error || 'Calculation failed');
      }
    });
  }
}
