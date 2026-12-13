// K Desk files v1 - 첨부 파일·프로필 아이콘 저장소
// 기본은 Workers KV (Cloudflare 무료 플랜에서 결제 수단 등록 없이 바로 씀).
// wrangler.jsonc 에 R2 버킷(binding "FILES")을 추가하면 자동으로 R2 를 씀 — 파일이 많아지면 R2 권장.
// 코드에서는 R2 와 같은 모양(get · put · delete · list)으로 씀.

type Meta = { contentType?: string; size?: number; uploaded?: number };

export interface FileStore {
  get(key: string): Promise<{ body: ReadableStream | ArrayBuffer | null; httpMetadata?: { contentType?: string } } | null>;
  put(key: string, data: ArrayBuffer | Uint8Array, opts?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  delete(key: string): Promise<void>;
  list(opts: { prefix: string }): Promise<{ objects: { key: string; size: number; uploaded: Date }[] }>;
}

const KV_MAX = 25 * 1024 * 1024;   // KV 값 하나 최대 25MB

export function kvFileStore(kv: KVNamespace): FileStore {
  return {
    async get(key) {
      const r = await kv.getWithMetadata<Meta>(`f:${key}`, "arrayBuffer");
      if (!r.value) return null;
      return { body: r.value, httpMetadata: { contentType: r.metadata?.contentType } };
    },
    async put(key, data, opts) {
      const buf = data instanceof Uint8Array ? data : new Uint8Array(data);
      if (buf.byteLength > KV_MAX) throw new Error("file_too_large");
      await kv.put(`f:${key}`, buf, { metadata: { contentType: opts?.httpMetadata?.contentType, size: buf.byteLength, uploaded: Date.now() } satisfies Meta });
    },
    async delete(key) {
      await kv.delete(`f:${key}`);
    },
    async list({ prefix }) {
      const objects: { key: string; size: number; uploaded: Date }[] = [];
      let cursor: string | undefined;
      do {
        const r: any = await kv.list<Meta>({ prefix: `f:${prefix}`, cursor });
        for (const k of r.keys) objects.push({ key: k.name.slice(2), size: k.metadata?.size ?? 0, uploaded: new Date(k.metadata?.uploaded ?? 0) });
        cursor = r.list_complete ? undefined : r.cursor;
      } while (cursor && objects.length < 1000);
      return { objects };
    },
  };
}

/** R2(FILES)가 있으면 그대로, 없으면 KV(FILES_KV)를 R2 처럼 */
export function fileStore(env: any): FileStore {
  if (env.FILES && typeof env.FILES.head === "function") return env.FILES as FileStore;
  if (env.FILES_KV) return kvFileStore(env.FILES_KV);
  throw new Error("no_file_storage");
}
