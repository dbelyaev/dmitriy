// UI text, one entry per message with every language side by side. The console
// is printed in Russian, so other languages add the printed name of each key.
const messages = {
  heading: {
    en: 'Elektronika IM-23 Autoslalom (АВТОСЛАЛОМ)',
    nb: 'Elektronika IM-23 Autoslalom (АВТОСЛАЛОМ)',
    ru: 'Электроника ИМ-23 «Автослалом»'
  },
  canvas: {
    en: 'Autoslalom. Drag to turn the camera. Click the console or press Enter to get closer to the game. Click the box, a cap or a chewing gum to inspect it.',
    nb: 'Autoslalom. Dra for å snu kameraet. Klikk på konsollen eller trykk Enter for å komme nærmere spillet. Klikk på esken, en brikke eller en tyggis for å undersøke den.',
    ru: 'Автослалом. Потяните, чтобы повернуть камеру. Нажмите на корпус или Enter, чтобы приблизить игру. Нажмите на коробку, фишку или жвачку, чтобы осмотреть её.'
  },
  canvasInspect: {
    en: 'Close inspection. Arrow keys turn, plus and minus zoom. Press Esc to exit.',
    nb: 'Undersøkelse på nært hold. Piltastene snur, pluss og minus zoomer. Trykk Esc for å avslutte.',
    ru: 'Осмотр вблизи. Стрелки поворачивают, плюс и минус меняют масштаб. Esc для выхода.'
  },
  loading: {
    en: 'Loading…',
    nb: 'Laster…',
    ru: 'Загрузка…'
  },
  error: {
    en: 'Could not open the game. Check that your browser supports WebGL 2 and reload the page.',
    nb: 'Kunne ikke åpne spillet. Sjekk at nettleseren støtter WebGL 2, og last siden på nytt.',
    ru: 'Не удалось открыть игру. Проверьте поддержку WebGL 2 и обновите страницу.'
  },
  noscript: {
    en: 'Enable JavaScript to play.',
    nb: 'Slå på JavaScript for å spille.',
    ru: 'Для игры включите JavaScript.'
  },
  back: {
    en: 'Back',
    nb: 'Tilbake',
    ru: 'Назад'
  },
  settings: {
    en: 'Game settings',
    nb: 'Spillinnstillinger',
    ru: 'Настройки игры'
  },
  finish: {
    en: 'Appearance',
    nb: 'Utseende',
    ru: 'Оформление'
  },
  finishClose: {
    en: 'Close appearance picker',
    nb: 'Lukk valg av utseende',
    ru: 'Закрыть выбор оформления'
  },
  finishTitle: {
    en: 'Appearance',
    nb: 'Utseende',
    ru: 'Оформление'
  },
  finishConsole: {
    en: 'Console',
    nb: 'Konsoll',
    ru: 'Приставка'
  },
  finishBox: {
    en: 'Box',
    nb: 'Eske',
    ru: 'Коробка'
  },
  'box_elektroniks-used': {
    en: 'Cartoon, used',
    nb: 'Tegnefilm, brukt',
    ru: 'С героями, потёртая'
  },
  'box_elektroniks-new': {
    en: 'Cartoon, new',
    nb: 'Tegnefilm, ny',
    ru: 'С героями, новая'
  },
  box_used: {
    en: 'Red, used',
    nb: 'Rød, brukt',
    ru: 'Красная, потёртая'
  },
  box_new: {
    en: 'Red, new',
    nb: 'Rød, ny',
    ru: 'Красная, новая'
  },
  box_none: {
    en: 'No box',
    nb: 'Ingen eske',
    ru: 'Без коробки'
  },
  boxError: {
    en: 'Could not load the box. Try again.',
    nb: 'Kunne ikke laste esken. Prøv igjen.',
    ru: 'Не удалось загрузить коробку. Попробуйте ещё раз.'
  },
  boxLoading: {
    en: 'Loading the box…',
    nb: 'Laster esken…',
    ru: 'Загрузка коробки…'
  },
  subjects: {
    en: 'Inspect',
    nb: 'Undersøk',
    ru: 'Осмотр'
  },
  boxOpen: {
    en: 'Open the box',
    nb: 'Åpne esken',
    ru: 'Открыть коробку'
  },
  boxClose: {
    en: 'Close the box',
    nb: 'Lukk esken',
    ru: 'Закрыть коробку'
  },
  subjectCap: {
    en: 'Cap',
    nb: 'Brikke',
    ru: 'Фишка'
  },
  capDesign: {
    en: 'Cap design',
    nb: 'Motiv på brikken',
    ru: 'Рисунок фишки'
  },
  capPrevious: {
    en: 'Previous design',
    nb: 'Forrige motiv',
    ru: 'Предыдущий рисунок'
  },
  capNext: {
    en: 'Next design',
    nb: 'Neste motiv',
    ru: 'Следующий рисунок'
  },
  capFlip: {
    en: 'Turn over',
    nb: 'Snu brikken',
    ru: 'Перевернуть'
  },
  capLoading: {
    en: 'Loading the cap…',
    nb: 'Laster brikken…',
    ru: 'Загрузка фишки…'
  },
  capError: {
    en: 'Could not load the cap. Try again.',
    nb: 'Kunne ikke laste brikken. Prøv igjen.',
    ru: 'Не удалось загрузить фишку. Попробуйте ещё раз.'
  },
  subjectGum: {
    en: 'Gum',
    nb: 'Tyggis',
    ru: 'Жвачка'
  },
  gumDesign: {
    en: 'Wrapper',
    nb: 'Papir',
    ru: 'Обёртка'
  },
  gumPrevious: {
    en: 'Previous wrapper',
    nb: 'Forrige papir',
    ru: 'Предыдущая обёртка'
  },
  gumNext: {
    en: 'Next wrapper',
    nb: 'Neste papir',
    ru: 'Следующая обёртка'
  },
  gumOpen: {
    en: 'Unwrap',
    nb: 'Pakk ut',
    ru: 'Развернуть'
  },
  gumClose: {
    en: 'Wrap up',
    nb: 'Pakk inn',
    ru: 'Завернуть'
  },
  gumLoading: {
    en: 'Loading the chewing gum…',
    nb: 'Laster tyggisen…',
    ru: 'Загрузка жвачки…'
  },
  gumError: {
    en: 'Could not load the chewing gum. Try again.',
    nb: 'Kunne ikke laste tyggisen. Prøv igjen.',
    ru: 'Не удалось загрузить жвачку. Попробуйте ещё раз.'
  },
  manualFinish: {
    en: 'Press the palette to choose the case, the faceplate and the box on the table. The race is paused while you choose. Your choice is remembered on this device.',
    nb: 'Trykk på paletten for å velge kabinett, frontplate og esken på bordet. Løpet står på pause mens du velger. Valget huskes på denne enheten.',
    ru: 'Нажмите на палитру, чтобы выбрать корпус, лицевую панель и коробку на столе. Во время выбора заезд приостановлен. Выбор сохраняется на этом устройстве.'
  },
  finish_original_light_grey: {
    en: 'Light grey',
    nb: 'Lys grå',
    ru: 'Светло-серая'
  },
  finish_dark_grey: {
    en: 'Dark grey',
    nb: 'Mørk grå',
    ru: 'Тёмно-серая'
  },
  finish_red: {
    en: 'Red',
    nb: 'Rød',
    ru: 'Красная'
  },
  finish_ivory: {
    en: 'Ivory',
    nb: 'Elfenben',
    ru: 'Слоновая кость'
  },
  finish_silver: {
    en: 'Silver',
    nb: 'Sølv',
    ru: 'Серебро'
  },
  finish_gold: {
    en: 'Gold',
    nb: 'Gull',
    ru: 'Золото'
  },
  finish_bronze_dark_grey: {
    en: 'Bronze',
    nb: 'Bronse',
    ru: 'Бронза'
  },
  finish_autoslalom_rally_red: {
    en: 'Rally',
    nb: 'Rally',
    ru: 'Ралли'
  },
  inspect: {
    en: 'Inspect the console',
    nb: 'Undersøk konsollen',
    ru: 'Осмотреть приставку'
  },
  inspectEnd: {
    en: 'Stop inspecting',
    nb: 'Avslutt undersøkelsen',
    ru: 'Завершить осмотр'
  },
  mute: {
    en: 'Turn sound off',
    nb: 'Slå av lyden',
    ru: 'Выключить звук'
  },
  unmute: {
    en: 'Turn sound on',
    nb: 'Slå på lyden',
    ru: 'Включить звук'
  },
  help: {
    en: 'Instructions',
    nb: 'Instruksjoner',
    ru: 'Инструкция'
  },
  language: {
    en: 'Language',
    nb: 'Språk',
    ru: 'Язык'
  },
  keypad: {
    en: 'Console buttons',
    nb: 'Knapper på konsollen',
    ru: 'Кнопки на корпусе'
  },
  gameA: {
    en: 'Game A (игра А)',
    nb: 'Spill A (игра А)',
    ru: 'Игра А'
  },
  gameB: {
    en: 'Game B (игра Б)',
    nb: 'Spill B (игра Б)',
    ru: 'Игра Б'
  },
  speedKey: {
    en: 'Speed (СКОРОСТЬ)',
    nb: 'Fart (СКОРОСТЬ)',
    ru: 'Скорость'
  },
  startKey: {
    en: 'Start (ЗАПУСК)',
    nb: 'Start (ЗАПУСК)',
    ru: 'Запуск'
  },
  timeKey: {
    en: 'Time (время)',
    nb: 'Tid (время)',
    ru: 'Время'
  },
  clockKey: {
    en: 'Set the clock',
    nb: 'Still klokken',
    ru: 'Настроить часы'
  },
  alarmKey: {
    en: 'Set the alarm',
    nb: 'Still alarmen',
    ru: 'Настроить будильник'
  },
  addHour: {
    en: 'Add an hour',
    nb: 'Legg til en time',
    ru: 'Добавить час'
  },
  addMinute: {
    en: 'Add a minute',
    nb: 'Legg til et minutt',
    ru: 'Добавить минуту'
  },
  approach: {
    en: 'Open the game',
    nb: 'Åpne spillet',
    ru: 'Нажмите на игру'
  },
  hintMouse: {
    en: 'Drag to turn · Scroll to zoom',
    nb: 'Dra for å snu · Rull for å zoome',
    ru: 'Поворот мышью · Масштаб колёсиком'
  },
  hintTouch: {
    en: 'One finger to turn · Two to zoom',
    nb: 'Én finger snur · To fingre zoomer',
    ru: 'Поворот одним пальцем · Масштаб двумя'
  },
  left: {
    en: '← \u00a0 Left',
    nb: '← \u00a0 Venstre',
    ru: '← \u00a0 Влево'
  },
  right: {
    en: 'Right \u00a0 →',
    nb: 'Høyre \u00a0 →',
    ru: 'Вправо \u00a0 →'
  },
  close: {
    en: 'Close instructions',
    nb: 'Lukk instruksjonene',
    ru: 'Закрыть инструкцию'
  },
  title: {
    en: 'Autoslalom (АВТОСЛАЛОМ)',
    nb: 'Autoslalom (АВТОСЛАЛОМ)',
    ru: 'Автослалом'
  },
  manualCamera: {
    en: 'Drag with a mouse or finger to turn the camera over the table. Click the console to get closer, or the box, a cap or a chewing gum to inspect it.',
    nb: 'Dra med musen eller fingeren for å snu kameraet over bordet. Klikk på konsollen for å komme nærmere, eller på esken, en brikke eller en tyggis for å undersøke den.',
    ru: 'Потяните мышью или пальцем, чтобы повернуть камеру над столом. Нажмите на корпус, чтобы приблизиться, или на коробку, фишку или жвачку, чтобы её осмотреть.'
  },
  manualInspect: {
    en: 'The cube button lets you inspect the console, the box, the caps and the chewing gums from all sides and pauses the race. Switch between them at the top of the screen, where you can also open the box, turn a cap over, unwrap a gum to see the car inside, and change the design of both. Turn them with a mouse, a finger or the arrow keys. Zoom with the scroll wheel, two fingers or the + and − keys. To return, press the cube again or press Esc.',
    nb: 'Kubeknappen lar deg undersøke konsollen, esken, brikkene og tyggisene fra alle sider og setter løpet på pause. Øverst på skjermen bytter du mellom dem, og der kan du også åpne esken, snu en brikke, pakke ut en tyggis for å se bilen inni og bytte motiv på begge. Snu dem med musen, fingeren eller piltastene. Zoom med rullehjulet, to fingre eller tastene + og −. Trykk på kuben igjen eller på Esc for å gå tilbake.',
    ru: 'Кнопка с кубом открывает осмотр приставки, коробки, фишек и жвачек со всех сторон и ставит заезд на паузу. Вверху экрана можно переключаться между ними, открыть коробку, перевернуть фишку, развернуть жвачку, чтобы увидеть машину внутри, и сменить рисунок обеих. Вращайте их мышью, пальцем или стрелками. Меняйте масштаб колёсиком, двумя пальцами или клавишами + и −. Чтобы вернуться, ещё раз нажмите на куб или нажмите Esc.'
  },
  manualKeys: {
    en: 'Use the console buttons with a mouse, by touch or with the Tab key. Press Enter or Space to activate the selected button. You score a point for every row you pass. You have three lives.',
    nb: 'Bruk knappene på konsollen med musen, ved berøring eller med Tab-tasten. Trykk Enter eller mellomrom for å aktivere den valgte knappen. Du får ett poeng for hver rad du passerer. Du har tre liv.',
    ru: 'Выбирайте кнопки на корпусе мышью, касанием или клавишей Tab. Нажмите Enter или пробел, чтобы активировать выбранную кнопку. За каждый пройденный ряд вы получаете очко. У вас три попытки.'
  },
  manualModes: {
    en: 'In Game A (игра А) one move is enough to avoid an obstacle. Game B (игра Б) sometimes needs two in a row.',
    nb: 'I Spill A (игра А) holder det med ett trykk for å unngå et hinder. I Spill B (игра Б) trengs det noen ganger to på rad.',
    ru: 'В игре А для объезда хватит одного нажатия. В игре Б иногда нужны два подряд.'
  },
  manualSpeed: {
    en: 'Speed (СКОРОСТЬ) changes the starting pace from 1 to 16.',
    nb: 'Fart (СКОРОСТЬ) endrer starttempoet fra 1 til 16.',
    ru: '«Скорость» меняет начальный темп от 1 до 16.'
  },
  space: {
    en: 'Space',
    nb: 'Mellomrom',
    ru: 'Пробел'
  },
  manualStart: {
    en: 'Hold Start (ЗАПУСК) to see the high score. Release it to start.',
    nb: 'Hold inne Start (ЗАПУСК) for å se rekorden. Slipp for å starte.',
    ru: 'Удерживайте «Запуск», чтобы увидеть рекорд. Отпустите для старта.'
  },
  manualSteer: {
    en: 'The console buttons and the arrows below it move the car one lane.',
    nb: 'Knappene på konsollen og pilene under den flytter bilen ett felt.',
    ru: 'Кнопки на корпусе и стрелки под ним перестраивают болид на одну полосу.'
  },
  manualTime: {
    en: 'Time (время) shows the local time of your device, including any manual adjustment. Press it again to return.',
    nb: 'Tid (время) viser lokal tid på enheten, medregnet manuell justering. Trykk en gang til for å gå tilbake.',
    ru: '«Время» показывает местное время устройства с учётом ручной настройки. Нажмите ещё раз, чтобы вернуться.'
  },
  manualSettings: {
    en: 'The small buttons under the bell and the clock face set the alarm and the clock. The left arrow changes hours, the right one minutes. Start (ЗАПУСК) saves. Pressing the button under the bell again turns the alarm off.',
    nb: 'De små knappene under bjellen og urskiven stiller alarmen og klokken. Venstre pil endrer timer, høyre pil minutter. Start (ЗАПУСК) lagrer. Et nytt trykk under bjellen slår av alarmen.',
    ru: 'Маленькие кнопки под колокольчиком и циферблатом настраивают будильник и часы. Левая стрелка меняет часы, правая — минуты. «Запуск» сохраняет. Повторное нажатие под колокольчиком отключает будильник.'
  },
  manualEsc: {
    en: 'Move the camera back. The race continues when you return to the game.',
    nb: 'Flytt kameraet tilbake. Løpet fortsetter når du går tilbake til spillet.',
    ru: 'Отдалите камеру. Заезд продолжится, когда вы вернётесь к игре.'
  },
  manualFps: {
    en: 'Show or hide the number of frames drawn per second. It is 0 while the picture is still.',
    nb: 'Vis eller skjul antall bilder tegnet per sekund. Det er 0 når bildet står stille.',
    ru: 'Показать или скрыть число кадров в секунду. Пока картинка неподвижна, оно равно 0.'
  },
  prizes: {
    en: 'All lives are restored at 200, 500, 1000, 1200, 1500, 2200 and 2500 points. A new lap begins after 2999.',
    nb: 'Ved 200, 500, 1000, 1200, 1500, 2200 og 2500 poeng får du tilbake alle liv. Etter 2999 begynner en ny runde.',
    ru: 'На 200, 500, 1000, 1200, 1500, 2200 и 2500 очках восстанавливаются все попытки. После 2999 начинается новый круг.'
  },
  ringing: {
    en: 'Alarm {time} · Press any button on the console',
    nb: 'Alarm {time} · Trykk på en knapp på konsollen',
    ru: 'Будильник {time} · Нажмите любую кнопку на корпусе'
  },
  alarmLabel: {
    en: 'Alarm',
    nb: 'Alarm',
    ru: 'Будильник'
  },
  clockLabel: {
    en: 'Clock',
    nb: 'Klokke',
    ru: 'Часы'
  },
  editing: {
    en: '{label} {time} · ← hours · → minutes · Start (ЗАПУСК) saves',
    nb: '{label} {time} · ← timer · → minutter · Start (ЗАПУСК) lagrer',
    ru: '{label} {time} · ← часы · → минуты · «Запуск» сохранит'
  },
  showingTime: {
    en: '{time} · Press Time (время) to return',
    nb: '{time} · Trykk på Tid (время) for å gå tilbake',
    ru: '{time} · Нажмите «Время», чтобы вернуться'
  },
  recordA: {
    en: 'High score, Game A (игра А) · {score}',
    nb: 'Rekord i Spill A (игра А) · {score}',
    ru: 'Рекорд игры А · {score}'
  },
  recordB: {
    en: 'High score, Game B (игра Б) · {score}',
    nb: 'Rekord i Spill B (игра Б) · {score}',
    ru: 'Рекорд игры Б · {score}'
  },
  off: {
    en: 'Choose Game A (игра А) or Game B (игра Б)',
    nb: 'Velg Spill A (игра А) eller Spill B (игра Б)',
    ru: 'Выберите «Игру А» или «Игру Б»'
  },
  ready: {
    en: '{game} · speed {speed} · Press Start (ЗАПУСК)',
    nb: '{game} · fart {speed} · Trykk på Start (ЗАПУСК)',
    ru: '{game} · скорость {speed} · Нажмите «Запуск»'
  },
  grid: {
    en: 'On your marks!',
    nb: 'Klar!',
    ru: 'На старт!'
  },
  starting: {
    en: 'Get set!',
    nb: 'Ferdig!',
    ru: 'Внимание!'
  },
  crash: {
    en: 'Crash',
    nb: 'Kollisjon',
    ru: 'Столкновение'
  },
  over: {
    en: 'Game over · Score {score} · Start (ЗАПУСК) for a new game',
    nb: 'Spillet er over · Poeng: {score} · Start (ЗАПУСК) for nytt spill',
    ru: 'Игра окончена · Счёт {score} · «Запуск» для новой игры'
  },
  bonus: {
    en: 'Bonus · All three lives restored',
    nb: 'Bonus · Alle tre liv er tilbake',
    ru: 'Бонус · Все три попытки восстановлены'
  },
  lap: {
    en: 'Lap complete · Score {score}',
    nb: 'Runde fullført · Poeng: {score}',
    ru: 'Круг пройден · Счёт {score}'
  }
}

// The same text as one dictionary per language.
export const strings = Object.fromEntries(['en','nb','ru'].map(code => [code,
  Object.fromEntries(Object.entries(messages).map(([key,text]) => [key,text[code]]))
]))

// The saved choice wins, then the first supported browser language.
export function pickLanguage(saved, preferred=[]) {
  if (Object.hasOwn(strings,saved)) return saved
  for (const tag of preferred) {
    const primary = String(tag).toLowerCase().split('-')[0]
    const code = primary==='no' || primary==='nn' ? 'nb' : primary
    if (Object.hasOwn(strings,code)) return code
  }
  return 'en'
}
