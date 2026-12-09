// Local-only interactions for the Northwind Billing demo. No network, forms or navigation.
(function () {
  'use strict';

  var invoices = Array.prototype.slice.call(document.querySelectorAll('#invoice-list .invoice'));
  var filterButtons = Array.prototype.slice.call(document.querySelectorAll('[data-filter]'));
  var emptyState = document.getElementById('empty-state');
  var detailPanel = document.getElementById('detail-panel');
  var detailTitle = document.getElementById('detail-title');
  var detailBody = document.getElementById('detail-body');
  var syncError = document.getElementById('sync-error');
  var syncStatus = document.getElementById('sync-status');
  var failNextRefresh = true;

  function applyFilter(name) {
    var shown = 0;
    filterButtons.forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.getAttribute('data-filter') === name));
    });
    invoices.forEach(function (row) {
      var match = name === 'all' || row.getAttribute('data-status') === name;
      row.hidden = !match;
      if (match) shown += 1;
    });
    emptyState.hidden = shown !== 0;
  }

  filterButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      applyFilter(button.getAttribute('data-filter'));
    });
  });

  document.getElementById('clear-filter').addEventListener('click', function () {
    applyFilter('all');
  });

  Array.prototype.slice.call(document.querySelectorAll('[data-details]')).forEach(function (button) {
    button.addEventListener('click', function () {
      var row = button.closest('.invoice');
      var ref = 'INV-' + button.getAttribute('data-details');
      detailTitle.textContent = 'Invoice ' + ref;
      detailBody.textContent =
        row.getAttribute('data-customer') + ' - status: ' + row.getAttribute('data-status') + '.';
      detailPanel.hidden = false;
    });
  });

  document.getElementById('close-details').addEventListener('click', function () {
    detailPanel.hidden = true;
  });

  document.getElementById('refresh-btn').addEventListener('click', function () {
    if (failNextRefresh) {
      syncError.hidden = false;
      syncStatus.textContent = 'Refresh failed.';
    } else {
      syncStatus.textContent = 'Up to date.';
    }
  });

  document.getElementById('retry-btn').addEventListener('click', function () {
    failNextRefresh = false;
    syncError.hidden = true;
    syncStatus.textContent = 'Up to date.';
  });

  if (document.body.hasAttribute('data-console-note')) {
    console.error('Telemetry flush skipped: metrics queue unavailable');
  }
})();
