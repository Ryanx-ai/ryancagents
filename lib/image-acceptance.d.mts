import type {ImageAttachment} from './image-attachments.mjs';
export interface ImageSubmission {id:string;draft:string;prompt:string;attachments:ImageAttachment[]}
export function imageAcceptance(input:{message:unknown;draftId:string|null;attachments:ImageAttachment[];submission:ImageSubmission|null;draft:string}):{id:string;clearDraft:boolean}|null;
