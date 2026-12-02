import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppState } from '../../core/app-state.service';
import { StatCard } from '../../shared/stat-card.component';
import { LoadingState } from '../../shared/loading-state.component';
import { BuildIdentity } from '../../shared/build-identity.component';
import { GameLoadout } from './game-loadout.component';
@Component({selector:'app-dashboard', imports:[RouterLink,StatCard,LoadingState,BuildIdentity,GameLoadout], templateUrl:'./dashboard.component.html', styleUrl:'./dashboard.component.scss'})
export class DashboardComponent {
 state=inject(AppState);
 primaryMetrics=[{key:'CombinedDPS',label:'Combined DPS',hint:'Total damage per second'},{key:'TotalEHP',label:'Effective HP',hint:'Effective hit pool'},{key:'Life',label:'Life',hint:'Maximum life'},{key:'Armour',label:'Armour',hint:'Physical mitigation'}];
 groups=[{title:'Accuracy & critical',metrics:[{key:'HitChance',label:'Hit chance'},{key:'CritChance',label:'Critical strike'}]},{title:'Resistances',metrics:[{key:'FireResist',label:'Fire resistance'},{key:'ColdResist',label:'Cold resistance'},{key:'LightningResist',label:'Lightning resistance'},{key:'ChaosResist',label:'Chaos resistance'}]},{title:'Defences & resources',metrics:[{key:'MaximumHitTaken',label:'Maximum hit taken'},{key:'EffectiveBlockChance',label:'Block chance'},{key:'Mana',label:'Mana'},{key:'EnergyShield',label:'Energy shield'}]}];
 has(key:string, metrics:Record<string,number>){return Object.prototype.hasOwnProperty.call(metrics,key)&&metrics[key]!==null&&metrics[key]!==undefined;}
 format(key:string,value:number|undefined){if(value===undefined||value===null)return 'Unavailable'; const percent=['HitChance','CritChance','FireResist','ColdResist','LightningResist','ChaosResist','EffectiveBlockChance'].includes(key); return percent?`${new Intl.NumberFormat('en-US',{maximumFractionDigits:1}).format(value)}%`:new Intl.NumberFormat('en-US',{maximumFractionDigits:0}).format(value);}
}
