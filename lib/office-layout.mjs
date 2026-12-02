import layout from '../art/blender/cosy-layout.json' with {type:'json'};
export const officeLayout=layout;
export const officePlaces=Object.fromEntries([...layout.desks.filter(d=>d.agent).map(d=>[d.agent,{home:d.x/11,floor:d.floor}]),...Object.entries(layout.standing).map(([id,p])=>[id,{home:p.x/11,floor:p.floor}]),['jenn',{home:layout.jenn.x/11,floor:layout.jenn.floor}]]);
