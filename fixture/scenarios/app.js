(() => {
  const $ = id => document.getElementById(id);
  const records = [];
  let review = null, page = 0, pending = false, failed = false;
  const show = id => { for (const name of ['details','review','done']) $(name).hidden = name !== id; };
  const renderRecords = () => {
    $('count').textContent = `${records.length} records`;
    $('records').replaceChildren(...records.slice(page * 3, page * 3 + 3).map(record => {
      const li = document.createElement('li'); li.textContent = `${record.description} — ${record.amount}`; return li;
    }));
    $('page').textContent = `Page ${page + 1}`;
    $('page-prev').disabled = page === 0;
    $('page-next').disabled = (records.length === 4) || (page + 1) * 3 >= records.length;
  };
  const renderReview = () => { $('review-details').textContent = `${review.description} — ${review.amount}`; show('review'); };
  $('form').addEventListener('submit', event => {
    event.preventDefault();
    if ($('role').value !== 'editor') { $('notice').textContent = 'Only editors can create requests.'; return; }
    const description = $('description').value.trim(), raw = $('amount').value, amount = Number(raw);
    if (!description || !/^\d+(\.\d{1,2})?$/.test(raw) || amount < 0 || amount > 10000) {
      $('error').textContent = 'Enter a description and an amount from 0.01 to 10000.00 in cents.'; return;
    }
    $('error').textContent = ''; $('notice').textContent = '';
    review ||= {description, amount: amount.toFixed(2)}; renderReview();
  });
  $('direct').addEventListener('click', () => {
    if ($('role').value === 'editor') { $('form').requestSubmit(); return; }
    review ||= {description:'Request',amount:'1.00'}; renderReview();
  });
  $('back').addEventListener('click', () => show('details'));
  $('confirm').addEventListener('click', () => {
    pending = true; $('status').textContent = 'Pending…';
    const current = {...review};
    setTimeout(() => {
      pending = false;
      if ($('failure').checked) { failed = true; $('status').textContent = 'Request failed. Retry.'; $('confirm').disabled = true; $('retry').hidden = false; return; }
      records.push(current); $('confirmation').textContent = `${current.description} — ${current.amount}`;
      $('status').textContent = ''; show('done'); renderRecords();
    }, 200);
  });
  $('retry').addEventListener('click', () => { $('failure').checked = false; $('retry').hidden = true; });
  $('new').addEventListener('click', () => { review = null; $('form').reset(); $('failure').checked = false; show('details'); });
  $('page-prev').addEventListener('click', () => { if (page > 0) { page--; renderRecords(); } });
  $('page-next').addEventListener('click', () => { if ((page + 1) * 3 < records.length) { page++; renderRecords(); } });
  renderRecords();
})();
