export const BOARD_COLLAPSED_KEY='ryan-hq-board-collapsed-v1';
export const BOARD_HEIGHT_KEY='ryan-hq-board-height-v1';
export const BOARD_TABS_KEY='ryan-hq-board-tabs-v1';
export const BOARD_TABS=['calendar','opportunities','tasks'];
export function boardTabOrder(raw){
 try{const value=JSON.parse(raw);if(Array.isArray(value)&&value.length===BOARD_TABS.length&&new Set(value).size===BOARD_TABS.length&&value.every(id=>BOARD_TABS.includes(id)))return value;}catch{}
 return [...BOARD_TABS];
}
export function moveBoardTab(order,id,target){
 if(!order.includes(id)||!Number.isInteger(target)||target<0||target>=order.length)return [...order];
 const result=order.filter(value=>value!==id);result.splice(target,0,id);return result;
}

// Keep the original compact height, then allow growth above the bottom dock.
export function boardHeightBounds(width,height){
 const compact=width<=1250||height<=650;
 const short=height<=650,landscape=width<=600&&height<=500;
 const top=landscape?140:short?85:compact?160:88;
 const available=Math.max(80,height-top-(compact&&!short?150:short?85:110));
 const original=landscape?height-225:short?Math.max(130,height-180):compact?Math.min(340,height-310):Math.max(220,Math.min(300,height*.375-100));
 return {min:Math.round(Math.min(available,Math.max(80,original))),max:Math.round(available),top,compact};
}
export function clampBoardHeight(value,bounds){
 return Math.round(Math.max(bounds.min,Math.min(bounds.max,Number.isFinite(value)?value:bounds.min)));
}
export function savedBoardHeight(value){
 const number=Number(value);return value!==null&&Number.isFinite(number)&&number>=80&&number<=10000?number:null;
}
