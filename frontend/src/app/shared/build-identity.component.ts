import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Build } from '../core/models';
import { CharacterPortrait } from './character-portrait.component';

@Component({ selector: 'app-build-identity', imports: [CharacterPortrait], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="identity"><app-character-portrait [className]="build().className" [ascendancy]="build().ascendancy" [tone]="tone()"/><div class="identity-text"><strong>{{ name() || 'Unnamed build' }}</strong><span>{{ build().className || 'Class unavailable' }} @if(build().ascendancy){ · {{ build().ascendancy }} }</span><small>{{ build().level ? 'Level ' + build().level : 'Level unavailable' }}</small></div></div>`,
  styles: [`.identity{display:flex;align-items:center;gap:14px;min-width:0}.identity-text{display:grid;gap:4px;min-width:0}.identity-text strong{color:var(--text);font-size:17px;overflow-wrap:anywhere}.identity-text span{color:var(--accent);font-size:13px}.identity-text small{color:var(--muted);font-size:12px}`] })
export class BuildIdentity { build = input.required<Build>(); name = input<string>(); tone = input<'gold' | 'defense'>('gold'); }
