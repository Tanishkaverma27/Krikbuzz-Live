// Replay the same strike changes for older balls that predate player labels.
const names={
  IND:['Gill','Sharma','Kohli','Iyer','Rahul','Pandya','Jadeja','Patel','Kuldeep','Bumrah','Siraj'],
  AUS:['Head','Marsh','Smith','Labuschagne','Maxwell','Carey','Green','Cummins','Starc','Zampa','Hazlewood']
}
export function players(ball,prev){
  const team=names[ball.team]
  let [a,b]=prev && !prev.ended ? prev.pair : [0,1]
  const batting=team[a]
  if(ball.outcome==='W') a=ball.wickets+1
  if(ball.outcome===1 || ball.outcome===3) [a,b]=[b,a]
  if(ball.legal%6===0 && !['Wd','Nb'].includes(ball.outcome)) [a,b]=[b,a]
  return {...ball,batter:batting,pair:[a,b]}
}

const refusal='I can only answer from this simulated match. Try “Who is playing?”, “What is the score?” or “Who is the top scorer?”'
const patterns={
  teams:/^(?:(?:which|what) (?:match|game)(?: (?:is|s))?(?: (?:happening|going on|being played|on|live|playing|running|this))?|(?:who|which teams?|what teams?)(?: is| are| s)? (?:playing|batting|bowling|fielding)(?: against (?:whom|who))?|(?:who|which teams?) (?:is|are) (?:in|playing in) (?:this|the) match|(?:tell me )?about (?:this|the) match|match details|teams)(?: right now| now| currently| today)?$/,
  top:/^(?:who (?:is |was |s )?(?:the )?)?(?:top (?:run )?scorer|highest (?:run )?scorer|leading run scorer|scored the most runs|has the most runs)(?: so far)?$/,
  score:/^(?:(?:what is|what s|show|tell me) )?(?:the )?(?:current |live |match )?score(?: now)?$/,
  rate:/^(?:what is )?(?:the )?(?:current )?run rate$/,
  target:/^(?:what is )?(?:the )?target$/,
  needed:/^(?:how many )?runs (?:are )?(?:needed|required)(?: to win)?$/,
  wickets:/^(?:how many )?wickets(?: have fallen| lost| fell)?$/,
  sixes:/^(?:how many )?sixes(?: have been hit| hit)?$/,
  fours:/^(?:how many )?fours(?: have been hit| hit)?$/,
  last:/^(?:what happened (?:on|in) (?:the )?)?last (?:ball|delivery)$/
}
export async function answer(history,question,model){
  const latest=history.at(-1)
  if(!latest) return {answer:'Waiting for the first delivery.'}
  const q=question.toLowerCase().replace(/\b(?:happing|happning|hapenning|happining|hapening)\b/g,'happening').replace(/\bcurrently (playing|happening|batting|bowling)\b/g,'$1').replace(/\bwhos\b/g,'who is').replace(/[?’'!,.-]/g,' ').replace(/\s+/g,' ').trim()
  const intent=Object.keys(patterns).find(k=>patterns[k].test(q))
  if(!intent) return {answer:refusal}
  const match=[]
  for(let i=history.length-1;i>=0&&history[i].game===latest.game;i--) match.push(history[i])
  const innings=match.filter(b=>b.innings===latest.innings)
  const b=latest
  let fact
  switch(intent){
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
  // Only server facts can reach the fan. The model selects a verified response style.
  const variants=[fact,'So far in this match: '+fact,'From the scorecard: '+fact]
  const result=await model?.('Choose the most natural exact answer to the question. Return one of the supplied answers verbatim.',{question,answers:variants}).catch(()=>null)
  return {answer:variants.includes(result)?result:fact,seq:b.seq,source:variants.includes(result)?'AI assisted':'Scorecard'}
}
const lines={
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
export async function commentary(b,model){
  const options=lines[b.outcome].flatMap(line=>[b.batter+' · '+line,b.team+' — '+line])
  const result=await model?.('Write one cricket commentary line using only this delivery. Return one exact permitted line, without quotes.',{batter:b.batter,team:b.team,outcome:b.outcome,options}).catch(()=>null)
  return {text:options.includes(result)?result:describe(b),ai:options.includes(result)}
}
