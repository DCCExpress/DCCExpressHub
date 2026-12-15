import {countPull,shunt,type Puzzle} from "./shunting";

// The tutorial never reads the live layout and never sends a train command.
export function exampleRound(){
  const start:Puzzle={loco:12,tracks:[1,2,3,4],rows:[[1,2,3],[4,5],[6,7,8]],
    train:[],target:[4,5,1,2,3],moves:0,pulls:0};
  const coupled=shunt(start,2,2,true);
  const pulled=countPull(coupled,2,4);
  return [
    {block:2,p:start},
    {block:2,p:coupled},
    {block:4,p:pulled},
    {block:1,p:pulled},
    {block:1,p:shunt(pulled,1,2,false)},
  ];
}
