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
