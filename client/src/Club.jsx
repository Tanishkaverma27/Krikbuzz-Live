import {matchFact} from '../../shared/facts.js'
import React,{useState} from 'react'
import {post} from './Arena.jsx'

export default function Club({chat,configured,initial,feed,live}){
  const tab=initial
  const [question,setQuestion]=useState('')
  const [text,setText]=useState('')
  const [reply,setReply]=useState(null)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const ask=tab==='ask'
  const latest=feed[0]
  const expired=reply?.game!=null && latest.game!==reply.game
  const refresh=reply?.intent && !expired && latest.seq>reply.seq
  const updated=refresh && matchFact(feed.slice().reverse(),reply.intent)
  async function send(value){
    setBusy(true)
    setError('')
    try{
      if(ask){
        const data=await post('matches/demo/ask',{question:value})
        setReply({...data,question:value})
        setQuestion('')
      }else{
        const session=JSON.parse(sessionStorage.getItem('fan')||'null')
        if(!session) throw Error('Log in to send a message.')
        await post('matches/demo/chat',{text:value},session.token)
        setText('')
      }
    }catch(e){setError(e.message)}
    finally{setBusy(false)}
  }
  return <section className="panel club">
    <h2>{ask?'Ask the match':'Fan chat'}</h2>
    <p>{configured?'AI configured · Questions and chat use an external provider.':'Local mode · Scorecard answers and basic chat filter. AI is off.'}</p>
    {ask?<div className="my-4">
      <div className="flex flex-wrap gap-2">{['Who is batting?','Who is playing?','Who is the top scorer?','Runs needed?','How many sixes?','Run rate?'].map(q=>
        <button className="prompt" disabled={busy} key={q} onClick={()=>send(q)}>{q}</button>)}</div>
      <div aria-live="polite">{expired?<p className="mt-4">A new match has started. Ask again for this game.</p>:reply&&<div className="my-4 border-l-2 border-sky-400 pl-3 break-words">
        <p>{reply.question}</p><strong>{updated||reply.answer}</strong>
        {reply.seq&&<p>{!live?'Offline or syncing':updated?'Live scorecard':reply.source} · Through delivery #{updated?latest.seq:reply.seq}</p>}
      </div>}</div>
    </div>:<div className="my-4 max-h-60 overflow-auto" aria-label="Recent chat" tabIndex={0}>
      {!chat.length&&<p>No messages yet. Start the conversation.</p>}
      <ol aria-live="polite">{chat.map(m=><li className="py-2 break-words" key={m.id}>
        <b className="text-sky-300">{m.name}</b> {m.text}</li>)}</ol>
    </div>}
    <form className="flex gap-2 items-end" onSubmit={e=>{e.preventDefault();send(ask?question:text)}}>
      <input className="min-w-0" aria-label={ask?'Match question':'Chat message'} required maxLength={ask?240:300}
        placeholder={ask?'Ask about this game':'Share a message'} value={ask?question:text}
        onChange={e=>(ask?setQuestion:setText)(e.target.value)} disabled={busy}/>
      <button className="action" disabled={busy}>{busy?'Wait…':ask?'Ask':'Send'}</button>
    </form>
    {error&&<p role="alert">{error}</p>}
  </section>
}
