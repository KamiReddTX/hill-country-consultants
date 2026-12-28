import {getStore} from '@netlify/blobs'
import {createHash,publicEncrypt,randomBytes,createCipheriv,constants} from 'node:crypto'
import {gzipSync} from 'node:zlib'
const site='cc3fac30-e329-440c-8c5e-bc3ce4f299e2',names=['newsroom','history','magazine','volunteer','site']
const checksum=data=>createHash('sha256').update(data).digest('hex')
const oaep=key=>({key,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'})
function check(value){if(!value)throw Error('DBW snapshot check failed')}
function seal(payload,publicKey){
 const key=randomBytes(32),iv=randomBytes(12),enc=createCipheriv('aes-256-gcm',key,iv)
 const body=Buffer.concat([enc.update(gzipSync(JSON.stringify(payload))),enc.final()])
 const packet={wrapped:publicEncrypt(oaep(publicKey),key),iv,tag:enc.getAuthTag(),body}
 key.fill(0)
 return Buffer.from(JSON.stringify(Object.fromEntries(Object.entries(packet).map(([k,v])=>[k,v.toString('base64')]))))
}
async function snapshot({getStore,context,siteId,publicKey,now=new Date()}){
 check(context==='production'&&siteId===site&&publicKey)
 const open=name=>getStore({name,consistency:'strong'}),stores=names.map(open)
 const inventory=async()=> (await Promise.all(stores.map(async(s,i)=>{
   const {blobs}=await s.list()
   return blobs.map(({key,etag})=>{check(key&&etag);return {i,key,etag}}).sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0)
 }))).flat()
 const before=await inventory();check(before.some(r=>r.i===0)&&before.some(r=>r.i===1))
 let next=0,total=0
 const rows=[]
 await Promise.all(Array.from({length:16},async()=>{
  while(next<before.length){
   const j=next++,r=before[j],data=await stores[r.i].getWithMetadata(r.key,{type:'arrayBuffer'})
   check(data&&data.etag===r.etag)
   const body=Buffer.from(data.data);total+=body.length
   check(total<=64*1024*1024)
   rows[j]={name:names[r.i],key:r.key,etag:r.etag,metadata:data.metadata||{},bytes:body.length,hash:checksum(body),body:body.toString('base64')}
  }
 }))
 check(JSON.stringify(before)===JSON.stringify(await inventory()))
 const created=now.toISOString(),file=created.slice(0,10)+'.dbw',out=open('dbw-private-recovery-v1')
 const payload=seal({v:1,site,names,created,count:rows.length,rows},publicKey)
 const digest=checksum(payload),metadata={digest,created,objects:rows.length,bytes:total}
 const {modified}=await out.set(file,new Uint8Array(payload),{onlyIfNew:true,metadata})
 check(modified)
 const result=await readback(out,file)
 check(result.digest===digest)
 return result
}
async function readback(out,file){
 const got=await out.getWithMetadata(file,{type:'arrayBuffer'})
 check(got&&got.metadata?.digest===checksum(Buffer.from(got.data))&&got.metadata.objects>0)
 return got.metadata
}
const publicKey=`-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEA4DFO2VJBUmgUHTjSYePN
zpbXovEvYA8YK0EjudK08ZJpsbcSPn5TqueW4E1bzOaDNso3jpxx9rf6hUYmw0co
t9Fy4DDIoZpfPrdXb331fmYzb2AVcLEj6iknFe699ECvQuLgDaaLISA6wZn/k+bK
u9+UbwM4/Uztp7PHIUQa75BSC/mpTq2zh4JEJ9JwV5uEmvcedJD2MqZx+Pd9we20
tRhrq7y4NaROK36Pb9R7CmfZ9JbXOXjxmwwEpOXG/ZPyUypQA0L2zDlyu+sGuTQE
QB/FJNFykk6lXHLbFS1gh0R2ifv47/ukmvUzWGOQD6f9mvZY5uLWYaiS+jZ8j52P
U/lwv4jSleXWUtgZY/oCLi5mxULAI2oRU0L7cyD76YiQdoaJwY/o1FmOlG+M7ApQ
Qr2cDfz42ez07mukq3yn8QfvdlIomkKHX03ibapfroJUS1pAh6g9x4pBtil7xnrt
xmjZtgmd6Xz/NLLZBC6EStwVL1iE6jkOHtp/J+/cWAh1AgMBAAE=
-----END PUBLIC KEY-----
`

// Production timer only. No HTTP route, restore capability, private key or source-store writes.
// Once daily plus one retry. Existing recovery objects are checked and never replaced.
export const config={schedule:'47 9,10 * * *'}
export default async function daily(request,context){
 try{
  check(context?.deploy?.context==='production' && context?.site?.id===site)
  const now=new Date(),file=now.toISOString().slice(0,10)+'.dbw'
  const out=getStore({name:'dbw-private-recovery-v1',consistency:'strong'})
  const prior=await out.getMetadata(file)
  const result=prior?await readback(out,file):await snapshot({getStore,siteId:site,context:'production',publicKey,now})
  console.log('DBW_BACKUP_VERIFIED',file,result.objects,result.bytes,result.digest)
  return new Response(null,{status:204})
 }catch{
  console.error('DBW_BACKUP_INCOMPLETE')
  throw Error('DBW scheduled snapshot could not be verified')
 }
}
