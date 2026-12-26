'use strict';
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const net=require('node:net');
const os=require('node:os');
const path=require('node:path');
let child,base,port;
before(async()=>{
  const listener=net.createServer();await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));port=listener.address().port;await new Promise(resolve=>listener.close(resolve));
  base='http://127.0.0.1:'+port;
  child=spawn(process.execPath,[path.resolve(__dirname,'../server.js')],{env:{...process.env,PORT:String(port)},stdio:['ignore','pipe','pipe']});
  await new Promise((resolve,reject)=>{let out='';const timer=setTimeout(()=>reject(new Error('Server did not start')),5000);child.stdout.on('data',chunk=>{out+=chunk;if(out.includes('LocalCast v1 running')){clearTimeout(timer);resolve();}});child.on('error',reject);child.on('exit',()=>{clearTimeout(timer);reject(new Error('Server exited'));});});
});
after(()=>{if(child)child.kill();});
async function call(route,{method='GET',body,token,headers={},url=base}={}){
  const response=await fetch(url+route,{method,headers:{...headers,...(method==='POST'?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},body:method==='POST'?JSON.stringify(body||{}):undefined,redirect:'manual'});
  return {status:response.status,data:await response.json()};
}
test('static pages, info and host guard',async()=>{
  for(const path of ['/sender','/receiver','/diagnostics','/common.js','/style.css'])assert.equal((await fetch(base+path)).status,200);
  const info=await call('/api/info');assert.equal(info.status,200);assert.equal(info.data.senderUrl,base+'/sender');
  const bad=await call('/api/info',{headers:{Origin:'https://untrusted.example'}});assert.equal(bad.status,403);
  const host=await new Promise((resolve,reject)=>{require('node:http').get(base+'/api/info',{headers:{Host:'untrusted.example:'+port}},res=>{res.resume();resolve(res.statusCode);}).on('error',reject);});assert.equal(host,403);
});
test('PIN pairing, authentication, signaling both ways and end',async()=>{
  const room=await call('/api/rooms',{method:'POST'});assert.equal(room.status,201);assert.match(room.data.code,/^\d{6}$/);
  assert.equal((await call('/api/join',{method:'POST',body:{code:'000000'}})).status,404);
  const join=await call('/api/join',{method:'POST',body:{code:room.data.code}});assert.equal(join.status,200);assert.notEqual(join.data.token,room.data.token);
  assert.equal((await call('/api/join',{method:'POST',body:{code:room.data.code}})).status,409);
  assert.equal((await call('/api/poll')).status,401);
  assert.deepEqual((await call('/api/poll',{token:room.data.token})).data.messages,[{type:'joined'}]);
  const offer={type:'offer',description:{type:'offer',sdp:'synthetic SDP'}};
  assert.equal((await call('/api/signal',{method:'POST',token:join.data.token,body:offer})).status,200);
  assert.deepEqual((await call('/api/poll',{token:room.data.token})).data.messages,[offer]);
  const answer={type:'answer',description:{type:'answer',sdp:'synthetic answer'}};
  assert.equal((await call('/api/signal',{method:'POST',token:room.data.token,body:answer})).status,200);
  assert.deepEqual((await call('/api/poll',{token:join.data.token})).data.messages,[answer]);
  const ice={type:'ice',candidate:{candidate:'candidate:synthetic',sdpMid:'0',sdpMLineIndex:0}};
  assert.equal((await call('/api/signal',{method:'POST',token:join.data.token,body:ice})).status,200);
  assert.deepEqual((await call('/api/poll',{token:room.data.token})).data.messages,[ice]);
  assert.equal((await call('/api/signal',{method:'POST',token:room.data.token,body:offer})).status,400);
  assert.equal((await call('/api/end',{method:'POST',token:join.data.token})).status,200);
  const end=await call('/api/poll',{token:room.data.token});assert.equal(end.data.closed,true);assert.equal(end.data.messages[0].type,'end');
});
test('non-loopback browser can receive but cannot pair as a sender',async t=>{
  let ip;try{ip=Object.values(os.networkInterfaces()).flat().find(x=>(x.family==='IPv4'||x.family===4)&&!x.internal)?.address;}catch{}
  if(!ip)return t.skip('No LAN address');
  const url='http://'+ip+':'+port,receiver=await call('/api/rooms',{method:'POST',url});assert.equal(receiver.status,201);
  const response=await fetch(url+'/sender',{redirect:'manual'});assert.equal(response.status,302);assert.equal(response.headers.get('location'),'/receiver');
  assert.equal((await call('/api/join',{method:'POST',url,body:{code:receiver.data.code}})).status,403);
  await call('/api/end',{method:'POST',url,token:receiver.data.token});
});
