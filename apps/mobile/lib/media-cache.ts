import type * as FileSystem from "expo-file-system";

import { apiRequest } from "./api";
import { prefetchImage } from "./stage-image";

/** Downloads a chapter's pictures and sounds ahead of the reader. Before the first line only
 * what the next ~20 lines and choices need (down every branch) is waited for; the rest of the
 * chapter keeps downloading in reading order while the player reads. Without it a
 * character's sprite started downloading on the very line that shows them, and music
 * streamed from the server while it played.
 *
 * `expo-file-system` is a native module, loaded defensively like `expo-audio` (see
 * lib/audio.ts): without it audio simply keeps streaming. */

type AssetList = { images: string[]; audio: string[] };
/** `soon` is missing from servers older than the background download: then all is waited for. */
type ChapterAssets = AssetList & { soon?: AssetList };

let fsModule: typeof FileSystem | null | undefined;
function loadFs(): typeof FileSystem | null {
  if (fsModule !== undefined) return fsModule;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- must not be a static import, see the file comment
    fsModule = require("expo-file-system") as typeof FileSystem;
  } catch {
    fsModule = null;
  }
  return fsModule;
}

const localAudio = new Map<string, string>();
/** Chapters whose start is downloaded during this app session - reopening one starts at once. */
const prepared = new Set<string>();
/** Chapters whose remaining files are downloading in the background right now. */
const downloading = new Set<string>();

/** The on-device copy of a track if it has been downloaded, otherwise the URL itself. */
export function audioSource(url: string): string {
  return localAudio.get(url) ?? url;
}

export function isChapterPrepared(chapterId: string): boolean {
  return prepared.has(chapterId);
}

async function cacheAudio(url: string): Promise<void> {
  const fs = loadFs();
  const name = url.split("?")[0].split("/").pop();
  if (!fs || !name) return;
  const dir = new fs.Directory(fs.Paths.cache, "story-audio");
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const file = new fs.File(dir, name);
  // Upload names are unique per file, so a file already on disk is this very track.
  if (!file.exists) await fs.File.downloadFileAsync(url, file, { idempotent: true });
  localAudio.set(url, file.uri);
}

type Task = () => Promise<unknown>;

/** Runs tasks a few at a time. One that fails does not stop the rest - its file will simply
 * load on demand while reading. */
async function runAll(tasks: Task[], parallel: number, onDone?: () => void): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const task = tasks[next++];
      await task().catch(() => undefined);
      onDone?.();
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, tasks.length) }, worker));
}

/** Resolves once what the next lines need (`fromNodeId` on, the chapter's start by default)
 * is downloaded, reporting progress over that part only; the rest of the chapter goes on
 * downloading in the background, nearest first. */
export async function preloadChapter(
  chapterId: string,
  fromNodeId: string | null,
  onProgress: (done: number, total: number) => void,
): Promise<void> {
  const query = fromNodeId ? `?from=${encodeURIComponent(fromNodeId)}` : "";
  const assets = await apiRequest<ChapterAssets>(`/play/chapters/${chapterId}/assets${query}`);
  const soon = assets.soon ?? assets;
  const soonImages = new Set(soon.images);
  const soonAudio = new Set(soon.audio);
  const first: Task[] = [
    ...soon.images.map((url) => () => prefetchImage(url, "disk")),
    ...soon.audio.map((url) => () => cacheAudio(url)),
  ];
  let done = 0;
  onProgress(done, first.length);
  await runAll(first, 4, () => onProgress(++done, first.length));
  prepared.add(chapterId);

  // The rest, in the order the story reaches it, two at a time so it does not compete much
  // with what the current line needs. Everything here goes onto disk only: twenty lines of
  // decoded sprites would be hundreds of megabytes, and iOS kills an app that holds that
  // much. The reader itself moves the next few beats into memory (view.preload).
  if (downloading.has(chapterId)) return;
  const rest: Task[] = [
    ...assets.images.filter((url) => !soonImages.has(url)).map((url) => () => prefetchImage(url, "disk")),
    ...assets.audio.filter((url) => !soonAudio.has(url)).map((url) => () => cacheAudio(url)),
  ];
  if (rest.length === 0) return;
  downloading.add(chapterId);
  void runAll(rest, 2).finally(() => downloading.delete(chapterId));
}
