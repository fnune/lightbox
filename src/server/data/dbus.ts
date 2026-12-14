import { connect, type Socket } from "node:net";
import { userInfo } from "node:os";

export type DbusValue =
  | string
  | number
  | bigint
  | boolean
  | DbusValue[]
  | Buffer
  | Variant;

export interface Variant {
  signature: string;
  value: DbusValue;
}

export function variant(signature: string, value: DbusValue): Variant {
  return { signature, value };
}

const alignments: Record<string, number> = {
  y: 1,
  b: 4,
  n: 2,
  q: 2,
  i: 4,
  u: 4,
  x: 8,
  t: 8,
  d: 8,
  s: 4,
  o: 4,
  g: 1,
  a: 4,
  "(": 8,
  "{": 8,
  v: 1,
};

export function splitSignature(signature: string): string[] {
  const types: string[] = [];
  let index = 0;
  while (index < signature.length) {
    const end = completeTypeEnd(signature, index);
    types.push(signature.slice(index, end));
    index = end;
  }
  return types;
}

function completeTypeEnd(signature: string, start: number): number {
  const first = signature[start];
  if (first === "a") return completeTypeEnd(signature, start + 1);
  if (first !== "(" && first !== "{") return start + 1;
  const close = first === "(" ? ")" : "}";
  let index = start + 1;
  while (signature[index] !== close) {
    if (index >= signature.length)
      throw new Error(`Bad signature ${signature}`);
    index = completeTypeEnd(signature, index);
  }
  return index + 1;
}

export class Writer {
  private bytes: number[] = [];

  get length(): number {
    return this.bytes.length;
  }

  toBuffer(): Buffer {
    return Buffer.from(this.bytes);
  }

  align(to: number): void {
    while (this.bytes.length % to !== 0) this.bytes.push(0);
  }

  raw(buffer: Buffer): void {
    this.bytes.push(...buffer);
  }

  write(signature: string, values: DbusValue[]): void {
    const types = splitSignature(signature);
    types.forEach((type, index) => {
      this.writeOne(type, values[index] as DbusValue);
    });
  }

  private writeOne(type: string, value: DbusValue): void {
    const code = type[0] ?? "";
    this.align(alignments[code] ?? 1);
    const fixed = Buffer.alloc(8);
    switch (code) {
      case "y":
        this.bytes.push(Number(value));
        return;
      case "b":
        fixed.writeUInt32LE(value ? 1 : 0);
        this.raw(fixed.subarray(0, 4));
        return;
      case "n":
        fixed.writeInt16LE(Number(value));
        this.raw(fixed.subarray(0, 2));
        return;
      case "q":
        fixed.writeUInt16LE(Number(value));
        this.raw(fixed.subarray(0, 2));
        return;
      case "i":
        fixed.writeInt32LE(Number(value));
        this.raw(fixed.subarray(0, 4));
        return;
      case "u":
        fixed.writeUInt32LE(Number(value));
        this.raw(fixed.subarray(0, 4));
        return;
      case "x":
        fixed.writeBigInt64LE(BigInt(value as number | bigint));
        this.raw(fixed);
        return;
      case "t":
        fixed.writeBigUInt64LE(BigInt(value as number | bigint));
        this.raw(fixed);
        return;
      case "d":
        fixed.writeDoubleLE(Number(value));
        this.raw(fixed);
        return;
      case "s":
      case "o": {
        const text = Buffer.from(String(value));
        fixed.writeUInt32LE(text.length);
        this.raw(fixed.subarray(0, 4));
        this.raw(text);
        this.bytes.push(0);
        return;
      }
      case "g": {
        const text = Buffer.from(String(value));
        this.bytes.push(text.length);
        this.raw(text);
        this.bytes.push(0);
        return;
      }
      case "v": {
        const { signature, value: inner } = value as Variant;
        this.writeOne("g", signature);
        this.writeOne(signature, inner);
        return;
      }
      case "(":
      case "{":
        this.write(type.slice(1, -1), value as DbusValue[]);
        return;
      case "a": {
        const element = type.slice(1);
        const lengthAt = this.bytes.length;
        this.raw(Buffer.alloc(4));
        this.align(alignments[element[0] ?? ""] ?? 1);
        const start = this.bytes.length;
        const items = Buffer.isBuffer(value)
          ? [...value]
          : (value as DbusValue[]);
        for (const item of items) this.writeOne(element, item);
        fixed.writeUInt32LE(this.bytes.length - start);
        this.bytes.splice(lengthAt, 4, ...fixed.subarray(0, 4));
        return;
      }
      default:
        throw new Error(`Cannot write D-Bus type ${type}`);
    }
  }
}

export class Reader {
  constructor(
    private readonly buffer: Buffer,
    public offset = 0,
  ) {}

  read(signature: string): DbusValue[] {
    return splitSignature(signature).map((type) => this.readOne(type));
  }

  private align(to: number): void {
    this.offset += (to - (this.offset % to)) % to;
  }

  private readOne(type: string): DbusValue {
    const code = type[0] ?? "";
    this.align(alignments[code] ?? 1);
    const at = this.offset;
    const take = (size: number) => {
      this.offset += size;
      return at;
    };
    switch (code) {
      case "y":
        return this.buffer.readUInt8(take(1));
      case "b":
        return this.buffer.readUInt32LE(take(4)) === 1;
      case "n":
        return this.buffer.readInt16LE(take(2));
      case "q":
        return this.buffer.readUInt16LE(take(2));
      case "i":
        return this.buffer.readInt32LE(take(4));
      case "u":
        return this.buffer.readUInt32LE(take(4));
      case "x":
        return this.buffer.readBigInt64LE(take(8));
      case "t":
        return this.buffer.readBigUInt64LE(take(8));
      case "d":
        return this.buffer.readDoubleLE(take(8));
      case "s":
      case "o": {
        const length = this.buffer.readUInt32LE(take(4));
        const text = this.buffer.toString(
          "utf8",
          this.offset,
          this.offset + length,
        );
        this.offset += length + 1;
        return text;
      }
      case "g": {
        const length = this.buffer.readUInt8(take(1));
        const text = this.buffer.toString(
          "utf8",
          this.offset,
          this.offset + length,
        );
        this.offset += length + 1;
        return text;
      }
      case "v": {
        const signature = this.readOne("g") as string;
        return variant(signature, this.readOne(signature));
      }
      case "(":
      case "{":
        return this.read(type.slice(1, -1));
      case "a": {
        const element = type.slice(1);
        const length = this.buffer.readUInt32LE(take(4));
        this.align(alignments[element[0] ?? ""] ?? 1);
        const end = this.offset + length;
        if (element === "y") {
          this.offset = end;
          return this.buffer.subarray(end - length, end);
        }
        const items: DbusValue[] = [];
        while (this.offset < end) items.push(this.readOne(element));
        return items;
      }
      default:
        throw new Error(`Cannot read D-Bus type ${type}`);
    }
  }
}

const MessageType = { MethodCall: 1, Error: 3, Signal: 4 } as const;

const Field = {
  Path: 1,
  Interface: 2,
  Member: 3,
  ErrorName: 4,
  ReplySerial: 5,
  Destination: 6,
  Signature: 8,
} as const;

export interface Message {
  type: number;
  serial: number;
  fields: Map<number, DbusValue>;
  body: DbusValue[];
}

export function encodeMessage(
  type: number,
  serial: number,
  fields: [number, Variant][],
  signature: string,
  body: DbusValue[],
): Buffer {
  const payload = new Writer();
  if (signature !== "") payload.write(signature, body);
  const allFields: [number, Variant][] =
    signature === ""
      ? fields
      : [...fields, [Field.Signature, variant("g", signature)]];
  const header = new Writer();
  header.write("yyyyuua(yv)", [
    "l".charCodeAt(0),
    type,
    0,
    1,
    payload.length,
    serial,
    allFields,
  ]);
  header.align(8);
  return Buffer.concat([header.toBuffer(), payload.toBuffer()]);
}

export function decodeMessage(
  buffer: Buffer,
): { message: Message; size: number } | null {
  if (buffer.length < 16) return null;
  if (buffer[0] !== "l".charCodeAt(0)) {
    throw new Error("Lightbox only reads little-endian D-Bus messages.");
  }
  const bodyLength = buffer.readUInt32LE(4);
  const fieldsLength = buffer.readUInt32LE(12);
  const headerLength = 16 + fieldsLength + ((8 - (fieldsLength % 8)) % 8);
  const size = headerLength + bodyLength;
  if (buffer.length < size) return null;
  const reader = new Reader(buffer.subarray(0, size));
  const [, type, , , , serial, rawFields] = reader.read("yyyyuua(yv)") as [
    number,
    number,
    number,
    number,
    number,
    number,
    [number, Variant][],
  ];
  const fields = new Map(rawFields.map(([code, { value }]) => [code, value]));
  const signature = (fields.get(Field.Signature) as string | undefined) ?? "";
  reader.offset = headerLength;
  return {
    message: {
      type,
      serial,
      fields,
      body: signature ? reader.read(signature) : [],
    },
    size,
  };
}

export interface CallOptions {
  destination: string;
  path: string;
  interface: string;
  member: string;
  signature?: string;
  body?: DbusValue[];
}

export class SessionBus {
  private serial = 0;
  private pending = Buffer.alloc(0);
  private readonly replies = new Map<
    number,
    { resolve: (body: DbusValue[]) => void; reject: (error: Error) => void }
  >();
  private readonly signalListeners = new Set<(message: Message) => void>();
  uniqueName = "";

  private constructor(private readonly socket: Socket) {}

  static async connect(): Promise<SessionBus> {
    const socket = await openSocket(sessionBusPath());
    await authenticate(socket);
    const bus = new SessionBus(socket);
    socket.on("data", (chunk) => bus.receive(Buffer.from(chunk)));
    socket.on("error", (error) => bus.failAll(error));
    socket.on("close", () => bus.failAll(new Error("The session bus closed.")));
    const [name] = await bus.call({
      destination: "org.freedesktop.DBus",
      path: "/org/freedesktop/DBus",
      interface: "org.freedesktop.DBus",
      member: "Hello",
    });
    bus.uniqueName = String(name);
    return bus;
  }

  call(options: CallOptions): Promise<DbusValue[]> {
    this.serial += 1;
    const serial = this.serial;
    const fields: [number, Variant][] = [
      [Field.Path, variant("o", options.path)],
      [Field.Interface, variant("s", options.interface)],
      [Field.Member, variant("s", options.member)],
      [Field.Destination, variant("s", options.destination)],
    ];
    const message = encodeMessage(
      MessageType.MethodCall,
      serial,
      fields,
      options.signature ?? "",
      options.body ?? [],
    );
    return new Promise((resolve, reject) => {
      this.replies.set(serial, { resolve, reject });
      this.socket.write(message);
    });
  }

  onSignal(listener: (message: Message) => void): () => void {
    this.signalListeners.add(listener);
    return () => this.signalListeners.delete(listener);
  }

  close(): void {
    this.socket.end();
  }

  private receive(chunk: Buffer): void {
    this.pending = Buffer.concat([this.pending, chunk]);
    for (;;) {
      const decoded = decodeMessage(this.pending);
      if (decoded === null) return;
      this.pending = this.pending.subarray(decoded.size);
      this.dispatch(decoded.message);
    }
  }

  private dispatch(message: Message): void {
    if (message.type === MessageType.Signal) {
      for (const listener of this.signalListeners) listener(message);
      return;
    }
    const replyTo = message.fields.get(Field.ReplySerial);
    const waiting = this.replies.get(Number(replyTo));
    if (waiting === undefined) return;
    this.replies.delete(Number(replyTo));
    if (message.type === MessageType.Error) {
      const name = String(message.fields.get(Field.ErrorName));
      waiting.reject(new Error(`${name}: ${String(message.body[0] ?? "")}`));
    } else {
      waiting.resolve(message.body);
    }
  }

  private failAll(error: Error): void {
    for (const { reject } of this.replies.values()) reject(error);
    this.replies.clear();
  }
}

export function signalPath(message: Message): string {
  return String(message.fields.get(Field.Path) ?? "");
}

export function signalMember(message: Message): string {
  return String(message.fields.get(Field.Member) ?? "");
}

function sessionBusPath(): string {
  const address = process.env.DBUS_SESSION_BUS_ADDRESS ?? "";
  for (const part of address.split(";")) {
    const [transport, options = ""] = part.split(":");
    if (transport !== "unix") continue;
    const values = new Map(
      options.split(",").map((pair) => pair.split("=") as [string, string]),
    );
    const path = values.get("path");
    if (path) return path;
    const abstract = values.get("abstract");
    if (abstract) return `\0${abstract}`;
  }
  const runtime = process.env.XDG_RUNTIME_DIR;
  if (runtime) return `${runtime}/bus`;
  throw new Error("Lightbox cannot find the session bus.");
}

function openSocket(path: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = connect(path);
    socket.once("connect", () => resolve(socket));
    socket.once("error", (error) =>
      reject(
        new Error("Lightbox cannot reach the session bus.", { cause: error }),
      ),
    );
  });
}

function authenticate(socket: Socket): Promise<void> {
  const uid = Buffer.from(String(userInfo().uid)).toString("hex");
  return new Promise((resolve, reject) => {
    let answer = "";
    const onData = (chunk: Buffer) => {
      answer += chunk.toString("ascii");
      if (!answer.includes("\r\n")) return;
      socket.off("data", onData);
      if (answer.startsWith("OK")) {
        socket.write("BEGIN\r\n");
        resolve();
      } else {
        reject(new Error(`The session bus refused Lightbox: ${answer.trim()}`));
      }
    };
    socket.on("data", onData);
    socket.write(`\0AUTH EXTERNAL ${uid}\r\n`);
  });
}
