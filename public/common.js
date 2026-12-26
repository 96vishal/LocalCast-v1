'use strict';
const $ = id => document.getElementById(id);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function api(route, {method='GET', data, token, keepalive=false}={}) {
  const headers={};
  if(token) headers.Authorization='Bearer '+token;
  if(method==='POST') headers['Content-Type']='application/json';
  const response=await fetch('/api/'+route,{method,headers,body:method==='POST'?JSON.stringify(data||{}):undefined,cache:'no-store',keepalive});
  const body=await response.json();
  if(!response.ok){const error=new Error(body.error||('HTTP '+response.status));error.status=response.status;throw error;}
  return body;
}
function status(element,message,kind='') {element.textContent=message;element.className='status'+(kind?' '+kind:'');}
function compatible() {return !!(window.RTCPeerConnection&&window.fetch&&window.Promise&&window.MediaStream&&('srcObject' in document.createElement('video')));}
function stateOf(pc) {return pc.connectionState||pc.iceConnectionState;}
function candidateJSON(c){return c.toJSON?c.toJSON():{candidate:c.candidate,sdpMid:c.sdpMid,sdpMLineIndex:c.sdpMLineIndex,usernameFragment:c.usernameFragment};}
class LocalPeer {
  constructor(token, handlers={}) {
    this.token=token;this.handlers=handlers;this.active=true;this.pendingIce=[];this.outbox=Promise.resolve();
    // No public STUN/TURN servers: only local ICE candidates are used.
    this.pc=new RTCPeerConnection({iceServers:[]});
    this.pc.onicecandidate=event=>{if(event.candidate&&this.active)this.send({type:'ice',candidate:candidateJSON(event.candidate)}).catch(error=>this.fail(error));};
    const report=()=>{if(!this.active)return;const state=stateOf(this.pc);if(this.handlers.state)this.handlers.state(state);if(state==='failed'||this.pc.iceConnectionState==='failed')this.fail(new Error('Direct connection failed. Check same Wi-Fi, firewall and projector WebRTC support.'));};
    this.pc.onconnectionstatechange=report;this.pc.oniceconnectionstatechange=report;
    this.pc.ontrack=event=>{if(this.active&&this.handlers.track)this.handlers.track(event);};
  }
  send(message) {
    // Serialize outgoing signals. Incoming candidates are buffered until SDP arrives.
    this.outbox=this.outbox.then(()=>this.active?api('signal',{method:'POST',data:message,token:this.token}):undefined);
    return this.outbox;
  }
  async offer(stream) {
    stream.getTracks().forEach(track=>this.pc.addTrack(track,stream));
    const offer=await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    await this.send({type:'offer',description:{type:this.pc.localDescription.type,sdp:this.pc.localDescription.sdp}});
  }
  async remote(description) {
    await this.pc.setRemoteDescription(description);
    for(const candidate of this.pendingIce.splice(0)) await this.pc.addIceCandidate(candidate);
  }
  async message(message) {
    if(message.type==='end'){this.finish(message.reason||'Casting ended.');return;}
    if(message.type==='joined'){if(this.handlers.joined)this.handlers.joined();return;}
    if(message.type==='ice'){
      if(this.pc.remoteDescription)await this.pc.addIceCandidate(message.candidate);
      else this.pendingIce.push(message.candidate);
      return;
    }
    if(message.type==='offer'){
      await this.remote(message.description);
      const answer=await this.pc.createAnswer();
      await this.pc.setLocalDescription(answer);
      await this.send({type:'answer',description:{type:this.pc.localDescription.type,sdp:this.pc.localDescription.sdp}});
    } else if(message.type==='answer') await this.remote(message.description);
  }
  async poll() {
    let failures=0;
    while(this.active){
      let result;
      try {
        result=await api('poll',{token:this.token});
      } catch(error) {
        if(!this.active)return;
        if(error.status===401||error.status===409||++failures>=3){this.fail(error);return;}
        await sleep(750);continue;
      }
      if(!this.active)return;
      failures=0;
      try {
        for(const message of result.messages){if(!this.active)return;await this.message(message);}
        if(result.closed&&this.active){this.finish(result.reason||'Session ended.');return;}
      } catch(error) {this.fail(error);return;}
      await sleep(350);
    }
  }
  finish(reason) {if(!this.active)return;this.close(false);if(this.handlers.end)this.handlers.end(reason);}
  fail(error) {if(!this.active)return;this.close(true);if(this.handlers.error)this.handlers.error(error);}
  close(notify=true) {
    if(!this.active)return;this.active=false;this.pc.close();
    if(notify)api('end',{method:'POST',token:this.token,keepalive:true}).catch(()=>{});
  }
}
