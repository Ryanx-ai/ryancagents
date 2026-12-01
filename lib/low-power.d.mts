export const LOW_POWER_KEY:string;
export function parseLowPower(raw:string|null):{enabled:boolean;error:string};
export function activityPollInterval(lowPower:boolean,chatOpen?:boolean):number;
export function historyPollInterval(lowPower:boolean,waitingForReply?:boolean,chatOpen?:boolean):number;
