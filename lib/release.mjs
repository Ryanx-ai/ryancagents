// Advance only for a named release/rework. Routine fixes keep this version:
// deployment hashes deliberately do not trigger update prompts or reloads.
export const OFFICE_RELEASE='1.0.1';
export const RELEASE_HEADER='x-hq-release';
export function newerRelease(candidate,current=OFFICE_RELEASE){
 if(typeof candidate!=='string'||!/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(candidate))return false;
 const next=candidate.split('.').map(Number),old=current.split('.').map(Number);
 for(let i=0;i<3;i++){if(next[i]!==old[i])return next[i]>old[i];}
 return false;
}
