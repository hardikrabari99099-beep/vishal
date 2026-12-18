declare module "ws" {
  import type { EventEmitter } from "node:events";

  export interface RawData {
    toString(encoding?: BufferEncoding): string;
  }

  export default class WebSocket extends EventEmitter {
    static readonly CONNECTING: 0;
    static readonly OPEN: 1;
    static readonly CLOSING: 2;
    static readonly CLOSED: 3;

    readonly readyState: number;
    constructor(address: string | URL, options?: Record<string, unknown>);
    send(
      data: string | ArrayBufferLike | Blob | ArrayBufferView,
      cb?: (err?: Error) => void,
    ): void;
    close(code?: number, data?: string | Buffer): void;
    terminate(): void;
    ping(data?: unknown, mask?: boolean, cb?: (err: Error) => void): void;
  }
}
