const $=id=>document.getElementById(id);
const read=(key,fallback)=>JSON.parse(localStorage.getItem('nexus:'+key)??JSON.stringify(fallback));
const save=(key,value)=>localStorage.setItem('nexus:'+key,JSON.stringify(value));
const url=new URL(location.href);
const general={id:'general',name:'general',kind:'channel',messages:[]};
let rooms=read('rooms',[general]);
let me=read('profile',{name:'Guest',activity:''});
let roomId=url.searchParams.get('room')||'general';
let endpoint=url.searchParams.get('api')??read('api',location.protocol.startsWith('http')&&!location.hostname.endsWith('github.io')?location.origin:'');
const guest=crypto.randomUUID();
const labels={channel:'Text channel',dm:'Direct message',group:'Group chat',voice:'Voice channel'};
const icons={channel:'#',dm:'@',group:'◉',voice:'◖'};
const report=message=>$('status').textContent=message;
function current(){return rooms.find(room=>room.id===roomId);}
function showProfile(){
  $('name').textContent=me.name;
  $('activity').textContent=me.activity||'Set your activity';
}
function saveRoom(room){
  const index=rooms.findIndex(item=>item.id===room.id);
  if(index<0) rooms.push(room);else rooms[index]=room;
  save('rooms',rooms.map(item=>({...item,messages:item.messages.filter(message=>!message.attachment?.url.startsWith('blob:'))})));
}
async function api(action, data={}){
  const result=await fetch(endpoint+'/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,room:roomId,name:me.name,...data})});
  const response=await result.json();
  if(!result.ok) throw Error(response.error);
  return response;
}
function render(){
  const room=current();
  $('connection').textContent=endpoint?'LIVE SERVER':'LOCAL PREVIEW';
  $('kind').textContent=labels[room?.kind]||'Conversation';
  $('title').textContent=room?icons[room.kind]+' '+room.name:'Opening invite';
  $('message').placeholder=room?'Message '+room.name:'Message';
  $('rooms').replaceChildren(...rooms.map(item=>{
    const button=document.createElement('button');
    button.textContent=icons[item.kind]+'  '+item.name;
    button.classList.toggle('active',item.id===roomId);
    button.onclick=run(()=>openRoom(item.id));
    return button;
  }));
  const messages=room?.messages??[];
  $('welcome').hidden=messages.length>0;
  $('messages').replaceChildren(...messages.map(message=>{
    const row=document.createElement('article');
    const avatar=document.createElement('span');
    avatar.className='avatar';
    avatar.textContent=message.name.slice(0,1).toUpperCase();
    const content=document.createElement('div');
    const author=document.createElement('strong');
    author.textContent=message.name;
    const time=document.createElement('small');
    time.textContent=new Date(message.at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
    const text=document.createElement('p');
    text.textContent=message.text;
    content.append(author,time,text);
    if(message.attachment){
      const video=message.attachment.type.startsWith('video/');
      const media=document.createElement(video?'video':'img');
      if(video){media.controls=true;media.preload='metadata';}
      else{media.alt='Image attachment';media.referrerPolicy='no-referrer';}
      media.src=message.attachment.url.startsWith('/media/')?endpoint+message.attachment.url:message.attachment.url;
      content.append(media);
    }
    row.append(avatar,content);
    return row;
  }));
}
function bottom(){ $('feed').scrollTop=$('feed').scrollHeight; }
async function refresh(){
  if(!endpoint)return;
  const id=roomId;
  const {room,guests}=await api('poll',{guest,activity:me.activity});
  if(id!==roomId)return;
  $('presence').textContent=guests.map(person=>person.name+(person.activity?' · '+person.activity:'')).join('  /  ');
  const previous=current();
  if(JSON.stringify(previous)===JSON.stringify(room))return;
  const feed=$('feed');
  const follow=feed.scrollHeight-feed.scrollTop-feed.clientHeight<80;
  saveRoom(room);
  render();
  if(follow)bottom();
}
async function openRoom(id){
  await stopCall();
  roomId=id;
  url.searchParams.set('room',id);
  history.replaceState(null,'',url);
  render();
  bottom();
  await refresh();
}
function run(task){return async(...args)=>{try{report('');await task(...args);}catch(error){report(error.message);}};}
$('create').onclick=run(async()=>{
  const kind=prompt('Conversation type: channel, dm, group, or voice','group')?.trim().toLowerCase();
  if(!kind)return;
  if(!Object.hasOwn(labels,kind))throw Error('Choose channel, dm, group, or voice.');
  const name=prompt('Conversation name')?.trim().slice(0,60);
  if(!name)return;
  const room=endpoint?(await api('create',{name,kind})).room:{id:crypto.randomUUID(),name,kind,messages:[]};
  saveRoom(room);
  await openRoom(room.id);
});
$('profile').onclick=()=>{
  const name=prompt('Display name',me.name)?.trim().slice(0,32);
  if(!name)return;
  const activity=prompt('Rich Presence activity',me.activity);
  if(activity===null)return;
  me={name,activity:activity.trim().slice(0,80)};
  save('profile',me);
  showProfile();
};
$('settings').onclick=run(async()=>{
  const value=prompt('Nexus backend URL. Leave empty for local preview.',endpoint);
  if(value===null)return;
  const next=value.trim().replace(/\/$/,'');
  if(next&&!/^https?:\/\/[^\s]+$/i.test(next)) throw Error('Enter an HTTP or HTTPS URL.');
  save('api',next);
  url.searchParams.delete('api');
  location.href=url;
});
$('invite').onclick=run(async()=>{
  if(!endpoint)throw Error('Set a live server before sharing an invite.');
  const invite=new URL(location.href);
  invite.searchParams.set('room',roomId);
  invite.searchParams.set('api',endpoint);
  if(navigator.clipboard)await navigator.clipboard.writeText(invite.href);
  else prompt('Copy invite link',invite.href);
  report('Invite ready. Anyone with the link can join this conversation.');
});
let attachment=null;
$('attach').onclick=()=>$('file').click();
$('file').onchange=run(async()=>{
  attachment=null;
  const file=$('file').files[0];
  $('file').value='';
  if(!file)return;
  if(!/^(image\/(gif|png|jpeg|webp|avif)|video\/(mp4|webm|quicktime))$/.test(file.type)) throw Error('Choose a GIF, image, MP4, WebM, or MOV file.');
  if(file.size>24*1024*1024)throw Error('Attachments must be 24 MB or smaller.');
  attachment=file;
  report('Attached '+file.name);
});
$('gif').onclick=run(()=>{
  const gif=prompt('Paste a direct HTTPS GIF link')?.trim();
  if(!gif)return;
  if(!/^https:\/\/[^\s]{1,2000}$/i.test(gif))throw Error('Enter an HTTPS GIF link.');
  attachment={url:gif,type:'image/gif'};
  report('GIF attached');
});
$('composer').onsubmit=run(async event=>{
  event.preventDefault();
  const text=$('message').value.trim(), selected=attachment, target=roomId;
  if(!text&&!selected)return;
  const submit=event.currentTarget.querySelector('[type=submit],button:last-child');
  submit.disabled=true;
  try{
    let media=selected;
    if(selected instanceof File){
      if(endpoint){
        const response=await fetch(endpoint+'/api/upload?room='+encodeURIComponent(target),{method:'POST',body:selected});
        media=await response.json();
        if(!response.ok)throw Error(media.error);
      }else media={url:URL.createObjectURL(selected),type:selected.type};
    }
    if(endpoint)saveRoom((await api('message',{room:target,text,media})).room);
    else{
      const room=rooms.find(item=>item.id===target);
      room.messages.push({id:crypto.randomUUID(),name:me.name,text,attachment:media,at:Date.now()});
      room.messages=room.messages.slice(-150);
      saveRoom(room);
    }
    if(attachment===selected)attachment=null;
    if($('message').value.trim()===text)$('message').value='';
    render();
    bottom();
  }finally{submit.disabled=false;}
});
let call=null;
function signal(session,to,data){
  return api('signal',{room:session.room,peer:session.id,to,signal:data});
}
function addVideo(id,stream){
  let video=document.getElementById('media-'+id);
  if(!video){
    video=document.createElement('video');
    video.id='media-'+id;
    video.autoplay=true;
    video.playsInline=true;
    video.muted=id==='self';
    video.controls=id!=='self';
    $('streams').append(video);
  }
  video.srcObject=stream;
}

async function connect(session,id,offer){
  const pc=new RTCPeerConnection({iceServers:session.ice});
  const link={pc,candidates:[]};
  session.links.set(id,link);
  pc.onicecandidate=event=>{
    if(event.candidate)signal(session,id,{candidate:event.candidate.toJSON()}).catch(error=>report(error.message));
  };
  pc.ontrack=event=>{
    if(!link.stream)link.stream=new MediaStream();
    link.stream.addTrack(event.track);
    addVideo(id,link.stream);
  };
  if(offer){
    pc.addTransceiver(session.audio,{direction:'sendrecv'});
    pc.addTransceiver(session.video||'video',{direction:'sendrecv'});
    await pc.setLocalDescription(await pc.createOffer());
    await signal(session,id,{description:pc.localDescription});
  }
  return link;
}
async function tick(session){
  const {peers,signals}=await api('call',{room:session.room,peer:session.id});
  if(call!==session)return;
  for(const [id,link] of session.links){
    if(peers.includes(id))continue;
    link.pc.close();
    session.links.delete(id);
    document.getElementById('media-'+id)?.remove();
  }
  for(const id of peers){
    if(session.id<id&&!session.links.has(id))await connect(session,id,true);
  }
  for(const {from,signal:data} of signals){
    if(!peers.includes(from)||!data)continue;
    const {pc,candidates}=session.links.get(from)||await connect(session,from,false);
    if(data.description){
      await pc.setRemoteDescription(data.description);
      if(data.description.type==='offer'){
        const [audio,video]=pc.getTransceivers();
        await audio.sender.replaceTrack(session.audio);
        audio.direction='sendrecv';
        await video.sender.replaceTrack(session.video);
        video.direction='sendrecv';
        await pc.setLocalDescription(await pc.createAnswer());
        await signal(session,from,{description:pc.localDescription});
      }
      for(const candidate of candidates.splice(0))await pc.addIceCandidate(candidate);
    }
    if(data.candidate){
      if(pc.remoteDescription)await pc.addIceCandidate(data.candidate);
      else candidates.push(data.candidate);
    }
  }
}
async function polling(session){
  if(call!==session)return;
  try{
    await tick(session);
  }catch(error){
    if(call===session){
      await stopCall();
      report(error.message);
    }
    return;
  }
  if(call===session)session.timer=setTimeout(()=>polling(session),600);
}
async function stopCall(){
  const session=call;
  if(!session)return;
  call=null;
  clearTimeout(session.timer);
  session.audio.stop();
  session.video?.stop();
  for(const {pc} of session.links.values())pc.close();
  $('streams').replaceChildren();
  $('call').hidden=true;
  $('join').disabled=false;
  await api('leave',{room:session.room,peer:session.id}).catch(()=>{});
}
$('join').onclick=run(async()=>{
  if(!endpoint)throw Error('Connect a live server to make a call.');
  if(!navigator.mediaDevices)throw Error('Calls require HTTPS or localhost.');
  $('join').disabled=true;
  let audio;
  const target=roomId, id=crypto.randomUUID();
  try{
    [audio]=(await navigator.mediaDevices.getUserMedia({audio:true})).getAudioTracks();
    const ice=read('ice',[{urls:'stun:stun.l.google.com:19302'}]);
    if(roomId!==target)throw Error('Conversation changed during setup.');
    await api('join',{room:target,peer:id});
    if(roomId!==target){
      await api('leave',{room:target,peer:id});
      throw Error('Conversation changed during setup.');
    }
    call={id,room:target,audio,video:null,links:new Map(),ice};
    $('call').hidden=false;
    $('mic').textContent='Mute';
    polling(call);
  }catch(error){
    audio?.stop();
    $('join').disabled=false;
    throw error;
  }
});
$('leave').onclick=run(stopCall);
$('mic').onclick=()=>{
  if(!call)return;
  call.audio.enabled=!call.audio.enabled;
  $('mic').textContent=call.audio.enabled?'Mute':'Unmute';
};
async function videoTrack(session,track,source){
  if(call!==session){track?.stop();return;}
  session.video?.stop();
  session.video=track;
  session.source=source;
  if(track){
    track.onended=()=>{if(session.video===track)videoTrack(session,null,null).catch(error=>report(error.message));};
    addVideo('self',new MediaStream([track]));
  }else document.getElementById('media-self')?.remove();
  $('screen').textContent=source==='screen'?'Stop sharing':'Share screen';
  $('camera').textContent=source==='camera'?'Camera off':'Camera';
  for(const {pc} of session.links.values()){
    const video=pc.getTransceivers().find(transceiver=>transceiver.receiver.track.kind==='video');
    await video?.sender.replaceTrack(track);
  }
}
$('screen').onclick=run(async()=>{
  const session=call;
  if(!session)return;
  if(session.source==='screen')return videoTrack(session,null,null);
  if(!navigator.mediaDevices.getDisplayMedia)throw Error('Screen sharing is unavailable in this browser.');
  const media=await navigator.mediaDevices.getDisplayMedia({video:true});
  await videoTrack(session,media.getVideoTracks()[0],'screen');
});
$('camera').onclick=run(async()=>{
  const session=call;
  if(!session)return;
  if(session.source==='camera')return videoTrack(session,null,null);
  const media=await navigator.mediaDevices.getUserMedia({video:true});
  await videoTrack(session,media.getVideoTracks()[0],'camera');
});
showProfile();
render();
bottom();
async function sync(){
  try{await refresh();}catch(error){report(error.message);}
  setTimeout(sync,1800);
}
sync();
