// 1) Paste your own Firebase web app config here (Firebase console → Project settings → Your apps).
export const firebaseConfig = {
  apiKey: "PASTE_YOUR_API_KEY",
  authDomain: "your-project.firebaseapp.com",
  projectId: "your-project",
  storageBucket: "your-project.appspot.com",
  messagingSenderId: "000000000000",
  appId: "1:000000000000:web:0000000000000000"
};

// 2) Servers that help two browsers find each other.
// STUN is free and works for most people. For users behind strict networks
// (some schools, offices, mobile carriers) add a TURN server too — see README.
export const iceServers = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }
  // { urls: "turn:YOUR_TURN_HOST:3478", username: "USER", credential: "PASS" }
];
