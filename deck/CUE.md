<style>
@page { size: A4; margin: 10mm; }
body { font-size: 14pt; line-height: 1.12; font-family: Georgia, serif; }
h1 { font-size: 14pt; margin: 0 0 1.5mm 0; }
.grid { column-count: 2; column-gap: 5mm; }
.card { break-inside: avoid; border-left: 2pt solid #333; padding-left: 2.5mm; margin: 0 0 2mm 0; }
.head { font-weight: bold; }
ul { margin: 0.5mm 0 0.5mm 4mm; padding: 0; }
li { margin: 0; }
.land, .next { margin: 0.2mm 0 0 0; }
</style>

# Dormouse — cue cards (3:00)

**Мы построили языковую модель на 191 миллион параметров, обучили её на одном потребительском GPU на 16 гигабайт, и на 1,27 миллиарда токенов она дала held-out BPB 0,886.**

**Дальше чиним второй ход и перемеряем, прежде чем заявлять.**

<div class="grid">

<div class="card">
<div class="head">1 · 0:15 — что построено</div>
<ul>
<li>191M параметров</li>
<li>один GPU · 16 ГБ</li>
<li>1,27 млрд токенов</li>
<li>held-out BPB 0,886</li>
<li>каждое число — путь к файлу</li>
</ul>
<div class="land">LAND: <b>BPB 0,886</b></div>
<div class="next">→ «И это не только качество — посмотрим на цену.»</div>
</div>

<div class="card">
<div class="head">2 · 0:33 — эффективность</div>
<ul>
<li>обучение 24,1k tok/s</li>
<li>демо 26M · 7,3 МБ</li>
<li>2 522 tok/s · восемь потоков CPU</li>
<li>KDA 2 МБ против 3,6 ГБ KV</li>
<li>контекст: четыре миллиона</li>
<li>экспорт 48 МБ · 2 бита</li>
<li>чекпойнт 768 МБ</li>
</ul>
<div class="land">LAND: <b>2 МБ против 3,6 ГБ</b></div>
<div class="next">→ «Это следствие конструкции, и у неё есть цена.»</div>
</div>

<div class="card">
<div class="head">3 · 0:24 — механизмы и цена</div>
<ul>
<li>тернар 2 бита · 0,305 Б/параметр</li>
<li>nvfp4 · 87% пика</li>
<li>KDA · 256k → 2 МБ</li>
<li>graph · 4,8× шаг</li>
<li>packing · 1,05× токен</li>
<li>цена: полбита BPB</li>
</ul>
<div class="land">LAND: <b>87% пика</b></div>
<div class="next">→ «Теперь главное — что мы сняли.»</div>
</div>

<div class="card">
<div class="head">4 · 0:40 — четыре отзыва</div>
<ul>
<li>сняли сами</li>
<li>packing 5,8 → 1,05</li>
<li>averaging −0,018 → +0,134 CE</li>
<li>facts: сто процентов на миллионе → 99,93</li>
<li>stop rows: DONE ни разу из двадцати</li>
<li>двенадцать зациклились</li>
</ul>
<div class="land">LAND: <b>99,93</b></div>
<div class="next">→ «Честность — и про границу, которую мы измерили.»</div>
</div>

<div class="card">
<div class="head">5 · 0:29 — граница</div>
<ul>
<li>лента: семь записей/чтений</li>
<li>copy 16 · 92,5 → 84</li>
<li>reverse 16 · 98 → ноль</li>
<li>reverse тридцать два · ноль → ноль</li>
<li>шестьдесят четыре ячейки — буфер</li>
<li>полноту не заявляем</li>
</ul>
<div class="land">LAND: <b>98 → ноль</b></div>
<div class="next">→ «Та же честность — в демо и в агенте.»</div>
</div>

<div class="card">
<div class="head">6 · 0:33 — эпизод и просьба</div>
<ul>
<li>create-001 · один вызов · exit 1 · FAIL</li>
<li>модель говорит DONE</li>
<li>агент: ноль из шести</li>
<li>первый ход парсится</li>
<li>второй не доводит</li>
<li>ночной data round</li>
<li>чиним и перемеряем</li>
</ul>
<div class="land">LAND: <b>ноль из шести</b></div>
<div class="next">→ «Вопросы — отвечу числом или скажу, что не измеряли.»</div>
</div>

</div>
