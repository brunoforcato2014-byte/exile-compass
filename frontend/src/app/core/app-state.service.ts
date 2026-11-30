import { Injectable, computed, signal } from '@angular/core';
import { Build, BuildDraft, Calculation, SavedBuild, VariantSelection } from './models';

export type BuildRole = 'current' | 'target';
export type VariantLists = { itemSets: any[]; skillSets: any[]; passiveTreeSpecs: any[]; configSets: any[] };
export type Notification = { id: number; message: string; kind: 'error' | 'success' };

@Injectable({ providedIn: 'root' })
export class AppState {
  builds = signal<SavedBuild[]>([]);
  current = signal<Build | null>(null);
  target = signal<Build | null>(null);
  currentSelection = signal<VariantSelection>({});
  targetSelection = signal<VariantSelection>({});
  currentVariants = signal<VariantLists | null>(null);
  targetVariants = signal<VariantLists | null>(null);
  currentCalculation = signal<Calculation | null>(null);
  targetCalculation = signal<Calculation | null>(null);
  currentName = signal('');
  targetName = signal('');
  currentConfigurationId = signal<string | null>(null);
  targetConfigurationId = signal<string | null>(null);
  currentDraft = signal<BuildDraft | null>(null);
  targetDraft = signal<BuildDraft | null>(null);
  currentStage = signal<'import'|'configure'|'confirmed'>('import');
  targetStage = signal<'import'|'configure'|'confirmed'>('import');
  currentText = signal('');
  targetText = signal('');
  draftRevision = signal({ current: 0, target: 0 });
  currentImporting = signal(false);
  targetImporting = signal(false);
  currentCalculating = signal(false);
  targetCalculating = signal(false);
  loading = computed(() => !this.currentCalculation() && this.currentCalculating());
  error = signal('');
  notice = signal('');
  notifications = signal<Notification[]>([]);
  hasBuilds = computed(() => this.builds().length > 0);
  contextRevision = signal({ current: 0, target: 0 });
  importRevision = signal({ current: 0, target: 0 });
  private notificationId = 0;

  nextRevision(role: BuildRole) {
    const next = this.contextRevision()[role] + 1;
    this.contextRevision.update(value => ({ ...value, [role]: next }));
    return next;
  }

  isCurrent(role: BuildRole, revision: number) {
    return this.contextRevision()[role] === revision;
  }

  nextDraftRevision(role: BuildRole) {
    const next = this.draftRevision()[role] + 1;
    this.draftRevision.update(value => ({ ...value, [role]: next }));
    return next;
  }

  isCurrentDraft(role: BuildRole, revision: number) {
    return this.draftRevision()[role] === revision;
  }

  draft(role: BuildRole) { return (role === 'current' ? this.currentDraft : this.targetDraft)(); }

  beginDraft(role: BuildRole, draft: BuildDraft) {
    this.nextRevision(role);
    this.nextDraftRevision(role);
    (role === 'current' ? this.currentCalculating : this.targetCalculating).set(false);
    (role === 'current' ? this.currentDraft : this.targetDraft).set(draft);
    (role === 'current' ? this.currentStage : this.targetStage).set('configure');
  }

  updateDraft(role: BuildRole, change: Partial<Pick<BuildDraft, 'name'|'selection'>>) {
    const current = this.draft(role);
    if (!current) return;
    this.nextRevision(role);
    this.nextDraftRevision(role);
    (role === 'current' ? this.currentCalculating : this.targetCalculating).set(false);
    (role === 'current' ? this.currentDraft : this.targetDraft).set({ ...current, ...change, status: 'draft', error: undefined });
  }

  setDraftStatus(role: BuildRole, status: BuildDraft['status'], error?: string) {
    const current = this.draft(role);
    if (current) (role === 'current' ? this.currentDraft : this.targetDraft).set({ ...current, status, error });
  }

  beginEdit(role: BuildRole) {
    const build = (role === 'current' ? this.current : this.target)();
    if (!build) return;
    this.beginDraft(role, { build, name: (role === 'current' ? this.currentName : this.targetName)(), selection: { ...(role === 'current' ? this.currentSelection : this.targetSelection)() }, kind: 'edit', status: 'draft' });
  }

  beginReplace(role: BuildRole) {
    this.cancelImport(role);
    this.nextRevision(role);
    this.nextDraftRevision(role);
    (role === 'current' ? this.currentCalculating : this.targetCalculating).set(false);
    (role === 'current' ? this.currentDraft : this.targetDraft).set(null);
    (role === 'current' ? this.currentStage : this.targetStage).set('import');
    (role === 'current' ? this.currentText : this.targetText).set('');
  }

  cancelDraft(role: BuildRole) {
    this.cancelImport(role);
    this.nextRevision(role);
    this.nextDraftRevision(role);
    (role === 'current' ? this.currentCalculating : this.targetCalculating).set(false);
    (role === 'current' ? this.currentDraft : this.targetDraft).set(null);
    (role === 'current' ? this.currentStage : this.targetStage).set((role === 'current' ? this.current : this.target)() ? 'confirmed' : 'import');
  }

  promote(role: BuildRole, draft: BuildDraft, calculation: Calculation) {
    this.nextRevision(role);
    this.nextDraftRevision(role);
    const saved: SavedBuild = { id: crypto.randomUUID(), build: draft.build, name: draft.name.trim(), selection: { ...draft.selection }, calculation };
    this.builds.update(items => [...items, saved]);
    (role === 'current' ? this.current : this.target).set(draft.build);
    (role === 'current' ? this.currentSelection : this.targetSelection).set({ ...draft.selection });
    (role === 'current' ? this.currentVariants : this.targetVariants).set({ itemSets: draft.build.itemSets ?? [], skillSets: draft.build.skillSets ?? [], passiveTreeSpecs: draft.build.passiveTreeSpecs ?? [], configSets: draft.build.configSets ?? [] });
    (role === 'current' ? this.currentCalculation : this.targetCalculation).set(calculation);
    (role === 'current' ? this.currentName : this.targetName).set(saved.name);
    (role === 'current' ? this.currentConfigurationId : this.targetConfigurationId).set(saved.id);
    (role === 'current' ? this.currentDraft : this.targetDraft).set(null);
    (role === 'current' ? this.currentStage : this.targetStage).set('confirmed');
  }

  saveName(role: BuildRole, name: string) {
    const id = (role === 'current' ? this.currentConfigurationId : this.targetConfigurationId)();
    const normalized = name.trim();
    if (id && this.currentConfigurationId() === id) this.currentName.set(normalized);
    if (id && this.targetConfigurationId() === id) this.targetName.set(normalized);
    if (!id) (role === 'current' ? this.currentName : this.targetName).set(normalized);
    if (id) this.builds.update(items => items.map(item => item.id === id ? { ...item, name: normalized } : item));
    this.cancelDraft(role);
  }

  restore(role: BuildRole, saved: SavedBuild) {
    this.cancelDraft(role);
    (role === 'current' ? this.current : this.target).set(saved.build);
    (role === 'current' ? this.currentSelection : this.targetSelection).set({ ...saved.selection });
    (role === 'current' ? this.currentVariants : this.targetVariants).set({ itemSets: saved.build.itemSets ?? [], skillSets: saved.build.skillSets ?? [], passiveTreeSpecs: saved.build.passiveTreeSpecs ?? [], configSets: saved.build.configSets ?? [] });
    (role === 'current' ? this.currentCalculation : this.targetCalculation).set(saved.calculation);
    (role === 'current' ? this.currentName : this.targetName).set(saved.name);
    (role === 'current' ? this.currentConfigurationId : this.targetConfigurationId).set(saved.id);
    (role === 'current' ? this.currentStage : this.targetStage).set('confirmed');
  }

  nextImportRevision(role: BuildRole) {
    const next = this.importRevision()[role] + 1;
    this.importRevision.update(value => ({ ...value, [role]: next }));
    return next;
  }

  isCurrentImport(role: BuildRole, revision: number) {
    return this.importRevision()[role] === revision;
  }

  cancelImport(role: BuildRole) {
    this.nextImportRevision(role);
    (role === 'current' ? this.currentImporting : this.targetImporting).set(false);
  }

  notify(message: string, kind: Notification['kind'] = 'success') {
    const id = ++this.notificationId;
    this.notifications.update(items => [...items, { id, message, kind }]);
    setTimeout(() => this.dismissNotification(id), 6000);
  }

  dismissNotification(id: number) {
    this.notifications.update(items => items.filter(item => item.id !== id));
  }

  setError(message: string) {
    this.error.set(message);
    this.notify(message, 'error');
  }
}
