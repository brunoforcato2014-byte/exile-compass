import { Component, input } from '@angular/core';
@Component({selector:'app-error-state',standalone:true,template:`<div class="error-state">{{message()}}</div>`}) export class ErrorState { message=input('Something went wrong') }
