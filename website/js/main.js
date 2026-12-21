import { t, lang, translate } from './locales.js';
import { play, pause } from './arcade.js';

const $ = selector => document.querySelector(selector);
const games = [
  [0,'platformer','tag2'], [1,'racing','action'], [2,'adventure','tag2'], [3,'shooter','action'],
  [5,'puzzle','tag5'], [6,'snake','tag6'], [7,'rhythm','tag6'], [10,'maze','tag5'],
];
const gallery = $('#gallery');
const all = $('#all');
const burger = $('#burger');
const mobileMenu = $('#links');
const isLocal = ['localhost','127.0.0.1','[::1]'].includes(location.hostname);

function showMenu(open) {
  mobileMenu.classList.toggle('open',open);
  burger.setAttribute('aria-expanded',String(open));
}
burger.onclick = () => showMenu(!mobileMenu.classList.contains('open'));
document.addEventListener('click', e => {
  if (!burger.contains(e.target)) showMenu(false);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && mobileMenu.classList.contains('open')) {
    showMenu(false);
    burger.focus();
  }
});

function studioURL(game) {
  const params = new URLSearchParams({lang});
  if (game) params.set('game',game);
  const host = isLocal ? location.hostname : 'localhost';
  return 'http://' + host + ':4399/#/create?' + params;
}
document.querySelectorAll('[data-studio]').forEach(link => {
  link.onclick = event => {
    if (isLocal) return;
    event.preventDefault();
    pause();
    $('#local').href = studioURL(link.dataset.game);
    $('#setup').showModal();
  };
});
document.querySelectorAll('[data-close]').forEach(button => {
  button.onclick = () => button.closest('dialog').close();
});
document.querySelectorAll('dialog').forEach(dialog => {
  dialog.onclick = event => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
  };
});

let current = 0;
let selection = 0;
let race = null;
function launch(index, settings = null) {
  current = index;
  race = settings;
  const [id,genre] = games[index];
  $('#player .feedback').replaceChildren();
  $('#remix').href = isLocal ? studioURL(genre) : '#setup';
  $('#remix').dataset.game = genre;
  play(genre,t('game'+id),id,settings);
}
const worlds = [...document.querySelectorAll('.worlds button')];
const scenes = [...document.querySelectorAll('.scene img')];
function selectWorld(index) {
  selection = index;
  worlds.forEach((button,i) => {
    button.setAttribute('aria-pressed',String(index===i));
    button.title = t(button.dataset.label);
    scenes[i].classList.toggle('active',index===i);
  });
  $('#demo').title = t('demo')+' · '+t('game'+games[index][0]);
  $('#demo').setAttribute('aria-label',$('#demo').title);
}
worlds.forEach((button,i) => button.onclick = () => selectWorld(i));
let touch;
$('.hero').addEventListener('touchstart',e=>{
  touch = e.touches.length===1 && !e.target.closest('a,button') ? e.touches[0] : null;
},{passive:true});
$('.hero').addEventListener('touchend',e=>{
  if (!touch) return;
  const dx = e.changedTouches[0].clientX-touch.clientX;
  const dy = e.changedTouches[0].clientY-touch.clientY;
  touch = null;
  if (Math.abs(dx)>55 && Math.abs(dx)>2*Math.abs(dy)) {
    selectWorld((selection+worlds.length-Math.sign(dx))%worlds.length);
  }
},{passive:true});
$('#demo').onclick = () => launch(selection);
$('#previous').onclick = () => launch((current+games.length-1)%games.length);
$('#next').onclick = () => launch((current+1)%games.length);
$('#random').onclick = () => {
  const choices = games.map((_,i)=>i).filter(i=>matches(i) && i!==current);
  launch(choices[Math.floor(Math.random()*choices.length)] ?? current);
};
for (const [index,[id]] of games.entries()) {
  const card = $('#card').content.firstElementChild.cloneNode(true);
  card.querySelector('img').src = 'art/cover-' + id + '.webp';
  card.querySelector('strong').dataset.t = 'game'+id;
  card.querySelector('.category').dataset.t = 'tag'+id;
  if (index >= 4) {
    card.hidden = true;
    card.querySelector('img').loading = 'lazy';
  }
  card.onclick = () => launch(index);
  gallery.append(card);
}
const filters = [...document.querySelectorAll('#filters button')];
let category = 'everything';
const matches = i => category === 'everything' || games[i][2] === category;
function filterGames(value) {
  category = value;
  filters.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.t===category)));
  [...gallery.children].forEach((card,i) => card.hidden = !matches(i) || (i>=4 && $('#filters').hidden));
}
filters.forEach(button=>button.onclick = () => filterGames(button.dataset.t));
all.onclick = () => {
  const expanded = all.getAttribute('aria-expanded') !== 'true';
  all.setAttribute('aria-expanded',String(expanded));
  const label = all.querySelector('span');
  label.dataset.t = expanded ? 'less' : 'all';
  label.textContent = t(label.dataset.t);
  $('#filters').hidden = !expanded;
  filterGames('everything');
};

function shareURL(index, settings) {
  const url = new URL(location.pathname,location.origin);
  url.hash = 'play/'+games[index][1]+(settings ? '?'+new URLSearchParams(settings) : '');
  return url.href;
}
async function copyLink(button,url) {
  const feedback = button.closest('dialog,.sample').querySelector('.feedback');
  try {
    await navigator.clipboard.writeText(url);
    feedback.textContent=t(isLocal?'localCopy':'copied');
  } catch {
    const field = document.createElement('input');
    field.readOnly = true;
    field.value = url;
    field.setAttribute('aria-label',t('copy'));
    feedback.replaceChildren(field);
    field.select();
  }
}
$('#copy').onclick = () => copyLink($('#copy'),shareURL(current,race));
function openShared() {
  const [path, query] = location.hash.slice(1).split('?');
  const index = games.findIndex(([,genre])=>'play/'+genre===path);
  if (index<0) return;
  const params = new URLSearchParams(query);
  const speed = Number(params.get('speed'));
  const lanes = Number(params.get('lanes'));
  const tuned = games[index][1]==='racing' && [75,100,125,150,175].includes(speed) && [2,3,4].includes(lanes);
  launch(index,tuned ? {speed,lanes} : null);
  history.replaceState(null,'',location.pathname+location.search);
}

const speed = $('#speed');
let lanes = 3;
const settings = () => ({speed:Number(speed.value),lanes});
speed.oninput = () => $('#tune output').value = (Number(speed.value)/100).toLocaleString(lang)+'×';
const choices = [...document.querySelectorAll('.lanes button')];
choices.forEach(button=>button.onclick=()=>{
  lanes = Number(button.textContent);
  choices.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
});
$('#copy-race').onclick = () => copyLink($('#copy-race'),shareURL(1,settings()));
const steps = [...document.querySelectorAll('#steps button')];
steps.forEach((step,i) => {
  step.onclick = () => {
    steps.forEach(item => item.setAttribute('aria-pressed',String(item === step)));
    const sample = $('.sample p');
    sample.dataset.t = 'sample'+i;
    sample.textContent = t(sample.dataset.t);
    $('#tune').hidden = i!==1;
    $('#copy-race').hidden = i!==2;
    $('.sample .feedback').replaceChildren();
    $('#try').onclick = () => launch(1,i>0 ? settings() : null);
  };
});
steps[0].click();

function localize(value) {
  translate(value);
  selectWorld(selection);
  speed.oninput();
  $('.sample .feedback').replaceChildren();
  document.querySelectorAll('[data-label]').forEach(el=>el.title=t(el.dataset.label));
  gallery.querySelectorAll('button').forEach(card => {
    card.setAttribute('aria-label',t('ready') + ' · ' + card.querySelector('strong').textContent);
  });
  document.querySelectorAll('[data-studio]').forEach(link => {
    link.href = isLocal ? studioURL(link.dataset.game) : '#setup';
  });
}
localize(lang);
window.addEventListener('hashchange',openShared);
openShared();
$('#language').onchange = e => {
  localize(e.target.value);
  const url = new URL(location.href);
  url.searchParams.set('lang',lang);
  history.replaceState(null,'',url);
};

// An optional, locally synthesized chiptune. No audio until an explicit click.
const music = $('#music');
let audio, timer;
function stopMusic() {
  clearInterval(timer);
  audio?.close();
  audio = null;
  music.setAttribute('aria-pressed','false');
  music.lastElementChild.dataset.t = 'soundOff';
  music.lastElementChild.textContent = t('soundOff');
}
music.hidden = !window.AudioContext;
music.onclick = () => {
  if (audio) return stopMusic();
  audio = new AudioContext();
  music.setAttribute('aria-pressed','true');
  music.lastElementChild.dataset.t = 'soundOn';
  music.lastElementChild.textContent = t('soundOn');
  let step = 0;
  const notes = [64,67,71,74,76,71,67,62,60,64,67,72,74,72,67,64];
  function tick() {
    const now = audio.currentTime;
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    tone.type = 'triangle';
    tone.frequency.value = 440 * 2 ** ((notes[step++ % notes.length]-69)/12);
    gain.gain.setValueAtTime(0,now);
    gain.gain.linearRampToValueAtTime(.07,now+.025);
    gain.gain.exponentialRampToValueAtTime(.0001,now+1.4);
    tone.connect(gain).connect(audio.destination);
    tone.start(now);
    tone.stop(now+1.5);
  }
  tick();
  timer = setInterval(tick,315);
};
document.addEventListener('visibilitychange', () => { if (document.hidden && audio) stopMusic(); });
window.addEventListener('pagehide',stopMusic);
