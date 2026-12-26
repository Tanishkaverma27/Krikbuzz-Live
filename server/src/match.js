import {names,lines,matchFact,describe} from '../../shared/facts.js'
export {describe} from '../../shared/facts.js'

// Replay the same strike changes for older balls that predate player labels.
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
  earlier:/^(?:who|which (?:batters|players|batsmen)) (?:(?:(?:has|have|had|s) )?(?:played|batted)(?: earlier| before| already| so far)?|(?:was|were) (?:batting|playing) (?:earlier|before))(?: in (?:this|the) (?:match|game))?$/,
  firstBat:/^(?:who|which team) (?:batted|played|was batting|went in to bat) first(?: in this match)?$/,
  previousOut:/^(?:who (?:was |got )?(?:out|dismissed) last|who was the last (?:batter|batsman)(?: out| dismissed)?|last wicket)$/,

  lastOver:/^what happened (?:in|during) (?:the )?(?:last|previous) over$|^(?:how many )?runs(?: were)?(?: scored| made)?(?: in)?(?: the)? (?:last|previous) over$|^(?:last|previous) over(?: runs| total)?$/,
  mostSixes:/^who (?:has )?(?:hit|scored|has) (?:the )?most (?:sixes|6s)(?: in this match)?$/,
  mostWickets:/^(?:who|which bowler) (?:has )?(?:taken|took|has) (?:the )?most wickets(?: in this match)?$/,
  partnership:/^(?:what (?:is|s) )?(?:the )?(?:current )?partnership(?: score)?$/,
  balls:/^(?:how many )?(?:legal )?balls (?:are )?(?:left|remaining)(?: in this innings)?$/,
  required:/^(?:what (?:is|s) )?(?:the )?(?:required run rate|asking rate|rrr)$/,

  batting:/^(?:who|which team|which batters|which batsmen)(?: is| are| s)? (?:currently )?(?:batting|on strike|at the crease)(?: right now| now| currently)?$/,
  field:/^(?:(?:who|which players?|which team)(?: is| are| s)? (?:currently )?(?:(?:on|in) (?:the )?(?:field|pitch|ground)|fielding|bowling|(?:the )?(?:current )?bowler)|current bowler)(?: right now| now| currently)?$/,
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
  const q=question.toLowerCase().replace(/\b(?:feild|fiedl|feld|fild|filed)(ing)?\b/g,'field$1').replace(/\b(?:happing|happning|hapenning|happining|hapening)\b/g,'happening').replace(/\bcurrently (playing|happening|batting|bowling)\b/g,'$1').replace(/\bwhos\b/g,'who is').replace(/[?’'!,.-]/g,' ').replace(/\s+/g,' ').trim()
  const intent=Object.keys(patterns).find(k=>patterns[k].test(q))
  if(!intent) return {answer:refusal}
  const fact=matchFact(history,intent)
  // Only server facts can reach the fan. The model selects a verified response style.
  const variants=[fact,'So far in this match: '+fact,'From the scorecard: '+fact]
  const result=await model?.('Choose the most natural exact answer to the question. Return one of the supplied answers verbatim.',{question,answers:variants}).catch(()=>null)
  return {answer:variants.includes(result)?result:fact,seq:latest.seq,game:latest.game,intent,source:variants.includes(result)?'AI assisted':'Scorecard'}
}
export async function commentary(b,model){
  const options=lines[b.outcome].flatMap(line=>[b.batter+' · '+line,b.team+' — '+line])
  const result=await model?.('Write one cricket commentary line using only this delivery. Return one exact permitted line, without quotes.',{batter:b.batter,team:b.team,outcome:b.outcome,options}).catch(()=>null)
  return {text:options.includes(result)?result:describe(b),ai:options.includes(result)}
}
