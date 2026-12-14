# Nexus

Nexus is a dark black-and-red chat app with text channels, link-invite direct messages and group chats, voice rooms, GIFs, image and video attachments, and browser calls with microphone, camera and screen sharing.

## Run locally

From this directory, run `node server.mjs` with Node.js 20 or later and open http://127.0.0.1:3000. Open a second browser profile to test between guests. For a DM, group or voice room, create the conversation and share its invite. Participants join an ongoing call from the conversation. Each participant can switch their camera feed to screen sharing.

## GitHub Pages and live service

1. Push this directory to GitHub. In **Settings → Pages**, choose **Deploy from a branch**, then select the default branch and **/docs**.
2. Run `node server.mjs` on a Node-capable host behind HTTPS. Set `HOST=0.0.0.0` if the host needs it, and set `PAGES_ORIGIN` to the GitHub Pages origin, for example `https://your-user.github.io` with no repository path. Mount persistent storage and set `NEXUS_DATA` to a path on that storage.
3. In Nexus, open **Connection settings** and paste the HTTPS backend URL. Invite links carry the backend URL and conversation ID.

GitHub Pages serves the browser UI. It can run a local-only preview until connected to a live backend. Guest display names and rich-presence activity appear to active guests in the conversation. Nexus does not integrate with the Discord desktop RPC protocol. Rooms use shareable links as access keys, and guest names are self-selected. The backend keeps only the most recent 150 messages per room and 25 uploads in memory across rooms. Uploads expire on restart. Calls support up to eight connected guests and use peer-to-peer WebRTC. Some networks require TURN. For a private deployment, an operator can configure ICE servers by setting the browser localStorage key `nexus:ice` to a JSON array of RTCIceServer records. Use short-lived TURN credentials. This guest-mode starter is intended for trusted groups.
