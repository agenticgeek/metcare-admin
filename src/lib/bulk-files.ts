/** Pure helpers that turn a picked folder into an ordered list of videos with thumbnails. */

const VIDEO_EXT = /\.(mp4|mov)$/i;
const IMAGE_EXT = /\.(jpe?g|png|webp)$/i;

export interface PickedFile {
  name: string;
  /** Set by folder pickers; empty when individual files are chosen. */
  webkitRelativePath?: string;
}

export interface VideoEntry<T> {
  file: T;
  title: string;
  thumbnail: T | null;
}

const collator = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });

/** "Scar RecoveryPoitrine  Geste 3.mp4" -> "Scar Recovery Poitrine Geste 3" */
export function cleanTitle(fileName: string): string {
  return fileName
    .normalize('NFC')
    .replace(/\.[^.]+$/, '')
    .replace(/-copie$/i, '')
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

/** For spotting videos that are already on the platform. */
export function titleKey(title: string): string {
  return cleanTitle(`${title}.x`).toLocaleLowerCase('fr');
}

function pathOf(file: PickedFile): string {
  return (file.webkitRelativePath || file.name).normalize('NFC');
}

function dirOf(file: PickedFile): string {
  return pathOf(file).split('/').slice(0, -1).join('/');
}

function baseKey(file: PickedFile): string {
  return titleKey(file.name.replace(/\.[^.]+$/, '').replace(/-couverture$/i, ''));
}

export function buildVideoEntries<T extends PickedFile>(files: T[]): VideoEntry<T>[] {
  const visible = files.filter((f) => !f.name.startsWith('.'));
  const videos = visible.filter((f) => VIDEO_EXT.test(f.name));
  const images = visible.filter((f) => IMAGE_EXT.test(f.name));

  const thumbnailFor = (video: T): T | null => {
    const dir = dirOf(video);
    const here = images.filter((i) => dirOf(i) === dir);
    const sameName = here.find((i) => baseKey(i) === baseKey(video));
    if (sameName) return sameName;
    // A folder holding exactly one video and one image: they belong together.
    const alone = dir !== '' && here.length === 1 && videos.filter((v) => dirOf(v) === dir).length === 1;
    return alone ? here[0] : null;
  };

  return videos
    .map((file) => ({ file, title: cleanTitle(file.name), thumbnail: thumbnailFor(file) }))
    .sort(
      (a, b) =>
        collator.compare(dirOf(a.file), dirOf(b.file)) || collator.compare(a.title, b.title)
    );
}
