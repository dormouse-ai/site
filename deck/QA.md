# Dormouse — jury Q&A

Twelve likely questions, 20–40 seconds each (≈45–90 words). Every answer carries its number and the path that holds it.
Marker `⚠` = defending this answer means opening that file; nothing else is needed.

---

## 1. Почему BPB 0,886 хуже, чем 0,678 у SmolLM2, и что это значит? ⚠

SmolLM2-135M на нашем heldout даёт 0,678 BPB, мы — 0,886. Отставание 0,208 бита на байт. Это значит ровно одно: по качеству мы готовую модель не обходим. Наш результат — плотность и скорость при 1,27 млрд токенов, а не победа в качестве.
Источники: `train/research/BENCH-VERDICT.md:21` (0,6781), `train/research/TB41-RESULT.md:64`; наш 0,886 — `train-frozen/runs/cont_v2/run.jsonl:7999` (`"bpb": 0.885836`).

## 2. Что происходит, если модель просят то, чего она не может? ⚠

create-001 — создать файл ровно с байтами `hello world`. Модель сделала один вызов, он вернул exit 1, checker сказал FAIL, а модель сказала DONE. Она не различает «команда выполнена» и «задача решена» — это и есть отказ, который мы показываем, а не прячем.
Источники: слайд 6 (`wt/site/deck/index.html:224-225`); сама задача — `train/data-agentic/tasks/tasks.jsonl:223`.

## 3. Почему тернар стоит около 0,5 BPB и почему вы его оставляете? ⚠

При двух битах нужно в 25–250 раз больше токенов, чем в работах-якорях; у нас 1,2 млрд вместо 30 млрд, поэтому около 0,5 BPB — это цена формата, а не ошибка выбора. Оставляем, потому что выигрыш в байтах и скорости: 0,305 байта на параметр, экспорт 48 МБ.
Источники: `train/research/TERNARY-COST.md:40,57`; `wt/site/data/metrics.json` (file-density, `train/research/DEMO-FAILED.md:9-11`).

## 4. Что реально новое по сравнению с Qwen? ⚠

По качеству мы с Qwen не сравнивались и победы не заявляем — это написано в README. Новое — не архитектура целиком, а измеренные комбинации: тернар с нуля на 1,27 млрд токенов, KDA 2 МБ на 4M, nvfp4 на 87% пика, факты в веса по 3,80 байта.
Источники: `wt/site/README.md:73-74` (no win claimed); `train/research/DEC9-FINAL-STATUS.md:51`; `train/research/FACTS-IN-WEIGHTS.md:15-19`.

## 5. Агент вообще решает задачи? ⚠

Ноль из шести. Три heldout-задачи, base и 124-шаговый SFT, CPU: каждый первый ход дал парсируемый вызов и закрылся end-токеном; второй ход в большинстве случаев не закрывает вызов — пять из восьми follow-up ушли в бюджет на 192 токена, один закрылся словом DONE после четырёх; resolved — 0 на обоих чекпоинтах.
Источники: `train/research/AGENT-REHEARSAL-2026-12-10.json` (commit `30ffe81`), `train/research/turns_base.json`, `train/research/turns_sft.json`; 124 шага — `train/configs/sft_agent_v2.toml:23`.

## 6. Как 2 МБ держат 256k и чего они не могут? ⚠

Состояние KDA фиксировано: 2 МБ на любой длине, против 3,6 ГБ dense KV на 4M. Но это gist, а не retrieve: точное извлечение на 256k — 0 из 20; когда факт лежит внутри окна — 47,5%.
Источники: `train/research/WHAT-LIVES.md:34,55`; `train/research/NIAH-INVALID.md:26,29`; `wt/site/research.html:87`.

## 7. Что ломается на 4M? ⚠

Размер состояния не ломается: 2 МБ и на 4M. Ломается точность — извлечение уже 0/20 на 256k. На 4M альтернатива стоит 3,6 ГБ dense KV или 128 МБ пирамиды при 0,41 с на документ. 4M — заявление о памяти, не о способности.
Источники: `train/research/WHAT-LIVES.md:34`; `train/research/CONTEXT-4M.md:11`; `train/research/NIAH-INVALID.md:26`.

## 8. Как появились retractions? ⚠

Каждую заявку перемеряли контролируемой рукой: те же данные, сид и бюджет токенов, плюс journal entry. На слайде четыре снятые: упаковка 5,8→1,05, усреднение −0,018→знак перевернулся (+0,134 CE), факты 100% на 10⁶→99,93% на 10⁴, stop rows DONE 0/20. Полный счёт — пятнадцать убитых механизмов — на сайте.
Источники: `wt/site/research.html:80-111`; `train/research/ABLATION-MATRIX.md`; `train/research/FACTS-IN-WEIGHTS.md:15-19`.

## 9. Что такое 48 МБ и 768 МБ? ⚠

48 МБ — экспорт на 2 битах: 191 351 292 параметра × 2 бита ÷ 8 = 47,8 МБ (с масштабами около 49). 768 МБ — чекпойнт обучения: веса bf16 (382,7 МБ) плюс int8 Adam m и v (по 191,8 МБ) и масштабы, всего 767 751 223 байта. Tokenizer, рантайм и состояние инференса (2 МБ KDA) не входят; демо-модель на 26M отдельная, 7,3 МБ.
Источники: `wt/site/data/metrics.json` (parameters 191,351,292; export-mb 48); `train-frozen/runs/cont_v2/ckpt.pt` (767,751,223 B); `train/research/RUNTIME-V011.md:23`.

## 10. Запустится ли это на телефоне?

На телефоне не измеряли. Измерено: 2 522 токена в секунду на 8 потоках Xeon 2016 без GPU и WebGPU-демо в браузере с моделью 7,3 МБ. Телефон — гипотеза по размеру файла, не число.
Источники: `train/research/RUNTIME-V011.md:57-58`; `train-frozen/research/STATUS-DEC8.md:12`.

## 11. Что даст ещё один месяц? ⚠

Три вещи, без обещания числа: догнать план 85 449 шагов (замер BPB зафиксирован на 7 999, прогон идёт дальше), закрыть второй ход агента ночным data round, перемерить NIAH и Terminal-Bench 4.1. Прогноз BPB не даём.
Источники: `wt/site/agent.html:33` (85 449); `train-frozen/runs/cont_v2/run.jsonl:7999`; `train/research/AGENT-REHEARSAL-2026-12-10.json`.

## 12. Вы заявляете Turing-полноту? ⚠

Нет. Лента пишет и читает семь раз за forward, но 64 ячейки — буфер: копирование 16 обобщается (92,5%→84,0%), реверс 16 падает (98,0%→0%), реверс 32 — ноль. Мы опубликовали границу, а не заявили полноту.
Источники: `train/research/TURING-FOR-JURY.md:47-51`; `wt/site/research.html:121-127`.

---

## Three questions we cannot answer

**1. «Какой BPB будет на 85 449 шагах?»**
Не измерено. Кривая на прошлом прогоне вышла на плато около 0,97 (`train/research/DEC9-STATUS.md:24`), но это другая точка и другой прогон. Прогноз не даём.

**2. «Обойдёт ли модель SmolLM2 по качеству?»**
Не измерено, и сейчас мы проигрываем 0,208 BPB. Обещать не можем; измеряем плотность, а не превосходство.

**3. «Заработает ли второй ход после data round?»**
Не измерено. Это гипотеза, ради которой round и делается. Ответ будет числом — или его не будет.

---

## 30-second version

Мы построили модель на 191 миллион параметров, обучили на одном GPU на 16 гигабайт, на 1,27 миллиарда токенов — held-out BPB 0,886. Она сжимает 256 тысяч токенов в 2 мегабайта состояния, но точное извлечение — ноль из двадцати. Четыре свои заявки мы сняли сами. Агент — ноль из шести: первый ход парсится, второй нет. Дальше — data round на второй ход и повторный замер.

---

## Number → source

| number | source |
|---|---|
| 191M params | `DormouseModel(load_config('configs/train138m.toml'))` = 191,351,292; `train-frozen/runs/cont_v2/ckpt.pt` @38000 = 191,351,932 (+5 vocab rows) |
| 16 GB card | `wt/site/README.md:23` |
| 1,27B tokens | `train/runs/train138m/run.jsonl` (146,486 × 8192) + `train-frozen/runs/cont_v2/run.jsonl` (8,000 × 8192) |
| BPB 0.886 | `train-frozen/runs/cont_v2/run.jsonl:7999` |
| 24.1k tok/s | mean of `train-frozen/runs/cont_v2/run.jsonl` steps 0–7,999 = 24,071.5 |
| 2,522 tok/s, 8 threads | `train/research/RUNTIME-V011.md:57-58` |
| 7.3 MB / 26M / BPB 1.573 | `train-frozen/research/STATUS-DEC8.md:12`; `train/research/RUNTIME-V011.md:23` |
| 2 MB vs 3.6 GB @4M | `train/research/WHAT-LIVES.md:34,55` |
| export 48 MB / 2-bit | 191,351,292 × 2 ÷ 8 = 47.8 MB (~49 with scales) |
| checkpoint 768 MB | `train-frozen/runs/cont_v2/ckpt.pt` 767,751,223 B = bf16 weights (382.7 MB) + int8 Adam m,v (191.8 MB each) + scales |
| 0.305 B/param | `wt/site/data/metrics.json`; `train/research/DEMO-FAILED.md:9-11` |
| ternary −0.5 BPB, 25–250× | `train/research/TERNARY-COST.md:40,57` |
| nvfp4 87% peak | `train/research/DEC9-FINAL-STATUS.md:51` |
| 0/20 needle @256k, 47.5% in-window | `train/research/NIAH-INVALID.md:26,29`; `wt/site/research.html:87` |
| packing 5.8→1.05 | `train/research/ABLATION-MATRIX.md` (output-inert row) |
| averaging −0.018, +0.134 CE | `train/research/ABLATION-MATRIX.md` (7.0476 raw vs 7.1814 averaged) |
| 99.93% @10⁴, 9,996/100,000 | `train/research/FACTS-IN-WEIGHTS.md:15-19` |
| DONE 0/20, 12/20 loop | `train/research/STOP-ROWS-DEAD.md`; `wt/site/research.html:101-111` |
| copy 92.5→84.0, reverse 98→0, 0→0, 64 cells | `train/research/TURING-FOR-JURY.md:47-51` |
| SmolLM2 0.678 | `train/research/BENCH-VERDICT.md:21` |
| create-001: 1 call, exit 1, checker FAIL, DONE | deck slide 6 `wt/site/deck/index.html:224-225`; task `train/data-agentic/tasks/tasks.jsonl:223` |
| 0 of 6 resolved, turn-2 budget | `train/research/AGENT-REHEARSAL-2026-12-10.json` |
| 124-step SFT | `train/configs/sft_agent_v2.toml:23` |
| gap 0.208 BPB | 0.886 − 0.678 (both sourced above) |
| plan 85,449 steps | `wt/site/agent.html:33` |
