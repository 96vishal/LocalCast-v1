(function(){
  var table=document.getElementById('results'), video=document.createElement('video');
  var rtc=!!window.RTCPeerConnection;
  var items=[
    ['JavaScript',true,'Available'],
    ['RTCPeerConnection (WebRTC)',rtc,rtc?'Available':'Not supported'],
    ['Fetch and Promise',!!(window.fetch&&window.Promise),window.fetch&&window.Promise?'Available':'Not supported'],
    ['MediaStream',!!window.MediaStream,window.MediaStream?'Available':'Not supported'],
    ['Video stream playback', 'srcObject' in video, 'srcObject' in video?'Available':'Not supported'],
    ['H.264 playback hint',true,video.canPlayType('video/mp4; codecs="avc1.42E01E"')||'Unknown'],
    ['VP8 playback hint',true,video.canPlayType('video/webm; codecs="vp8"')||'Unknown'],
    ['Secure context (capture)',true,window.isSecureContext?'Yes':'No — receiver may still work'],
    ['Display capture API (sender)',true,navigator.mediaDevices&&navigator.mediaDevices.getDisplayMedia?'Available':'Not available here']
  ];
  while(table.firstChild)table.removeChild(table.firstChild);
  items.forEach(function(item){var tr=document.createElement('tr'),a=document.createElement('td'),b=document.createElement('td');a.textContent=item[0];b.textContent=item[2];b.className=item[1]?'good':'error';tr.appendChild(a);tr.appendChild(b);table.appendChild(tr);});
  var compatible=rtc&&window.fetch&&window.Promise&&window.MediaStream&&('srcObject' in video);
  var verdict=document.getElementById('verdict');
  verdict.textContent=compatible?'Receiver API checks passed. Try a real cast.':'Receiver compatibility checks failed. A newer browser or external receiver is needed.';
  verdict.className='status '+(compatible?'good':'error');
  document.getElementById('agent').textContent=navigator.userAgent;
}());
