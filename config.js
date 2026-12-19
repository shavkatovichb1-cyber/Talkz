// Free public services Talkz uses. No accounts or keys needed.
export const config = {
  // Public MQTT brokers (secure WebSockets) that pass "who's online", invites
  // and call setup between browsers. The first one that connects is used.
  brokers: [
    "wss://broker.hivemq.com:8884/mqtt",
    "wss://broker.emqx.io:8084/mqtt"
  ],
  // Change this to make your own private "world" (only sites with the same prefix see each other).
  prefix: "talkz/world/v1",
  // Servers that help two browsers find each other for the video call.
  iceServers: [
    { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }
    // For people on strict networks, add a TURN server (see README):
    // { urls: "turn:YOUR_TURN_HOST:3478", username: "USER", credential: "PASS" }
  ]
};
