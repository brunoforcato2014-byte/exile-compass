import { Injectable, computed, signal } from '@angular/core';
import { Build, Calculation, VariantSelection } from './models';

export type BuildRole = 'current' | 'target';
export type VariantLists = { itemSets: any[]; skillSets: any[]; passiveTreeSpecs: any[]; configSets: any[] };
export type Notification = { id: number; message: string; kind: 'error' | 'success' };

@Injectable({ providedIn: 'root' })
export class AppState {
  builds = signal<Build[]>([]);
  current = signal<Build | null>(null);
  target = signal<Build | null>(null);
  currentSelection = signal<VariantSelection>({});
  targetSelection = signal<VariantSelection>({});
  currentVariants = signal<VariantLists | null>(null);
  targetVariants = signal<VariantLists | null>(null);
  currentCalculation = signal<Calculation | null>(null);
  targetCalculation = signal<Calculation | null>(null);
  currentLoading = signal(false);
  targetLoading = signal(false);
  currentImporting = signal(false);
  targetImporting = signal(false);
  currentCalculating = signal(false);
  targetCalculating = signal(false);
  loading = computed(() => this.currentLoading() || this.targetLoading() || this.currentImporting() || this.targetImporting() || this.currentCalculating() || this.targetCalculating());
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

  resetRole(role: BuildRole) {
    this.nextRevision(role);
    (role === 'current' ? this.current : this.target).set(null);
    (role === 'current' ? this.currentVariants : this.targetVariants).set(null);
    (role === 'current' ? this.currentSelection : this.targetSelection).set({});
    (role === 'current' ? this.currentCalculation : this.targetCalculation).set(null);
    (role === 'current' ? this.currentLoading : this.targetLoading).set(false);
    (role === 'current' ? this.currentCalculating : this.targetCalculating).set(false);
  }

  addBuild(build: Build) {
    this.builds.update(builds => [...builds.filter(item => item.id !== build.id), build]);
  }

  invalidateDerived(role?: BuildRole) {
    if (!role || role === 'current') this.currentCalculation.set(null);
    if (!role || role === 'target') this.targetCalculation.set(null);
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
