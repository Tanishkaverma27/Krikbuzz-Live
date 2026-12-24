const outcomes = [0,0,0,1,1,1,1,2,2,4,4,6,'W','Wd','Nb']
export function deliver(last, outcome = outcomes[Math.floor(Math.random()*outcomes.length)]) {
  const prior = last?.ended ? null : last
  const game = (last?.game ?? 1) + Number(Boolean(last?.ended && last.innings === 2))
  const innings = prior?.innings ?? (last?.innings === 1 ? 2 : 1)
  const target = innings === 2 ? prior?.target ?? last.runs + 1 : null
  const extra = outcome === 'Wd' || outcome === 'Nb'
  const legal = (prior?.legal ?? 0) + Number(!extra)
  const runs = (prior?.runs ?? 0) + (extra ? 1 : outcome === 'W' ? 0 : outcome)
  const wickets = (prior?.wickets ?? 0) + Number(outcome === 'W')
  return {
    matchId:'demo', type:'ball', seq:(last?.seq ?? 0)+1, game, innings, target,
    team:innings === 1 ? 'AUS' : 'IND', outcome, legal, runs, wickets,
    over:Math.floor((prior?.legal ?? 0)/6)+1,
    overs:Math.floor(legal/6)+'.'+legal%6,
    runRate:legal ? Number((runs*6/legal).toFixed(2)) : 0,
    ended:legal === 120 || wickets === 10 || (target !== null && runs >= target),
    time:Date.now()
  }
}
