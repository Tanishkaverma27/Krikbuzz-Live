import {mkdir,readFile,appendFile} from 'node:fs/promises'
import {MongoClient} from 'mongodb'

export async function openStore(uri, folder='data') {
  if (uri) {
    const client = await new MongoClient(uri).connect()
    const balls = client.db('krikbuzz').collection('balls')
    await balls.createIndex({matchId:1,seq:1},{unique:true})
    return {
      history:await balls.find({matchId:'demo'}).project({_id:0}).sort({seq:1}).toArray(),
      save:ball=>balls.insertOne({...ball})
    }
  }
  await mkdir(folder,{recursive:true})
  const path = folder+'/balls.jsonl'
  await appendFile(path,'')
  const lines = (await readFile(path,'utf8')).split('\n').filter(Boolean)
  return { history:lines.map(line=>JSON.parse(line)), save:ball=>appendFile(path,JSON.stringify(ball)+'\n') }
}
