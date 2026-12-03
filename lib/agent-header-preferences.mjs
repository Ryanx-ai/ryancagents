export const AGENT_HEADER_PREFIX='ryan-hq-agent-header-v1:';
const validId=id=>typeof id==='string'&&/^[a-z][a-z0-9_-]{0,59}$/.test(id);
export function agentHeaderKey(id){if(!validId(id))throw Error('Invalid agent header preference.');return AGENT_HEADER_PREFIX+id;}
export function parseAgentHeaderPreference(raw){
 if(raw===null||raw==='expanded')return false;
 if(raw==='collapsed')return true;
 throw Error('The saved header preference could not be read. It has been preserved.');
}
export function readAgentHeaderPreference(storage,id){return parseAgentHeaderPreference(storage.getItem(agentHeaderKey(id)));}
export function saveAgentHeaderPreference(storage,id,collapsed){
 if(typeof collapsed!=='boolean')throw Error('Invalid agent header preference.');
 const key=agentHeaderKey(id);
 // Validate before writing so an unreadable/future setting is never replaced.
 parseAgentHeaderPreference(storage.getItem(key));
 storage.setItem(key,collapsed?'collapsed':'expanded');
 return collapsed;
}
