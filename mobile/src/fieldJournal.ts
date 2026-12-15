import type { NormalizedBox } from "./types.ts";

export interface FieldJournalEntry {
  objectId: string;
  mechanismId: string;
  experienceId: string | null;
  capturedAt: number;
  photoDataUrl: string | null;
}

const DB_NAME = "zoum_field_journal_v1";
const STORE_NAME = "finds";
const DB_VERSION = 1;

/**
 * 100% on-device "Carnet de trouvailles" storing real-camera object discoveries
 * (tiny cropped thumbnail + timestamp) in IndexedDB, with seamless in-memory fallback
 * when IndexedDB is unavailable (private browsing / unit tests).
 */
export class FieldJournal {
  private entries = new Map<string, FieldJournalEntry>();
  private loaded = false;
  private loadPromise: Promise<void> | null = null;

  private openDb(): Promise<IDBDatabase | null> {
    if (typeof indexedDB === "undefined") return Promise.resolve(null);
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: "objectId" });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  public async load(): Promise<FieldJournalEntry[]> {
    if (this.loaded) return this.list();
    if (!this.loadPromise) {
      this.loadPromise = (async () => {
        const db = await this.openDb();
        if (!db) {
          this.loaded = true;
          return;
        }
        await new Promise<void>((resolve) => {
          try {
            const tx = db.transaction(STORE_NAME, "readonly");
            const store = tx.objectStore(STORE_NAME);
            const req = store.getAll();
            req.onsuccess = () => {
              const items = (req.result as FieldJournalEntry[] | undefined) ?? [];
              for (const item of items) {
                if (item && typeof item.objectId === "string") {
                  this.entries.set(item.objectId, item);
                }
              }
              this.loaded = true;
              resolve();
            };
            req.onerror = () => {
              this.loaded = true;
              resolve();
            };
          } catch {
            this.loaded = true;
            resolve();
          }
        });
        db.close();
      })();
    }
    await this.loadPromise;
    return this.list();
  }

  public async saveEntry(entry: FieldJournalEntry): Promise<void> {
    this.entries.set(entry.objectId, entry);
    this.loaded = true;
    const db = await this.openDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(entry);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  }

  public async removeEntry(objectId: string): Promise<void> {
    this.entries.delete(objectId);
    const db = await this.openDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(objectId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  }

  public get(objectId: string): FieldJournalEntry | null {
    return this.entries.get(objectId) ?? null;
  }

  public list(): FieldJournalEntry[] {
    return [...this.entries.values()].sort((a, b) => b.capturedAt - a.capturedAt);
  }

  public count(): number {
    return this.entries.size;
  }
}

/**
 * Captures a lightweight square thumbnail (~6–12 KB) of the detected object directly from
 * the live camera video frame, staying 100% on-device.
 */
export function captureCameraThumbnail(
  video: HTMLVideoElement,
  box: NormalizedBox | null,
  size = 180
): string | null {
  if (!video || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
    return null;
  }
  try {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    let sx = 0;
    let sy = 0;
    let sw = vw;
    let sh = vh;

    if (box && box.w > 0.04 && box.h > 0.04) {
      // Pad crop slightly for visual context, then center-square it
      const pad = 0.14;
      const cx = (box.x + box.w / 2) * vw;
      const cy = (box.y + box.h / 2) * vh;
      const side = Math.min(Math.max(box.w * vw, box.h * vh) * (1 + pad * 2), Math.min(vw, vh));
      sw = Math.max(48, side);
      sh = sw;
      sx = Math.max(0, Math.min(vw - sw, cx - sw / 2));
      sy = Math.max(0, Math.min(vh - sh, cy - sh / 2));
    } else {
      const side = Math.min(vw, vh);
      sw = side;
      sh = side;
      sx = (vw - side) / 2;
      sy = (vh - side) / 2;
    }

    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, size, size);
    const webp = canvas.toDataURL("image/webp", 0.78);
    if (webp.startsWith("data:image/webp")) return webp;
    return canvas.toDataURL("image/jpeg", 0.78);
  } catch {
    return null;
  }
}

export function formatJournalDateFr(timestampMs: number): string {
  try {
    return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(new Date(timestampMs));
  } catch {
    return "";
  }
}
