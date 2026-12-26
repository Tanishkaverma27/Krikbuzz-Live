import {figures,currentBowler} from './stats.js'
export const names={
  IND:['Gill','Sharma','Kohli','Iyer','Rahul','Pandya','Jadeja','Patel','Kuldeep','Bumrah','Siraj'],
  AUS:['Head','Marsh','Smith','Labuschagne','Maxwell','Carey','Green','Cummins','Starc','Zampa','Hazlewood']
}

export const lines={
  0:['Dot ball.','No run.','A dot for the bowling side.'],
  1:['One run.','A single.','One added to the total.'],
  2:['Two runs.','A couple of runs.','Two more on the board.'],
  4:['Four!','A boundary for four!','Four runs added.'],
  6:['Six!','Six runs!','A maximum!'],
  W:['Wicket!','The batter is out.','A wicket falls!'],
  Wd:['Wide, one extra.','A wide adds one.','Wide! Another delivery to come.'],
  Nb:['No-ball, one extra.','No-ball! One added.','A no-ball adds one.']
}
export function describe(b){return b.batter+' · '+lines[b.outcome][0]}

// Both the server and live UI use chronological deliveries and the same rules.
export function matchFact(history,intent){
  const latest=history.at(-1)
  if(!latest) return null
  const match=[]
  for(let i=history.length-1;i>=0&&history[i].game===latest.game;i--) match.push(history[i])
  const innings=match.filter(b=>b.innings===latest.innings)
  const b=latest
  let fact
  switch(intent){
    case 'field':{
      if(b.ended) return 'The innings has ended. There are no active batters or bowler.'
      const [striker,partner]=b.pair.map(i=>names[b.team][i])
      const fielding=b.team==='AUS'?'India':'Australia'
      return striker+' is on strike and '+partner+' is at the non-striker’s end. '+fielding+' are fielding, with '+currentBowler(b)+' bowling.'
    }
    case 'earlier':{
      // A non-striker can appear at the crease without facing a delivery.
      return [1,2].map(n=>{
        const balls=match.filter(x=>x.innings===n).reverse()
        if(!balls.length)return ''
        const team=balls[0].team
        const roster=names[team]
        const entered=new Set(roster.slice(0,2))
        for(const ball of balls){
          entered.add(ball.batter)
          if(!ball.ended) for(const i of ball.pair) entered.add(roster[i])
        }
        const {bat}=figures(balls)
        const scores=new Map(bat.map(a=>[a.name,a.r]))
        return (team==='AUS'?'Australia':'India')+' '+(n===1?'batted first':'batted second')+'. Batters so far — '+
          Array.from(entered,name=>name+' ('+(scores.get(name)??0)+')').join(', ')+'.'
      }).filter(Boolean).join(' ')
    }
    case 'firstBat':return (match.at(-1).team==='AUS'?'Australia':'India')+' batted first in this match.'
    case 'previousOut':{
      const out=innings.find(x=>x.outcome==='W')
      return out?out.batter+' was the last batter out at '+out.team+' '+out.runs+'/'+out.wickets+'.':'No wickets have fallen this innings.'
    }
    case 'batting':{
      const team=b.team==='AUS'?'Australia':'India'
      if(b.ended){
        fact=team+' finished on '+b.runs+'/'+b.wickets+'. The innings is over.'
      }else{
        const [striker,partner]=b.pair.map(i=>names[b.team][i])
        fact=team+' are batting at '+b.runs+'/'+b.wickets+' after '+b.overs+' overs. '+striker+' is on strike with '+partner+' at the other end.'
      }
      break
    }
    case 'teams':{
      const batting=b.team==='AUS'?'Australia':'India'
      const bowling=b.team==='AUS'?'India':'Australia'
      fact='India vs Australia · simulated T20, game '+b.game+'. '+batting+
        (b.ended?' finished on ':' are batting against '+bowling+' at ')+b.runs+'/'+b.wickets+' after '+b.overs+' overs.'
      break
    }
    case 'balls':fact=b.ended?'The innings has ended.':(120-b.legal)+' legal balls remaining this innings.';break
    case 'required':fact=!b.target?'The target has not been set yet.':b.ended?'The chase has ended.':'India need '+((b.target-b.runs)*6/(120-b.legal)).toFixed(2)+' runs per over.';break
    case 'partnership':{
      if(b.ended) return 'The innings has ended.'
      const wicket=innings.find(x=>x.outcome==='W')
      const [a,c]=b.pair.map(i=>names[b.team][i])
      return a+' and '+c+' have added '+(b.runs-(wicket?.runs??0))+' runs together including extras.'
    }
    case 'lastOver':{
      const over=Math.floor(b.legal/6)
      if(!over) return 'No completed over yet this innings.'
      const runs=innings.filter(x=>x.over===over).reduce((sum,x)=>sum+deliveryRuns(x),0)
      return 'Over '+over+' produced '+runs+' runs including extras.'
    }
    case 'mostSixes':case 'mostWickets':{
      const {bat,bowl}=figures(match.slice().reverse())
      const six=intent==='mostSixes'
      const players=six?bat:bowl
      const field=six?'s':'w'
      const best=Math.max(...players.map(x=>x[field]))
      if(!best) return six?'No sixes yet this match.':'No wickets yet this match.'
      const leaders=players.filter(x=>x[field]===best).map(x=>x.name)
      return (six?'Most sixes':'Most wickets')+' this match — '+leaders.join(' and ')+' ('+best+').'
    }
    case 'top':{
      const totals=new Map()
      for(const ball of match){
        totals.set(ball.batter,(totals.get(ball.batter)||0)+(typeof ball.outcome==='number'?ball.outcome:0))
      }
      const best=Math.max(...totals.values())
      const leaders=[...totals].filter(([,runs])=>runs===best).map(([name])=>name)
      fact=best?leaders.join(' and ')+' lead'+(leaders.length===1?'s':'')+' this game with '+best+' runs.':'No batter has scored yet.'
      break
    }
    case 'score':fact=b.team+' are '+b.runs+'/'+b.wickets+' after '+b.overs+' overs.';break
    case 'rate':fact=b.legal?b.team+' run rate is '+b.runRate.toFixed(2)+'.':'No legal ball yet.';break
    case 'target':fact=b.target?'India’s target is '+b.target+'.':'The target has not been set yet.';break
    case 'needed':fact=!b.target?'The chase has not started.':b.ended?'The chase has ended.':'India need '+(b.target-b.runs)+' from '+(120-b.legal)+' legal balls.';break
    case 'wickets':fact=b.team+' have lost '+b.wickets+' wickets.';break
    case 'sixes':case 'fours':fact=b.team+' have hit '+innings.filter(x=>x.outcome===(intent==='sixes'?6:4)).length+' '+intent+' this innings.';break
    case 'last':fact=describe(b);break
  }
  return fact
}

export function deliveryRuns(b){return typeof b.outcome==='number'?b.outcome:b.outcome==='W'?0:1}
