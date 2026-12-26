import {mkdir,readFile,appendFile} from 'node:fs/promises'
import {MongoClient} from 'mongodb'

export async function openStore(uri, folder='data') {
  if (uri) {
    const client = await new MongoClient(uri).connect()
    const balls = client.db('krikbuzz').collection('balls')
    await balls.createIndex({matchId:1,seq:1},{unique:true})
    const db = client.db('krikbuzz')
    return {
      users:await db.collection('users').find().toArray(),
      picks:await db.collection('predictions').find().toArray(),
      insert:(collection,row)=>db.collection(collection).insertOne({...row}),
      history:await balls.find({matchId:'demo'}).project({_id:0}).sort({seq:1}).toArray(),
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
  return { history:await load('balls'), users:await load('users'), picks:await load('predictions'),
    save:ball=>insert('balls',ball), insert }
}
