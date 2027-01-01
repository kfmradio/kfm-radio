'use strict';

/* Google Analytics: loaded only after the visitor accepts. */
const GA_ID = 'G-WYVKVN6LBV';
window.dataLayer = window.dataLayer || [];
function gtag() { window.dataLayer.push(arguments); }

function startAnalytics() {
  window['ga-disable-' + GA_ID] = false;
  if (document.getElementById('ga-script')) return;
  gtag('js', new Date());
  gtag('config', GA_ID);
  const script = document.createElement('script');
  script.id = 'ga-script';
  script.async = true;
  script.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
  document.head.append(script);
}

function stopAnalytics() {
  window['ga-disable-' + GA_ID] = true;
  document.cookie.split(';').forEach(c => {
    const name = c.split('=')[0].trim();
    if (name.startsWith('_ga')) document.cookie = name + '=; Max-Age=0; path=/; domain=' + location.hostname;
    if (name.startsWith('_ga')) document.cookie = name + '=; Max-Age=0; path=/';
  });
}

function readConsent() {
  try { return localStorage.getItem('kfm-consent'); } catch (e) { return null; }
}

function setConsent(choice) {
  try { localStorage.setItem('kfm-consent', choice); } catch (e) { /* asked again next time */ }
  document.getElementById('consent').hidden = true;
  if (choice === 'yes') startAnalytics(); else stopAnalytics();
}

const LOGO_SRC = 'icon_fond_fonce.png';
const STREAM_URL = 'https://play.radioking.io/kfmkpopyourlife';
const API = 'https://api.radioking.io/widget/radio/kfmkpopyourlife/track/';
const META_URL = API + 'current';
const HISTORY_URL = API + 'history';
const TOP_URL = API + 'top?limit=10&period=monthly';
const VOTE_URL = 'https://script.google.com/macros/s/AKfycbxwxQioxwmE38LUCTMUDEp2OxkSGPmmDFSdaEeu3nU6ZOOxwMdp3UpNHg7o7jPGk3gn5g/exec';

const $ = id => document.getElementById(id);

let audioStream = null;
let isPlaying = false;
let currentTrack = null;
let lastVotedTrack = null;
let timing = null;

/* ---------- Safety helpers ---------- */

/* Data from RadioKing is always inserted as plain text, never as HTML. */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/* Only accept covers served over https by RadioKing. */
function safeCover(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'https:' && /(^|\.)radioking\.(io|com)$/.test(u.hostname)) return u.href;
  } catch (e) { /* missing or invalid address */ }
  return LOGO_SRC;
}

function setCover(img, url) {
  img.onerror = () => { img.onerror = null; img.src = LOGO_SRC; };
  const src = safeCover(url);
  if (img.getAttribute('src') !== src) img.src = src;
}

async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

/* ---------- Player ---------- */

function showPlaying(on) {
  isPlaying = on;
  $('btn-play').classList.toggle('playing', on);
  $('btn-play').setAttribute('aria-label', on ? 'Pause' : 'Play');
}

function togglePlay() {
  if (!audioStream) {
    audioStream = new Audio();
    audioStream.crossOrigin = 'anonymous';
    audioStream.src = STREAM_URL;
    audioStream.volume = parseFloat($('volume-ctrl').value);
  }
  if (isPlaying) {
    audioStream.pause();
    showPlaying(false);
  } else {
    audioStream.play()
      .then(() => showPlaying(true))
      .catch(err => console.log('Playback failed:', err));
  }
}

function showToast(msg) {
  const t = $('app-toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2500);
}

function sendVote(type) {
  if (!currentTrack) return showToast('Try again in a moment');
  const key = currentTrack.title + '|' + currentTrack.artist;
  if (key === lastVotedTrack) return showToast('Already voted! ❤️');
  lastVotedTrack = key;
  $(type === 1 ? 'btn-like' : 'btn-dislike').classList.add('voted');
  fetch(VOTE_URL, {
    method: 'POST',
    mode: 'no-cors',
    body: JSON.stringify({ title: currentTrack.title, artist: currentTrack.artist, vote: type })
  }).catch(err => console.log('Vote failed:', err));
  showToast('Thanks for your feedback! ❤️');
}

function share() {
  const url = 'https://kfmradio.github.io/kfm-radio/';
  if (navigator.share) {
    navigator.share({ title: 'KFM Radio', text: 'Listen to KFM Radio — K-Pop Your Life!', url })
      .catch(err => console.log(err));
  } else {
    navigator.clipboard.writeText(url).then(() => showToast('Link copied to clipboard! 🌍'));
  }
}

/* ---------- Tracks ---------- */

/* RadioKing sends "+0000", which some iPhones only read as "+00:00". */
function toTime(value) {
  return Date.parse(String(value || '').replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
}

function clock(seconds) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}

function showProgress() {
  $('progress').classList.toggle('off', !timing);
  if (!timing) return;
  const elapsed = Math.min(Math.max((Date.now() - timing.start) / 1000, 0), timing.duration);
  $('progress-bar').style.width = (elapsed / timing.duration * 100) + '%';
  $('time-now').textContent = clock(elapsed);
  $('time-end').textContent = clock(timing.duration);
}

/* Background light: the blurred cover of the song on air. */
function setAmbient(url) {
  const img = $('ambient');
  const src = safeCover(url);
  if (img.getAttribute('src') === src) return;
  img.classList.remove('on');
  if (src === LOGO_SRC) return img.removeAttribute('src');
  img.onload = () => img.classList.add('on');
  img.src = src;
}

function showTrack(title, artist, cover) {
  $('ctrl-title').textContent = title;
  $('ctrl-artist').textContent = artist;
  setCover($('ctrl-cover'), cover);
  setAmbient(cover);
  showProgress();
}

function updateMetadata() {
  getJSON(META_URL)
    .then(data => {
      if (!data || !data.title) return;
      const previous = currentTrack;
      currentTrack = {
        title: String(data.title).slice(0, 200),
        artist: String(data.artist || 'KFM Radio').slice(0, 200)
      };
      const start = toTime(data.started_at);
      const duration = Number(data.duration);
      timing = start && duration > 0 && !data.is_live ? { start, duration } : null;
      showTrack(currentTrack.title, currentTrack.artist, data.cover);
      if (!previous || previous.title !== currentTrack.title || previous.artist !== currentTrack.artist) {
        if (currentTrack.title + '|' + currentTrack.artist !== lastVotedTrack) {
          $('btn-like').classList.remove('voted');
          $('btn-dislike').classList.remove('voted');
        }
        if (previous && $('s-recently').classList.contains('active')) fetchHistory();
      }
    })
    .catch(() => {
      currentTrack = null;
      timing = null;
      showTrack('KFM Radio', 'K-POP YOUR LIFE!', null);
    });
}

function coverImg(url) {
  const img = el('img', 'cover');
  img.alt = '';
  setCover(img, url);
  return img;
}

function trackText(item, label) {
  const info = el('div', 'txt');
  if (label) info.append(el('div', 'now-label', label));
  info.append(el('div', 't', item.title), el('div', 'a', item.artist));
  return info;
}

function timeAgo(value) {
  const minutes = Math.floor((Date.now() - toTime(value)) / 60000);
  if (!Number.isFinite(minutes)) return '';
  if (minutes < 1) return 'Just now';
  return minutes < 60 ? minutes + ' min ago' : Math.floor(minutes / 60) + ' h ago';
}

function onAirCard(item) {
  const card = el('div', 'now');
  const eq = el('div', 'eq');
  eq.append(el('div'), el('div'), el('div'), el('div'));
  card.append(coverImg(item.cover_url), trackText(item, 'ON AIR NOW'), eq);
  return card;
}

function historyRow(item) {
  const row = el('div', 'row');
  row.append(coverImg(item.cover_url), trackText(item), el('div', 'ago', timeAgo(item.started_at)));
  return row;
}

function topRow(item, rank) {
  const row = el('div', 'row');
  row.append(el('div', 'rank', rank), coverImg(item.cover_url), trackText(item));
  return row;
}

function podium(items) {
  const box = el('div', 'podium');
  items.forEach((item, i) => {
    const pod = el('div', 'pod p' + (i + 1));
    pod.append(coverImg(item.cover_url), el('div', 'medal', i + 1), el('div', 't', item.title), el('div', 'a', item.artist));
    box.append(pod);
  });
  return box;
}

function fetchHistory() {
  const box = $('recent-container');
  getJSON(HISTORY_URL)
    .then(data => {
      if (!Array.isArray(data) || !data.length) {
        box.replaceChildren(el('div', 'list-message', 'No history available.'));
        return;
      }
      /* The song on air is the first one, without an end time yet. */
      const onAir = data[0].started_at && !data[0].end_at;
      box.replaceChildren(...data.map((item, i) => i === 0 && onAir ? onAirCard(item) : historyRow(item)));
    })
    .catch(() => box.replaceChildren(el('div', 'list-message', 'Unable to load history.')));
}

function fetchTopTracks() {
  const box = $('top-container');
  getJSON(TOP_URL)
    .then(data => {
      if (!Array.isArray(data) || !data.length) throw new Error('empty');
      const first = data.length >= 3 ? 3 : 0;
      const rows = data.slice(first).map((item, i) => topRow(item, first + i + 1));
      box.replaceChildren(...(first ? [podium(data.slice(0, 3))] : []), ...rows);
    })
    .catch(() => box.replaceChildren(el('div', 'list-message', 'The Top Tracks are taking a short break. Please try again in a moment.')));
}

function switchTab(btn) {
  const name = btn.dataset.tab;
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === 's-' + name));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.toggle('active', n === btn));
  $('main').scrollTop = 0;
  if (name === 'recently') fetchHistory();
  if (name === 'top') fetchTopTracks();
}

/* ---------- Start ---------- */

$('btn-play').addEventListener('click', togglePlay);
$('btn-dislike').addEventListener('click', () => sendVote(-1));
$('btn-like').addEventListener('click', () => sendVote(1));
$('btn-share').addEventListener('click', share);
$('consent-yes').addEventListener('click', () => setConsent('yes'));
$('consent-no').addEventListener('click', () => setConsent('no'));
$('btn-privacy').addEventListener('click', () => { $('consent').hidden = false; });
$('volume-ctrl').addEventListener('input', e => {
  e.target.style.setProperty('--v', e.target.value * 100 + '%');
  if (audioStream) audioStream.volume = parseFloat(e.target.value);
});
document.querySelectorAll('.nav-item').forEach(n => n.addEventListener('click', () => switchTab(n)));

const consent = readConsent();
if (consent === 'yes') startAnalytics();
else if (consent === 'no') stopAnalytics();
else $('consent').hidden = false;

updateMetadata();
setInterval(updateMetadata, 15000);
setInterval(showProgress, 1000);

/* Replaces the old OneSignal service worker on phones that still have it. */
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(err => console.log('Service worker:', err));
}
