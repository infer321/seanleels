// The results page: what has been done on this device, for showing someone. Nothing is sent anywhere.
import { load } from './store.js';
import { ORDER } from './lesson-core.js';

const $ = (id) => document.getElementById(id);
const el = (tag, text, ...kids) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  node.append(...kids);
  return node;
};
const day = (at) => (at ? new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const get = async (file) => (await fetch(new URL(`../${file}`, import.meta.url), { cache: 'no-cache' })).json();

function section(title, rows) {
  const list = el('ul');
  list.className = 'rows';
  list.append(...rows.map(([name, what]) => el('li', '', el('span', name), el('span', what))));
  $('results').append(el('h2', title), list);
}

const lessons = load('lessons', {}) || {};
const cases = load('cases', {}) || {};
const procedures = load('procedures', {}) || {};
const files = await Promise.all(ORDER.map((id) => get(`lessons/${id}.json`)));
section('Lessons', files.map((l) => {
  const r = lessons[l.id];
  if (!r?.done) return [l.title, 'Not done'];
  const exam = r.exam ? `Exam with no help ${day(r.exam.at)}: ${r.exam.wrong} wrong` : 'No exam yet';
  return [l.title, `Done ${day(r.at)}. ${exam}`];
}));
const all = (await get('cases/cases.json')).cases;
const tried = all.filter((c) => cases[c.id]?.status);
const WORD = { solved: 'Solved', missed: 'Missed signs', retry: 'Needs another look' };
section(`Cases: ${all.filter((c) => cases[c.id]?.best === 'solved').length} of ${all.length} solved`, tried.map((c) => [c.title, `${WORD[cases[c.id].status]} ${day(cases[c.id].at)}`]));
const PROCEDURES = { tonometry: 'Applanation tonometry', 'foreign-body': 'Corneal foreign body removal', 'yag-capsulotomy': 'YAG capsulotomy' };
section('Procedures', Object.entries(PROCEDURES).map(([id, name]) => [name, procedures[id]?.done ? `Passed ${day(procedures[id].at)}` : 'Not passed']));
$('resultsMade').textContent = `Printed or viewed ${day(Date.now())}.`;
const b = $('print');
b.hidden = false;
b.onclick = () => window.print();
