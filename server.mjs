import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {readFile, writeFile, rename} from 'node:fs/promises';

const file = process.env.NEXUS_DATA || 'nexus-data.json';
const initial = {id:'general', name:'general', kind:'channel', messages:[]};
const rooms = new Map((await readFile(file,'utf8').then(JSON.parse).catch(error=>{
  if(error.code !== 'ENOENT') throw error;
  return [initial];
})).map(room=>[room.id,room]));
const live = new Map();
const presence = new Map();
const attachments = new Map();
const types = {'index.html':'text/html', 'app.js':'text/javascript', 'style.css':'text/css'};
let saving = Promise.resolve();
function persist(){
  const snapshot = JSON.stringify([...rooms.values()]);
  saving = saving.catch(()=>{}).then(async()=>{
    await writeFile(file+'.tmp',snapshot);
    await rename(file+'.tmp',file);
  });
  return saving;
}
function fail(message, status=400){throw Object.assign(new Error(message),{status});}
async function body(req, limit=100_000){
  let size=0;
  const chunks=[];
  for await(const chunk of req){
    size+=chunk.length;
    if(size>limit) fail('Upload is too large',413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
const expiry = setInterval(()=>{
  for(const [id, peer] of live) if(Date.now()-peer.at>12_000) live.delete(id);
  for(const [id, guest] of presence) if(Date.now()-guest.at>12_000) presence.delete(id);
},3000);
expiry.unref();
const server=http.createServer(async(req,res)=>{
  const url = new URL(req.url,'http://localhost');
  const origin = req.headers.origin;
  if(origin && origin === process.env.PAGES_ORIGIN){
    res.setHeader('Access-Control-Allow-Origin',origin);
    res.setHeader('Access-Control-Allow-Headers','Content-Type');
    res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
    res.setHeader('Vary','Origin');
  }
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Cache-Control','no-store');
  const reply=(obj,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(obj));};
  try{
    if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
    const asset=url.pathname==='/'?'index.html':url.pathname.slice(1);
    if(req.method==='GET' && Object.hasOwn(types,asset)){
      res.writeHead(200,{'Content-Type':types[asset]});
      return res.end(await readFile(new URL('./docs/'+asset,import.meta.url)));
    }
    if(req.method==='GET' && url.pathname.startsWith('/media/')){
      const blob=attachments.get(asset.slice(6));
      if(!blob) fail('Attachment expired',404);
      res.writeHead(200,{'Content-Type':blob.type,'Content-Security-Policy':"default-src 'none'; sandbox"});
      return res.end(blob.data);
    }
    if(req.method!=='POST') fail('Route not found',404);
    if(url.pathname==='/api/upload'){
      if(!rooms.has(url.searchParams.get('room'))) fail('Conversation not found',404);
      const type=req.headers['content-type'];
      if(!/^(image\/(gif|png|jpeg|webp|avif)|video\/(mp4|webm|quicktime))$/.test(type)) fail('Unsupported attachment type');
      const data=await body(req,24*1024*1024);
      const id=randomUUID();
      attachments.set(id,{type,data});
      while(attachments.size>25) attachments.delete(attachments.keys().next().value);
      return reply({url:'/media/'+id,type});
    }
    if(url.pathname!=='/api') fail('Route not found',404);
    const p=JSON.parse(await body(req));
    const clean=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
    if(p.action==='create'){
      const name=clean(p.name,60);
      if(!name||!['channel','dm','group','voice'].includes(p.kind)) fail('Choose a name and conversation type');
      if(rooms.size>=1000) fail('Room limit reached',429);
      const room={id:randomUUID(),name,kind:p.kind,messages:[]};
      rooms.set(room.id,room);
      await persist();
      return reply({room});
    }
    const room=rooms.get(p.room);
    if(!room) fail('Conversation not found',404);
    if(p.action==='message'){
      const text=clean(p.text,4000);
      const media=p.media;
      const uploaded=typeof media?.url==='string' && /^\/media\/[\da-f-]{36}$/.test(media.url) && attachments.get(media.url.slice(7));
      const gif=media?.type==='image/gif' && typeof media.url==='string' && /^https:\/\/[^\s]{1,2000}$/i.test(media.url);
      const attachment=uploaded?{url:media.url,type:uploaded.type}:gif?{url:media.url,type:'image/gif'}:null;
      if(!text&&!attachment) fail('Enter a message or add an attachment');
      room.messages.push({id:randomUUID(),name:clean(p.name,32)||'Guest',text,attachment,at:Date.now()});
      room.messages=room.messages.slice(-150);
      await persist();
    }
    if(p.action==='poll'){
      if(typeof p.guest==='string' && /^[-\da-f]{36}$/.test(p.guest) && (presence.has(p.guest)||presence.size<2000)){
        presence.set(p.guest,{room:room.id,name:clean(p.name,32)||'Guest',activity:clean(p.activity,80),at:Date.now()});
      }
      const guests=[...presence.values()].filter(guest=>guest.room===room.id).map(({name,activity})=>({name,activity}));
      return reply({room,guests});
    }
    if(p.action==='message') return reply({room});
    if(!['join','call','leave','signal'].includes(p.action)) fail('Unknown action');
    if(typeof p.peer!=='string'||!/^[-\da-f]{36}$/.test(p.peer)) fail('Invalid peer');
    if(p.action==='join'){
      if([...live.values()].filter(peer=>peer.room===room.id).length>=8) fail('Call is full',429);
      live.set(p.peer,{room:room.id,at:Date.now(),queue:[]});
    }
    const peer=live.get(p.peer);
    if(peer?.room!==room.id) fail('Call expired',409);
    peer.at=Date.now();
    if(p.action==='leave'){live.delete(p.peer);return reply({});}
    if(p.action==='signal'){
      const target=live.get(p.to);
      if(target?.room===room.id && target.queue.length<200) target.queue.push({from:p.peer,signal:p.signal});
      return reply({});
    }
    return reply({peers:[...live].filter(([id,item])=>id!==p.peer&&item.room===room.id).map(([id])=>id),signals:peer.queue.splice(0)});
  }catch(error){
    if(!res.headersSent && !res.destroyed) reply({error:error.status?error.message:'Request failed'},error.status||500);
    if(!res.writableEnded) res.end();
  }
});
server.listen(Number(process.env.PORT||3000),process.env.HOST||'127.0.0.1',()=>console.log('Nexus listening on port '+server.address().port));
