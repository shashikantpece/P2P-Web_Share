"use client";
import { useState, useRef, useCallback } from "react";
import { chunkFile, buildMagnet, getMagnetId } from "../../lib/chunker";
import { handleIncomingOffer, addIceCandidate } from "../../lib/peer";
import { connectSocket } from "../../lib/socket";

export default function SeedPage() {
  const [phase, setPhase] = useState("idle"); // idle | hashing | seeding
  const [fileName, setFileName] = useState("");
  const [fileSize, setFileSize] = useState(0);
  const [hashProgress, setHashProgress] = useState(0);
  const [magnet, setMagnet] = useState("");
  const [copied, setCopied] = useState(false);
  const [peers, setPeers] = useState([]);
  const [log, setLog] = useState([]);

  const chunksRef = useRef([]);
  const pcsRef = useRef({}); // { peerId: RTCPeerConnection }

  const addLog = (msg) => setLog((l) => [`${new Date().toLocaleTimeString()} ${msg}`, ...l.slice(0, 49)]);

  const startSeeding = useCallback(async (file) => {
    setPhase("hashing");
    setFileName(file.name);
    setFileSize(file.size);
    addLog(`Chunking ${file.name} (${(file.size / 1024 / 1024).toFixed(2)} MB)…`);

    const { chunks, hashes } = await chunkFile(file, setHashProgress);
    chunksRef.current = chunks;

    const magnetStr = buildMagnet(file, hashes);
    const magnetId = getMagnetId(magnetStr);
    const shareUrl = `${window.location.origin}/leech?m=${encodeURIComponent(magnetStr)}`;
    setMagnet(shareUrl);
    setPhase("seeding");
    addLog(`Ready. ${chunks.length} chunks. Swarm ID: ${magnetId}`);

    // ── Connect to signaling server ─────────────────────────
    const socket = connectSocket();

    socket.emit("join-swarm", { magnetId, role: "seeder" });
    addLog("Joined swarm as seeder.");

    socket.on("peer-joined", ({ peerId, role }) => {
      if (role === "leecher") {
        addLog(`Leecher connected: ${peerId.slice(0, 8)}…`);
        setPeers((p) => [...p, { id: peerId, status: "connected" }]);
      }
    });

    socket.on("peer-left", ({ peerId }) => {
      addLog(`Peer left: ${peerId.slice(0, 8)}…`);
      setPeers((p) => p.filter((x) => x.id !== peerId));
      pcsRef.current[peerId]?.close();
      delete pcsRef.current[peerId];
    });

    socket.on("offer", async ({ from, sdp }) => {
      addLog(`Received offer from ${from.slice(0, 8)}…`);
      const pc = await handleIncomingOffer(socket, from, sdp, chunksRef.current);
      pcsRef.current[from] = pc;
    });

    socket.on("ice-candidate", ({ from, candidate }) => {
      const pc = pcsRef.current[from];
      addIceCandidate(pc, candidate);
    });
  }, []);

  const onFileDrop = useCallback((e) => {
    e.preventDefault();
    const file = e.dataTransfer?.files[0] || e.target.files?.[0];
    if (file) startSeeding(file);
  }, [startSeeding]);

  const copyMagnet = () => {
    navigator.clipboard.writeText(magnet);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const fmt = (bytes) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 ** 2).toFixed(2)} MB`;
  };

  return (
    <main style={styles.page}>
      <div style={styles.card}>
        <h1 style={styles.title}>
          <span style={styles.icon}>📤</span> Seed a File
        </h1>
        <p style={styles.sub}>Your file never leaves your browser — peers connect directly to you.</p>

        {/* Drop Zone */}
        {phase === "idle" && (
          <label style={styles.dropzone} onDragOver={(e) => e.preventDefault()} onDrop={onFileDrop}>
            <input type="file" style={{ display: "none" }} onChange={onFileDrop} />
            <span style={styles.dropIcon}>📁</span>
            <span style={styles.dropText}>Drop a file here or click to browse</span>
            <span style={styles.dropHint}>Any size, any format</span>
          </label>
        )}

        {/* Hashing Progress */}
        {phase === "hashing" && (
          <div style={styles.progressBox}>
            <p style={styles.progressLabel}>Hashing chunks… {hashProgress.toFixed(0)}%</p>
            <div style={styles.progressTrack}>
              <div style={{ ...styles.progressFill, width: `${hashProgress}%` }} />
            </div>
          </div>
        )}

        {/* Seeding State */}
        {phase === "seeding" && (
          <>
            <div style={styles.infoRow}>
              <span style={styles.badge}>🟢 Seeding</span>
              <span style={styles.fileMeta}>{fileName} — {fmt(fileSize)}</span>
            </div>

            {/* Magnet Link */}
            <div style={styles.magnetBox}>
              <p style={styles.magnetLabel}>Share Link — send this to anyone</p>
              <div style={styles.magnetRow}>
                <code style={styles.magnetCode}>{magnet.slice(0, 72)}…</code>
                <button style={styles.copyBtn} onClick={copyMagnet}>
                  {copied ? "✅ Copied" : "Copy"}
                </button>
              </div>
            </div>

            {/* Peers */}
            <div style={styles.peersBox}>
              <p style={styles.sectionLabel}>Connected Peers ({peers.length})</p>
              {peers.length === 0
                ? <p style={styles.empty}>Waiting for leechers…</p>
                : peers.map((p) => (
                    <div key={p.id} style={styles.peerRow}>
                      <span style={styles.peerDot}>●</span>
                      <span style={styles.peerId}>{p.id.slice(0, 16)}…</span>
                      <span style={styles.peerStatus}>{p.status}</span>
                    </div>
                  ))}
            </div>
          </>
        )}

        {/* Event Log */}
        {log.length > 0 && (
          <div style={styles.logBox}>
            <p style={styles.sectionLabel}>Log</p>
            {log.map((l, i) => <p key={i} style={styles.logLine}>{l}</p>)}
          </div>
        )}
      </div>
    </main>
  );
}

const styles = {
  page: { minHeight: "100vh", background: "#0d0d0d", display: "flex", alignItems: "center", justifyContent: "center", padding: "2rem", fontFamily: "'Inter', system-ui, sans-serif" },
  card: { background: "#141414", border: "1px solid #2a2a2a", borderRadius: "16px", padding: "2rem", maxWidth: "640px", width: "100%", color: "#e8e8e8" },
  title: { fontSize: "1.6rem", fontWeight: 700, margin: "0 0 0.4rem", display: "flex", alignItems: "center", gap: "0.5rem" },
  icon: { fontSize: "1.4rem" },
  sub: { color: "#888", fontSize: "0.9rem", margin: "0 0 1.5rem" },
  dropzone: { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "0.5rem", border: "2px dashed #333", borderRadius: "12px", padding: "2.5rem", cursor: "pointer", transition: "border-color .2s", minHeight: "160px" },
  dropIcon: { fontSize: "2.5rem" },
  dropText: { fontSize: "1rem", fontWeight: 600 },
  dropHint: { fontSize: "0.8rem", color: "#666" },
  progressBox: { padding: "1.5rem", background: "#1a1a1a", borderRadius: "10px" },
  progressLabel: { margin: "0 0 0.75rem", fontSize: "0.9rem", color: "#aaa" },
  progressTrack: { height: "8px", background: "#2a2a2a", borderRadius: "4px", overflow: "hidden" },
  progressFill: { height: "100%", background: "linear-gradient(90deg, #6c63ff, #a78bfa)", borderRadius: "4px", transition: "width .1s" },
  infoRow: { display: "flex", alignItems: "center", gap: "1rem", marginBottom: "1.25rem" },
  badge: { background: "#0f2e1a", color: "#4ade80", border: "1px solid #16a34a", padding: "0.25rem 0.75rem", borderRadius: "999px", fontSize: "0.8rem", fontWeight: 600 },
  fileMeta: { fontSize: "0.9rem", color: "#bbb" },
  magnetBox: { background: "#0d1117", border: "1px solid #2a2a2a", borderRadius: "10px", padding: "1rem", marginBottom: "1rem" },
  magnetLabel: { margin: "0 0 0.5rem", fontSize: "0.8rem", color: "#888", textTransform: "uppercase", letterSpacing: "0.05em" },
  magnetRow: { display: "flex", alignItems: "center", gap: "0.75rem" },
  magnetCode: { flex: 1, fontSize: "0.75rem", color: "#a78bfa", wordBreak: "break-all", background: "transparent", fontFamily: "monospace" },
  copyBtn: { flexShrink: 0, background: "#6c63ff", color: "#fff", border: "none", borderRadius: "6px", padding: "0.4rem 0.9rem", cursor: "pointer", fontSize: "0.85rem", fontWeight: 600 },
  peersBox: { background: "#111", border: "1px solid #222", borderRadius: "10px", padding: "1rem", marginBottom: "1rem" },
  sectionLabel: { margin: "0 0 0.6rem", fontSize: "0.75rem", color: "#666", textTransform: "uppercase", letterSpacing: "0.05em" },
  empty: { color: "#555", fontSize: "0.85rem", margin: 0 },
  peerRow: { display: "flex", alignItems: "center", gap: "0.6rem", padding: "0.35rem 0", borderBottom: "1px solid #1e1e1e" },
  peerDot: { color: "#4ade80", fontSize: "0.6rem" },
  peerId: { flex: 1, fontFamily: "monospace", fontSize: "0.8rem", color: "#ccc" },
  peerStatus: { fontSize: "0.75rem", color: "#666" },
  logBox: { background: "#0a0a0a", borderRadius: "10px", padding: "0.75rem 1rem", maxHeight: "180px", overflowY: "auto" },
  logLine: { margin: "0.15rem 0", fontSize: "0.75rem", fontFamily: "monospace", color: "#666" },
};
