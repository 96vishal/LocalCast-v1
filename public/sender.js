'use strict';
let peer=null, stream=null, busy=false;
const form=$('form'), start=$('start'), stop=$('stop'), captureStatus=$('status'), preview=$('preview'), code=$('code');
const connection=$('connection');
function controls() {
  start.disabled=busy||!!peer||!compatible()||!navigator.mediaDevices||!navigator.mediaDevices.getDisplayMedia;
  stop.disabled=!peer&&!stream;
  code.disabled=busy||!!peer;$('quality').disabled=busy||!!peer;$('audio').disabled=busy||!!peer;
}
function cleanup(message,kind='',notify=true) {
  const previous=peer;peer=null;if(previous)previous.close(notify);
  const previousStream=stream;stream=null;
  if(previousStream)previousStream.getTracks().forEach(track=>track.stop());
  preview.srcObject=null;$('placeholder').hidden=false;connection.textContent='Idle';$('stats').textContent='No active stream';$('audio-status').textContent='';
  busy=false;status(captureStatus,message,kind);controls();
}
function connectionUpdate(state) {
  connection.textContent=state;
  if(state==='connected'||state==='completed')status(captureStatus,'Casting to your receiver.','good');
  else if(state==='disconnected')status(captureStatus,'Connection interrupted; waiting to reconnect.');
}
async function init() {
  controls();
  if(!compatible()||!navigator.mediaDevices||!navigator.mediaDevices.getDisplayMedia)status(captureStatus,'Screen capture is unavailable. Open this page in a current desktop Chrome or Edge browser at http://127.0.0.1.','error');
  try {
    const result=await api('info');const urls=$('urls');urls.textContent='';
    if(!result.receiverUrls.length)urls.textContent='No local IPv4 address found. Connect Mac to Wi-Fi.';
    for(const url of result.receiverUrls){const item=document.createElement('span');item.textContent=url;urls.appendChild(item);}
  } catch(error){$('urls').textContent='Use the receiver URL printed in Terminal.';}
}
form.addEventListener('submit',async event=>{
  event.preventDefault();if(busy||peer)return;
  const pin=code.value.trim();
  if(!/^[0-9]{6}$/.test(pin)){status(captureStatus,'Enter the six-digit code shown on the receiver.','error');return;}
  if(!navigator.mediaDevices||!navigator.mediaDevices.getDisplayMedia){status(captureStatus,'Display capture unavailable in this browser.','error');return;}
  busy=true;controls();status(captureStatus,'Choose a screen, window or tab to share…');
  try {
    // Must be called directly from a user gesture, before any other asynchronous API call.
    const height=Number($('quality').value), requestAudio=$('audio').checked;
    // const captured=await navigator.mediaDevices.getDisplayMedia({
    const captured =
    await navigator.mediaDevices.getDisplayMedia({
        video: {
            width: { ideal: Math.round(height * 16 / 9) },
            height: { ideal: height },
            frameRate: { ideal: 30, max: 30 }
        },
        audio: requestAudio,
        systemAudio: requestAudio ? 'include' : 'exclude'
    });
  
    stream=captured;
    if(!stream.getVideoTracks().length)throw new Error('No video track was selected.');
    preview.srcObject=stream;$('placeholder').hidden=true;
    try{await preview.play();}catch{}
    $('audio-status').textContent=stream.getAudioTracks().length?'Shared audio track captured. Enable sound on the receiver.':requestAudio?'No shared audio track was provided by the browser. Video will still cast.':'Audio sharing not requested.';
    stream.getVideoTracks()[0].addEventListener('ended',()=>{if(stream===captured)cleanup('Screen sharing ended.');},{once:true});
    status(captureStatus,'Pairing with receiver…');const joined=await api('join',{method:'POST',data:{code:pin}});
    // If sharing was stopped while the join request was underway, close the room as well.
    if(stream!==captured){api('end',{method:'POST',token:joined.token}).catch(()=>{});return;}
    try { peer=new LocalPeer(joined.token,{state:connectionUpdate,end:reason=>cleanup(reason,'',false),error:error=>cleanup(error.message,'error',false)}); }
    catch(error) {api('end',{method:'POST',token:joined.token}).catch(()=>{});throw error;}
    const active=peer;active.poll();await active.offer(captured);
    if(peer!==active)return;
    busy=false;controls();if(stateOf(active.pc)!=='connected')status(captureStatus,'Connecting… accept playback on the receiver if prompted.');
  } catch(error) {
    const message=error.name==='NotAllowedError'?'Screen sharing was cancelled or denied. Check macOS Screen Recording permission and try again.':error.message||String(error);
    cleanup(message,'error');
  }
});
stop.addEventListener('click',()=>cleanup('Casting stopped.'));
setInterval(()=>{
  if(!stream)return;
  const track=stream.getVideoTracks()[0];if(!track)return;
  const settings=track.getSettings?track.getSettings():{};
  const width=settings.width||preview.videoWidth,height=settings.height||preview.videoHeight;
  $('stats').textContent=(width&&height?width+' × '+height:'Video track')+(settings.frameRate?' · '+Math.round(settings.frameRate)+' fps':'')+' · '+(stream.getAudioTracks().length?'audio track':'video only');
},1000);
window.addEventListener('pagehide',()=>{if(peer)peer.close(true);if(stream)stream.getTracks().forEach(track=>track.stop());});
init();
