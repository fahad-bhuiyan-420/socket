import { Server } from "socket.io";

// 1. Use the PORT provided by the environment or default to 3001
const PORT = process.env.PORT || 3001;

const io = new Server(PORT, {
  cors: {
    // 2. Add your Vercel URL here once you deploy the frontend
    origin: ["http://localhost:3000", "https://your-project-name.vercel.app"],
    methods: ["GET", "POST"]
  },
});

let rooms = new Map();

io.on("connection", (socket) => {
  console.log("User Connected:", socket.id);

  socket.on("join-room", ({ roomId, name, email, role }) => {
    socket.join(roomId);

    if (!rooms.has(roomId)) {
      rooms.set(roomId, {
        hostId: socket.id,
        users: []
      });
    }

    const roomData = rooms.get(roomId);

    const userExists = roomData.users.find(u => u.id === socket.id);
    if (!userExists) {
      roomData.users.push({ id: socket.id, name, email, role });
    }

    if (role === "guest" && roomData.hostId) {
      io.to(roomData.hostId).emit("request-host-sync", { guestId: socket.id });
    }

    io.to(roomId).emit("update-room-data", {
      users: roomData.users,
      hostId: roomData.hostId
    });
  });

  socket.on("send-emoji", ({ roomId, emoji, userName }) => {
    // Broadcast the emoji to everyone in the room including the sender
    io.to(roomId).emit("receive-emoji", {
      emoji,
      userName,
      id: Math.random().toString(36).substring(7) // Unique ID for key mapping
    });
  });

  // --- ADD CHAT MESSAGE LISTENER ---
  socket.on("send-chat-message", ({ roomId, message, userName }) => {
    const messageData = {
      id: Math.random().toString(36).substring(7),
      userName,
      message,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    // Broadcast to everyone in the room
    io.to(roomId).emit("receive-chat-message", messageData);
  });

  // Kick User
  socket.on("kick-user", ({ roomId, targetSocketId }) => {
    const room = rooms.get(roomId);
    if (room && socket.id === room.hostId) {
      // 1. Remove user from local data
      room.users = room.users.filter(u => u.id !== targetSocketId);

      // 2. Notify the target user they are kicked
      io.to(targetSocketId).emit("kicked");

      // 3. FORCE the target socket to leave the physical socket.io room
      const targetSocket = io.sockets.sockets.get(targetSocketId);
      if (targetSocket) {
        targetSocket.leave(roomId);
      }

      // 4. Update room data for remaining users
      io.to(roomId).emit("update-room-data", {
        users: room.users,
        hostId: room.hostId
      });
    }
  });

  socket.on("video-update", ({ roomId, action, currentTime }) => {
    const room = rooms.get(roomId);
    if (room && socket.id === room.hostId) {
      socket.to(roomId).emit("video-sync", { action, currentTime });
    }
  });

  socket.on("send-sync-to-guest", ({ guestId, currentTime, playing }) => {
    io.to(guestId).emit("video-sync", {
      action: playing ? "play" : "pause",
      currentTime
    });
  });

  socket.on("fullscreen-change", ({ roomId, isFullscreen }) => {
    socket.to(roomId).emit("fullscreen-change", { isFullscreen });
  });

  // --- UPDATED KICK LOGIC ---
  socket.on("kick-user", ({ roomId, targetSocketId }) => {
    const room = rooms.get(roomId);
    if (room && socket.id === room.hostId) {
      // 1. Remove user from our local data
      room.users = room.users.filter(u => u.id !== targetSocketId);

      // 2. Notify the target user they are kicked
      io.to(targetSocketId).emit("kicked");

      // 3. Update room data for remaining users
      io.to(roomId).emit("update-room-data", {
        users: room.users,
        hostId: room.hostId
      });

      console.log(`User ${targetSocketId} kicked from room ${roomId}`);
    }
  });

  socket.on("disconnecting", () => {
    socket.rooms.forEach((roomId) => {
      if (rooms.has(roomId)) {
        const room = rooms.get(roomId);
        room.users = room.users.filter(u => u.id !== socket.id);

        if (socket.id === room.hostId) {
          if (room.users.length > 0) {
            room.hostId = room.users[0].id;
            room.users[0].role = "host";
          } else {
            rooms.delete(roomId);
          }
        }

        io.to(roomId).emit("update-room-data", {
          users: room.users,
          hostId: room.hostId
        });
      }
    });
  });

  socket.on("disconnect", () => {
    console.log("User Disconnected:", socket.id);
  });
});

console.log("🚀 Socket server running on port 3001 (ESM Mode)");