# Talkz: video call anyone in the world

**Live site:** https://shavkatovichb1-cyber.github.io/Talkz/

Join with a name and country, see who's online from every country, send an invite, and when they accept you're on a live video call. There are no meeting links, no accounts and no setup.

## How it works
- **Who's online:** each visitor announces themselves through a free public MQTT server (HiveMQ, with EMQX as a backup) over secure WebSockets. When someone leaves or closes the tab, they disappear from the list.
- **Invites:** Invite → the other person gets a popup with a ringtone and Accept / Decline / Block. Unanswered invites expire after 45 seconds.
- **Calls:** after Accept, the two browsers set up a direct WebRTC video call. Video and sound never pass through any server.
- **Safety:** a Block button and a privacy & safety page. Nothing is stored except your name and country in your own browser.

## Files
| File | What it is |
|---|---|
| `index.html` | The website |
| `style.css` | The look |
| `app.js` | Online list, invites, video calls |
| `config.js` | Servers used (and your "world" name) |
| `privacy.html` | Privacy & safety page |
| `.github/workflows/pages.yml` | Publishes the site automatically on every push |

## Changing things
- **Make your own private world:** change `prefix` in `config.js`. Only sites with the same prefix see each other.
- **Calls fail on some networks** ("Connection failed"): some schools, offices and mobile carriers block direct calls. Add a TURN server to `iceServers` in `config.js`, for example the free tier at https://www.metered.ca/stun-turn.

## Good to know
- The public servers are free and shared, so they don't guarantee uptime, and messages on them aren't private: anyone who knows the topic name can see who's online. This is fine for a fun project. For a serious app, run your own server or move to a backend like Firebase.
- Since there are no accounts, anyone can choose any name.

## Ideas for next versions
- Text chat during calls
- Screen sharing
- Group calls
- Accounts with email sign-up (needs a database such as Firebase)
