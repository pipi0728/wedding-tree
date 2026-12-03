/**
 * Simple audio file player for wedding background music during screen recording.
 */
export function createAudioPlayer() {
  const audio = new Audio();
  audio.loop = true;
  audio.volume = 0.65;
  let objectUrl = null;
  let hasTrack = false;

  return {
    loadFile(file) {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = URL.createObjectURL(file);
      audio.src = objectUrl;
      hasTrack = true;
      return audio.play().then(() => true).catch(() => false);
    },
    toggle() {
      if (!hasTrack) return false;
      if (audio.paused) {
        audio.play();
        return true;
      }
      audio.pause();
      return false;
    },
    isPlaying: () => hasTrack && !audio.paused,
  };
}
