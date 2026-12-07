'use strict';

const root = document.documentElement;
const settings = new URLSearchParams(location.search);
const themes = ['auto', 'dark', 'light'];
const themeLabels = { auto: 'Системная тема', dark: 'Тёмная тема', light: 'Светлая тема' };
const switcher = document.querySelector('.theme-switch');
let savedTheme;
try { savedTheme = localStorage.getItem('analyst-offline-theme'); } catch {}
let theme = settings.get('theme') || savedTheme;
if (!themes.includes(theme)) theme = 'auto';

function applyTheme() {
  root.dataset.theme = theme;
  switcher.textContent = themeLabels[theme];
  switcher.title = 'Переключить тему';
  for (const link of document.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href');
    if (!/^(index|\d{2}-\d{2}-\d{3})\.html(?:[?#]|$)/.test(href)) continue;
    const url = new URL(href, location.href);
    url.searchParams.set('theme', theme);
    link.setAttribute('href', url.pathname.split('/').pop() + url.search + url.hash);
  }
}
switcher.hidden = false;
switcher.addEventListener('click', () => {
  theme = themes[(themes.indexOf(theme) + 1) % themes.length];
  try { localStorage.setItem('analyst-offline-theme', theme); } catch {}
  applyTheme();
});
applyTheme();

function spoiler(label) {
  const details = document.createElement('details');
  details.className = 'solution';
  const summary = document.createElement('summary');
  summary.textContent = label;
  details.append(summary);
  return details;
}

function cleanCopy(node) {
  const copy = node.cloneNode(true);
  for (const item of copy.querySelectorAll('.visually-hidden, .quiz-form-choice__feedback, [class*="__hint"], input, button')) item.remove();
  copy.removeAttribute('id');
  for (const item of copy.querySelectorAll('[id]')) item.removeAttribute('id');
  return copy;
}

let serial = 0;
let questionCount = 0;

function addCheck(group, controls, evaluate, instruction, kind = 'matching') {
  const id = 'question-' + ++questionCount;
  group.id = id;
  const toolbar = document.createElement('div');
  toolbar.className = 'quiz-toolbar';
  const hint = document.createElement('p');
  hint.className = 'meta quiz-instruction';
  const count = controls.filter(({ key }) => key).length;
  hint.textContent = kind === 'radio' ? 'Выбери один вариант.'
    : kind === 'checkbox' ? 'Выбери вариантов: ' + count + '.'
    : 'Выбери соответствие в каждой строке.';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'check-answer';
  button.textContent = 'Проверить';
  const status = document.createElement('p');
  status.className = 'answer-status';
  status.setAttribute('role', 'status');
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.textContent = 'Начать заново';
  reset.className = 'reset-answer';
  function clearResult() {
    status.textContent = '';
    delete status.dataset.result;
    controls.forEach(({ row }) => {
      delete row.dataset.result;
      row.querySelector('.option-result')?.remove();
    });
  }
  reset.addEventListener('click', () => {
    for (const { input } of controls) {
      if (input.tagName === 'SELECT') input.value = '';
      else input.checked = false;
    }
    clearResult();
    const solution = group.closest('.practice').querySelector('.solution');
    if (solution) solution.open = false;
    controls[0].input.focus();
  });
  group.addEventListener('change', clearResult);
  button.addEventListener('click', () => {
    clearResult();
    const results = evaluate();
    if (!results) {
      status.dataset.result = 'neutral';
      status.textContent = instruction;
      return;
    }
    const correct = results.filter(Boolean).length;
    const allCorrect = correct === results.length;
    status.dataset.result = allCorrect ? 'correct' : 'incorrect';
    status.textContent = allCorrect ? 'Верно!' : kind === 'radio'
      ? 'Неверно. Можно выбрать другой вариант или открыть решение.'
      : kind === 'checkbox'
        ? 'Неверно. Правильных вариантов выбрано: ' + controls.filter(({ key, input }) => key && input.checked).length
          + ' из ' + controls.filter(({ key }) => key).length + '. Лишних: '
          + controls.filter(({ key, input }) => !key && input.checked).length + '.'
        : 'Есть ошибка. Верных соответствий: ' + correct + ' из ' + results.length + '.';
    controls.forEach(({ row, input, key }, index) => {
      if (kind !== 'matching' && !input.checked) return;
      const valid = kind === 'matching' ? results[index] : key;
      row.dataset.result = valid ? 'correct' : 'incorrect';
      const result = document.createElement('span');
      result.className = 'option-result';
      result.textContent = valid ? 'Верно' : 'Неверно';
      row.append(result);
    });
    const prompt = group.closest('.practice').querySelector('.question-prompt');
    study.record(id, allCorrect, prompt?.textContent.trim() || document.title + ' · вопрос ' + questionCount);
  });
  toolbar.append(button, reset);
  group.prepend(hint);
  group.append(toolbar, status);
}

function choiceQuestion(source, card) {
  let generated = 0;
  for (const original of source.querySelectorAll('fieldset.quiz-form-choice')) {
    const name = 'offline-question-' + ++serial;
    const group = document.createElement('fieldset');
    group.setAttribute('aria-label', 'Варианты ответа');
    const controls = [];
    for (const option of original.querySelectorAll('.quiz-form-choice__option-label')) {
      const text = option.querySelector('.quiz-form-choice__option-content');
      const oldInput = option.querySelector('input');
      if (!text || !oldInput || !['radio', 'checkbox'].includes(oldInput.type)) continue;
      const row = document.createElement('label');
      row.className = 'practice-option';
      const input = document.createElement('input');
      input.type = oldInput.type;
      input.name = name;
      row.append(input, cleanCopy(text));
      group.append(row);
      controls.push({ row, input, key: option.parentElement.classList.contains('quiz-form-choice__option_should-be-checked') });
    }
    if (!controls.length) continue;
    const multiple = controls.every(({ input }) => input.type === 'checkbox');
    const keySize = controls.filter(({ key }) => key).length;
    if (keySize && (multiple || keySize === 1)) {
      addCheck(group, controls, () => {
        if (!controls.some(({ input }) => input.checked)) return null;
        const correct = controls.every(({ input, key }) => input.checked === key);
        if (!multiple) {
          return [correct];
        }
        return controls.map(({ input, key }) => input.checked === key);
      }, 'Сначала выбери вариант ответа.', multiple ? 'checkbox' : 'radio');
    }
    card.append(group);
    generated++;
  }
  return generated;
}

function matchingQuestion(source, card) {
  const matches = [...source.querySelectorAll('.quiz-form-matching__prompt')];
  if (!matches.length || matches.some(item => !item.classList.contains('quiz-form-matching__prompt_correct'))) return false;
  const pairs = matches.map(item => [
    item.querySelector('.quiz-form-matching__prompt-content'),
    item.querySelector('.quiz-form-matching__answer')?.textContent.trim(),
  ]);
  if (pairs.some(([prompt, answer]) => !prompt || !answer)) return false;
  const unique = [...new Set(pairs.map(([, answer]) => answer))].sort((a, b) => a.localeCompare(b, 'ru', { numeric: true }));
  if (unique.length < 2) return false;
  const group = document.createElement('fieldset');
  group.setAttribute('aria-label', 'Сопоставление');
  const controls = pairs.map(([prompt, key]) => {
    const row = document.createElement('label');
    row.className = 'practice-option practice-match';
    const input = document.createElement('select');
    input.append(new Option('Выбрать соответствие', ''));
    for (const value of unique) input.append(new Option(value, value));
    row.append(cleanCopy(prompt), input);
    group.append(row);
    return { row, input, key };
  });
  addCheck(group, controls, () => controls.every(({ input }) => input.value)
    ? controls.map(({ input, key }) => input.value === key)
    : null, 'Выбери соответствие в каждой строке.');
  card.append(group);
  return true;
}

for (const source of document.querySelectorAll('.quiz, .marker')) {
  if (source.parentElement.closest('.quiz, .marker')) continue;
  const card = document.createElement('section');
  card.className = 'practice';
  const prompt = [...source.children].find(node => node.matches('.Markdown, .quiz__question, .marker__question'));
  if (prompt) {
    const statement = cleanCopy(prompt);
    statement.classList.add('question-prompt');
    card.append(statement);
  }
  const interactive = choiceQuestion(source, card) || matchingQuestion(source, card);
  if (interactive && !card.querySelector('.check-answer')) {
    const note = document.createElement('p');
    note.className = 'meta';
    note.textContent = 'Для этого задания в копии нет ключа для проверки. Ниже можно открыть сохранённый разбор.';
    card.append(note);
  }
  const reveal = spoiler(interactive ? 'Показать сохранённое решение' : 'Открыть исходное задание и решение');
  source.before(card);
  reveal.append(source);
  card.append(reveal);
}

for (const block of document.querySelectorAll('.theory-viewer__block_type_cut-container')) {
  const title = block.querySelector('.theory-viewer__cut-container-title-content');
  const content = block.querySelector('.theory-viewer__cut-container-content');
  if (!title || !content) continue;
  const reveal = spoiler(title.textContent.trim());
  reveal.append(content);
  block.replaceChildren(reveal);
}

for (const table of document.querySelectorAll('table')) {
  const frame = document.createElement('div');
  frame.className = 'table-scroll';
  frame.tabIndex = 0;
  frame.setAttribute('role', 'region');
  frame.setAttribute('aria-label', 'Таблица с горизонтальной прокруткой');
  table.before(frame);
  frame.append(table);
}

if (document.body.classList.contains('course-index')) {
  const content = document.querySelector('main');
  for (const heading of [...content.querySelectorAll(':scope > h2:not(.webinar-heading)')]) {
    const module = document.createElement('details');
    module.className = 'module';
    const summary = document.createElement('summary');
    heading.before(module);
    while (heading.nextElementSibling && heading.nextElementSibling.tagName !== 'H2') {
      module.append(heading.nextElementSibling);
    }
    summary.append(heading);
    module.prepend(summary);
  }
}
root.classList.add('enhanced');
