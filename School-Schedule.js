// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: brown; icon-glyph: sf:wand.and.stars;

// Название класса в заголовке виджета
const CLASS_NAME = "5Б";

// Что показывать по кнопке ▶: "small", "medium", "large", "extraLarge" (iPad),
// "accessoryInline", "accessoryCircular" или "accessoryRectangular" (экран блокировки)
const preview = "large";

// Звонки: начало и конец уроков с 1 по 8 (поставь время своей школы).
// 7-й и 8-й уроки необязательные: если их нет, оставь поля пустыми
const TIMES = [
  ["8:00", "8:40"], ["8:45", "9:25"], ["9:40", "10:20"], ["10:35", "11:15"],
  ["11:30", "12:10"], ["12:25", "13:05"], ["13:20", "14:00"], ["14:15", "14:55"],
];

const DAYS = ["Воскресенье", "Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота"];

const fm = FileManager.local();
const file = fm.joinPath(fm.documentsDirectory(), "raspisanie-5b-po-datam.json");

// Дата в виде "2026-12-31"
function key(date) {
  const two = n => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

// Дата в виде "Понедельник, 5.04"
function dayName(dateKey) {
  const [y, m, d] = dateKey.split("-").map(Number);
  return `${DAYS[new Date(y, m - 1, d).getDay()]}, ${d}.${String(m).padStart(2, "0")}`;
}

// Только импортированное. Каждое расписание привязано к своей дате,
// поэтому на следующей неделе старое не покажется
function load() {
  const data = fm.fileExists(file) ? JSON.parse(fm.readString(file)) : {};
  const today = key(new Date());
  for (const k of Object.keys(data)) if (k < today) delete data[k];
  return data;
}

// ---------- Импорт из фото ----------

// Разбирает распознанный текст: названия идут по порядку, кабинеты тоже
function parse(text) {
  const lower = text.toLowerCase();
  const day = DAYS.findIndex(d => lower.includes(d.toLowerCase()));
  const dayWords = new RegExp(DAYS.join("|"), "gi");
  const rows = [];
  const rooms = [];
  let expected = 1;   // номера уроков 1, 2, 3… это не кабинеты

  for (let line of text.split("\n")) {
    line = line.replace(dayWords, "").replace(/[|\[\]_—]/g, " ")
      .replace(/\s*\/\s*/g, "/").replace(/\s+/g, " ").trim();
    if (/^\d{1,2} ?[А-ЯЁB]$/.test(line)) continue;   // класс, например 5Б

    if (/[a-zа-яё]{3}/i.test(line)) {                 // название урока
      const lead = line.match(/^([1-8])[.) ]+/);
      if (lead) {
        expected = Number(lead[1]) + 1;
        line = line.slice(lead[0].length);
      }
      const tail = line.match(/ (\d{1,3}(\/\d{1,3})?)$/);
      rows.push(tail ? [line.slice(0, tail.index), tail[1]] : [line, ""]);
    } else {                                          // только числа
      for (const n of line.match(/\d{1,3}(\/\d{1,3})?/g) ?? []) {
        if (n.length === 1 && n >= expected && n <= expected + 1) expected = Number(n) + 1;
        else rooms.push(n);
      }
    }
  }
  for (const row of rows) if (!row[1]) row[1] = rooms.shift() ?? "";
  return { day, rows };
}

// Показывает, что распозналось, и даёт исправить
async function review(rows) {
  const alert = new Alert();
  alert.title = "Проверь уроки";
  alert.message = "Предмет, пробел, кабинет. Если урока нет, оставь пусто.";
  TIMES.forEach(([start], i) => {
    alert.addTextField(`${i + 1} урок (${start})`, (rows[i] ?? []).join(" ").trim());
  });
  alert.addAction("Дальше");
  alert.addCancelAction("Отмена");
  if ((await alert.presentAlert()) === -1) return null;

  return TIMES.map((_, i) => {
    const value = alert.textFieldValue(i).trim();
    if (!value) return null;
    const m = value.match(/^(.*?)\s+(\d{1,3}(\/\d{1,3})?)$/);
    return m ? [m[1], m[2]] : [value, ""];
  });
}

async function chooseDate(guess) {
  const dates = [0, 1, 2, 3, 4, 5, 6]
    .map(i => {
      const date = new Date();
      date.setDate(date.getDate() + i);
      return date;
    })
    .filter(date => date.getDay() !== 0);
  // день, найденный на фото, ставим первым
  dates.sort((a, b) => (b.getDay() === guess) - (a.getDay() === guess));

  const alert = new Alert();
  alert.title = "На какой это день?";
  dates.forEach(date => alert.addAction(dayName(key(date))));
  alert.addCancelAction("Отмена");
  const i = await alert.presentSheet();
  return i === -1 ? null : key(dates[i]);
}

async function importSchedule(text) {
  const { day, rows } = parse(text);
  const fixed = await review(rows);
  if (!fixed) return;
  const chosen = await chooseDate(day);
  if (chosen === null) return;
  const data = load();
  data[chosen] = fixed;
  fm.writeString(file, JSON.stringify(data));
}

const input = [
  ...(args.plainTexts ?? []),
  typeof args.shortcutParameter === "string" ? args.shortcutParameter : "",
].join("\n").trim();
if (input && !config.runsInWidget) await importSchedule(input);

// ---------- Виджет ----------

const family = config.widgetFamily ?? preview;
const large = family === "large" || family === "extraLarge";
const small = family === "small";
// Высокий виджет на iPhone (почти на весь экран); на iPad «самый большой» широкий
const xl = family === "extraLarge" && !Device.isPad();
const accessory = family.startsWith("accessory");   // экран блокировки

// На всех iPhone, кроме самых маленьких, шрифт чуть крупнее
const screen = Device.screenSize();
const plus = Math.max(screen.width, screen.height) >= 700 ? 1 : 0;
const z = n => Math.round(n * (xl ? 1.2 : 1));   // увеличение для высокого виджета

const now = new Date();
function at(time) {
  const [h, m] = time.split(":").map(Number);
  const date = new Date(now);
  date.setHours(h, m, 0, 0);
  return date;
}

const data = load();
const today = key(now);
function lessonsOf(dateKey) {
  return (data[dateKey] ?? [])
    .map((item, i) => item && [i + 1, ...item, ...TIMES[i]])
    .filter(Boolean);
}

// Первый загруженный день, где уроки ещё не кончились
const dates = Object.keys(data).filter(k => lessonsOf(k).length).sort();
const shown = dates.find(k => k > today || now < at(lessonsOf(k).slice(-1)[0][4])) ?? dates[0];
const lessons = shown ? lessonsOf(shown) : [];
const tight = lessons.length > 6;   // 7 и 8 уроков: всё чуть мельче
const tiny = lessons.length > 7;    // 8 уроков: ещё мельче

// Все звонки по порядку
const bells = lessons.flatMap(([, , , start, finish], i) => [
  { name: "Урок", time: start, lesson: i, color: "#30a14e" },
  {
    name: i === lessons.length - 1 ? "Домой" : "Перемена",
    time: finish,
    lesson: i,
    color: "#ff9500",
  },
]);

// Показываем ДВА ближайших звонка. iOS перерисовывает виджет не по звонку,
// поэтому второй отсчёт остаётся верным, даже если экран ещё не обновился
const next = shown === today ? bells.filter(b => now < at(b.time)).slice(0, 2) : [];
const current = next.length ? next[0].lesson : -1;

const textColor = Color.dynamic(Color.black(), Color.white());

const widget = new ListWidget();
widget.backgroundColor = Color.dynamic(Color.white(), new Color("#1c1c1e"));
if (large) widget.setPadding(z(10), z(10), z(10), z(10));
else if (small) widget.setPadding(10, 10, 8, 10);
else widget.setPadding(7, 8, 7, 8);
if (accessory) widget.setPadding(0, 0, 0, 0);

function addLabel(stack, value, font, color = textColor) {
  const label = stack.addText(value);
  label.font = font;
  label.textColor = color;
  label.lineLimit = 1;
  label.minimumScaleFactor = 0.6;
  return label;
}

function addCell(row, width, value, font, color) {
  const cell = row.addStack();
  cell.size = new Size(width, 0);
  addLabel(cell, value, font, color);
  cell.addSpacer();
}

// Звонок: что начнётся, во сколько и сколько до этого осталось
function addBell(parent, bell, textSize, timerSize) {
  const box = parent.addStack();
  box.centerAlignContent();
  if (large) box.setPadding(0, 8, 0, 8);
  const color = new Color(bell.color);
  const text = `${bell.name} ${large ? "в " : ""}${bell.time}`;
  addLabel(box, text, Font.boldSystemFont(textSize), color);
  box.addSpacer(4);
  const timer = box.addDate(at(bell.time));
  timer.applyTimerStyle();
  timer.font = Font.boldMonospacedSystemFont(timerSize);
  timer.textColor = color;
  timer.minimumScaleFactor = 0.6;
  timer.rightAlignText();
}

// Заголовок
if (accessory) {
  // Виджеты для экрана блокировки: цвета подбирает сама iOS, поэтому без них
  widget.addAccessoryWidgetBackground = true;
  const plain = (parent, value, size, bold = false) => {
    const label = parent.addText(value);
    label.font = bold ? Font.boldSystemFont(size) : Font.systemFont(size);
    label.lineLimit = 1;
    label.minimumScaleFactor = 0.6;
    return label;
  };
  const timerOf = (parent, bell, size) => {
    const timer = parent.addDate(at(bell.time));
    timer.applyTimerStyle();
    timer.font = Font.boldMonospacedSystemFont(size);
    timer.minimumScaleFactor = 0.6;
    return timer;
  };
  const [first, second] = next;
  if (!shown || !first) {
    const text = !shown ? "Нет расписания" : shown === today ? "Уроки закончились" : dayName(shown);
    plain(widget, text, family === "accessoryCircular" ? 10 : 13, true);
  } else if (family === "accessoryInline") {
    plain(widget, `${first.name} до ${first.time}`, 12);
  } else if (family === "accessoryCircular") {
    const word = first.name === "Урок" ? "урок" : first.name === "Домой" ? "домой" : "перем.";
    plain(widget, word, 10);
    timerOf(widget, first, 15);
  } else {
    // accessoryRectangular
    const line = widget.addStack();
    line.centerAlignContent();
    plain(line, `${first.name} в ${first.time}`, 13, true);
    line.addSpacer(4);
    timerOf(line, first, 13);
    if (second) {
      const line2 = widget.addStack();
      line2.centerAlignContent();
      plain(line2, `${second.name} в ${second.time}`, 11);
      line2.addSpacer(4);
      timerOf(line2, second, 11);
    }
    const [num, name, room] = lessons[first.lesson];
    plain(widget, `${num}. ${name}${room ? ` · ${room}` : ""}`, 11);
  }
} else {
if (!shown) {
  addLabel(widget, `${CLASS_NAME} · Нет расписания`, Font.boldSystemFont(large ? z(22) : small ? 15 : 17), new Color("#0a84ff"));
  widget.addSpacer(6);
  addLabel(widget, "Запусти «Импорт расписания»", Font.mediumSystemFont(large ? z(17) : small ? 12 : 14), Color.gray());
} else if (next.length === 0) {
  const header = widget.addStack();
  header.setPadding(0, 8, 0, 8);
  const text = shown === today ? `${CLASS_NAME} · Уроки закончились` : `${CLASS_NAME} · ${dayName(shown)}`;
  addLabel(header, text, Font.boldSystemFont(large ? z(20) : small ? 14 : 15), new Color("#0a84ff"));
  header.addSpacer();
} else if (small) {
  // Маленький виджет: ближайший звонок крупно, следующий мельче, и текущий урок
  const [first, second] = next;
  const color = new Color(first.color);
  addLabel(widget, `${first.name} в ${first.time}`, Font.boldSystemFont(13), color);
  const timer = widget.addDate(at(first.time));
  timer.applyTimerStyle();
  timer.font = Font.boldMonospacedSystemFont(32);
  timer.textColor = color;
  timer.minimumScaleFactor = 0.6;
  if (second) {
    const line = widget.addStack();
    line.centerAlignContent();
    addLabel(line, `${second.name} в ${second.time}`, Font.semiboldSystemFont(11), new Color(second.color));
    line.addSpacer(4);
    const t2 = line.addDate(at(second.time));
    t2.applyTimerStyle();
    t2.font = Font.semiboldMonospacedSystemFont(12);
    t2.textColor = new Color(second.color);
    t2.rightAlignText();
  }
  widget.addSpacer();
  const lesson = lessons[first.lesson];
  const [num, name, room, start, finish] = lesson;
  addLabel(widget, `${first.name === "Урок" ? "Дальше" : "Сейчас"} · ${num} урок`, Font.mediumSystemFont(11), Color.gray());
  addLabel(widget, name, Font.boldSystemFont(16));
  addLabel(widget, `${room ? `каб. ${room} · ` : ""}${start}–${finish}`, Font.mediumSystemFont(11), Color.gray());
} else if (large) {
  next.forEach(bell => addBell(widget, bell, z(16 + plus), z(20)));
} else {
  const header = widget.addStack();
  header.centerAlignContent();
  header.setPadding(0, 6, 0, 6);
  next.forEach((bell, n) => {
    if (n) header.addSpacer(10);
    addBell(header, bell, 13, 15);
  });
}

if (large && !tiny) widget.addSpacer(z(4));

// Высота строки в высоком виджете: делим доступное место поровну
const headH = next.length ? 88 : 42;
const rowH = xl
  ? Math.max(40, Math.min(86, Math.floor((screen.height * 0.67 - z(20) - headH - lessons.length * 3) / Math.max(lessons.length, 1))))
  : 0;

// Уроки (в маленьком виджете списка нет)
(small ? [] : lessons).forEach(([num, name, room, start, finish], i) => {
  widget.addSpacer(tiny ? 1 : large ? z(2) : 1);

  const row = widget.addStack();
  row.centerAlignContent();
  row.cornerRadius = large ? z(10) : 6;
  if (xl) row.size = new Size(0, rowH);
  if (i === current) row.backgroundColor = new Color("#0a84ff", 0.35);
  else if (large) row.backgroundColor = new Color("#888888", 0.12);

  if (large) {
    const pad = tiny ? 0 : tight ? 1 : 2 + plus;
    row.setPadding(pad, 8, pad, 10);
    addCell(row, z(24), String(num), Font.boldSystemFont(z(tiny ? 14 : 18)), Color.gray());
    const info = row.addStack();
    info.layoutVertically();
    addLabel(info, name, Font.semiboldSystemFont(z(tiny ? 13 : tight ? 15 : 17 + plus)));
    addLabel(info, `${start}–${finish}`, Font.mediumSystemFont(z(tiny ? 10 : tight ? 11 : 12 + plus)), Color.gray());
    row.addSpacer();
    addLabel(row, room ? `каб. ${room}` : "", Font.boldSystemFont(z(tiny ? 12 : tight ? 14 : 15 + plus)));
  } else {
    row.setPadding(0, 6, 0, 6);
    addCell(row, 15, String(num), Font.systemFont(tiny ? 9 : tight ? 10 : 12), Color.gray());
    addCell(row, 80, `${start}–${finish}`, Font.regularMonospacedSystemFont(tiny ? 9 : tight ? 10 : 11), Color.gray());
    addLabel(row, name, Font.semiboldSystemFont(tiny ? 11 : tight ? 12 : 14 + plus));
    row.addSpacer();
    addLabel(row, room, Font.boldSystemFont(tiny ? 11 : tight ? 12 : 13 + plus));
  }
});

}

// Просим iOS обновить виджет на ближайшем звонке (точное время решает она)
const midnight = new Date(now);
midnight.setHours(24, 0, 0, 0);
widget.refreshAfterDate = next.length ? at(next[0].time) : midnight;

if (config.runsInWidget) {
  Script.setWidget(widget);
} else if (family === "accessoryInline") {
  await widget.presentAccessoryInline();
} else if (family === "accessoryCircular") {
  await widget.presentAccessoryCircular();
} else if (family === "accessoryRectangular") {
  await widget.presentAccessoryRectangular();
} else if (small) {
  await widget.presentSmall();
} else if (large) {
  await widget.presentLarge();
} else {
  await widget.presentMedium();
}
Script.complete();
