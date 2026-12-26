import {mkdir,readFile,appendFile} from 'node:fs/promises'
import {MongoClient} from 'mongodb'

function restore(history,lines,summaries){
  for(const {_id,item} of summaries) if(history[_id-1]) history[_id-1].summary=item
  for(const line of lines){
    const b=history[line._id-1]
    if(b) Object.assign(b,{commentary:line.text,ai:true})
  }
  return history
}

export async function openStore(uri, folder='data') {
  if (uri) {
    const client = await new MongoClient(uri).connect()
    const balls = client.db('krikbuzz').collection('balls')
    await balls.createIndex({matchId:1,seq:1},{unique:true})
    const db = client.db('krikbuzz')
    return {
      chat:(await db.collection('chat').find({matchId:'demo'}).sort({time:-1}).limit(50).project({_id:0}).toArray()).reverse(),
      users:await db.collection('users').find().toArray(),
      picks:await db.collection('predictions').find().toArray(),
      insert:(collection,row)=>db.collection(collection).insertOne({...row}),
      history:restore(await balls.find({matchId:'demo'}).project({_id:0}).sort({seq:1}).toArray(),await db.collection('commentary').find().toArray(),await db.collection('summaries').find().toArray()),
      save:ball=>balls.insertOne({...ball})
    }
  }
  await mkdir(folder,{recursive:true})
  const path=name=>folder+'/'+name+'.jsonl'
  const load=async name=>{
    await appendFile(path(name),'',{mode:0o600})
    return (await readFile(path(name),'utf8')).split('\n').filter(Boolean).map(line=>JSON.parse(line))
  }
  const insert=(name,row)=>appendFile(path(name),JSON.stringify(row)+'\n')
  return { history:restore(await load('balls'),await load('commentary'),await load('summaries')), chat:(await load('chat')).slice(-50), users:await load('users'), picks:await load('predictions'),
    save:ball=>insert('balls',ball), insert }
}
