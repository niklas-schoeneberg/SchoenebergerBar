const { WebSocketServer } = require('ws');

class IpcBridgeServer {
  constructor({ port = 48721, onExtensionMessage, onConnectionChange }) {
    this.port = port;
    this.onExtensionMessage = onExtensionMessage;
    this.onConnectionChange = onConnectionChange;
    this.wss = null;
    this.clients = new Set();
  }

  start() {
    this.wss = new WebSocketServer({ host: '127.0.0.1', port: this.port });

    this.wss.on('connection', (ws) => {
      this.clients.add(ws);
      this.onConnectionChange?.(this.clients.size > 0, this.clients.size);

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString('utf8'));
          this.onExtensionMessage?.(msg, ws);
        } catch (err) {
          console.error('[IPC] Invalid JSON from extension:', err.message);
        }
      });

      ws.on('close', () => {
        this.clients.delete(ws);
        this.onConnectionChange?.(this.clients.size > 0, this.clients.size);
      });

      ws.on('error', (err) => {
        console.error('[IPC] WebSocket client error:', err.message);
      });
    });

    this.wss.on('error', (err) => {
      console.error('[IPC] WebSocket server error:', err.message);
    });
  }

  broadcast(payload) {
    const encoded = JSON.stringify(payload);
    for (const client of this.clients) {
      if (client.readyState === 1) {
        client.send(encoded);
      }
    }
  }

  sendTo(ws, payload) {
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify(payload));
    }
  }

  stop() {
    for (const client of this.clients) {
      try {
        client.terminate();
      } catch {
        // ignore
      }
    }
    this.clients.clear();
    if (this.wss) {
      this.wss.close();
      this.wss = null;
    }
    this.onConnectionChange?.(false, 0);
  }
}

module.exports = { IpcBridgeServer };
