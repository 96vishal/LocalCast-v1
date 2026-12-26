'use strict';
// LocalCast v1: static pages and authenticated, LAN-only JSON signaling.
// Audio/video travels directly between browser peers, never through this server.
const http = require('node:http');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const PORT = Number(process.env.PORT || 8080);
if (!Number.isInteger(PORT) || PORT < 1024 || PORT > 65535) throw new Error('PORT must be 1024–65535');
function LAN() {
  try { return Object.values(os.networkInterfaces()).flat().filter(x => (x.family === 'IPv4' || x.family === 4) && !x.internal).map(x => x.address); }
  catch { return []; } // Some restricted environments permit only loopback.
}
const trustedHosts = () => new Set(['localhost', '127.0.0.1', ...LAN()].map(x => `${x}:${PORT}`));
const rooms = new Map();
const tokens = new Map();
const now = () => Date.now();
const id = () => crypto.randomBytes(24).toString('hex');
const MAX_ROOMS = 20;
const IDLE_MS = 180000;
const MAX_AGE = 12 * 60 * 60 * 1000;
const staticFiles = new Map([
  ['/', ['sender.html','text/html; charset=utf-8']],
  ['/sender', ['sender.html','text/html; charset=utf-8']],
  ['/receiver', ['receiver.html','text/html; charset=utf-8']],
  ['/diagnostics', ['diagnostics.html','text/html; charset=utf-8']],
  ['/style.css', ['style.css','text/css; charset=utf-8']],
  ['/common.js', ['common.js','application/javascript; charset=utf-8']],
  ['/sender.js', ['sender.js','application/javascript; charset=utf-8']],
  ['/receiver.js', ['receiver.js','application/javascript; charset=utf-8']],
  ['/diagnostics.js', ['diagnostics.js','application/javascript; charset=utf-8']]
]);
function send(res, status, data) {
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(data));
}
function fail(res, status, error) { send(res, status, {error}); }
function isLoopback(req) { return req.socket.remoteAddress === '127.0.0.1' || req.socket.remoteAddress === '::1' || req.socket.remoteAddress === '::ffff:127.0.0.1'; }
function addPeer(room, role) {
  const peer = { token:id(), role, room, lastSeen:now(), queue:[] };
  room[role] = peer; tokens.set(peer.token, peer); return peer;
}
function closeRoom(room, reason) {
  if (room.closedAt) return;
  room.closedAt = now(); room.reason = reason;
  for (const peer of [room.receiver,room.sender]) if (peer) peer.queue.push({type:'end', reason});
}
function deleteRoom(room) {
  for (const peer of [room.receiver,room.sender]) if (peer) tokens.delete(peer.token);
  rooms.delete(room.code);
}
function prune() {
  for (const room of rooms.values()) {
    if (room.closedAt) { if (now()-room.closedAt>60000) deleteRoom(room); continue; }
    if (now()-room.created>MAX_AGE || [room.receiver,room.sender].some(p=>p && now()-p.lastSeen>IDLE_MS)) closeRoom(room,'Session timed out. Create a new pairing code.');
  }
}
setInterval(prune,5000).unref();
async function jsonBody(req) {
  const chunks=[]; let size=0;
  for await (const chunk of req) { size+=chunk.length; if(size>128*1024){const err=new Error('Request too large');err.status=413;throw err;} chunks.push(chunk); }
  try { const data=JSON.parse(Buffer.concat(chunks).toString('utf8')); if (!data || typeof data!=='object' || Array.isArray(data)) throw Error(); return data; }
  catch { const err=new Error('Invalid JSON');err.status=400;throw err; }
}
const server = http.createServer(async (req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  try {
    // Reject unexpected hostnames and cross-origin browser requests (DNS-rebinding/CSRF protection).
    if (!trustedHosts().has(req.headers.host)) return fail(res,403,'Use localhost or the Mac local IPv4 address printed in Terminal.');
    if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) return fail(res,403,'Cross-origin requests are not allowed.');
    const url = new URL(req.url, `http://${req.headers.host}`);
    const route = url.pathname;

    const allowedNavigation =
        req.method === 'GET' &&
        ['/', '/sender', '/receiver', '/diagnostics'].includes(route) &&
        req.headers['sec-fetch-mode'] === 'navigate' &&
        req.headers['sec-fetch-dest'] === 'document';

    if (
        req.headers['sec-fetch-site'] === 'cross-site' &&
        !allowedNavigation
    ) {
        return fail(res, 403, 'Cross-site requests are not allowed.');
    }
    if(req.method==='GET' && staticFiles.has(route)){
      if ((route==='/'||route==='/sender') && !isLoopback(req)) {
        res.writeHead(302,{'Location':'/receiver'}); return res.end();
      }
      const [file,mime]=staticFiles.get(route); const bytes=fs.readFileSync(path.join(__dirname,'public',file));
      res.writeHead(200,{'Content-Type':mime});return res.end(bytes);
    }
    if(req.method==='GET' && route==='/api/info') return send(res,200,{receiverUrls:LAN().map(ip=>`http://${ip}:${PORT}/receiver`),senderUrl:`http://127.0.0.1:${PORT}/sender`});
    if (!route.startsWith('/api/')) return fail(res,404,'Not found');
    if(req.method==='POST' && !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||'')) return fail(res,415,'Send JSON');
    prune();
    if(req.method==='POST' && route==='/api/rooms'){
      await jsonBody(req);
      if(rooms.size>=MAX_ROOMS) return fail(res,429,'Too many rooms. Wait one minute or restart the server.');
      let code; do {code=String(crypto.randomInt(100000,1000000));} while(rooms.has(code));
      const room={code,created:now(),closedAt:null,receiver:null,sender:null};rooms.set(code,room);
      const peer=addPeer(room,'receiver');return send(res,201,{code,token:peer.token});
    }
    if(req.method==='POST' && route==='/api/join'){
      // The sender MUST run on the Mac's loopback address (also required for browser capture).
      if(!isLoopback(req)) return fail(res,403,'Start casting from the Mac sender page at 127.0.0.1.');
      const {code}=await jsonBody(req);const room=rooms.get(String(code));
      if(!room||room.closedAt) return fail(res,404,'Pairing code expired or incorrect. Create a new receiver code.');
      if(room.sender) return fail(res,409,'This receiver is already paired. Create a new code.');
      const peer=addPeer(room,'sender');room.receiver.queue.push({type:'joined'});
      return send(res,200,{token:peer.token});
    }
    const token=(req.headers.authorization||'').replace(/^Bearer /,'');
    const peer=tokens.get(token);
    if(!peer) return fail(res,401,'Session no longer exists. Create a new pairing code.');
    if(peer.role==='sender'&&!isLoopback(req)) return fail(res,403,'Sender is local only.');
    const room=peer.room;peer.lastSeen=now();
    if(req.method==='GET' && route==='/api/poll') return send(res,200,{messages:peer.queue.splice(0),closed:Boolean(room.closedAt),reason:room.reason||''});
    if(req.method==='POST' && route==='/api/end'){
      await jsonBody(req);closeRoom(room,peer.role==='sender'?'Casting stopped by sender.':'Receiver disconnected.');return send(res,200,{ok:true});
    }
    if(req.method==='POST' && route==='/api/signal'){
      if(room.closedAt) return fail(res,409,'Session closed');
      const message=await jsonBody(req);
      const other=peer.role==='sender'?room.receiver:room.sender;
      if(!other) return fail(res,409,'No other device paired');
      let item;
      if((message.type==='offer'&&peer.role==='sender')||(message.type==='answer'&&peer.role==='receiver')){
        if(!message.description||message.description.type!==message.type||typeof message.description.sdp!=='string')return fail(res,400,'Invalid description');
        item={type:message.type,description:{type:message.type,sdp:message.description.sdp}};
      } else if(message.type==='ice' && message.candidate && typeof message.candidate.candidate==='string') {
        item={type:'ice',candidate:message.candidate};
      } else return fail(res,400,'Invalid signal');
      if(other.queue.length>=150) {closeRoom(room,'Signaling queue exceeded. Re-pair.');return fail(res,429,'Signaling queue exceeded');}
      other.queue.push(item);return send(res,200,{ok:true});
    }
    return fail(res,404,'Unknown endpoint');
  } catch(err){if(!res.headersSent&&!res.destroyed)fail(res,err.status||500,err.status?err.message:'Server error');else if(!res.destroyed)res.end();if(!err.status)console.error(err.message);}
});
server.on('error',err=>{console.error(err.code==='EADDRINUSE'?`Port ${PORT} is busy. Try PORT=8081 node server.js`:err.message);process.exitCode=1;});
server.listen(PORT,'0.0.0.0',()=>{
  console.log('\nLocalCast v1 running. Keep this Terminal open.');
  console.log(`Sender:   http://127.0.0.1:${PORT}/sender`);
  if(!LAN().length) console.log('No non-loopback IPv4 address available. Check Wi-Fi connection.');
  for(const ip of LAN()) console.log(`Receiver: http://${ip}:${PORT}/receiver   (diagnostics: /diagnostics)`);
  console.log('Use only your trusted home network. Stop with Ctrl+C.\n');
});
