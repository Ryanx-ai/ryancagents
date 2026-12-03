export const CLOCK_PREFERENCE_KEY:string;
export function displayClockZone(mode:string,deviceZone?:string):string;
export function displayClock(at:number|Date,zone?:string):{time:string;zone:string;label:string};
