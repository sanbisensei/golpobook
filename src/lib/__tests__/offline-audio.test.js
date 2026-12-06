import { describe, it, expect, beforeEach, vi } from "vitest";
import "fake-indexeddb/auto";
import {
  saveChapterOffline,
  getOfflineChapterBlobUrl,
  isChapterCachedOffline,
  getOfflineCachedCount,
  removeOfflineChapter,
  getAllOfflineChapters,
} from "@/lib/offline-audio";

describe("offline-audio IndexedDB cache", () => {
  beforeEach(async () => {
    // Provide minimal browser globals used by src/lib/offline-audio.js in Node
    globalThis.window = { indexedDB: globalThis.indexedDB };
    globalThis.URL.createObjectURL = vi.fn(() => "blob:mock-audio-url");

    const existing = await getAllOfflineChapters();
    await Promise.all(existing.map((ch) => removeOfflineChapter(ch.chapterId)));
  });

  it("saves a chapter and reports it as cached", async () => {
    const blob = new Blob(["audio-bytes"], { type: "audio/mpeg" });

    const saved = await saveChapterOffline({
      chapterId: "ch-1",
      audiobookId: "book-1",
      title: "Chapter 1",
      blob,
    });

    expect(saved).toBe(true);
    expect(await isChapterCachedOffline("ch-1")).toBe(true);
    expect(await getOfflineCachedCount()).toBe(1);
  });

  it("returns a blob URL for cached chapters and null for missing ones", async () => {
    const blob = new Blob(["audio-bytes"], { type: "audio/mpeg" });
    await saveChapterOffline({
      chapterId: "ch-2",
      audiobookId: "book-1",
      title: "Chapter 2",
      blob,
    });

    const url = await getOfflineChapterBlobUrl("ch-2");
    expect(url).toBe("blob:mock-audio-url");
    expect(globalThis.URL.createObjectURL).toHaveBeenCalledTimes(1);

    expect(await getOfflineChapterBlobUrl("non-existent")).toBeNull();
  });

  it("lists metadata and removes cached chapters", async () => {
    const blob = new Blob(["audio-bytes"], { type: "audio/mpeg" });
    await saveChapterOffline({
      chapterId: "ch-3",
      audiobookId: "book-2",
      title: "Chapter 3",
      blob,
    });

    const list = await getAllOfflineChapters();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      chapterId: "ch-3",
      audiobookId: "book-2",
      title: "Chapter 3",
    });

    await removeOfflineChapter("ch-3");
    expect(await isChapterCachedOffline("ch-3")).toBe(false);
    expect(await getOfflineCachedCount()).toBe(0);
  });
});
