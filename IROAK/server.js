const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" }
});

app.use(express.static("public"));

let waitingUser = null;

io.on("connection", (socket) => {
  console.log("Usuario conectado:", socket.id);
  socket.isSearching = false;
  socket.username = "Anónimo";

  // El usuario explícitamente pide buscar a alguien
  socket.on("start_search", (data) => {
    if (socket.partner) {
      // Si ya tiene partner, no puede buscar
      return;
    }
    
    // Guardar el nombre de usuario
    if (data && data.username && typeof data.username === 'string') {
        socket.username = data.username.substring(0, 15); // max 15 char
    }

    socket.isSearching = true;

    if (waitingUser && waitingUser !== socket) {
      // Conectar a los dos usuarios
      socket.partner = waitingUser;
      waitingUser.partner = socket;

      socket.isSearching = false;
      waitingUser.isSearching = false;

      // Enviar a cada uno el nombre del otro. socket es el iniciador de la oferta
      socket.emit("matched", { partnerName: waitingUser.username, initiator: true });
      waitingUser.emit("matched", { partnerName: socket.username, initiator: false });

      waitingUser = null;
    } else {
      // Esperar en la cola
      waitingUser = socket;
      socket.emit("waiting");
    }
  });
  
  // El usuario para de buscar, quita de la lista o desconecta de partner
  socket.on("stop_search", () => {
    socket.isSearching = false;
    if (waitingUser === socket) {
      waitingUser = null;
    }
    
    if (socket.partner) {
      socket.partner.emit("partnerDisconnected");
      socket.partner.partner = null;
      socket.partner = null;
    }
  });

  // Señales de WebRTC
  socket.on("signal", (data) => {
    // Basic validation to prevent crashing
    if (!data || typeof data !== 'object') return;
    
    if (socket.partner) {
      socket.partner.emit("signal", data);
    }
  });

  // Chat entre usuarios
  socket.on("chat", (msg) => {
    // Security: Check message is valid string and length
    if (typeof msg !== 'string' || msg.length > 500) {
      return; // Ignore malicious/large payloads
    }
    
    if(socket.partner){
      // Escape basic HTML via frontend, but limit size here
      // Now we also pass who sent it, though frontend knows who its partner is.
      socket.partner.emit("chat", { msg: msg });
    }
  });
  
  // Escribiendo (Typing Indicator)
  socket.on("typing", () => {
    if (socket.partner) {
      socket.partner.emit("typing");
    }
  });

  socket.on("stop_typing", () => {
    if (socket.partner) {
      socket.partner.emit("stop_typing");
    }
  });

  socket.on("disconnect", () => {
    if (socket.partner) {
      socket.partner.emit("partnerDisconnected");
      socket.partner.partner = null;
    }
    
    if (waitingUser === socket) waitingUser = null;

    console.log("Usuario desconectado:", socket.id);
  });
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
  console.log("Servidor iniciado en puerto", PORT);
});