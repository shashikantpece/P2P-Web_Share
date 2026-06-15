"use client";
import { useState, useRef, useCallback, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { parseMagnet, getMagnetId, verifyChunk, assembleAndDownload } from "../../lib/chunker";
import { connectToSeeder, distributeChunks, addIceCandidate } from "../../lib/peer";
import { connectSocket } from "../../lib/socket";

const Phase = { IDLE: "idle", JOINING: "joining", DOWNLOADING: "downloading", DONE: "done", ERROR: "error" };

function LeechPageInner() {
  const searchParams = useSearchParams();
  const [magnetInput, setMagnetInput] = useState("");
  const [phase, setPhase] = useState(Phase.IDLE);
  const [meta, setMeta] = useState(null);
  const [chunksReceived, setChunksReceived] = useState(0);
  const [failedChunks, setFailedChunks] = useState([]);
  const [seeders, setSeeders] = useState([]);
  const [log, setLog] = useState([]);
  const [errMsg, setErrMsg] = useState("");

  const chunksRef = useRef({});
  const connsRef = useRef({});
  const startedRef = useRef(false);

  const addLog = (msg) => setLog((l) => [`${new Date().toLocaleTimeString()} ${msg}`, ...l.slice(0, 49)]);

  const startDownload = useCallback(async (magnetStr) => {
    if (!magnetStr?.trim()) return;

    try {
      setPhase(Phase.JOINING);
      setFailedChunks([]);
      chunksRef.current = {};

      const parsed = parseMagnet(magnetStr.trim());
      const magnetId = getMagnetId(magnetStr.trim());
      setMeta(parsed);
      addLog(`Parsed: "${parsed.name}" — ${parsed.chunkCount} chunks`);

      const socket = connectSocket();
      socket.emit("join-swarm", { magnetId, role: "leecher" });

      const swarmInfo = await new Promise((res) => socket.once("swarm-info", res));
      const seederIds = swarmInfo.seeders;
      setSeeders(seederIds);
      addLog(`Found ${seederIds.length} seeder(s) in swarm.`);

      if (seederIds.length === 0) {
        setErrMsg("No seeders online. Ask the sender to keep their tab open, then try again.");
        setPhase(Phase.ERROR);
        return;
      }

      setPhase(Phase.DOWNLOADING);

      const distribution = distributeChunks(parsed.chunkCount, seederIds);
      let received = 0;

      const connectionPromises = seederIds.map((seederId) => {
        const idxs = distribution.get(seederId) || [];
        addLog(`Requesting ${idxs.length} chunks from ${seederId.slice(0, 8)}…`);

        return connectToSeeder(socket, seederId, idxs, async (index, buffer) => {
          const valid = await verifyChunk(buffer, parsed.hashes[index]);
          if (!valid) {
            setFailedChunks((f) => [...f, index]);
            addLog(`⚠️ Chunk ${index} hash mismatch — discarding`);
            return;
          }
          chunksRef.current[index] = buffer;
          received += 1;
          setChunksReceived(received);

          if (received === parsed.chunkCount) {
            addLog("All chunks verified ✅ — assembling file…");
            const ordered = Array.from({ length: parsed.chunkCount }, (_, i) => chunksRef.current[i]);
            assembleAndDownload(ordered, parsed);
            setPhase(Phase.DONE);
            socket.emit("progress-update", { magnetId, chunksHeld: parsed.chunkCount });
          }
        });
      });

      const connections = await Promise.all(connectionPromises);
      connections.forEach((conn, i) => { connsRef.current[seederIds[i]] = conn; });

      socket.on("answer", ({ from, sdp }) => { connsRef.current[from]?.setAnswer(sdp); });
      socket.on("ice-candidate", ({ from, candidate }) => { connsRef.current[from]?.addIce(candidate); });
      socket.on("peer-left", ({ peerId }) => {
        addLog(`Seeder disconnected: ${peerId.slice(0, 8)}…`);
        setSeeders((s) => s.filter((id) => id !== peerId));
      });

    } catch (e) {
      setErrMsg(e.message);
      setPhase(Phase.ERROR);
      addLog(`Error: ${e.message}`);
    }
  }, []);

  // Auto-start if magnet is in URL
  useEffect(() => {
    const m = searchParams.get("m");
    if (m && !startedRef.current) {
      startedRef.current = true;
      setMagnetInput(m);
      startDownload(m);
    }
  }, [searchParams, startDownload]);

  const handleManualDownload = () => startDownload(magnetInput);

  const progress = meta ? Math.round((chunksReceived / meta.chunkCount) * 100) : 0;
  const fmt = (bytes) => bytes < 1024 ** 2 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 ** 2).toFixed(2)} MB`;
  const isFromUrl = !!searchParams.get("m");

  return (
    <main style={styles.page}>
      <div style={styles.card}>
        <h1 style={styles.title}><span style={styles.icon}>📥</span> Download a File</h1>
        <p style={styles.sub}>
          {isFromUrl
            ? "Someone shared a file with you. Download starts automatically."
            : "Paste a share link or magnet string to download directly from peers."}
        </p>

        {/* Auto-start banner */}
        {isFromUrl && phase === Phase.JOINING && (
          <div style={styles.autoBanner}>🔗 Share link detected — connecting to swarm…</div>
        )}

        {/* Manual input (only shown when no URL param) */}
        {!isFromUrl && (
          <div style={styles.inputRow}>
            <input
              style={styles.input}
              placeholder="Paste share link or magnet:… string"
              value={magnetInput}
              onChange={(e) => setMagnetInput(e.target.value)}
              disabled={phase === Phase.DOWNLOADING || phase === Phase.JOINING}
            />
            <button
              style={{ ...styles.btn, opacity: (phase === Phase.DOWNLOADING || phase === Phase.JOINING) ? 0.5 : 1 }}
              onClick={handleManualDownload}
              disabled={phase === Phase.DOWNLOADING || phase === Phase.JOINING || !magnetInput.trim()}
            >
              {phase === Phase.JOINING ? "Joining…" : "Download"}
            </button>
          </div>
        )}

        {/* Error */}
        {phase === Phase.ERROR && (
          <div style={styles.errorBox}>⚠️ {errMsg}</div>
        )}

        {/* File meta */}
        {meta && phase !== Phase.IDLE && (
          <div style={styles.metaBox}>
            <span style={styles.metaName}>{meta.name}</span>
            <span style={styles.metaSize}>{fmt(meta.size)}</span>
            <span style={styles.metaChunks}>{meta.chunkCount} chunks</span>
          </div>
        )}

        {/* Progress */}
        {(phase === Phase.DOWNLOADING || phase === Phase.DONE) && meta && (
          <div style={styles.progressBox}>
            <div style={styles.progressHeader}>
              <span style={styles.progressLabel}>
                {phase === Phase.DONE ? "✅ Complete" : `Downloading… ${chunksReceived} / ${meta.chunkCount} chunks`}
              </span>
              <span style={styles.progressPct}>{progress}%</span>
            </div>
            <div style={styles.progressTrack}>
              <div style={{
                ...styles.progressFill,
                width: `${progress}%`,
                background: phase === Phase.DONE
                  ? "linear-gradient(90deg,#16a34a,#4ade80)"
                  : "linear-gradient(90deg,#6c63ff,#a78bfa)"
              }} />
            </div>
            {failedChunks.length > 0 && (
              <p style={styles.failNote}>⚠️ {failedChunks.length} chunk(s) failed hash check</p>
            )}
          </div>
        )}

        {/* Done */}
        {phase === Phase.DONE && (
          <div style={styles.doneBanner}>
            🎉 <strong>{meta?.name}</strong> downloaded successfully!
          </div>
        )}

        {/* Seeders */}
        {seeders.length > 0 && (
          <div style={styles.seedersBox}>
            <p style={styles.sectionLabel}>Active Seeders ({seeders.length})</p>
            {seeders.map((id) => (
              <div key={id} style={styles.seederRow}>
                <span style={styles.seederDot}>●</span>
                <span style={styles.seederId}>{id.slice(0, 20)}…</span>
              </div>
            ))}
          </div>
        )}

        {/* Log */}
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

export default function LeechPage() {
  return (
    <Suspense fallback={
      <main style={{ minHeight: "100vh", background: "#0d0d0d", display: "flex", alignItems: "center", justifyContent: "center", color: "#888", fontFamily: "system-ui" }}>
        Loading…
      </main>
    }>
      <LeechPageInner />
    </Suspense>
  );
}

const styles = {
  page: { minHeight: "100vh", background: "#0d0d0d", display: "flex", alignItems: "center", justifyContent: "center", padding: "2rem", fontFamily: "'Inter', system-ui, sans-serif" },
  card: { background: "#141414", border: "1px solid #2a2a2a", borderRadius: "16px", padding: "2rem", maxWidth: "640px", width: "100%", color: "#e8e8e8" },
  title: { fontSize: "1.6rem", fontWeight: 700, margin: "0 0 0.4rem", display: "flex", alignItems: "center", gap: "0.5rem" },
  icon: { fontSize: "1.4rem" },
  sub: { color: "#888", fontSize: "0.9rem", margin: "0 0 1.5rem" },
  autoBanner: { background: "#0d1a2e", border: "1px solid #1e3a5f", borderRadius: "8px", padding: "0.75rem 1rem", color: "#60a5fa", fontSize: "0.85rem", marginBottom: "1rem" },
  inputRow: { display: "flex", gap: "0.75rem", marginBottom: "1rem" },
  input: { flex: 1, background: "#0d0d0d", border: "1px solid #333", borderRadius: "8px", padding: "0.6rem 0.9rem", color: "#e8e8e8", fontSize: "0.85rem", fontFamily: "monospace", outline: "none" },
  btn: { background: "#6c63ff", color: "#fff", border: "none", borderRadius: "8px", padding: "0.6rem 1.2rem", cursor: "pointer", fontWeight: 700, fontSize: "0.9rem", flexShrink: 0 },
  errorBox: { background: "#1a0a0a", border: "1px solid #7f1d1d", borderRadius: "8px", padding: "0.75rem 1rem", color: "#fca5a5", fontSize: "0.85rem", marginBottom: "1rem" },
  metaBox: { display: "flex", gap: "0.75rem", alignItems: "center", padding: "0.75rem 1rem", background: "#0d0d0d", borderRadius: "8px", marginBottom: "1rem", flexWrap: "wrap" },
  metaName: { fontWeight: 600, fontSize: "0.9rem", flex: 1 },
  metaSize: { color: "#888", fontSize: "0.8rem", background: "#1a1a1a", padding: "0.2rem 0.5rem", borderRadius: "4px" },
  metaChunks: { color: "#6c63ff", fontSize: "0.8rem", background: "#1a1230", padding: "0.2rem 0.5rem", borderRadius: "4px" },
  progressBox: { marginBottom: "1rem" },
  progressHeader: { display: "flex", justifyContent: "space-between", marginBottom: "0.4rem" },
  progressLabel: { fontSize: "0.85rem", color: "#aaa" },
  progressPct: { fontSize: "0.85rem", fontWeight: 700, color: "#a78bfa" },
  progressTrack: { height: "10px", background: "#2a2a2a", borderRadius: "5px", overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: "5px", transition: "width .15s" },
  failNote: { margin: "0.4rem 0 0", fontSize: "0.78rem", color: "#fbbf24" },
  doneBanner: { background: "#0f2e1a", border: "1px solid #16a34a", borderRadius: "10px", padding: "0.9rem 1.2rem", color: "#4ade80", marginBottom: "1rem", fontSize: "0.9rem" },
  seedersBox: { background: "#111", border: "1px solid #222", borderRadius: "10px", padding: "1rem", marginBottom: "1rem" },
  sectionLabel: { margin: "0 0 0.5rem", fontSize: "0.75rem", color: "#555", textTransform: "uppercase", letterSpacing: "0.05em" },
  seederRow: { display: "flex", alignItems: "center", gap: "0.5rem", padding: "0.3rem 0" },
  seederDot: { color: "#6c63ff", fontSize: "0.6rem" },
  seederId: { fontFamily: "monospace", fontSize: "0.8rem", color: "#999" },
  logBox: { background: "#0a0a0a", borderRadius: "10px", padding: "0.75rem 1rem", maxHeight: "180px", overflowY: "auto" },
  logLine: { margin: "0.15rem 0", fontSize: "0.75rem", fontFamily: "monospace", color: "#555" },
};
