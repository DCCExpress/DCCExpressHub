import {defaultColors} from "@domain/shunting";

export function ink(hex:string){
  const [r=0,g=0,b=0]=[1,3,5].map(i=>{
    const v=parseInt(hex.slice(i,i+2),16)/255;
    return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
  });
  return .2126*r+.7152*g+.0722*b>.179?"#101010":"white";
}

export const wagonLetter=(id:number)=>"ABCDEFGH"[id-1];

export function Wagons({items,size,colors=defaultColors}:{colors?:string[]|undefined;items:number[];size:number}){
  return <div className="puzzle-wagons">{Array.from({length:size},(_,i)=>{
    const id=items[i];
    return <span key={i} style={id?{background:colors[id-1],color:ink(colors[id-1]??'#ffffff')}:{}}>{id ? wagonLetter(id) : null}</span>;
  })}</div>;
}
