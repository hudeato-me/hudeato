import { useState, useRef, useCallback } from 'react';

// 意味のIDを発行する。サーバにもこのIDのまま保存される。
// crypto.randomUUID は https / localhost 以外（LAN越しの http での実機確認など）では
// 使えないため、その場合は同じ v4 形式を組み立てる。
const createMeaningId = (): string => {
    if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
};

export const createEmptyMeaning = () => ({
    // 学習記録（覚えた状態・復習の予定）はこのIDにぶら下がる。
    // 並び順が変わっても同じ意味だと分かるよう、意味が消えるまで変えない。
    id: createMeaningId(),
    meaning: '',
    partOfSpeech: '',
    phonetic: '',
    example: '',
    collocation: '',
    synonym: '',
    etymology: '',
    source: '',
});

export type MeaningForm = ReturnType<typeof createEmptyMeaning>;

// フォームの意味を送信用の形にする。保存済みかどうかの比較（lastSavedData）にも
// 同じ形が必要なため、必ずこの関数を通す。
export const toMeaningsPayload = (
    meanings: MeaningForm[],
    { preserveBlanks = false }: { preserveBlanks?: boolean } = {}
) =>
    meanings.map((m, idx) => ({
        id: m.id,
        meaning: preserveBlanks ? m.meaning : (m.meaning || '意味なし'),
        partOfSpeech: m.partOfSpeech || null,
        phonetic: m.phonetic || null,
        example: m.example || null,
        collocation: m.collocation || null,
        synonym: m.synonym || null,
        etymology: m.etymology || null,
        source: m.source || null,
        slot: idx + 1,
    }));

export function useWordEntryForm() {
    const [word, setWord] = useState('');
    const [locationLabel, setLocationLabel] = useState('');
    const [imageKey, setImageKey] = useState<string | null>(null);
    // 複数のMeaningを配列で管理するState。初期状態は1つ。
    const [meanings, setMeanings] = useState<MeaningForm[]>(() => [createEmptyMeaning()]);
    const [activeTab, setActiveTab] = useState(0);

    // スワイプをトリガーにすると処理が連続して走ってしまうため、スワイプ中かどうかの状態を管理する
    const [isAddingMeaning, setIsAddingMeaning] = useState(false);
    // スワイプで意味追加をするため、連続での追加を防ぐ必要がある。
    // 1秒後にスワイプのロック状態を解除するタイマーのRef
    const addMeaningTimeoutRef = useRef<NodeJS.Timeout | null>(null);

    // 新しい意味を追加する関数
    const addMeaning = () => {
        setMeanings((prev) => [...prev, createEmptyMeaning()]);
    };

    const removeMeaning = (indexToRemove: number) => {
        setMeanings((prev) => {
            if (prev.length <= 1) return prev;
            return prev.filter((_, idx) => idx !== indexToRemove);
        });
        setActiveTab((prevTab) => {
            if (prevTab >= indexToRemove && prevTab > 0) {
                return prevTab - 1;
            }
            return prevTab;
        });
    };

    const updateMeaning = (index: number, field: string, value: string) => {
        setMeanings((prev) => {
            const updated = [...prev];
            updated[index] = { ...updated[index], [field]: value };
            return updated;
        });
    };

    // 現在のフォーム状態から送信用データをまとめる
    // handleclose()で呼ぶためにuseEffectの外で定義→0.8秒待たなくても閉じることが出来る
    // preserveBlanks: AI補完用。空欄を「意味なし」で埋めず空のまま送る
    // （埋めてしまうとサーバの「空欄のみ補完」が発動しなくなるため）
    const buildPayload = useCallback((options?: { preserveBlanks?: boolean }) => {
        const preserveBlanks = options?.preserveBlanks ?? false;
        return {
            text: word,
            locationLabel: locationLabel || null,
            imageKey: imageKey,
            meanings: toMeaningsPayload(meanings, { preserveBlanks }),
        };
    }, [word, locationLabel, imageKey, meanings]);

    return {
        word,
        setWord,
        locationLabel,
        setLocationLabel,
        imageKey,
        setImageKey,
        meanings,
        setMeanings,
        activeTab,
        setActiveTab,
        isAddingMeaning,
        setIsAddingMeaning,
        addMeaningTimeoutRef,
        addMeaning,
        removeMeaning,
        updateMeaning,
        buildPayload
    };
}
