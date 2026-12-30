'use strict';

/* Google Analytics */
window.dataLayer = window.dataLayer || [];
function gtag() { window.dataLayer.push(arguments); }
gtag('js', new Date());
gtag('config', 'G-WYVKVN6LBV');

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
  $('icon-play').hidden = on;
  $('icon-pause').hidden = !on;
  $('ring-element').classList.toggle('playing', on);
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
  fetch(VOTE_URL, {
    method: 'POST',
    mode: 'no-cors',
    body: JSON.stringify({ title: currentTrack.title, artist: currentTrack.artist, vote: type })
  }).catch(err => console.log('Vote failed:', err));
  showToast('Thanks for your feedback! ❤️');
}

function share() {
  const url = 'https://kfm-radio.com';
  if (navigator.share) {
    navigator.share({ title: 'KFM Radio', text: 'Listen to KFM Radio — K-Pop Your Life!', url })
      .catch(err => console.log(err));
  } else {
    navigator.clipboard.writeText(url).then(() => showToast('Link copied to clipboard! 🌍'));
  }
}

/* ---------- Tracks ---------- */

function updateMetadata() {
  getJSON(META_URL)
    .then(data => {
      if (!data || !data.title) return;
      currentTrack = {
        title: String(data.title).slice(0, 200),
        artist: String(data.artist || 'KFM Radio').slice(0, 200)
      };
      $('ctrl-title').textContent = currentTrack.title;
      $('ctrl-artist').textContent = currentTrack.artist;
      setCover($('ctrl-cover'), data.cover);
    })
    .catch(() => {
      currentTrack = null;
      $('ctrl-title').textContent = 'KFM Radio';
      $('ctrl-artist').textContent = 'K-POP YOUR LIFE!';
      setCover($('ctrl-cover'), null);
    });
}

function trackRow(item, rank) {
  const row = el('div', rank ? 'top-item' : 'recent-item');
  if (rank) row.append(el('div', 'top-rank ' + (['gold', 'silver', 'bronze'][rank - 1] || ''), rank));
  const img = el('img', 'recent-cover');
  img.alt = '';
  setCover(img, item.cover_url);
  const info = el('div', 'recent-info');
  info.append(el('div', 'recent-title', item.title), el('div', 'recent-artist', item.artist));
  row.append(img, info);
  return row;
}

function fetchHistory() {
  const box = $('recent-container');
  getJSON(HISTORY_URL)
    .then(data => {
      if (!Array.isArray(data) || !data.length) {
        box.replaceChildren(el('div', 'list-message', 'No history available.'));
        return;
      }
      box.replaceChildren(...data.map(item => trackRow(item)));
    })
    .catch(() => box.replaceChildren(el('div', 'list-message', 'Unable to load history.')));
}

function fetchTopTracks() {
  const box = $('top-container');
  getJSON(TOP_URL)
    .then(data => {
      if (!Array.isArray(data) || !data.length) throw new Error('empty');
      box.replaceChildren(...data.map((item, i) => trackRow(item, i + 1)));
    })
    .catch(() => box.replaceChildren($('top-fallback').content.cloneNode(true)));
}

function switchTab(btn) {
  const name = btn.dataset.tab;
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === 's-' + name));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.toggle('active', n === btn));
  if (name === 'recently') fetchHistory();
  if (name === 'top') fetchTopTracks();
}

/* ---------- Start ---------- */

$('btn-play').addEventListener('click', togglePlay);
$('btn-dislike').addEventListener('click', () => sendVote(-1));
$('btn-like').addEventListener('click', () => sendVote(1));
$('btn-share').addEventListener('click', share);
$('volume-ctrl').addEventListener('input', e => {
  if (audioStream) audioStream.volume = parseFloat(e.target.value);
});
document.querySelectorAll('.nav-item').forEach(n => n.addEventListener('click', () => switchTab(n)));

updateMetadata();
setInterval(updateMetadata, 15000);

/* Replaces the old OneSignal service worker on phones that still have it. */
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(err => console.log('Service worker:', err));
}
