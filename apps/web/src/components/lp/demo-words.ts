// 見本で書いて見せる言葉。AI は呼ばず、ここに用意した文章をそのまま使う

export interface DemoEntry {
  word: string
  /** 付箋を英字の書体で出す */
  latin?: boolean
  reading: string
  partOfSpeech: string
  meaning: string
  example: string
  etymology: string
  /** 付箋の色 */
  color: string
  /** 付箋の傾き(deg) */
  rotate: number
}

export const DEMO_WORDS: DemoEntry[] = [
  {
    word: '木漏れ日',
    reading: 'こもれび',
    partOfSpeech: '名詞',
    meaning: '木々の枝葉のすき間から差し込む日の光。',
    example: '木漏れ日の揺れる道を、ゆっくり歩いた。',
    etymology: '木から「漏れる」日の光。',
    color: '#ffe08a',
    rotate: -4,
  },
  {
    word: 'serendipity',
    latin: true,
    reading: '/ˌser.ənˈdɪp.ə.ti/',
    partOfSpeech: '名詞',
    meaning: '探していなかった素敵なものに、偶然出会うこと。',
    example: 'Finding that bookshop was pure serendipity.（あの本屋を見つけたのは偶然の幸運だった。）',
    etymology: '18世紀の作家ウォルポールが、おとぎ話「セレンディップの3王子」から作った語。',
    color: '#bfe2ff',
    rotate: 3,
  },
  {
    word: '黄昏',
    reading: 'たそがれ',
    partOfSpeech: '名詞',
    meaning: '日が暮れて、あたりが薄暗くなるころ。夕暮れ。',
    example: '黄昏の川沿いを、二人で歩いた。',
    etymology: '薄暗くて「誰そ彼（あれは誰）」と尋ねたことから。',
    color: '#ffd3de',
    rotate: -3,
  },
  {
    word: 'petrichor',
    latin: true,
    reading: '/ˈpet.rɪ.kɔːr/',
    partOfSpeech: '名詞',
    meaning: '乾いた地面に雨が降ったときに立ちのぼる匂い。',
    example: 'The garden was full of petrichor.（庭は雨上がりの土の匂いに満ちていた。）',
    etymology: 'ギリシャ語の petra（石）と ichor（神々の血）から。',
    color: '#bdeed3',
    rotate: 4,
  },
  {
    word: 'ennui',
    latin: true,
    reading: '/ɒnˈwiː/',
    partOfSpeech: '名詞',
    meaning: '何をする気も起きない、けだるい退屈。',
    example: 'A sense of ennui came over him.（けだるい退屈が彼を包んだ。）',
    etymology: 'フランス語の ennui（退屈）をそのまま取り入れた語。',
    color: '#ddd3ff',
    rotate: -2,
  },
  {
    word: '逢魔が時',
    reading: 'おうまがとき',
    partOfSpeech: '名詞',
    meaning: '夕方の薄暗くなるころ。魔物に出会いやすいとされた。',
    example: '逢魔が時の神社は、どこか別の世界のようだった。',
    etymology: '災いの起こる時刻「大禍時（おおまがとき）」が変わったもの。',
    color: '#ffd9bf',
    rotate: 3,
  },
]

const normalize = (text: string) => text.trim().normalize('NFC').toLowerCase()

export const findDemoWord = (text: string) =>
  DEMO_WORDS.find((entry) => normalize(entry.word) === normalize(text))
