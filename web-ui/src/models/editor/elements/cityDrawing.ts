import { cargoLabel, cargos, type CitySite } from "@domain/cityEconomy";
import type { IndustryElement } from "./IndustryElement";

export function stockColor(ratio:number, outgoing:boolean) {
  const critical = outgoing ? ratio >= .8 : ratio < .3;
  const warning = outgoing ? ratio >= .65 : ratio < .5;
  return critical ? "#ff826d" : warning ? "#ffcf63" : "#6ce2b3";
}

// Local coordinates are a 60 x 54 tile. Draw directly into the rotated layout.
function illustration(ctx:CanvasRenderingContext2D, product:CitySite["product"], phase:number) {
  const rect=(x:number,y:number,w:number,h:number,c:string)=>{
    ctx.fillStyle=c; ctx.fillRect(x,y,w,h);
  };
  const poly=(c:string,...points:number[])=>{
    ctx.fillStyle=c; ctx.beginPath(); ctx.moveTo(points[0]!,points[1]!);
    for(let i=2;i<points.length;i+=2) ctx.lineTo(points[i]!,points[i+1]!);
    ctx.closePath(); ctx.fill();
  };
  const oval=(x:number,y:number,w:number,h:number,c:string)=>{
    ctx.fillStyle=c; ctx.beginPath(); ctx.ellipse(x,y,w,h,0,0,2*Math.PI); ctx.fill();
  };
  const light="#eff5ed", shade="#758fa4", dark="#203950", gold="#ffbf52";
  const tank=(x:number,y:number,r:number,h:number)=>{
    oval(x,y+h,r,r*.3,shade);
    rect(x-r,y,r*2,h,shade); rect(x-r+1,y,r,h,"#c6dcdf");
    rect(x-r+3,y,2,h,light); oval(x,y,r,r*.34,light);
  };
  poly("#122b4190",1,41,28,30,59,40,31,53);
  if(product==="Food"){
    tank(14,17,9,21); tank(29,12,8,22);
    poly(gold,5,17,14,9,23,17); poly(gold,21,12,29,5,37,12);
    poly("#e3bd75",18,32,31,22,44,32,44,47,18,47);
    poly("#98704c",44,32,56,27,56,42,44,47);
    poly("#ff8052",31,22,43,17,57,27,44,33);
    rect(26,35,10,12,dark); rect(28,36,2,10,shade);
  } else if(product==="Goods"){
    for(const x of [33,45]){
      rect(x,16,7,23,"#da7252"); rect(x,20,7,4,light);
      rect(x-1,15,9,3,dark);
      for(let i=0;i<3;i++){
        const f=(phase/4+i/3)%1;
        oval(x+3+f*6,13-10*f,2+f*2,2+f,"rgba(239,246,255,"+(.8-f*.7)+")");
      }
    }
    poly("#a8c6df",5,47,5,30,18,22,18,30,31,22,31,30,44,22,44,47);
    poly(shade,44,22,56,28,56,41,44,47);
    for(const x of [9,21,33]){rect(x,33,7,6,dark);rect(x+1,34,5,3,gold);}
    rect(6,43,37,4,"#51759b");
  } else if(product==="Fuel"){
    rect(8,21,43,4,gold);
    for(const x of [12,26]){
      tank(x,10,5,29);
      for(const y of [15,25,34]) rect(x-6,y,12,3,"#df6d42");
      oval(x,5,2,2,Math.cos(phase*3)>0 ? "#fff6a6" : "#fc624c");
    }
    tank(41,32,15,12); rect(26,36,30,4,"#ff9048");
    rect(38,25,6,6,dark);
  } else {
    rect(9,9,5,35,gold); rect(48,9,5,35,gold); rect(5,6,52,5,gold);
    const hook=27+Math.sin(phase)*11;
    rect(hook,10,1,9,dark); rect(hook-8,19,17,8,"#ff9751");
    for(const [x,y,c] of [[4,37,"#1bb29d"],[30,37,"#6fa5fa"],[4,28,"#ee7758"]] as const){
      rect(x,y,24,8,c);
      for(let j=3;j<24;j+=4) rect(x+j,y+1,1,6,"#102d4955");
    }
  }
}

export function drawCity(ctx:CanvasRenderingContext2D, city:IndustryElement, width:number,height:number,scale:number) {
  const town=city.liveTown, product=city.profile!.product;
  const terminal=product==="terminal";
  const small=city.cityZoom && width*scale<85;
  const detailed=!small && (!city.cityZoom || width*scale>=165);
  const compact=city.cardSize==="compact";
  const h=compact?60:120;
  const now=Date.now();
  const phase=city.animating ? (now%24000)*Math.PI/4000 : 0;
  ctx.save();
  ctx.translate(-width/2,-height/2);
  ctx.scale(width/180,height/h);
  ctx.beginPath(); ctx.roundRect(5,5,170,h-10,7); ctx.clip();
  const text=(s:string,x:number,y:number,size:number,max:number,align:CanvasTextAlign="left")=>{
    ctx.fillStyle=city.fg; ctx.font="bold "+size+"px sans-serif";
    ctx.textAlign=align; ctx.textBaseline="middle"; ctx.fillText(s,x,y,max);
  };
  const art=city.cityArt ? (small || !city.cityStocks ? 50 : compact ? 26 : 54) : 0;
  if(art){
    ctx.save(); ctx.translate(8,small || !city.cityStocks ? (h-art*.9)/2 : 5);
    ctx.scale(art/60,art/60); illustration(ctx,product,phase); ctx.restore();
  }
  const left=art+11;
  const due=Math.min(...Object.values(town?.deadlines ?? {}));
  const alert=Number.isFinite(due);
  const simple=small || !city.cityStocks;
  text(city.name,left,simple?h/2:compact?17:20,simple?20:16,168-left-(simple && alert?16:0));
  if(simple && alert && city.cityStocks) text("!",161,h/2,22,10);
  if(!simple){
    const showMood=town && !terminal && city.cityMood;
    const inbound=city.cityInbound ? city.inbound : {};
    const seconds=Math.max(0,due-city.gameSeconds);
    const timer=alert ? Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0") : "";
    const status=[showMood ? "☺ "+town.satisfaction+"%" : "",timer && "◷ "+timer].filter(Boolean).join("   ");
    const flash=city.animating && now<city.flashUntil ? city.flash : "";
    if(!compact) text(flash || status,left,41,14,166-left);
    const goods=cargos.filter(c=>terminal || !town || town.stock[c]!==undefined);
    goods.forEach((c,i)=>{
      const outgoing=product===c, n=town?.stock[c], cap=town?.site.capacity ?? 1;
      const ratio=terminal?1:(n??0)/cap;
      const extra=inbound[c] ? " +"+inbound[c] : "";
      const value=(terminal?"∞":n===undefined?"–":String(n)+(detailed && !compact?"/"+cap:""))+extra;
      const label=cargoLabel(c,terminal?"both":outgoing?"out":"in");
      const w=compact ? 154/goods.length : 156;
      const x=compact ? 12+i*162/goods.length : 12;
      const y=compact?46:58+i*18;
      if(compact){
        text(label[0]+(terminal?"↔":outgoing?"→":"←")+" "+value,x,36,12,w);
      } else {
        text(label,x,y+5,13,87);
        text(value,167,y+5,13,65,"right");
      }
      ctx.fillStyle="#0a182eaa"; ctx.fillRect(x,y+(compact?0:12),w,4);
      ctx.save();
      if(town?.deadlines[c]) ctx.globalAlpha*=.85+.15*Math.cos(phase*4);
      ctx.fillStyle=terminal?"#c5b8ff":stockColor(ratio,outgoing);
      ctx.fillRect(x,y+(compact?0:12),w*ratio,4); ctx.restore();
    });
  }
  ctx.restore();
  if(alert && city.cityStocks){
    ctx.beginPath(); ctx.roundRect(-width/2+3,-height/2+3,width-6,height-6,5);
    ctx.strokeStyle="#ff926b";ctx.lineWidth=2;ctx.stroke();
  }
}
