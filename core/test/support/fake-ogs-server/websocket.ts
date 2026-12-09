// Just enough of a WebSocket server (RFC 6455) for the fake OGS: text messages both ways, pings,
// and closing. Node has a WebSocket client but no server, and this keeps the fake free of
// dependencies. Messages from the client are masked and may be fragmented; the server's are neither.
import { createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const TEXT = 0x1;
const CLOSE = 0x8;
const PING = 0x9;
const PONG = 0xa;

/** One unmasked, unfragmented frame, as a server sends them. */
function frame(opcode: number, payload: Buffer): Buffer {
  const length = payload.length;
  const header = length < 126 ? Buffer.alloc(2) : length < 65_536 ? Buffer.alloc(4) : Buffer.alloc(10);
  header[0] = 0x80 | opcode;
  if (length < 126) {
    header[1] = length;
  } else if (length < 65_536) {
    header[1] = 126;
    header.writeUInt16BE(length, 2);
  } else {
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(length), 2);
  }
  return Buffer.concat([header, payload]);
}

export interface SocketPeer {
  send(text: string): void;
  close(): void;
  readonly open: boolean;
}

/** Answers an HTTP upgrade to a WebSocket and calls `onMessage` with each text message. */
export function acceptWebSocket(
  request: IncomingMessage,
  socket: Duplex,
  handlers: { onMessage: (peer: SocketPeer, text: string) => void; onClose: (peer: SocketPeer) => void },
): SocketPeer {
  const key = request.headers['sec-websocket-key'] ?? '';
  const accept = createHash('sha1').update(key + GUID).digest('base64');
  socket.write(['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Accept: ${accept}`, '', ''].join('\r\n'));

  let open = true;
  let buffered = Buffer.alloc(0);
  let fragments: Array<Buffer> = [];

  const peer: SocketPeer = {
    send(text) {
      if (open) {
        socket.write(frame(TEXT, Buffer.from(text, 'utf8')));
      }
    },
    close() {
      if (open) {
        open = false;
        socket.end(frame(CLOSE, Buffer.from([0x03, 0xe8])));
        handlers.onClose(peer);
      }
    },
    get open() {
      return open;
    },
  };

  /** Takes whole frames off the front of what has arrived. */
  const drain = (): void => {
    while (buffered.length >= 2) {
      const first = buffered[0] ?? 0;
      const second = buffered[1] ?? 0;
      const fin = (first & 0x80) !== 0;
      const opcode = first & 0x0f;
      const masked = (second & 0x80) !== 0;
      let length = second & 0x7f;
      let offset = 2;
      if (length === 126) {
        if (buffered.length < 4) {
          return;
        }
        length = buffered.readUInt16BE(2);
        offset = 4;
      } else if (length === 127) {
        if (buffered.length < 10) {
          return;
        }
        length = Number(buffered.readBigUInt64BE(2));
        offset = 10;
      }
      const maskLength = masked ? 4 : 0;
      if (buffered.length < offset + maskLength + length) {
        return;
      }
      const mask = buffered.subarray(offset, offset + maskLength);
      const payload = Buffer.from(buffered.subarray(offset + maskLength, offset + maskLength + length));
      if (masked) {
        for (let i = 0; i < payload.length; i++) {
          payload[i] = (payload[i] ?? 0) ^ (mask[i % 4] ?? 0);
        }
      }
      buffered = buffered.subarray(offset + maskLength + length);

      if (opcode === CLOSE) {
        peer.close();
        return;
      }
      if (opcode === PING) {
        socket.write(frame(PONG, payload));
        continue;
      }
      if (opcode === PONG) {
        continue;
      }
      // A text message, whole or in fragments (continuations have opcode 0).
      fragments.push(payload);
      if (fin) {
        const text = Buffer.concat(fragments).toString('utf8');
        fragments = [];
        if (opcode === TEXT || opcode === 0) {
          handlers.onMessage(peer, text);
        }
      }
    }
  };

  socket.on('data', (chunk: Buffer) => {
    buffered = Buffer.concat([buffered, chunk]);
    drain();
  });
  const gone = (): void => {
    if (open) {
      open = false;
      handlers.onClose(peer);
    }
  };
  socket.on('close', gone);
  socket.on('error', gone);
  return peer;
}
