// lib/peer.js
// Wraps RTCPeerConnection + DataChannel with clean seeder/leecher APIs.

const ICE_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

const CHANNEL_NAME = "file-transfer";
const MSG_REQUEST = "req";
const MSG_CHUNK   = "chk";
const MSG_DONE    = "done";

// ─── SEEDER SIDE ────────────────────────────────────────────────────────────

/**
 * Called by the seeder when a new leecher sends an offer.
 * socket    - Socket.io socket
 * from      - remote peer ID
 * sdp       - remote SDP offer
 * chunks    - ArrayBuffer[] the seeder holds
 * Returns the RTCPeerConnection (so caller can track it).
 */
export async function handleIncomingOffer(socket, from, sdp, chunks) {
  const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

  // Relay ICE candidates to leecher
  pc.onicecandidate = ({ candidate }) => {
    if (candidate) socket.emit("ice-candidate", { to: from, candidate });
  };

  // Serve chunks over the data channel
  pc.ondatachannel = ({ channel }) => {
    channel.binaryType = "arraybuffer";

    channel.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.type === MSG_REQUEST) {
        const idx = msg.index;
        const chunk = chunks[idx];
        if (!chunk) return;

        // Send header JSON then raw binary
        const header = JSON.stringify({ type: MSG_CHUNK, index: idx });
        channel.send(header);
        channel.send(chunk);
      }
    };
  };

  await pc.setRemoteDescription({ type: "offer", sdp });
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);

  socket.emit("answer", { to: from, sdp: answer.sdp });
  return pc;
}

/**
 * Queue ICE candidates on an existing RTCPeerConnection.
 */
export function addIceCandidate(pc, candidate) {
  if (pc && candidate) pc.addIceCandidate(new RTCIceCandidate(candidate));
}

// ─── LEECHER SIDE ───────────────────────────────────────────────────────────

/**
 * Open a connection to one seeder, download requested chunks.
 *
 * socket         - Socket.io socket
 * seederId       - target seeder socket ID
 * requestedIdxs  - number[] chunk indices we want from this seeder
 * onChunk        - callback(index: number, buffer: ArrayBuffer)
 *
 * Returns { pc, send, close }
 */
export async function connectToSeeder(socket, seederId, requestedIdxs, onChunk) {
  const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

  pc.onicecandidate = ({ candidate }) => {
    if (candidate) socket.emit("ice-candidate", { to: seederId, candidate });
  };

  const channel = pc.createDataChannel(CHANNEL_NAME);
  channel.binaryType = "arraybuffer";

  // State machine: we alternate header JSON → binary chunk
  let pendingHeader = null;

  channel.onmessage = (e) => {
    if (typeof e.data === "string") {
      pendingHeader = JSON.parse(e.data);
    } else if (pendingHeader?.type === MSG_CHUNK) {
      onChunk(pendingHeader.index, e.data);
      pendingHeader = null;
    }
  };

  channel.onopen = () => {
    // Request all assigned chunks once channel is open
    for (const idx of requestedIdxs) {
      channel.send(JSON.stringify({ type: MSG_REQUEST, index: idx }));
    }
  };

  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  socket.emit("offer", { to: seederId, sdp: offer.sdp });

  return {
    pc,
    setAnswer: (sdp) => pc.setRemoteDescription({ type: "answer", sdp }),
    addIce: (c) => addIceCandidate(pc, c),
    close: () => pc.close(),
  };
}

// ─── CHUNK DISTRIBUTION STRATEGY ────────────────────────────────────────────

/**
 * Distribute chunk indices across multiple seeders as evenly as possible.
 * Returns Map<seederId, number[]>
 */
export function distributeChunks(totalChunks, seederIds) {
  const map = new Map();
  if (seederIds.length === 0) return map;

  seederIds.forEach((id) => map.set(id, []));

  for (let i = 0; i < totalChunks; i++) {
    const seeder = seederIds[i % seederIds.length];
    map.get(seeder).push(i);
  }
  return map;
}
