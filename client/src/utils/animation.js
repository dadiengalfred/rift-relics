// Preload and cache decoded audio elements so battle sounds play without delay.
const cache = new Map();

export const playAudio = (clip) => {
  if (!clip || typeof Audio === 'undefined') return Promise.resolve();
  let audio = cache.get(clip);
  if (!audio) {
    audio = new Audio(clip);
    audio.preload = 'auto';
    cache.set(clip, audio);
  }
  // If already playing (rapid clicks), clone so overlapping sounds don't cut out.
  const target = audio.paused || audio.ended ? audio : audio.cloneNode();
  target.currentTime = 0;
  return target.play() ?? Promise.resolve();
};
