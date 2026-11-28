(() => {
  const audio = document.getElementById('audio');
  const play = document.getElementById('play');
  const seek = document.getElementById('seek');
  const status = document.getElementById('player-status');
  const time = (seconds) => {
    const value = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
    return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
  };
  const updateTime = () => {
    const ready = Number.isFinite(audio.duration) && audio.duration > 0;
    seek.disabled = !ready;
    seek.max = ready ? audio.duration : 100;
    seek.value = audio.currentTime;
    seek.setAttribute('aria-valuetext', `${time(audio.currentTime)} of ${ready ? time(audio.duration) : 'unknown duration'}`);
    document.getElementById('elapsed').textContent = time(audio.currentTime);
    document.getElementById('duration').textContent = ready ? time(audio.duration) : '—:—';
  };
  const updatePlayback = () => {
    const playing = !audio.paused && !audio.ended;
    play.setAttribute('aria-label', playing ? 'Pause song' : 'Play song');
    document.getElementById('play-icon').toggleAttribute('hidden', playing);
    document.getElementById('pause-icon').toggleAttribute('hidden', !playing);
  };
  const failed = () => {
    status.textContent = 'This audio couldn’t be loaded. Try again, or ask the sender for a new link.';
    updatePlayback();
  };
  play.addEventListener('click', async () => {
    if (!audio.paused) { audio.pause(); return; }
    try { await audio.play(); } catch { failed(); }
  });
  seek.addEventListener('input', () => { audio.currentTime = Number(seek.value); updateTime(); });
  for (const event of ['loadedmetadata', 'durationchange', 'timeupdate', 'ended']) audio.addEventListener(event, updateTime);
  for (const event of ['play', 'pause', 'ended']) audio.addEventListener(event, updatePlayback);
  audio.addEventListener('playing', () => { status.textContent = 'Now playing.'; });
  audio.addEventListener('pause', () => { if (!audio.error) status.textContent = 'Paused.'; });
  audio.addEventListener('waiting', () => { status.textContent = 'Loading audio…'; });
  audio.addEventListener('ended', () => { status.textContent = 'Play it again?'; });
  audio.addEventListener('error', failed);
  document.getElementById('custom-player').hidden = false;
  audio.controls = false;
  updateTime();
  if (audio.error) failed();

})();
