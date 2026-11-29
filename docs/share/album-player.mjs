/** One audio element owns the whole queue, so two album tracks never overlap. */
export class AlbumPlayer {
  constructor(audio, tracks, { changed = () => {}, failed = () => {} } = {}) {
    this.audio = audio;
    this.tracks = tracks;
    this.index = -1;
    this.changed = changed;
    this.failed = failed;
    this.selection = 0;
    audio.addEventListener('ended', () => {
      const next = this.find(1);
      if (next >= 0) void this.select(next);
      else this.changed();
    });
    for (const event of ['playing', 'pause', 'loadedmetadata', 'timeupdate', 'waiting']) {
      audio.addEventListener(event, () => this.changed());
    }
    audio.addEventListener('error', () => { this.failed(); this.changed(); });
  }

  find(direction) {
    for (let index = this.index + direction; index >= 0 && index < this.tracks.length; index += direction) {
      if (this.tracks[index].audioURL) return index;
    }
    return -1;
  }

  async select(index) {
    if (!this.tracks[index]?.audioURL) return;
    if (index === this.index) { await this.toggle(); return; }
    const selection = ++this.selection;
    this.audio.pause();
    this.index = index;
    this.audio.src = this.tracks[index].audioURL;
    this.audio.load();
    this.changed();
    try { await this.audio.play(); }
    catch { if (this.selection === selection) this.failed(); }
    if (this.selection === selection) this.changed();
  }

  async toggle() {
    if (this.index < 0) { await this.select(this.find(1)); return; }
    if (!this.audio.paused && !this.audio.ended) { this.audio.pause(); return; }
    if (this.audio.ended) this.audio.currentTime = 0;
    const selection = this.selection;
    try { await this.audio.play(); }
    catch { if (this.selection === selection) this.failed(); }
    if (this.selection === selection) this.changed();
  }

  async playAlbum() {
    if (this.index >= 0 && this.audio.ended && this.find(1) < 0) {
      const first = this.tracks.findIndex((track) => track.audioURL);
      if (first !== this.index) { await this.select(first); return; }
    }
    await this.toggle();
  }

  async next() {
    const index = this.find(1);
    if (index >= 0) await this.select(index);
  }

  async previous() {
    if (this.index >= 0 && this.audio.currentTime > 3) { this.audio.currentTime = 0; this.changed(); return; }
    const index = this.find(-1);
    if (index >= 0) await this.select(index);
    else if (this.index >= 0) { this.audio.currentTime = 0; this.changed(); }
  }
}
