import { config } from "./config.js";

const $ = id => document.getElementById(id);
const P = config.prefix;

/* ================= helpers ================= */
const COUNTRIES = ("AF AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI CV KH CM CA CF TD CL CN CO KM CG CD CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HK HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KI XK KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MR MU MX FM MD MC MN ME MA MZ MM NA NR NP NL NZ NI NE NG KP MK NO OM PK PW PS PA PG PY PE PH PL PT PR QA RO RU RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA KR SS ES LK SD SR SE CH SY TW TJ TZ TH TL TG TO TT TN TR TM TV UG UA AE GB US UY UZ VU VA VE VN YE ZM ZW").split(" ");
const regionName = new Intl.DisplayNames(["en"], { type: "region" });
const countryName = c => { try { return regionName.of(c); } catch { return c; } };
const flag = c => /^[A-Z]{2}$/.test(c || "") ? String.fromCodePoint(...[...c].map(ch => 127397 + ch.charCodeAt(0))) : "";
const sorted = COUNTRIES.map(c => [c, countryName(c)]).sort((a, b) => a[1].localeCompare(b[1]));
const fillCountries = (sel, first) => sel.innerHTML = `<option value="">${first}</option>` + sorted.map(([c, n]) => `<option value="${c}">${flag(c)} ${n}</option>`).join("");
fillCountries($("j-country"), "Choose your country");
fillCountries($("country-filter"), "All countries");

const esc = s => String(s ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
const rid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, "").slice(0, 20);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} }
};

let toastTimer;
function toast(text) {
  const t = $("toast"); t.textContent = text; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 4000);
}
const show = s => ["auth", "app"].forEach(id => $(id).hidden = id !== s);

/* ================= join / leave ================= */
let me = store.get("talkz_me", null);
let blocked = new Set(store.get("talkz_blocked", []));

$("join-form").addEventListener("submit", e => {
  e.preventDefault();
  me = { id: me?.id || rid(), name: $("j-name").value.trim().slice(0, 30), country: $("j-country").value };
  if (!me.name || !me.country) return;
  store.set("talkz_me", me);
  start();
});

$("logout").onclick = () => {
  if (currentCall) hangUp();
  leaveWorld();
  store.del("talkz_me");
  me = null;
  show("auth");
};

if (me?.id && me.name && me.country) start(); else show("auth");

/* ================= the "world" (who's online) ================= */
let client = null, beat = null;
const people = new Map(); // id -> { id, name, country, seenAt }
const presenceTopic = id => `${P}/presence/${id}`;
const inboxTopic = id => `${P}/inbox/${id}`;

function start() {
  $("me-name").textContent = me.name;
  $("me-flag").textContent = flag(me.country);
  show("app");
  connect(0);
}

function connect(i) {
  if (!window.mqtt) { $("net").textContent = "Offline"; toast("Couldn't load. Check your internet and refresh."); return; }
  const url = config.brokers[i % config.brokers.length];
  setNet(false, "Connecting…");
  client = mqtt.connect(url, {
    clientId: "tz_" + me.id.slice(0, 12) + "_" + Math.random().toString(36).slice(2, 8),
    clean: true, keepalive: 30, connectTimeout: 8000, reconnectPeriod: 3000,
    will: { topic: presenceTopic(me.id), payload: "", retain: true, qos: 1 }
  });
  let everConnected = false;
  client.on("connect", () => {
    everConnected = true;
    setNet(true, "Online");
    client.subscribe([`${P}/presence/+`, inboxTopic(me.id)], { qos: 1 });
    announce();
    clearInterval(beat); beat = setInterval(announce, 30000);
  });
  client.on("reconnect", () => setNet(false, "Reconnecting…"));
  client.on("offline", () => setNet(false, "Offline"));
  client.on("error", () => {});
  client.on("message", onMessage);
  // If the first server can't be reached, try the next one.
  setTimeout(() => {
    if (!everConnected && client && config.brokers.length > 1 && i < config.brokers.length - 1) {
      client.end(true); connect(i + 1);
    }
  }, 9000);
}

function setNet(ok, text) { const n = $("net"); n.textContent = text; n.classList.toggle("ok", ok); }

function announce() {
  if (!client?.connected || !me) return;
  client.publish(presenceTopic(me.id), JSON.stringify({ id: me.id, name: me.name, country: me.country, t: Date.now() }), { retain: true, qos: 1 });
}

function leaveWorld() {
  clearInterval(beat);
  if (client) {
    try { client.publish(presenceTopic(me.id), "", { retain: true, qos: 1 }); } catch {}
    const c = client; setTimeout(() => c.end(true), 300);
    client = null;
  }
  people.clear(); renderPeople();
}
addEventListener("pagehide", () => {
  if (currentCall) send(currentCall.peer.id, { type: "hangup", callId: currentCall.id });
  if (client && me) try { client.publish(presenceTopic(me.id), "", { retain: true, qos: 0 }); } catch {}
});

const clean = (s, n) => String(s ?? "").slice(0, n);

function onMessage(topic, buf) {
  if (!me) return;
  const text = buf.toString();
  if (topic.startsWith(`${P}/presence/`)) {
    const id = topic.slice(`${P}/presence/`.length);
    if (id === me.id) return;
    if (!text) { people.delete(id); renderPeople(); return; }
    let d; try { d = JSON.parse(text); } catch { return; }
    if (d.id !== id || typeof d.name !== "string") return;
    people.set(id, { id, name: clean(d.name, 30), country: /^[A-Z]{2}$/.test(d.country) ? d.country : "", seenAt: Date.now() });
    renderPeople();
    return;
  }
  if (topic === inboxTopic(me.id)) {
    let m; try { m = JSON.parse(text); } catch { return; }
    if (!m || typeof m.type !== "string" || typeof m.from !== "string" || typeof m.callId !== "string") return;
    if (blocked.has(m.from)) return;
    onSignal(m);
  }
}

// Hide people we haven't heard from in 90 seconds.
setInterval(() => {
  const now = Date.now(); let changed = false;
  for (const [id, p] of people) if (now - p.seenAt > 90000) { people.delete(id); changed = true; }
  if (changed) renderPeople();
}, 15000);

/* ================= people list ================= */
["search", "country-filter"].forEach(id => $(id).addEventListener("input", renderPeople));

function renderPeople() {
  const q = $("search").value.trim().toLowerCase();
  const c = $("country-filter").value;
  const all = [...people.values()].filter(p => !blocked.has(p.id));
  $("online-count").textContent = `${all.length}`;
  const list = all
    .filter(p => (!q || p.name.toLowerCase().includes(q)) && (!c || p.country === c))
    .sort((a, b) => a.name.localeCompare(b.name));
  $("people-list").innerHTML = list.length ? list.map(p => `
    <li class="person">
      <div class="avatar">${esc((p.name[0] || "?").toUpperCase())}<span class="st on"></span></div>
      <div class="pinfo"><b>${esc(p.name)}</b><span>${flag(p.country)} ${esc(p.country ? countryName(p.country) : "")}</span></div>
      <button class="invite" data-id="${esc(p.id)}" ${currentCall ? "disabled" : ""}>Invite</button>
    </li>`).join("")
    : `<li class="empty">${all.length ? "No one matches." : "No one else is online right now. Share the link with friends!"}</li>`;
}

$("people-list").addEventListener("click", e => {
  const b = e.target.closest(".invite"); if (!b) return;
  const p = people.get(b.dataset.id); if (p) sendInvite(p);
});

/* ================= calls ================= */
let currentCall = null;   // { id, role, peer, stage, timeout }
let incoming = null;      // invite message waiting for an answer
let pc = null, localStream = null, remoteStream = null, pending = [], callTimer = null;

function send(to, msg) {
  if (!client?.connected) { toast("You're offline. Reconnecting…"); return; }
  client.publish(inboxTopic(to), JSON.stringify({ ...msg, from: me.id, fromName: me.name, fromCountry: me.country }), { qos: 1 });
}

function sendInvite(p) {
  if (currentCall) return toast("You're already in a call.");
  currentCall = { id: rid(), role: "caller", peer: { id: p.id, name: p.name, country: p.country }, stage: "inviting" };
  send(p.id, { type: "invite", callId: currentCall.id });
  $("out-name").textContent = p.name; $("out-flag").textContent = flag(p.country);
  $("outgoing").hidden = false;
  currentCall.timeout = setTimeout(() => {
    if (currentCall?.stage === "inviting") { send(currentCall.peer.id, { type: "cancel", callId: currentCall.id }); endLocal("No answer."); }
  }, 45000);
  renderPeople();
}
$("out-cancel").onclick = () => {
  if (!currentCall) return;
  send(currentCall.peer.id, { type: "cancel", callId: currentCall.id });
  endLocal("Invite cancelled.");
};

async function onSignal(m) {
  // A new invite
  if (m.type === "invite") {
    if (currentCall || incoming) { send(m.from, { type: "busy", callId: m.callId }); return; }
    incoming = { ...m, fromName: clean(m.fromName, 30), fromCountry: /^[A-Z]{2}$/.test(m.fromCountry) ? m.fromCountry : "" };
    $("in-name").textContent = incoming.fromName; $("in-flag").textContent = flag(incoming.fromCountry);
    $("incoming").hidden = false; ring(true);
    incoming.timer = setTimeout(() => { if (incoming?.callId === m.callId) { closeIncoming(); toast(`Missed call from ${m.fromName}.`); } }, 45000);
    return;
  }
  if (m.type === "cancel" && incoming?.callId === m.callId) { closeIncoming(); toast(`Missed call from ${incoming?.fromName || m.fromName}.`); return; }

  // Everything else belongs to the current call
  const call = currentCall;
  if (!call || call.id !== m.callId || call.peer.id !== m.from) return;

  switch (m.type) {
    case "accept":
      if (call.role !== "caller" || call.stage !== "inviting") return;
      call.stage = "connecting"; clearTimeout(call.timeout); $("outgoing").hidden = true;
      try { await getMedia(); } catch { send(call.peer.id, { type: "hangup", callId: call.id }); endLocal("Camera/microphone blocked. Allow them in your browser."); return; }
      showCallView(); createPeer();
      const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
      send(call.peer.id, { type: "offer", callId: call.id, sdp: { type: offer.type, sdp: offer.sdp } });
      break;
    case "decline": endLocal("They declined your invite."); break;
    case "busy": endLocal("They're busy right now."); break;
    case "cancel":
    case "hangup": endLocal("Call ended."); break;
    case "offer":
      if (call.role !== "callee" || pc || !m.sdp?.sdp) return;
      createPeer();
      await pc.setRemoteDescription(new RTCSessionDescription(m.sdp)); flush();
      const ans = await pc.createAnswer(); await pc.setLocalDescription(ans);
      send(call.peer.id, { type: "answer", callId: call.id, sdp: { type: ans.type, sdp: ans.sdp } });
      break;
    case "answer":
      if (call.role !== "caller" || !pc || pc.remoteDescription || !m.sdp?.sdp) return;
      await pc.setRemoteDescription(new RTCSessionDescription(m.sdp)); flush();
      break;
    case "ice":
      if (!m.candidate) return;
      try {
        const c = new RTCIceCandidate(m.candidate);
        if (pc?.remoteDescription) pc.addIceCandidate(c).catch(() => {}); else pending.push(c);
      } catch {}
      break;
  }
}

function closeIncoming() { if (incoming) clearTimeout(incoming.timer); incoming = null; $("incoming").hidden = true; ring(false); }

$("in-decline").onclick = () => { if (!incoming) return; send(incoming.from, { type: "decline", callId: incoming.callId }); closeIncoming(); };
$("in-block").onclick = () => {
  if (!incoming) return;
  send(incoming.from, { type: "decline", callId: incoming.callId });
  blocked.add(incoming.from); store.set("talkz_blocked", [...blocked]);
  toast(`${incoming.fromName} is blocked. You won't see them or get their invites.`);
  closeIncoming(); renderPeople();
};
$("in-accept").onclick = async () => {
  if (!incoming) return;
  const m = incoming; closeIncoming();
  currentCall = { id: m.callId, role: "callee", peer: { id: m.from, name: m.fromName, country: m.fromCountry }, stage: "connecting" };
  try { await getMedia(); }
  catch { send(m.from, { type: "decline", callId: m.callId }); endLocal("Camera/microphone blocked. Allow them in your browser to take calls."); return; }
  send(m.from, { type: "accept", callId: m.callId });
  showCallView();
};

async function getMedia() {
  if (localStream) return;
  try { localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true }); }
  catch { localStream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  $("local-video").srcObject = localStream;
}

function createPeer() {
  pc = new RTCPeerConnection({ iceServers: config.iceServers });
  pending = [];
  localStream.getTracks().forEach(t => pc.addTrack(t, localStream));
  remoteStream = new MediaStream(); $("remote-video").srcObject = remoteStream;
  pc.ontrack = e => e.streams[0].getTracks().forEach(t => remoteStream.addTrack(t));
  pc.onicecandidate = e => { if (e.candidate && currentCall) send(currentCall.peer.id, { type: "ice", callId: currentCall.id, candidate: e.candidate.toJSON() }); };
  pc.onconnectionstatechange = () => {
    const s = pc?.connectionState;
    if (s === "connected") { if (currentCall) currentCall.stage = "live"; startTimer(); }
    if (s === "disconnected") $("call-status").textContent = "Reconnecting…";
    if (s === "failed") { $("call-status").textContent = "Connection failed"; toast("Couldn't connect. One of your networks may block calls (see README: TURN server)."); }
  };
}
function flush() { pending.forEach(c => pc.addIceCandidate(c).catch(() => {})); pending = []; }

function showCallView() {
  $("welcome").hidden = true; $("call").hidden = false;
  $("call-peer").textContent = `${flag(currentCall.peer.country)} ${currentCall.peer.name}`;
  $("call-status").textContent = "Connecting…";
  renderPeople();
}

function startTimer() {
  clearInterval(callTimer);
  const t0 = Date.now();
  const tick = () => { const s = Math.floor((Date.now() - t0) / 1000); $("call-status").textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  tick(); callTimer = setInterval(tick, 1000);
}

function hangUp() {
  if (!currentCall) return;
  send(currentCall.peer.id, { type: currentCall.stage === "inviting" ? "cancel" : "hangup", callId: currentCall.id });
  endLocal("Call ended.");
}
$("btn-hang").onclick = hangUp;

function endLocal(msg) {
  if (!currentCall) return;
  clearTimeout(currentCall.timeout); clearInterval(callTimer);
  pc?.close(); pc = null;
  localStream?.getTracks().forEach(t => t.stop()); localStream = null; remoteStream = null;
  $("local-video").srcObject = null; $("remote-video").srcObject = null;
  $("call").hidden = true; $("welcome").hidden = false; $("outgoing").hidden = true;
  $("btn-mic").classList.remove("off"); $("btn-cam").classList.remove("off");
  currentCall = null;
  renderPeople();
  if (msg) toast(msg);
}

$("btn-mic").onclick = () => { const t = localStream?.getAudioTracks()[0]; if (!t) return; t.enabled = !t.enabled; $("btn-mic").classList.toggle("off", !t.enabled); };
$("btn-cam").onclick = () => { const t = localStream?.getVideoTracks()[0]; if (!t) return toast("No camera found."); t.enabled = !t.enabled; $("btn-cam").classList.toggle("off", !t.enabled); };

/* ----- ringtone ----- */
let ringTimer = null, audioCtx = null;
function ring(on) {
  clearInterval(ringTimer); if (!on) return;
  const beep = () => { try {
    audioCtx ||= new AudioContext();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.frequency.value = 660; g.gain.value = 0.08; o.connect(g).connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime + 0.35);
  } catch {} };
  beep(); ringTimer = setInterval(beep, 1200);
}
