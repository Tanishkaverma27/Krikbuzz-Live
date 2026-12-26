import tailwind from '@tailwindcss/vite'
import {brotliCompressSync} from 'node:zlib'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

const compressedAssets={
  name:'compressed-assets',
  apply:'build',
  writeBundle({dir},bundle){
    for(const name of Object.keys(bundle)){
      if(!/\.(js|css)$/.test(name))continue
      const path=join(dir,name)
      writeFileSync(path+'.br',brotliCompressSync(readFileSync(path)))
    }
  }
}
export default {root:'client',plugins:[tailwind(),compressedAssets]}
