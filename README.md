# P2P File Share — Browser-Native WebRTC File Distribution

> Share files peer-to-peer directly in the browser. No file ever touches the server.
> Inspired by BitTorrent's distributed swarm model, built with WebRTC DataChannels.

---

## Architecture

```
Browser A (Seeder)                   Browser B (Leecher)
┌──────────────────┐                ┌──────────────────┐
│  chunker.js      │                │  chunker.js      │
│  - split file    │                │  - verify hashes │
│  - hash chunks   │                │  - reassemble    │
│  - magnet link   │                │  - download      │
│                  │                │                  │
│  peer.js         │◄──WebRTC DC───►│  peer.js         │
│  - serve chunks  │   (file data)  │  - request chunks│
└────────┬─────────┘                └────────┬─────────┘
         │ SDP/ICE only                       │ SDP/ICE only
         └───────────────┬───────────────────┘
                         ▼
              ┌─────────────────────┐
              │  signaling-server/  │
              │  server.js          │
              │                     │
              │  Socket.io tracker  │
              │  - SDP relay        │
              │  - ICE relay        │
              │  - Swarm telemetry  │
              │                     │
              │  ⛔ NO FILE DATA    │
              └─────────────────────┘
```

---

## Project Structure

```
p2p-fileshare/
├── signaling-server/
│   ├── server.js          ← Socket.io tracker (deploy to Render/Railway)
│   └── package.json
│
└── frontend/
    ├── app/
    │   ├── page.jsx        ← Landing page
    │   ├── seed/page.jsx   ← Seeder UI
    │   └── leech/page.jsx  ← Leecher UI
    ├── lib/
    │   ├── chunker.js      ← File splitting, hashing, magnet links
    │   ├── peer.js         ← WebRTC connection management
    │   └── socket.js       ← Socket.io singleton
    ├── .env.example
    └── package.json
```

---

## Quick Start (Local)

### 1. Start the signaling server

```bash
cd signaling-server
npm install
npm run dev          # runs on http://localhost:4000
```

### 2. Start the frontend

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev          # runs on http://localhost:3000
```

## How the Magnet Link Works

```
magnet:<infoHash>:<base64-encoded-JSON>

JSON contains:
{
  name: "video.mp4",
  size: 104857600,
  type: "video/mp4",
  chunkSize: 16384,
  chunkCount: 6400,
  hashes: ["a1b2c3...", "d4e5f6...", ...]   ← one SHA-256 per chunk
}
```

The infoHash (first 12 chars of chunk[0]'s hash) is used as the Socket.io room name.

---

## Data Flow

```
SEEDER                    SIGNALING SERVER            LEECHER
  │                             │                        │
  │──join-swarm(magnetId)──────►│                        │
  │                             │◄──join-swarm(magnetId)─│
  │                             │──swarm-info(seeders)──►│
  │                             │◄──offer(sdp)───────────│
  │◄──offer(sdp)────────────────│                        │
  │──answer(sdp)───────────────►│                        │
  │                             │──answer(sdp)──────────►│
  │◄══════════ WebRTC DataChannel established ══════════►│
  │◄── req(chunk 0) ────────────────────────────────────►│
  │──── chunk(0, ArrayBuffer) ─────────────────────────►│
  │         ... (16KB chunks, direct P2P) ...            │
```

---

## Deployment

### Signaling Server → Render

1. Push `signaling-server/` to a GitHub repo
2. New Web Service on Render → connect repo
3. Build command: `npm install`
4. Start command: `node server.js`

### Frontend → Vercel

```bash
cd frontend
npx vercel
```


---

## Key Design Decisions

| Decision | Reason |
|---|---|
| 16 KB chunk size | Fits in a single WebRTC DataChannel send buffer safely |
| SHA-256 per chunk | Detects corruption/tampering before assembly |
| Round-robin distribution | Spreads load across all seeders evenly |
| Base64 magnet link | Self-contained — no database needed |
| Socket.io rooms | Natural swarm grouping by infoHash |
