const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);

app.use(express.json({ limit: "5mb" }));

const io = new Server(server, {
  cors: { origin: "*", methods: ["GET", "POST"] },
});

// swarms[magnetId] = Map<socketId, { role, joinedAt }>
const swarms = new Map();

// magnetStore[id] = { magnetStr, createdAt }  (metadata only, NO file data)
const magnetStore = new Map();

function getOrCreateSwarm(magnetId) {
  if (!swarms.has(magnetId)) swarms.set(magnetId, new Map());
  return swarms.get(magnetId);
}

function getSwarmSummary(magnetId) {
  const swarm = swarms.get(magnetId);
  if (!swarm) return { seeders: [], leechers: [] };
  const seeders = [], leechers = [];
  for (const [id, info] of swarm.entries()) {
    if (info.role === "seeder") seeders.push(id);
    else leechers.push(id);
  }
  return { seeders, leechers };
}

app.post("/api/magnet", (req, res) => {
  const { magnetStr } = req.body;
  if (!magnetStr || typeof magnetStr !== "string") {
    return res.status(400).json({ error: "magnetStr required" });
  }

  const parts = magnetStr.split(":");
  const id = parts[1] || Math.random().toString(36).slice(2, 14);
  magnetStore.set(id, { magnetStr, createdAt: Date.now() });
  // Auto-expire after 24 hours
  setTimeout(() => magnetStore.delete(id), 24 * 60 * 60 * 1000);
  console.log(`[magnet] Stored id: ${id}`);
  res.json({ id });
});


app.get("/api/magnet/:id", (req, res) => {
  const entry = magnetStore.get(req.params.id);
  if (!entry) return res.status(404).json({ error: "Not found or expired" });
  res.json({ magnetStr: entry.magnetStr });
});

io.on("connection", (socket) => {
  console.log(`[+] Peer connected: ${socket.id}`);

  socket.on("join-swarm", ({ magnetId, role }) => {
    if (!magnetId || !["seeder", "leecher"].includes(role)) return;
    socket.magnetId = magnetId;
    socket.role = role;
    const swarm = getOrCreateSwarm(magnetId);
    swarm.set(socket.id, { role, joinedAt: Date.now() });
    socket.join(magnetId);
    const summary = getSwarmSummary(magnetId);
    console.log(`[swarm:${magnetId}] ${role} joined. Seeders:${summary.seeders.length} Leechers:${summary.leechers.length}`);
    socket.emit("swarm-info", { peerId: socket.id, ...summary });
    socket.to(magnetId).emit("peer-joined", { peerId: socket.id, role });
  });

  socket.on("offer", ({ to, sdp }) => io.to(to).emit("offer", { from: socket.id, sdp }));
  socket.on("answer", ({ to, sdp }) => io.to(to).emit("answer", { from: socket.id, sdp }));
  socket.on("ice-candidate", ({ to, candidate }) => io.to(to).emit("ice-candidate", { from: socket.id, candidate }));

  socket.on("progress-update", ({ magnetId, chunksHeld }) => {
    socket.to(magnetId).emit("peer-progress", { peerId: socket.id, chunksHeld });
  });

  socket.on("disconnect", () => {
    const { magnetId } = socket;
    if (magnetId) {
      const swarm = swarms.get(magnetId);
      if (swarm) {
        swarm.delete(socket.id);
        if (swarm.size === 0) swarms.delete(magnetId);
      }
      socket.to(magnetId).emit("peer-left", { peerId: socket.id });
      console.log(`[-] Peer left swarm ${magnetId}: ${socket.id}`);
    }
  });
});

app.get("/health", (_, res) =>
  res.json({ status: "ok", swarms: swarms.size, magnets: magnetStore.size })
);

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => console.log(`Signaling server running on :${PORT}`));