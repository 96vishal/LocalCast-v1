'use strict';
// Simulated peer API test: validates browser logic without pretending to exercise a real WebRTC transport.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), vm=require('node:vm'),path=require('node:path');
function fixture(){
  const requests=[];
  class MockRTC {
    constructor(config){this.config=config;this.remoteDescription=null;this.localDescription=null;this.candidates=[];this.tracks=[];this.closed=false;}
    addTrack(track){this.tracks.push(track);}
    async createOffer(){return {type:'offer',sdp:'test offer'};}
    async createAnswer(){return {type:'answer',sdp:'test answer'};}
    async setLocalDescription(value){this.localDescription=value;}
    async setRemoteDescription(value){this.remoteDescription=value;}
    async addIceCandidate(value){if(!this.remoteDescription)throw Error('Remote description missing');this.candidates.push(value);}
    close(){this.closed=true;}
  }
  const context=vm.createContext({RTCPeerConnection:MockRTC,fetch:async (url,options)=>{requests.push({url,method:options.method,body:options.body&&JSON.parse(options.body),headers:options.headers});return {ok:true,json:async()=>({ok:true})};},setTimeout,Promise,console});
  vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../public/common.js'),'utf8')+'\nthis.LocalPeer=LocalPeer;',context);
  return {LocalPeer:context.LocalPeer,requests};
}
test('receiver buffers ICE until offer, sends answer, closes on remote end',async()=>{
  const {LocalPeer,requests}=fixture();let ended;
  const peer=new LocalPeer('receiver-token',{end:reason=>{ended=reason;}});
  const candidate={candidate:'test',sdpMid:'0'};
  await peer.message({type:'ice',candidate});assert.equal(peer.pc.candidates.length,0);
  await peer.message({type:'offer',description:{type:'offer',sdp:'offer'}});
  assert.equal(peer.pc.candidates[0],candidate);assert.equal(requests[0].body.type,'answer');assert.equal(requests[0].headers.Authorization,'Bearer receiver-token');
  await peer.message({type:'end',reason:'Stopped.'});assert.equal(peer.active,false);assert.equal(peer.pc.closed,true);assert.equal(ended,'Stopped.');
});
test('sender adds audio/video tracks and relays offer, then applies answer',async()=>{
  const {LocalPeer,requests}=fixture();const peer=new LocalPeer('sender-token');
  const video={kind:'video'},audio={kind:'audio'};
  await peer.offer({getTracks:()=>[video,audio]});assert.equal(peer.pc.tracks.length,2);assert.equal(requests[0].body.type,'offer');assert.equal(peer.pc.config.iceServers.length,0);
  await peer.message({type:'answer',description:{type:'answer',sdp:'answer'}});
  assert.equal(peer.pc.remoteDescription.type,'answer');peer.close();assert.equal(peer.pc.closed,true);assert.equal(requests[1].url,'/api/end');
});
