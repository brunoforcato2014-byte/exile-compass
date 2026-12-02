import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-character-portrait', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="portrait" [class]="'portrait ' + tone()" role="img" [attr.aria-label]="label()"><span class="sigil" aria-hidden="true">{{ sigil() }}</span><span class="portrait-class">{{ className() || '?' }}</span></div>`,
  styles: [`.portrait{position:relative;display:grid;place-items:center;overflow:hidden;width:76px;height:76px;flex:none;border:1px solid rgba(197,165,106,.5);border-radius:10px;background:radial-gradient(circle at 50% 15%,rgba(197,165,106,.24),transparent 60%),linear-gradient(145deg,#252a31,#10141b);box-shadow:inset 0 0 22px #080b10;color:var(--accent)}.portrait::before{content:'';position:absolute;width:58px;height:58px;border:1px solid currentColor;opacity:.3;transform:rotate(45deg)}.portrait.defense{color:var(--defense);border-color:rgba(131,175,218,.5);background:radial-gradient(circle at 50% 15%,rgba(131,175,218,.2),transparent 60%),linear-gradient(145deg,#252a31,#10141b)}.sigil{font-family:Georgia,serif;font-size:38px;line-height:1;text-shadow:0 2px 16px currentColor}.portrait-class{position:absolute;bottom:4px;font-size:8px;letter-spacing:.09em;text-transform:uppercase;color:var(--text);max-width:90%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`]
})
export class CharacterPortrait {
  className = input<string>(); ascendancy = input<string>(); tone = input<'gold' | 'defense'>('gold');
  label = computed(() => [this.className(), this.ascendancy()].filter(Boolean).join(', ') || 'Class unavailable');
  sigil = computed(() => ({ Marauder: 'M', Ranger: 'R', Witch: 'W', Duelist: 'D', Templar: 'T', Shadow: 'S', Scion: 'S' })[this.className() as 'Marauder'] ?? '?');
}
