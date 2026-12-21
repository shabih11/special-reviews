const endpoint = 'https://wdcfgwksswmhwvhdbscc.supabase.co/rest/v1';
const publishableKey = 'sb_publishable_mCCAuc7CD2yc2Hq12VT81w_0SAhj7mK';
const storageKey = 'special-reviews-board-v1';
const list = document.querySelector('#review-list-nov08');
const selected = document.querySelector('#selected-nov08');
const copy = document.querySelector('#copy-nov08');
const refresh = document.querySelector('#refresh-reviews');
const period = document.querySelector('#review-period');
const status = document.querySelector('#copy-status-nov08');

let reviews = [];
let saved = {};
try {
  saved = JSON.parse(localStorage.getItem(storageKey)) ?? {};
} catch {}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(saved));
  } catch {
    status.textContent = 'تعذر حفظ التعديلات في هذا المتصفح';
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function selection() {
  const chosen = reviews.flatMap(review => {
    const state = saved[review.id];
    const model = state?.selected;
    return Number.isInteger(model) && model >= 0 && model < review.replies.length
      ? [{ ...review, text: state.edits?.[model] ?? review.replies[model] }]
      : [];
  });
  selected.innerHTML = chosen.map(review =>
    `<div class="selected-text"><strong>${escapeHtml(review.name)} — ${escapeHtml(review.branch)}</strong><br><span dir="auto">${escapeHtml(review.text)}</span></div>`
  ).join('') || 'لم يتم اختيار رد بعد';
  copy.disabled = chosen.length === 0;
  return chosen;
}

function render() {
  list.innerHTML = reviews.map(review => {
    const state = saved[review.id];
    return `<details open><summary>${escapeHtml(review.name)} — ${escapeHtml(review.branch)}</summary>
      <div class="review-meta">${escapeHtml(review.date)}${review.updatedDate !== review.date ? ' · آخر تعديل ' + escapeHtml(review.updatedDate) : ''} · ${escapeHtml(review.stars)} نجوم</div>
      <div class="review-comment" dir="auto">${escapeHtml(review.comment)}</div>
      ${review.replies.map((reply, index) => {
        const active = state?.selected === index;
        const id = 'reply-' + review.id + '-' + index;
        return `<div class="model-row"><div class="viz-row">
          <button type="button" data-model="${index}" aria-pressed="${active}">${active ? 'مختار' : 'اختيار'}</button>
          <label for="${id}">${escapeHtml(review.replyLabels[index])}</label></div>
          <textarea id="${id}" data-model="${index}" dir="auto" rows="2">${escapeHtml(state?.edits?.[index] ?? reply)}</textarea></div>`;
      }).join('')}</details>`;
  }).join('');
  for (const [index, card] of Array.from(list.children).entries()) {
    card.dataset.review = reviews[index].id;
  }
  selection();
}

list.addEventListener('input', event => {
  const field = event.target.closest('textarea[data-model]');
  if (!field) return;
  const id = field.closest('details').dataset.review;
  const state = saved[id] ??= { edits: {} };
  state.edits[field.dataset.model] = field.value;
  selection();
  save();
});

list.addEventListener('click', event => {
  const button = event.target.closest('button[data-model]');
  if (!button) return;
  const card = button.closest('details');
  const state = saved[card.dataset.review] ??= { edits: {} };
  const model = Number(button.dataset.model);
  state.selected = state.selected === model ? null : model;
  for (const control of card.querySelectorAll('button[data-model]')) {
    const active = Number(control.dataset.model) === state.selected;
    control.setAttribute('aria-pressed', String(active));
    control.textContent = active ? 'مختار' : 'اختيار';
  }
  selection();
  save();
});

copy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(selection().map(review =>
      `${review.name} — ${review.branch}\n${review.text}`
    ).join('\n\n'));
    status.textContent = 'تم نسخ الردود المختارة بتعديلاتك';
  } catch {
    status.textContent = 'تعذر النسخ التلقائي. يمكنك نسخ النصوص من قائمة الردود المختارة';
  }
});

async function read(path) {
  const response = await fetch(endpoint + path, { headers: { apikey: publishableKey }, cache: 'no-store' });
  if (!response.ok) throw new Error('Could not read the review board');
  return response.json();
}

async function loadReviews() {
  refresh.disabled = true;
  try {
    const [rows, ranges] = await Promise.all([
      read('/review_board?select=id,review&order=position.asc,id.asc'),
      read('/review_board_metadata?select=date_from,date_to'),
    ]);
    const dateRange = ranges[0];
    reviews = rows.map(row => ({ ...row.review, id: row.id }));
    period.textContent = `${reviews.length} تقييم بانتظار الرد` + (dateRange
      ? ` · ${dateRange.date_from} إلى ${dateRange.date_to} بتوقيت الرياض` : '');
    render();
  } catch {
    period.textContent = 'تعذر تحديث القائمة. جرّب مرة ثانية';
  } finally {
    refresh.disabled = false;
  }
}
refresh.addEventListener('click', loadReviews);
loadReviews();
