import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Build, Calculation, Comparison, ImportResult, RecommendationResult, SimulationResult, VariantSelection } from './models';
@Injectable({providedIn:'root'}) export class ApiService { private http=inject(HttpClient);
 health():Observable<unknown>{return this.http.get('/api/health');}
 importBuild(payload:{xml?:string;code?:string}):Observable<ImportResult>{return this.http.post<ImportResult>('/api/builds/import',payload)}
 getBuild(id:string):Observable<Build>{return this.http.get<Build>(`/api/builds/${id}`)}
 variants(id:string):Observable<any>{return this.http.get(`/api/builds/${id}/variants`)}
 calculate(build:Build, selection?:VariantSelection, name?:string):Observable<Calculation>{return this.http.post<Calculation>('/api/calculations',{xml:build.rawXml,selections:selection??build.selection,name:name??'Exile Compass'})}
 compare(current:Build,target:Build,currentSelection?:VariantSelection,targetSelection?:VariantSelection):Observable<Comparison>{return this.http.post<Comparison>('/api/builds/compare',{currentBuildId:current.id,targetBuildId:target.id,currentSelection,targetSelection,mode:'calculated'})}
 simulate(build:Build,selection:VariantSelection,operations:any[]):Observable<SimulationResult>{return this.http.post<SimulationResult>('/api/simulations',{buildId:build.id,selection,operations})}
 recommendationJob(input:any):Observable<{id:string}>{return this.http.post<{id:string}>('/api/recommendations/jobs',input)}
 job(id:string):Observable<any>{return this.http.get(`/api/recommendations/jobs/${id}`)} cancelJob(id:string):Observable<any>{return this.http.post(`/api/recommendations/jobs/${id}/cancel`,{})}
}
