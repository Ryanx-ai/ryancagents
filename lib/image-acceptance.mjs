import {sameAttachments,validateMessageAttachments} from './image-attachments.mjs';
// An authenticated history item is an acceptance receipt, even if POST's reply
// was lost. Compare the images separately from text: a changed unsent caption
// must survive acceptance of an earlier caption under the same message ID.
export function imageAcceptance({message,draftId,attachments,submission,draft}){
 try{
  if(!draftId||message?.id!==draftId||message.agentId!=='designer'||typeof message.prompt!=='string'||!Array.isArray(attachments)||!attachments.length)return null;
  const accepted=validateMessageAttachments(message.attachments,draftId,'designer');
  if(!sameAttachments(accepted,attachments))return null;
  const clearDraft=submission?.id===draftId&&submission.prompt===message.prompt&&submission.draft===draft&&sameAttachments(submission.attachments,accepted);
  return {id:draftId,clearDraft};
 }catch{return null;}
}
