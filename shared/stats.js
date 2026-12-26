const attack={
  AUS:['Bumrah','Siraj','Jadeja','Kuldeep','Pandya'],
  IND:['Starc','Hazlewood','Cummins','Zampa','Maxwell']
}
export const bowler=b=>attack[b.team][(b.over-1)%5]
export const currentBowler=b=>bowler({team:b.team,over:Math.floor(b.legal/6)+1})
export const overs=n=>Math.floor(n/6)+'.'+n%6
export function figures(balls){
  const bat=new Map(),bowl=new Map()
  let extras=0
  for(const b of balls){
    const name=bowler(b)
    if(!bat.has(b.batter)) bat.set(b.batter,{name:b.batter,r:0,b:0,f:0,s:0})
    if(!bowl.has(name)) bowl.set(name,{name,b:0,r:0,w:0})
    const a=bat.get(b.batter),p=bowl.get(name)
    const x=b.outcome
    if(x==='Wd'||x==='Nb'){extras++;p.r++;continue}
    p.b++;a.b++
    if(x==='W'){p.w++;a.out=name;continue}
    a.r+=x;p.r+=x
    if(x===4)a.f++
    if(x===6)a.s++
  }
  return {bat:[...bat.values()],bowl:[...bowl.values()],extras}
}
