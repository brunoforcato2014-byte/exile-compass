import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';
import { ApiService } from './api.service';
import { Build, Calculation, VariantSelection } from './models';

@Injectable({ providedIn: 'root' })
export class ServerCalculationEngine {
  private readonly api = inject(ApiService);

  calculate(build: Build, selection: VariantSelection, name: string): Observable<Calculation> {
    return this.api.calculate(build, selection, name).pipe(map(result => ({ ...result,
      engine: { ...result.engine, strategy: 'server' as const, accuracy: 'legacy' as const,
        cacheIdentity: `server:${result.engine?.version ?? 'unknown'}:legacy` } })));
  }
}
