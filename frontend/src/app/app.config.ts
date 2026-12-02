import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { throwError } from 'rxjs';
import { standaloneMode } from './core/runtime-mode';

import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttpClient(withInterceptors([(request, next) =>
      standaloneMode() && new URL(request.url, location.origin).pathname.startsWith('/api/')
        ? throwError(() => new Error('This feature requires the server mode.')) : next(request)]))
  ]
};
