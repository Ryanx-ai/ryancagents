export const AGENT_HEADER_PREFIX:string;
type PreferenceStorage={getItem:(key:string)=>string|null;setItem:(key:string,value:string)=>void};
export function agentHeaderKey(id:string):string;
export function parseAgentHeaderPreference(raw:string|null):boolean;
export function readAgentHeaderPreference(storage:Pick<PreferenceStorage,'getItem'>,id:string):boolean;
export function saveAgentHeaderPreference(storage:PreferenceStorage,id:string,collapsed:boolean):boolean;
