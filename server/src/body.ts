// What players send. How long it is they need not say: a report from an iPhone never arrived, and this is the only thing that could turn it away (25.12.2026).

/** The text of a request, or nothing if it is longer than `most` bytes. */
export async function upTo(most: number, request: Request): Promise<string | undefined> {
  if (Number(request.headers.get("Content-Length") ?? 0) > most) return undefined;
  const words = new TextDecoder();
  let [text, read] = ["", 0];
  for await (const part of request.body ?? []) {
    read += part.byteLength;
    if (read > most) return undefined;
    text += words.decode(part, { stream: true });
  }
  return text + words.decode();
}
