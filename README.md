# LocalCast v1
Local screen casting from a MacBook to a projector or another browser on the same trusted home Wi-Fi.

## What this version includes

- Mac sender interface, projector receiver interface and a separate diagnostics page.
- Six-digit pairing code, one receiver per session.
- Screen, window or browser-tab capture through the browser's built-in picker.
- Requested 720p or 1080p at up to 30 fps (actual resolution, frame rate and bitrate are browser/network-dependent).
- Optional shared audio when the capture API provides an audio track.
- Receiver enable/mute sound, full screen and disconnect controls.
- Direct encrypted WebRTC media; no external ICE servers configured. No cloud account, public IP, port forwarding or Google Cast/Miracast protocol required.
- Dependency-free Node.js server using HTTP JSON signaling (short polling), not a WebSocket library.

**Important:** This is an original local casting app, not a Chromecast, Miracast or AirPlay-compatible receiver. The projector must run the supplied receiver page in a compatible browser. The first version does not support iPhone screen capture, discovery, media-file casting, forced audio capture, or a fallback for a projector without WebRTC.

## 1. Install Node.js on the MacBook

1. Visit https://nodejs.org/en/download and use the LTS installer for macOS Apple Silicon (ARM64). Node.js 22 or newer is supported.
2. Open Terminal (Applications > Utilities > Terminal).
3. Check:

```bash
node --version
```

If it says command not found, finish the installer, close and reopen Terminal. If you already have a supported Node version, skip installation.

## 2. Extract and start the project

1. Download the ZIP and double-click it in Finder. It contains a folder named `LocalCast-v1`.
2. Open Terminal. If the extracted folder is in Downloads, run:

```bash
cd ~/Downloads/LocalCast-v1
node server.js
```

If it is elsewhere, type `cd ` (include a space), drag the extracted folder from Finder into Terminal and press Return, then run `node server.js`.

There are **no npm dependencies**, so npm install is not needed. You may also use `npm start` in the project folder.

Keep this Terminal window running. It prints the sender and receiver URLs, for example:

```text
LocalCast v1 running. Keep this Terminal open.
Sender:   http://127.0.0.1:8080/sender
Receiver: http://192.168.1.10:8080/receiver
```

The IP above is only an example. Use the address printed on *your* MacBook. If multiple addresses appear, use the one for Airtel Wi-Fi. Check System Settings > Wi-Fi > Details > TCP/IP > IP Address, or try `ipconfig getifaddr en0` in another Terminal window (interface names may differ).

If port 8080 is already in use:

```bash
PORT=8081 node server.js
```

Use the new printed URLs on both devices.

## 3. Connect the projector and test its browser

1. Connect the MacBook and projector to the same Airtel Xstream Fiber home network. Avoid guest networks and network/client isolation. Wi-Fi bands may differ if both are bridged into the same LAN.
2. Open the Mac Wi-Fi receiver URL on the projector's web browser. Use `http://` plus the actual Mac IP, not 127.0.0.1 on the projector.
3. The LocalCast receiver should display a six-digit code.
4. If it stays at “Checking browser” or says incompatible, open Browser diagnostics, or manually type the same IP/port with `/diagnostics` instead of `/receiver`.
5. Look for WebRTC (RTCPeerConnection), Fetch/Promise, MediaStream, and video stream playback. The secure-context/capture field is informational on the receiver: a basic receiver may work over local HTTP even though screen capture requires a secure context on the sender. Browser API checks do not guarantee successful decoding.
6. As a cross-check, open the same receiver URL on your iPhone. If the iPhone loads it but the projector does not, focus on the projector browser or Wi-Fi setup.

## 4. Cast the MacBook screen

1. On the Mac, open a current desktop Chrome or Edge browser.
2. Open **http://127.0.0.1:8080/sender** (or the port printed by the server). Use loopback, not the LAN IP: capture needs a trusted context.
3. Type the six-digit code displayed on the projector.
4. Select 720p / 30 fps for your first test.
5. Keep Request shared audio selected if you want sound.
6. Click Start casting. Select an entire screen, a window or browser tab from the browser's screen-sharing picker. Click Share.
7. If macOS requests permission, grant your chosen browser access in System Settings > Privacy & Security > Screen Recording or Screen & System Audio Recording (the name varies by macOS version). Relaunch the browser if macOS asks, then try again with a new code if necessary.
8. The Mac should show a preview and the projector should display your screen. Click Fullscreen on the receiver if desired.
9. If you want to hear the shared audio, click Enable sound once the receiver has an audio track. Set a suitable volume on the projector.
10. Stop with the sender's Stop casting button, the browser's sharing-stop control, or the receiver's Disconnect button. Generate a new code before the next cast.

The sender page shows the actual capture settings when the browser provides them; the receiver shows decoded video dimensions.

## 5. Test audio and performance

Start with a browser tab playing a short local, user-owned video or other permitted audio, and choose the tab-audio option if your browser offers it. Chrome/Edge on macOS may capture tab audio but not all screen/window/system audio sources. LocalCast asks for audio; the browser decides whether a track is available. If the Mac reports “No shared audio track”, the projector will correctly remain video-only. A future native macOS sender using ScreenCaptureKit can offer better control over system audio.

For the first test, use 720p on the same Wi-Fi. If it is stable, try 1080p. Video quality/latency is not guaranteed; projector browser decoding and your Wi-Fi may be limiting factors. Avoid sharing confidential material and sensitive notifications.

## 6. Troubleshooting

| Symptom | Next step |
| --- | --- |
| Projector can't load URL | Confirm the Mac is on Wi-Fi, use its actual IPv4 address, keep Node running, and make sure the projector is on the same LAN. Test the URL on your iPhone. |
| iPhone/projector cannot connect | On the Mac, allow Node.js incoming connections if macOS prompts; check System Settings > Network > Firewall and applicable Local Network permissions. Keep the firewall enabled. Avoid guest isolation. |
| Browser says WebRTC unsupported | Check /diagnostics. A newer browser, Android-based receiver device or HDMI-connected computer may be needed. The current receiver does not fall back to Miracast automatically. |
| Mac screen picker doesn't open | Use the loopback sender URL in a current Chrome/Edge; check screen-recording permissions, click Start Casting again. |
| Pairing code expired | Click New pairing code on the projector and use the new number. |
| Connected, but no video | Check direct LAN connectivity, browser/codec support, try a lower quality, restart pairing. Some old projector browsers may advertise WebRTC without usable hardware decoding. |
| Video but no audio | Enable sound on projector, check its volume, and confirm the sender reports an audio track. Try a Chrome/Edge browser tab with its audio-sharing option. |
| Black video only for protected content | DRM-protected content may not be capturable. Test with your own screen or local media instead. Do not bypass protection. |
| Port already in use | Restart with PORT=8081 node server.js; update both URLs. |
| Need a fresh start | Stop server with Ctrl+C and run node server.js again. |

## 7. Source and architecture

```text
LocalCast-v1/
  package.json
  server.js
  README.md
  public/
    sender.html
    receiver.html
    diagnostics.html
    style.css
    common.js
    sender.js
    receiver.js
    diagnostics.js
  tests/
    server.test.js
    peer.test.js
```

The receiver creates a room and displays a randomly assigned six-digit pairing code. The sender, restricted to the Mac's loopback interface, joins using that code and receives a separate random session token. The receiver and sender poll the server for SDP descriptions and ICE candidates. The browser's WebRTC implementation establishes the direct media connection using local candidates. The server never receives or stores the video/audio stream; it maintains only in-memory session and signaling data. The sender closes capture tracks when casting ends.

Development reading:
- https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia
- https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Signaling_and_video_calling

## 8. Tests and status

Run from the LocalCast-v1 folder:

```bash
npm test
```

This executes Node's built-in test runner: static routes, session pairing, signaling messages and role/token checks, cross-origin/host restrictions, and simulated browser-peer logic (buffering ICE until SDP, offer/answer and closing). An additional LAN-interface test runs when a non-loopback IPv4 network interface is available.

During preparation, four tests passed, with the non-loopback test skipped because no accessible LAN interface was available. JS syntax was checked. A real Chromium integration test was attempted but the local Chromium executable was unavailable; actual WebRTC video/audio playback and the projector browser are therefore **not yet verified**. The tests using simulated peer objects do not establish end-to-end media compatibility. Follow the live test procedure above on your devices.

## 9. Security and limits

Use only on a trusted home network. The V1 pages and signaling are plain HTTP, so the six-digit code and session signaling are not a substitute for authenticated TLS on an untrusted network. WebRTC encrypts media, but its signaling is not protected against an on-path LAN attacker here. Do not port-forward the Node server, expose it to the public internet, or use it on public Wi-Fi. Stop it when finished. The server does not require administrator privileges.
