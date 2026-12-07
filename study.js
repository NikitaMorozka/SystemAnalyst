'use strict';

const study = (() => {
  const key = 'analyst-offline-study-v1';
  const lessonPattern = /^\d{2}-\d{2}-\d{3}\.html$/;
  const page = location.pathname.split('/').pop();
  const isLesson = lessonPattern.test(page);
  const blank = () => ({ version: 1, updated: 0, last: '', read: {}, errors: {}, video: {} });
  let state = blank();
  let persistent = true;
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved?.version === 1) state = saved;
  } catch {}
  function save() {
    state.updated = Date.now();
    try { localStorage.setItem(key, JSON.stringify(state)); }
    catch { persistent = false; }
  }
  if (location.protocol === 'file:') {
    const carried = new URLSearchParams(location.search).get('study');
    if (carried) {
      try {
        const previous = JSON.parse(carried);
        if ((previous.updated || 0) >= (state.updated || 0)) acceptImport(previous);
      } catch {}
    }
    document.addEventListener('click', event => {
      const link = event.target.closest('a[href]');
      if (!link) return;
      const file = link.pathname.split('/').pop();
      if (link.protocol !== 'file:' || (file !== 'index.html' && !lessonPattern.test(file))) return;
      const url = new URL(link.href);
      url.searchParams.set('study', JSON.stringify(state));
      link.href = url.href;
    }, true);
  }
  if (isLesson) { state.last = page; save(); }

  function lessonLink(file, text, hash = '') {
    const link = document.createElement('a');
    const theme = document.documentElement.dataset.theme || 'auto';
    link.href = file + '?theme=' + theme + hash;
    link.textContent = text;
    return link;
  }

  function record(id, correct, title) {
    const reference = page + '#' + id;
    if (correct) delete state.errors[reference];
    else state.errors[reference] = { title: title.slice(0, 260), lesson: document.title };
    save();
  }

  function acceptImport(raw) {
    if (!raw || raw.version !== 1) throw Error('Формат файла не поддерживается.');
    const clean = blank();
    if (typeof raw.last === 'string' && lessonPattern.test(raw.last)) clean.last = raw.last;
    for (const [path, value] of Object.entries(raw.read || {})) {
      if (lessonPattern.test(path) && value === true) clean.read[path] = true;
    }
    for (const [ref, value] of Object.entries(raw.errors || {})) {
      if (!/^\d{2}-\d{2}-\d{3}\.html#question-\d+$/.test(ref)) continue;
      if (typeof value?.title === 'string' && typeof value.lesson === 'string') {
        clean.errors[ref] = { title: value.title.slice(0, 260), lesson: value.lesson.slice(0, 180) };
      }
    }
    for (const [path, value] of Object.entries(raw.video || {})) {
      if (/^video\/[\w-]+\.(mp4|mov|webm)$/i.test(path) && Number.isFinite(value) && value > 0) clean.video[path] = value;
    }
    state = clean;
    save();
  }

  function dashboard() {
    const box = document.querySelector('.study-panel');
    if (!box) return;
    const progress = box.querySelector('.study-progress');
    const resume = box.querySelector('.resume-lesson');
    const errors = box.querySelector('.review-errors');
    const note = box.querySelector('.study-notice');
    const catalog = window.courseSearch || [];
    const update = () => {
      const done = catalog.filter(item => state.read[item[0]]).length;
      progress.textContent = 'Прочитано ' + done + ' из ' + catalog.length + ' уроков';
      const last = catalog.find(item => item[0] === state.last);
      resume.replaceChildren();
      if (last) resume.append(lessonLink(last[0], 'Продолжить: ' + last[1]));
      for (const module of document.querySelectorAll('.module')) {
        const pages = [...module.querySelectorAll('ol a')];
        const finished = pages.filter(a => state.read[a.pathname.split('/').pop()]).length;
        let label = module.querySelector('.module-count');
        if (!label) {
          label = document.createElement('span');
          label.className = 'module-count';
          module.querySelector('summary').append(label);
        }
        label.textContent = finished + ' / ' + pages.length;
      }
      const entries = Object.entries(state.errors).reverse();
      errors.replaceChildren();
      if (!entries.length) { errors.textContent = 'Здесь появятся вопросы, в которых ты ошибся.'; return; }
      const list = document.createElement('ul');
      for (const [ref, data] of entries) {
        const [file, id] = ref.split('#');
        const item = document.createElement('li');
        item.append(lessonLink(file, data.title || data.lesson, '#' + id));
        const meta = document.createElement('small');
        meta.className = 'meta';
        meta.textContent = data.lesson;
        item.append(meta);
        list.append(item);
      }
      errors.append(list);
    };
    update();
    addEventListener('pageshow', event => {
      if (!event.persisted) return;
      try {
        const value = JSON.parse(localStorage.getItem(key));
        if (value?.version === 1 && (value.updated || 0) >= (state.updated || 0)) state = value;
      } catch {}
      update();
    });
    const search = box.querySelector('[type=search]');
    const output = box.querySelector('.search-results');
    const normalize = value => value.toLocaleLowerCase('ru').replaceAll('ё', 'е');
    search.addEventListener('input', () => {
      output.replaceChildren();
      const terms = normalize(search.value).trim().split(/\s+/).filter(Boolean);
      if (!terms.length) return;
      const results = [];
      for (const [file, title, topic, body] of catalog) {
        const heading = normalize(title + ' ' + topic);
        const content = normalize(body);
        if (!terms.every(term => heading.includes(term) || content.includes(term))) continue;
        const offsets = terms.map(term => content.indexOf(term)).filter(index => index >= 0);
        results.push({ file, title, topic, body, start: offsets.length ? Math.min(...offsets) : 0,
          priority: terms.filter(term => heading.includes(term)).length });
      }
      if (!results.length) { output.textContent = 'Ничего не найдено.'; return; }
      const label = document.createElement('p');
      label.className = 'meta';
      label.textContent = 'Найдено уроков: ' + results.length + (results.length > 30 ? ' · показаны первые 30' : '');
      const list = document.createElement('ol');
      for (const item of results.sort((a, b) => b.priority - a.priority).slice(0, 30)) {
        const li = document.createElement('li');
        const excerpt = document.createElement('p');
        excerpt.className = 'meta';
        excerpt.textContent = (item.start > 55 ? '…' : '') + item.body.slice(Math.max(0, item.start - 55), item.start + 115);
        li.append(lessonLink(item.file, item.title), excerpt);
        list.append(li);
      }
      output.append(label, list);
    });
    box.querySelector('.export-study').addEventListener('click', () => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'прогресс-курса.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    const input = box.querySelector('.import-study');
    input.addEventListener('change', async () => {
      const file = input.files[0];
      if (!file) return;
      try {
        if (file.size > 2_000_000) throw Error('Файл слишком большой.');
        acceptImport(JSON.parse(await file.text()));
        update();
        note.textContent = persistent ? 'Прогресс восстановлен.' : 'Прогресс восстановлен на время сеанса.';
      } catch (error) { note.textContent = 'Не удалось импортировать прогресс. Проверь файл.'; }
      input.value = '';
    });
    if (!persistent) note.textContent = 'Сохранение в этом браузере недоступно.';
  }

  function lessonProgress() {
    const mark = document.querySelector('.mark-read');
    if (!mark || !isLesson) return;
    const render = () => {
      mark.textContent = state.read[page] ? 'Прочитано ✓' : 'Отметить прочитанным';
      mark.setAttribute('aria-pressed', String(Boolean(state.read[page])));
    };
    mark.addEventListener('click', () => {
      if (state.read[page]) delete state.read[page];
      else state.read[page] = true;
      save();
      render();
    });
    render();
  }

  function videoControls(video) {
    const path = video.getAttribute('src');
    const bar = document.createElement('div');
    bar.className = 'video-tools';
    const button = (text, action) => {
      const node = document.createElement('button');
      node.type = 'button';
      node.textContent = text;
      node.addEventListener('click', action);
      bar.append(node);
      return node;
    };
    button('−15 с', () => { video.currentTime = Math.max(0, video.currentTime - 15); });
    button('+15 с', () => { video.currentTime = Math.min(video.duration || 0, video.currentTime + 15); });
    const speed = document.createElement('select');
    speed.setAttribute('aria-label', 'Скорость видео');
    for (const rate of [.75, 1, 1.25, 1.5, 1.75, 2]) speed.append(new Option(rate + '×', rate, rate === 1, rate === 1));
    speed.addEventListener('change', () => { video.playbackRate = Number(speed.value); });
    bar.append(speed);
    const resume = button('Продолжить просмотр', () => { video.currentTime = state.video[path] || 0; });
    resume.hidden = true;
    video.after(bar);
    let lastSaved = state.video[path] || 0;
    function saveTime() {
      if (!Number.isFinite(video.duration) || video.currentTime < 1) return;
      state.video[path] = video.currentTime;
      lastSaved = video.currentTime;
      save();
    }
    function metadata() {
      resume.hidden = !(lastSaved > 3 && lastSaved < video.duration - 2);
      if (video.duration < 900 || bar.querySelector('.video-jump')) return;
      const jump = document.createElement('select');
      jump.className = 'video-jump';
      jump.setAttribute('aria-label', 'Перейти по времени');
      jump.append(new Option('Перейти по времени', ''));
      for (let at = 0; at < video.duration; at += 600) jump.append(new Option(Math.floor(at / 60) + ':00', at));
      jump.addEventListener('change', () => {
        if (jump.value !== '') video.currentTime = Number(jump.value);
        jump.value = '';
      });
      bar.append(jump);
    }
    video.addEventListener('loadedmetadata', metadata);
    if (video.readyState) metadata();
    video.addEventListener('timeupdate', () => { if (Math.abs(video.currentTime - lastSaved) >= 5) saveTime(); });
    video.addEventListener('pause', saveTime);
    video.addEventListener('seeked', saveTime);
    addEventListener('pagehide', () => { if (!video.paused) saveTime(); });
  }

  document.addEventListener('DOMContentLoaded', () => {
    dashboard();
    lessonProgress();
    document.querySelectorAll('video').forEach(videoControls);
    const target = document.getElementById(location.hash.slice(1));
    if (target?.closest('.practice')) {
      target.classList.add('review-target');
      target.scrollIntoView({ block: 'start' });
    }
  });
  return { record };
})();
