const endpoint = 'https://wdcfgwksswmhwvhdbscc.supabase.co/rest/v1';
const publishableKey = 'sb_publishable_mCCAuc7CD2yc2Hq12VT81w_0SAhj7mK';
const sharedStatus = document.querySelector('#shared-status');
const shared = new Map();
const pending = new Map();
const editing = new Map();
let realtimeConnected = false;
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
    const model = shared.get(review.id)?.model_index;
    return Number.isInteger(model) && model >= 0 && model < review.replies.length
      ? [{ ...review, text: shared.get(review.id).selected_text ?? review.replies[model] }]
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
        const active = shared.get(review.id)?.model_index === index;
        const id = 'reply-' + review.id + '-' + index;
        return `<div class="model-row"><div class="viz-row">
          <button type="button" data-model="${index}" aria-pressed="${active}">${active ? 'مختار للجميع' : 'اختيار'}</button>
          <label for="${id}">${escapeHtml(review.replyLabels[index])}</label></div>
          <textarea id="${id}" data-model="${index}" dir="auto" rows="2">${escapeHtml((active ? shared.get(review.id).selected_text ?? reply : state?.edits?.[index] ?? reply))}</textarea></div>`;
      }).join('')}</details>`;
  }).join('');
  for (const [index, card] of Array.from(list.children).entries()) {
    card.dataset.review = reviews[index].id;
  }
  selection();
}

function showShared(row) {
  if ((shared.get(row.review_id)?.revision ?? 0) >= row.revision) return;
  shared.set(row.review_id, row);
  syncCard(row.review_id);
  selection();
}

function syncCard(id) {
  const card = list.querySelector(`[data-review="${id}"]`);
  const review = reviews.find(item => item.id === id);
  if (!card || !review) return;
  const row = shared.get(id);
  for (const control of card.querySelectorAll('button[data-model]')) {
    const index = Number(control.dataset.model);
    const active = row?.model_index === index;
    control.setAttribute('aria-pressed', String(active));
    control.textContent = active ? 'مختار للجميع' : 'اختيار';
    const field = card.querySelector(`textarea[data-model="${index}"]`);
    const next = active
      ? row.selected_text ?? review.replies[index]
      : saved[id]?.edits?.[index] ?? review.replies[index];
    if (field !== document.activeElement && field.value !== next) field.value = next;
  }
}

async function writeShared(path, method, body, prefer) {
  const response = await fetch(endpoint + path, {
    method,
    headers: { apikey: publishableKey, 'Content-Type': 'application/json', Prefer: prefer },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error('Could not save shared selection');
  return response.json();
}

async function saveEdit(id, edit) {
  if (editing.get(id) !== edit || pending.has(id)) return;
  let finish;
  edit.done = new Promise(resolve => { finish = resolve; });
  pending.set(id, edit);
  let nextRevision = edit.revision;
  try {
    const [row] = await writeShared(
      `/review_board_selection?review_id=eq.${id}&model_index=eq.${edit.index}&revision=eq.${edit.revision}`,
      'PATCH', { selected_text: edit.text }, 'return=representation'
    );
    if (row) {
      nextRevision = row.revision;
      showShared(row);
      sharedStatus.textContent = 'تم حفظ التعديل المشترك';
    } else {
      await readShared();
      sharedStatus.textContent = 'تغيّر الرد في صفحة أخرى. بقي نصك محفوظا في متصفحك';
    }
  } catch {
    sharedStatus.textContent = 'تعذر حفظ التعديل المشترك. بقي نصك محفوظا في متصفحك';
  } finally {
    pending.delete(id);
    finish();
    const latest = editing.get(id);
    if (latest === edit) editing.delete(id);
    else if (latest) {
      if (latest.revision === edit.revision) latest.revision = nextRevision;
      clearTimeout(latest.timer);
      latest.timer = setTimeout(() => saveEdit(id, latest), 300);
    }
    syncCard(id);
  }
}

list.addEventListener('input', event => {
  const field = event.target.closest('textarea[data-model]');
  if (!field) return;
  const id = field.closest('details').dataset.review;
  const state = saved[id] ??= { edits: {} };
  state.edits[field.dataset.model] = field.value;
  save();
  const index = Number(field.dataset.model);
  const row = shared.get(id);
  if (row?.model_index !== index) return;
  clearTimeout(editing.get(id)?.timer);
  const edit = { index, text: field.value, revision: row.revision };
  editing.set(id, edit);
  edit.timer = setTimeout(() => saveEdit(id, edit), 300);
});

list.addEventListener('focusout', event => {
  const field = event.target.closest('textarea[data-model]');
  if (!field) return;
  const id = field.closest('details').dataset.review;
  const edit = editing.get(id);
  if (edit) {
    clearTimeout(edit.timer);
    void saveEdit(id, edit);
  } else {
    queueMicrotask(() => syncCard(id));
  }
});

list.addEventListener('click', async event => {
  const button = event.target.closest('button[data-model]');
  if (!button) return;
  const card = button.closest('details');
  const id = card.dataset.review;
  const inFlight = pending.get(id);
  if (inFlight?.done) await inFlight.done;
  if (pending.has(id)) return;
  const model = Number(button.dataset.model);
  const selectedModel = shared.get(id)?.model_index === model ? null : model;
  const field = card.querySelector(`textarea[data-model="${model}"]`);
  const operation = {};
  pending.set(id, operation);
  const controls = card.querySelectorAll('button[data-model]');
  controls.forEach(control => { control.disabled = true; });
  try {
    const fields = { model_index: selectedModel, selected_text: selectedModel === null ? null : field.value };
    const update = () => writeShared(`/review_board_selection?review_id=eq.${id}`, 'PATCH', fields, 'return=representation');
    let [row] = await update();
    if (!row) {
      [row] = await writeShared('/review_board_selection?on_conflict=review_id', 'POST', {
        review_id: id, ...fields,
      }, 'resolution=ignore-duplicates,return=representation');
      if (!row) [row] = await update();
    }
    if (!row) throw new Error('Shared selection was not saved');
    showShared(row);
    sharedStatus.textContent = selectedModel === null ? 'أُلغي الاختيار للجميع' : 'ظهر الاختيار للجميع';
  } catch {
    sharedStatus.textContent = 'تعذر تغيير الاختيار المشترك. جرّب مرة ثانية';
  } finally {
    if (pending.get(id) === operation) pending.delete(id);
    const edit = editing.get(id);
    if (edit) void saveEdit(id, edit);
    controls.forEach(control => { control.disabled = false; });
  }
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
    await readShared().catch(() => {
      sharedStatus.textContent = 'المزامنة غير متاحة حاليا. يمكنك قراءة التقييمات والنماذج';
    });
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
async function readShared() {
  for (const row of await read('/review_board_selection?select=review_id,model_index,selected_text,revision')) {
    showShared(row);
  }
}

async function connectRealtime() {
  try {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/+esm');
    const client = createClient(endpoint.replace('/rest/v1', ''), publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    client.channel('shared-review-selections')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'review_board_selection' },
        event => { if (event.new?.review_id) showShared(event.new); })
      .subscribe(state => {
        realtimeConnected = state === 'SUBSCRIBED';
        if (realtimeConnected) void readShared().catch(() => {});
      });
  } catch {}
}

refresh.addEventListener('click', loadReviews);
loadReviews();
connectRealtime();
setInterval(() => {
  if (!realtimeConnected) void readShared().catch(() => {});
}, 2000);
