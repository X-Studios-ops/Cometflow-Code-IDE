declare module '@noble/hashes/blake3.js' {
  export function blake3(data: Uint8Array | string | Buffer): Uint8Array
}

declare module '@noble/hashes/utils.js' {
  export function bytesToHex(bytes: Uint8Array): string
}
