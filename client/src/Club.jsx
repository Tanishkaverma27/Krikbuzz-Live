import React,{useState} from 'react'
import {post} from './Arena.jsx'

export default function Club({chat,configured}){
  const [tab,setTab]=useState('ask')
  const [question,setQuestion]=useState('')
  const [text,setText]=useState('')
  const [reply,setReply]=useState(null)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const ask=tab==='ask'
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
  return <section className="panel club mb-6">
    <nav className="flex gap-5 mb-4" aria-label="Match tools">
      {['ask','chat'].map(id=><button key={id} aria-pressed={tab===id} disabled={busy}
        onClick={()=>{setTab(id);setError('')}}>{id==='ask'?'Ask the match':'Fan chat'}</button>)}
    </nav>
    <p>{configured?'AI configured · Questions and chat use an external provider.':'Local mode · Scorecard answers and basic chat filter. AI is off.'}</p>
    {ask?<div className="my-4">
      <div className="flex flex-wrap gap-2">{['Who is the top scorer?','Runs needed?','How many sixes?','Run rate?'].map(q=>
        <button className="prompt" disabled={busy} key={q} onClick={()=>send(q)}>{q}</button>)}</div>
      <div aria-live="polite">{reply&&<div className="my-4 border-l-2 border-sky-400 pl-3 break-words">
        <p>{reply.question}</p><strong>{reply.answer}</strong>
        {reply.seq&&<p>{reply.source} · Through delivery #{reply.seq}</p>}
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
