# プリセットの編集

言葉のセットのひな形（プリセット）は DB に置き、SQL で編集する。PR もデプロイも要らない。

- `word_set_preset`: 名前・説明・記号・表示する項目・公開するか・並び順
- `word_set_preset_example`: 例の言葉（1 つのプリセットに 3 つ）と、その意味や例文

本番の DB は `turso db shell <DB名>` で開く。

## 守ること

- `visible_fields` は、表示する項目のキーを並べたい順に入れた JSON 配列。先頭は必ず `meaning`。使えるキーは `meaning` `partOfSpeech` `phonetic` `example` `collocation` `synonym` `etymology` `source`。
- 例の言葉は `position` 1〜3 の 3 つをそろえる。言葉と意味は空にしない。
- 守れていないプリセットは一覧に出ず、API のログに理由が残る。ほかのプリセットには影響しない。

編集は、それから新しく作るセットにだけ効く。作成済みのセットには項目の設定をコピーしてあるので変わらない。

## よく使う SQL

```sql
-- 例の言葉の意味を直す
UPDATE word_set_preset_example SET meaning = '回復が早い'
WHERE preset_id = 'english' AND position = 2;

-- 表示する項目と順番を変える
UPDATE word_set_preset SET visible_fields = '["meaning","example","synonym"]'
WHERE id = 'japanese';

-- 公開する（0 で非公開に戻す）
UPDATE word_set_preset SET is_published = 1 WHERE id = 'french';

-- 並び順を変える（小さい順に並ぶ）
UPDATE word_set_preset SET sort_order = 5 WHERE id = 'hobby';

-- 新しく作る。まず非公開で入れ、例の言葉がそろってから公開する
INSERT INTO word_set_preset (id, symbol, name, description, visible_fields, sort_order)
VALUES ('homophone', '同', '同音異義語', '読みが同じ言葉', '["meaning","example"]', 60);

INSERT INTO word_set_preset_example (preset_id, position, text, meaning, example) VALUES
  ('homophone', 1, '意志', '何かをしようとする強い気持ち', '意志が固い。'),
  ('homophone', 2, '意思', '考えや思い', '意思を伝える。'),
  ('homophone', 3, '遺志', '亡くなった人が残した志', '父の遺志を継ぐ。');
```
