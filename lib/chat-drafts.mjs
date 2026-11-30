/** A late send acknowledgement must not erase text edited while it was in flight. */
export function clearSubmittedDraft(drafts,agentId,submittedDraft) {
 if(drafts[agentId]!==submittedDraft)return drafts;
 return {...drafts,[agentId]:''};
}

/** Return null when a transcript cannot fit; the preview must remain available. */
export function appendVoiceDraft(drafts,text) {
 if(typeof text!=='string'||!text.trim())return null;
 const current=drafts.designer||'',next=(current?current+'\n':'')+text;
 return next.length<=4000?{...drafts,designer:next}:null;
}
