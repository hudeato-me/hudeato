// 正誤の効果音。web 版と同じ音色で、音程だけで正誤を伝える。
import { createAudioPlayer, type AudioPlayer } from 'expo-audio'
import { getPreferences } from '~/lib/preferences'

/* eslint-disable @typescript-eslint/no-require-imports */
const SOURCES = {
  correct: require('../../../assets/sounds/correct.wav') as number,
  wrong: require('../../../assets/sounds/wrong.wav') as number,
}
/* eslint-enable @typescript-eslint/no-require-imports */

const players: Partial<Record<keyof typeof SOURCES, AudioPlayer>> = {}

const playerFor = (name: keyof typeof SOURCES) =>
  (players[name] ??= createAudioPlayer(SOURCES[name]))

/** 最初の正誤の音が遅れないように、先に読み込んでおく。 */
export function prepareAnswerSounds() {
  try {
    playerFor('correct')
    playerFor('wrong')
  } catch {
    // 鳴らせない端末でも、学習は続ける
  }
}

export function playAnswerSound(correct: boolean) {
  if (!getPreferences().sound) return
  try {
    const player = playerFor(correct ? 'correct' : 'wrong')
    void player.seekTo(0).catch(() => {})
    player.play()
  } catch {
    // 鳴らせない端末でも、学習は続ける
  }
}
