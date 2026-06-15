"use client";
import Link from "next/link";

export default function Home() {
  return (
    <main style={styles.page}>
      <div style={styles.hero}>
        <div style={styles.badge}>WebRTC · Peer-to-Peer · No Server Storage</div>
        <h1 style={styles.h1}>
          <span style={styles.accent}>Decentralized</span> File Sharing
        </h1>
        <p style={styles.tagline}>
          Share files browser-to-browser. Your data travels directly between peers
          — never through our servers.
        </p>

        <div style={styles.cards}>
          <Link href="/seed" style={styles.card}>
            <span style={styles.cardIcon}>📤</span>
            <div>
              <p style={styles.cardTitle}>Seed a File</p>
              <p style={styles.cardDesc}>Upload a file and generate a magnet link to share with others.</p>
            </div>
            <span style={styles.arrow}>→</span>
          </Link>

          <Link href="/leech" style={styles.card}>
            <span style={styles.cardIcon}>📥</span>
            <div>
              <p style={styles.cardTitle}>Download a File</p>
              <p style={styles.cardDesc}>Paste a magnet link to download from multiple peers simultaneously.</p>
            </div>
            <span style={styles.arrow}>→</span>
          </Link>
        </div>

        <div style={styles.how}>
          <p style={styles.howTitle}>How it works</p>
          <div style={styles.steps}>
            {[
              ["🔪", "File is split into 16 KB chunks and hashed"],
              ["🔗", "A magnet link encodes the file metadata"],
              ["🌐", "Peers discover each other via signaling server"],
              ["⚡", "Chunks transfer directly over WebRTC DataChannels"],
              ["✅", "Each chunk is hash-verified before assembly"],
            ].map(([icon, text], i) => (
              <div key={i} style={styles.step}>
                <span style={styles.stepIcon}>{icon}</span>
                <span style={styles.stepText}>{text}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}

const styles = {
  page: { minHeight: "100vh", background: "#0d0d0d", display: "flex", alignItems: "center", justifyContent: "center", padding: "2rem", fontFamily: "'Inter', system-ui, sans-serif", color: "#e8e8e8" },
  hero: { maxWidth: "680px", width: "100%", textAlign: "center" },
  badge: { display: "inline-block", background: "#1a1230", color: "#a78bfa", border: "1px solid #4c1d95", borderRadius: "999px", padding: "0.3rem 0.9rem", fontSize: "0.78rem", fontWeight: 600, letterSpacing: "0.04em", marginBottom: "1.25rem" },
  h1: { fontSize: "clamp(2rem, 5vw, 3rem)", fontWeight: 800, margin: "0 0 1rem", lineHeight: 1.15 },
  accent: { background: "linear-gradient(135deg, #6c63ff, #a78bfa)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" },
  tagline: { color: "#888", fontSize: "1rem", maxWidth: "480px", margin: "0 auto 2rem", lineHeight: 1.6 },
  cards: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "2rem" },
  card: { display: "flex", alignItems: "center", gap: "1rem", background: "#141414", border: "1px solid #2a2a2a", borderRadius: "12px", padding: "1.25rem", textDecoration: "none", color: "#e8e8e8", transition: "border-color .2s", cursor: "pointer" },
  cardIcon: { fontSize: "1.8rem", flexShrink: 0 },
  cardTitle: { fontWeight: 700, fontSize: "0.95rem", margin: "0 0 0.25rem" },
  cardDesc: { fontSize: "0.8rem", color: "#666", margin: 0, textAlign: "left" },
  arrow: { marginLeft: "auto", color: "#444", fontSize: "1.2rem", flexShrink: 0 },
  how: { background: "#111", border: "1px solid #1e1e1e", borderRadius: "12px", padding: "1.5rem", textAlign: "left" },
  howTitle: { fontWeight: 700, marginBottom: "1rem", fontSize: "0.85rem", color: "#666", textTransform: "uppercase", letterSpacing: "0.05em" },
  steps: { display: "flex", flexDirection: "column", gap: "0.6rem" },
  step: { display: "flex", alignItems: "center", gap: "0.75rem" },
  stepIcon: { fontSize: "1.1rem", flexShrink: 0 },
  stepText: { fontSize: "0.88rem", color: "#aaa" },
};
