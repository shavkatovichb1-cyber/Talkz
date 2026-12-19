import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  GoogleAuthProvider, signInWithPopup, signOut, updateProfile, sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, addDoc, collection, query, where,
  orderBy, limit, onSnapshot, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig, iceServers } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const $ = id => document.getElementById(id);

/* ================= helpers ================= */
const COUNTRIES = ("AF AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI CV KH CM CA CF TD CL CN CO KM CG CD CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HK HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KI XK KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MR MU MX FM MD MC MN ME MA MZ MM NA NR NP NL NZ NI NE NG KP MK NO OM PK PW PS PA PG PY PE PH PL PT PR QA RO RU RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA KR SS ES LK SD SR SE CH SY TW TJ TZ TH TL TG TO TT TN TR TM TV UG UA AE GB US UY UZ VU VA VE VN YE ZM ZW").split(" ");
const regionName = new Intl.DisplayNames(["en"], { type: "region" });
const countryName = c => { try { return regionName.of(c); } catch { return c; } };
const flag = c => c ? String.fromCodePoint(...[...c.toUpperCase()].map(ch => 127397 + ch.charCodeAt(0))) : "";
const sortedCountries = COUNTRIES.map(c => [c, countryName(c)]).sort((a, b) => a[1].localeCompare(b[1]));

function fillCountrySelect(sel, firstLabel) {
  sel.innerHTML = `<option value="">${firstLabel}</option>` +
    sortedCountries.map(([c, n]) => `<option value="${c}">${flag(c)} ${n}</option>`).join("");
}
fillCountrySelect($("su-country"), "Choose your country");
fillCountrySelect($("st-country"), "Choose your country");
fillCountrySelect($("country-filter"), "All countries");

const esc = s => String(s ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

let toastTimer;
function toast(text) {
  const t = $("toast");
  t.textContent = text; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 3500);
}

function show(screen) {
  for (const id of ["auth", "setup", "app"]) $(id).hidden = id !== screen;
}

const friendlyError = e => {
  const code = e?.code || "";
  if (code.includes("email-already-in-use")) return "This email already has an account. Try logging in.";
  if (code.includes("invalid-credential") || code.includes("wrong-password") || code.includes("user-not-found")) return "Email or password is wrong.";
  if (code.includes("weak-password")) return "Password must be at least 6 characters.";
  if (code.includes("popup-closed")) return "Google sign-in was closed.";
  if (code.includes("invalid-email")) return "That email doesn't look right.";
  if (code.includes("api-key-not-valid")) return "Sign-up isn't switched on yet. The site owner still needs to connect Firebase.";
  return e?.message || "Something went wrong. Try again.";
};

/* ================= auth screens ================= */
$("tab-signup").onclick = () => { $("tab-signup").classList.add("on"); $("tab-login").classList.remove("on"); $("signup-form").hidden = false; $("login-form").hidden = true; };
$("tab-login").onclick = () => { $("tab-login").classList.add("on"); $("tab-signup").classList.remove("on"); $("login-form").hidden = false; $("signup-form").hidden = true; };

let pendingProfile = null; // filled by the email sign-up form

$("signup-form").addEventListener("submit", async e => {
  e.preventDefault();
  $("auth-msg").textContent = "";
  pendingProfile = { name: $("su-name").value.trim(), country: $("su-country").value };
  try {
    const cred = await createUserWithEmailAndPassword(auth, $("su-email").value.trim(), $("su-pass").value);
    await updateProfile(cred.user, { displayName: pendingProfile.name });
  } catch (err) { pendingProfile = null; $("auth-msg").textContent = friendlyError(err); }
});

$("login-form").addEventListener("submit", async e => {
  e.preventDefault();
  $("auth-msg").textContent = "";
  try { await signInWithEmailAndPassword(auth, $("li-email").value.trim(), $("li-pass").value); }
  catch (err) { $("auth-msg").textContent = friendlyError(err); }
});

$("forgot").onclick = async () => {
  const email = $("li-email").value.trim();
  if (!email) { $("auth-msg").textContent = "Type your email above first."; return; }
  try { await sendPasswordResetEmail(auth, email); $("auth-msg").textContent = "Password reset email sent."; }
  catch (err) { $("auth-msg").textContent = friendlyError(err); }
};

$("google-btn").onclick = async () => {
  $("auth-msg").textContent = "";
  try { await signInWithPopup(auth, new GoogleAuthProvider()); }
  catch (err) { $("auth-msg").textContent = friendlyError(err); }
};

$("setup-form").addEventListener("submit", async e => {
  e.preventDefault();
  await createProfile(auth.currentUser, $("st-name").value.trim(), $("st-country").value);
  startApp(auth.currentUser);
});

$("logout").onclick = async () => {
  if (currentCall) await hangUp();
  await goOffline();
  signOut(auth);
};

async function createProfile(user, name, country) {
  // Public profile (everyone signed in can see it) — no email here.
  await setDoc(doc(db, "profiles", user.uid), {
    name, country, photoURL: user.photoURL || "", online: true,
    lastSeen: serverTimestamp(), createdAt: serverTimestamp()
  });
  // Private record — only this user (and you, in the Firebase console) can read it.
  await setDoc(doc(db, "private", user.uid), {
    email: user.email, name, country, consentAt: serverTimestamp(), createdAt: serverTimestamp()
  });
}

/* ================= session ================= */
let me = null;             // { uid, name, country, photoURL }
let heartbeat = null;
let unsubPeople = null, unsubInvites = null;
let people = [];

onAuthStateChanged(auth, async user => {
  if (!user) { stopApp(); show("auth"); return; }
  const snap = await getDoc(doc(db, "profiles", user.uid));
  if (snap.exists()) { startApp(user, snap.data()); return; }
  if (pendingProfile) {
    await createProfile(user, pendingProfile.name, pendingProfile.country);
    pendingProfile = null;
    startApp(user);
    return;
  }
  // Signed in with Google for the first time → ask for country + consent.
  $("st-name").value = user.displayName || "";
  show("setup");
});

async function startApp(user, profile) {
  if (!profile) profile = (await getDoc(doc(db, "profiles", user.uid))).data();
  me = { uid: user.uid, ...profile };
  $("me-name").textContent = me.name;
  $("me-flag").textContent = flag(me.country);
  show("app");

  const ping = () => updateDoc(doc(db, "profiles", me.uid), { online: true, lastSeen: serverTimestamp() }).catch(() => {});
  ping();
  clearInterval(heartbeat);
  heartbeat = setInterval(ping, 45000);

  // Everyone, most recently active first
  unsubPeople?.();
  unsubPeople = onSnapshot(query(collection(db, "profiles"), orderBy("lastSeen", "desc"), limit(300)), s => {
    people = s.docs.filter(d => d.id !== me.uid).map(d => ({ uid: d.id, ...d.data() }));
    renderPeople();
  });

  // Invites sent to me
  unsubInvites?.();
  unsubInvites = onSnapshot(query(collection(db, "calls"), where("to", "==", me.uid), where("status", "==", "pending")), s => {
    s.docChanges().forEach(ch => {
      if (ch.type === "added") onIncoming(ch.doc);
      if (ch.type === "removed" && incomingDoc?.id === ch.doc.id) closeIncoming();
    });
  });
}

function stopApp() {
  clearInterval(heartbeat);
  unsubPeople?.(); unsubInvites?.();
  unsubPeople = unsubInvites = null;
  me = null; people = [];
}

async function goOffline() {
  if (me) await updateDoc(doc(db, "profiles", me.uid), { online: false, lastSeen: serverTimestamp() }).catch(() => {});
}
addEventListener("pagehide", goOffline);

const isOnline = p => p.online && p.lastSeen?.toMillis && Date.now() - p.lastSeen.toMillis() < 120000;
setInterval(() => me && renderPeople(), 30000);

/* ================= people list ================= */
["search", "country-filter", "online-only"].forEach(id => $(id).addEventListener("input", renderPeople));

function renderPeople() {
  const q = $("search").value.trim().toLowerCase();
  const c = $("country-filter").value;
  const onlyOnline = $("online-only").checked;
  const onlineCount = people.filter(isOnline).length;
  $("online-count").textContent = `${onlineCount} online`;

  const list = people.filter(p =>
    (!q || (p.name || "").toLowerCase().includes(q)) &&
    (!c || p.country === c) &&
    (!onlyOnline || isOnline(p)));

  $("people-list").innerHTML = list.length ? list.map(p => {
    const on = isOnline(p);
    const av = p.photoURL ? `<img src="${esc(p.photoURL)}" alt="" referrerpolicy="no-referrer">` : esc((p.name || "?")[0].toUpperCase());
    return `<li class="person">
      <div class="avatar">${av}<span class="st ${on ? "on" : ""}"></span></div>
      <div class="pinfo"><b>${esc(p.name)}</b><span>${flag(p.country)} ${esc(countryName(p.country))}</span></div>
      <button class="invite" data-uid="${esc(p.uid)}" ${on && !currentCall ? "" : "disabled"}>Invite</button>
    </li>`;
  }).join("") : `<li class="empty">${onlyOnline ? "Nobody matching is online right now." : "No one found."}</li>`;
}

$("people-list").addEventListener("click", e => {
  const b = e.target.closest(".invite");
  if (!b) return;
  const p = people.find(x => x.uid === b.dataset.uid);
  if (p) sendInvite(p);
});

/* ================= calls (WebRTC + Firestore signaling) ================= */
let currentCall = null;   // { id, ref, role, peer, unsubs, ... }
let pc = null, localStream = null, remoteStream = null;
let pendingCandidates = [];
let callTimer = null;
const END = ["declined", "missed", "cancelled", "ended", "busy"];
const END_MSG = { declined: "They declined your invite.", missed: "No answer.", cancelled: "The invite was cancelled.", ended: "Call ended.", busy: "They're in another call." };

async function sendInvite(peer) {
  if (currentCall) return toast("You're already in a call.");
  const ref = await addDoc(collection(db, "calls"), {
    from: me.uid, fromName: me.name, fromCountry: me.country || "",
    to: peer.uid, toName: peer.name, status: "pending", createdAt: serverTimestamp()
  });
  currentCall = { id: ref.id, ref, role: "caller", peer, unsubs: [] };
  $("out-name").textContent = peer.name; $("out-flag").textContent = flag(peer.country);
  $("outgoing").hidden = false;
  renderPeople();
  currentCall.timeout = setTimeout(() => {
    if (currentCall?.id === ref.id && !currentCall.offered) updateDoc(ref, { status: "missed" });
  }, 45000);
  currentCall.unsubs.push(onSnapshot(ref, onCallDoc));
}

$("out-cancel").onclick = () => currentCall && updateDoc(currentCall.ref, { status: "cancelled" });

/* ----- incoming ----- */
let incomingDoc = null;
function onIncoming(d) {
  const data = d.data();
  const age = data.createdAt?.toMillis ? Date.now() - data.createdAt.toMillis() : 0;
  if (age > 60000) return; // stale invite
  if (currentCall || incomingDoc) { updateDoc(d.ref, { status: "busy" }); return; }
  incomingDoc = d;
  $("in-name").textContent = data.fromName;
  $("in-flag").textContent = flag(data.fromCountry);
  $("incoming").hidden = false;
  ring(true);
}
function closeIncoming() { incomingDoc = null; $("incoming").hidden = true; ring(false); }

$("in-decline").onclick = async () => {
  if (!incomingDoc) return;
  const ref = incomingDoc.ref; closeIncoming();
  await updateDoc(ref, { status: "declined" });
};

$("in-accept").onclick = async () => {
  if (!incomingDoc) return;
  const d = incomingDoc, data = d.data();
  closeIncoming();
  currentCall = { id: d.id, ref: d.ref, role: "callee", peer: { uid: data.from, name: data.fromName, country: data.fromCountry }, unsubs: [] };
  try { await getMedia(); }
  catch { await updateDoc(d.ref, { status: "declined" }); endLocal("Camera/microphone blocked. Allow them in your browser to take calls."); return; }
  await updateDoc(d.ref, { status: "accepted", acceptedAt: serverTimestamp() });
  showCallView();
  currentCall.unsubs.push(onSnapshot(d.ref, onCallDoc));
};

/* ----- shared call-doc listener ----- */
async function onCallDoc(snap) {
  const d = snap.data();
  const call = currentCall;
  if (!d || !call || call.id !== snap.id) return;

  if (END.includes(d.status)) { endLocal(END_MSG[d.status]); return; }

  if (call.role === "caller") {
    if (d.status === "accepted" && !call.offered) {
      call.offered = true;
      clearTimeout(call.timeout);
      $("outgoing").hidden = true;
      try { await getMedia(); }
      catch { await updateDoc(call.ref, { status: "ended" }); return; }
      showCallView();
      createPeer(call.ref, "callerCandidates", "calleeCandidates");
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await updateDoc(call.ref, { offer: { type: offer.type, sdp: offer.sdp } });
    }
    if (d.answer && pc && !call.gotAnswer) {
      call.gotAnswer = true;
      await pc.setRemoteDescription(new RTCSessionDescription(d.answer));
      flushCandidates();
    }
  } else if (d.offer && !call.answered) {
    call.answered = true;
    createPeer(call.ref, "calleeCandidates", "callerCandidates");
    await pc.setRemoteDescription(new RTCSessionDescription(d.offer));
    flushCandidates();
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await updateDoc(call.ref, { answer: { type: answer.type, sdp: answer.sdp }, status: "live" });
  }
}

async function getMedia() {
  if (localStream) return;
  try { localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true }); }
  catch { localStream = await navigator.mediaDevices.getUserMedia({ audio: true }); } // no camera → voice only
  $("local-video").srcObject = localStream;
}

function createPeer(ref, mine, theirs) {
  pc = new RTCPeerConnection({ iceServers });
  pendingCandidates = [];
  localStream.getTracks().forEach(t => pc.addTrack(t, localStream));
  remoteStream = new MediaStream();
  $("remote-video").srcObject = remoteStream;
  pc.ontrack = e => e.streams[0].getTracks().forEach(t => remoteStream.addTrack(t));
  pc.onicecandidate = e => { if (e.candidate) addDoc(collection(ref, mine), e.candidate.toJSON()); };
  pc.onconnectionstatechange = () => {
    const s = pc?.connectionState;
    if (s === "connected") startTimer();
    if (s === "connecting") $("call-status").textContent = "Connecting…";
    if (s === "failed") { $("call-status").textContent = "Connection failed"; toast("Couldn't connect. A TURN server may be needed (see README)."); }
    if (s === "disconnected") $("call-status").textContent = "Reconnecting…";
  };
  currentCall.unsubs.push(onSnapshot(collection(ref, theirs), s => {
    s.docChanges().forEach(ch => {
      if (ch.type !== "added") return;
      const c = new RTCIceCandidate(ch.doc.data());
      if (pc.remoteDescription) pc.addIceCandidate(c).catch(() => {});
      else pendingCandidates.push(c);
    });
  }));
}
function flushCandidates() {
  pendingCandidates.forEach(c => pc.addIceCandidate(c).catch(() => {}));
  pendingCandidates = [];
}

function showCallView() {
  $("welcome").hidden = true; $("call").hidden = false;
  $("call-peer").textContent = `${flag(currentCall.peer.country)} ${currentCall.peer.name}`;
  $("call-status").textContent = "Connecting…";
  renderPeople();
}

function startTimer() {
  clearInterval(callTimer);
  const t0 = Date.now();
  const tick = () => {
    const s = Math.floor((Date.now() - t0) / 1000);
    $("call-status").textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  };
  tick(); callTimer = setInterval(tick, 1000);
}

async function hangUp() {
  if (!currentCall) return;
  const ref = currentCall.ref;
  const status = currentCall.role === "caller" && !currentCall.offered ? "cancelled" : "ended";
  endLocal(END_MSG[status]);
  await updateDoc(ref, { status }).catch(() => {});
}
$("btn-hang").onclick = hangUp;

function endLocal(msg) {
  if (!currentCall) return;
  currentCall.unsubs.forEach(u => u());
  clearTimeout(currentCall.timeout);
  clearInterval(callTimer);
  pc?.close(); pc = null;
  localStream?.getTracks().forEach(t => t.stop()); localStream = null;
  remoteStream = null;
  $("local-video").srcObject = null; $("remote-video").srcObject = null;
  $("call").hidden = true; $("welcome").hidden = false; $("outgoing").hidden = true;
  $("btn-mic").classList.remove("off"); $("btn-cam").classList.remove("off");
  currentCall = null;
  renderPeople();
  if (msg) toast(msg);
}

$("btn-mic").onclick = () => {
  const t = localStream?.getAudioTracks()[0]; if (!t) return;
  t.enabled = !t.enabled; $("btn-mic").classList.toggle("off", !t.enabled);
};
$("btn-cam").onclick = () => {
  const t = localStream?.getVideoTracks()[0]; if (!t) return toast("No camera found.");
  t.enabled = !t.enabled; $("btn-cam").classList.toggle("off", !t.enabled);
};

/* ----- ringtone (simple beeps, no sound files needed) ----- */
let ringTimer = null, audioCtx = null;
function ring(on) {
  clearInterval(ringTimer);
  if (!on) return;
  const beep = () => {
    try {
      audioCtx ||= new AudioContext();
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.frequency.value = 660; g.gain.value = 0.08;
      o.connect(g).connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + 0.35);
    } catch { /* browser blocked sound */ }
  };
  beep(); ringTimer = setInterval(beep, 1200);
}
