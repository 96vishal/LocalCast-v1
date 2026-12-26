'use strict';
let peer=null, incoming=null, creating=false;
const pairPanel=$('pair-panel'),playerPanel=$('player-panel'),video=$('video'),sound=$('sound'),newCode=$('new-code'),connection=$('connection');
function showPair(message,kind='') {
  pairPanel.hidden=false;playerPanel.hidden=true;
  $('pair-code').textContent='······';status($('status'),message,kind);newCode.disabled=false;
}
function clearPlayer() {
  if(incoming)incoming.getTracks().forEach(track=>track.stop());
  incoming=null;video.pause();video.srcObject=null;video.muted=true;
  sound.disabled=true;sound.textContent='Enable sound';$('stats').textContent='';$('play-status').textContent='Waiting for video…';
}
function finish(message,kind='',notify=true) {
  const previous=peer;peer=null;if(previous)previous.close(notify);clearPlayer();showPair(message,kind);
}
function onState(state) {
  connection.textContent=state;
  if(state==='disconnected')$('play-status').textContent='Connection interrupted; waiting for sender.';
}
function onTrack(event) {
  if(!incoming)incoming=new MediaStream();
  if(!incoming.getTracks().some(track=>track.id===event.track.id))incoming.addTrack(event.track);
  if(video.srcObject!==incoming)video.srcObject=incoming;
  pairPanel.hidden=true;playerPanel.hidden=false;
  const hasAudio=incoming.getAudioTracks().length>0;
  sound.disabled=!hasAudio;
  $('play-status').textContent=hasAudio?'Video is playing muted. Select Enable sound to hear shared audio.':'Video track received. No shared audio track yet.';
  const playing=video.play();
  if(playing&&playing.catch)playing.catch(()=>{$('play-status').textContent='Autoplay blocked. Use the video controls to play.';video.controls=true;});
}
async function createRoom() {
  if(creating)return;
  if(!compatible()){
    showPair('WebRTC or a required playback API is unavailable. Open Browser diagnostics.','error');newCode.disabled=true;return;
  }
  creating=true;newCode.disabled=true;
  const previous=peer;peer=null;if(previous)previous.close(true);clearPlayer();pairPanel.hidden=false;playerPanel.hidden=true;
  status($('status'),'Creating pairing code…');
  try {
    const result=await api('rooms',{method:'POST'});
    try{peer=new LocalPeer(result.token,{joined:()=>{status($('status'),'Sender connected. Negotiating stream…','good');},state:onState,track:onTrack,end:reason=>finish(reason,'',false),error:error=>finish(error.message,'error',false)});}
    catch(error){api('end',{method:'POST',token:result.token}).catch(()=>{});throw error;}
    $('pair-code').textContent=result.code;
    status($('status'),'Waiting for your MacBook to connect.','good');
    peer.poll();
  } catch(error) {showPair(error.message,'error');}
  finally{creating=false;newCode.disabled=false;}
}
newCode.addEventListener('click',createRoom);
$('disconnect').addEventListener('click',()=>finish('Receiver disconnected. Select New pairing code to cast again.'));
sound.addEventListener('click',async()=>{
  if(!incoming||!incoming.getAudioTracks().length)return;
  video.muted=!video.muted;
  try{await video.play();sound.textContent=video.muted?'Enable sound':'Mute sound';$('play-status').textContent=video.muted?'Audio muted.':'Shared audio enabled. Use the projector volume control.';}
  catch{video.muted=true;video.controls=true;sound.textContent='Enable sound';$('play-status').textContent='Audio playback blocked. Try the video controls.';}
});
$('fullscreen').addEventListener('click',async()=>{
  const screen=$('screen');
  try{if(document.fullscreenElement&&document.exitFullscreen)await document.exitFullscreen();else if(screen.requestFullscreen)await screen.requestFullscreen();else if(video.webkitEnterFullscreen)video.webkitEnterFullscreen();else if(screen.webkitRequestFullscreen)screen.webkitRequestFullscreen();else $('play-status').textContent='Fullscreen is not supported by this browser.';}
  catch(error){$('play-status').textContent='Fullscreen unavailable: '+error.message;}
});
setInterval(()=>{if(incoming&&video.videoWidth)$('stats').textContent=video.videoWidth+' × '+video.videoHeight+' · '+(incoming.getAudioTracks().length?'audio available':'video only');},1000);
window.addEventListener('pagehide',()=>{if(peer)peer.close(true);});
createRoom();
