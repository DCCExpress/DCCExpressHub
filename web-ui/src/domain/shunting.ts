export const capacities = [5,3,3] as const;
export type Puzzle = {
  startedAt?:number; finishedAt?:number;
  pulls?:number; colors?:string[]; loco:number; tracks:number[]; rows:number[][]; train:number[]; target:number[]; moves:number
};

export const defaultColors=["#9a5706","#2461ae","#865235","#bf4a15","#ac2735","#7647ac","#11745b","#506177"];

export function newPuzzle(loco:number,tracks:number[],count=8,colors=defaultColors):Puzzle {
  if(!Number.isInteger(count) || count<3 || count>8) throw new RangeError("Expected 3–8 wagons");
  const target=Array.from({length:count},(_,i)=>i+1);
  const a=Math.ceil(count/3), b=a+Math.ceil((count-a)/2);
  const rows=[target.slice(0,a),target.slice(a,b),target.slice(b)];
  return startRound({loco,tracks,rows,colors,train:[]});
}

type Start = Pick<Puzzle,"loco"|"tracks"|"rows"|"colors"|"train"> & {target?:number[]};
function goalsFor({rows,train}:Start){
  const ids=[...rows.flat(),...train];
  if(rows.length!==3 || rows.some((r,i)=>r.length>capacities[i]!) || train.length>3 ||
    ids.length<3 || ids.length>8 || new Set(ids).size!==ids.length ||
    ids.some(id=>!Number.isInteger(id)||id<1||id>8)) throw new RangeError("Invalid wagon layout");
  // For a mid-game restart, find a legal way to detach the train in the
  // search only. The physical starting position remains untouched.
  const seed=rows.map(row=>row.slice());
  const attached=train.slice();
  for(const [i,row] of seed.entries()){
    const n=Math.min(attached.length,capacities[i]!-row.length);
    if(n) row.unshift(...attached.splice(-n));
  }
  return reachableGoals(seed,Math.min(ids.length,5));
}

export function saveSetup(old:Puzzle|null,setup:Omit<Start,"target">):Puzzle {
  const {rows,train}=setup;
  const same=old && JSON.stringify([...old.rows,old.train])===JSON.stringify([...rows,train]);
  if(old && (same || (!ended(old) && goalsFor(setup).includes(old.target.join("")) &&
    (train.length>0 || rows[0]!.join("")!==old.target.join(""))))) return {...old,...setup};
  // A saved layout without a playable target waits for an explicit start.
  return {...setup,target:[],moves:0,pulls:0};
}

export function startRound(start:Start,now=Date.now()):Puzzle {
  const {loco,tracks,rows,train,colors=defaultColors}=start;
  const goals=goalsFor(start).filter(g=>g!==rows[0]!.join(""));
  const fresh=goals.filter(g=>g!==start.target?.join(""));
  const choices=fresh.length?fresh:goals;
  if(!choices.length) throw new RangeError("No alternative goal");
  const goal=choices[Math.floor(Math.random()*choices.length)]!;
  return {loco,tracks:[...tracks],rows:rows.map(r=>[...r]),colors:[...colors],train:[...train],
    pulls:0,target:goal.split("").map(Number),moves:0,startedAt:now};
}

export function elapsed(p:Puzzle,now=Date.now()){
  return p.startedAt===undefined ? 0 : Math.max(0,Math.floor(((p.finishedAt??now)-p.startedAt)/1000));
}

// Each digit identifies one wagon. A complete move transfers a prefix between
// sidings via the headshunt, preserving its order and leaving the loco empty.
export function reachableGoals(start:number[][],length:number){
  const seen=new Set([start.map(row=>row.join("")).join("/")]);
  const goals=new Set<string>();
  for(const key of seen){
    const rows=key.split("/");
    if(rows[0]!.length===length) goals.add(rows[0]!);
    rows.forEach((source,i)=>rows.forEach((dest,j)=>{
      if(i===j) return;
      const limit=Math.min(3,source.length,capacities[j]!-dest.length);
      for(let n=1;n<=limit;n++){
        const next=rows.slice();
        next[i]=source.slice(n);
        next[j]=source.slice(0,n)+dest;
        seen.add(next.join("/"));
      }
    }));
  }
  return [...goals];
}

export function solved(p:Puzzle){
  return p.target.length>0 && p.train.length===0 && p.target.every((n,i)=>p.rows[0]?.[i]===n);
}

export function ended(p:Puzzle){
  return p.finishedAt!==undefined || solved(p);
}

export function finishRound(p:Puzzle,now=Date.now()):Puzzle {
  return !p.target.length || ended(p) ? p : {...p,finishedAt:now};
}

// Sidings run from the turnout to the buffer stop. The train runs from the loco outwards.
export function shunt(p:Puzzle,block:number,count:number,take:boolean):Puzzle {
  const i=p.tracks.indexOf(block);
  const row=p.rows[i], capacity=capacities[i];
  if(!p.target.length || !row || !capacity || !Number.isInteger(count) || count<1 || ended(p)) return p;
  if(take ? count>row.length || p.train.length+count>3 :
    count>p.train.length || count+row.length>capacity) return p;
  const rows=p.rows.slice();
  rows[i]=take ? row.slice(count) : [...p.train.slice(-count),...row];
  const train=take ? [...p.train,...row.slice(0,count)] : p.train.slice(0,-count);
  const next={...p,rows,train,moves:p.moves+1};
  if(solved(next)) next.finishedAt=Date.now();
  return next;
}

export function countPull(p:Puzzle,previous:number,current:number):Puzzle {
  if(!p.target.length || ended(p) || current!==p.tracks[3] || !p.tracks.slice(0,3).includes(previous)) return p;
  return {...p,pulls:(p.pulls??0)+1};
}
