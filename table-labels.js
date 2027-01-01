
document.addEventListener('DOMContentLoaded', function () {
  document.querySelectorAll('.preview-wrap table').forEach(function (table) {
    var heads = Array.prototype.map.call(table.querySelectorAll('thead th'), function (th) { return th.textContent.trim(); });
    var body = table.tBodies[0];
    function label() {
      table.setAttribute('role', 'table');
      table.querySelector('thead').setAttribute('role', 'rowgroup');
      body.setAttribute('role', 'rowgroup');
      table.querySelectorAll('tr').forEach(function (tr) {
        tr.setAttribute('role', 'row');
        Array.prototype.forEach.call(tr.children, function (cell, i) {
          if (cell.tagName === 'TH') { cell.setAttribute('role', 'columnheader'); return; }
          cell.setAttribute('role', 'cell');
          if (!cell.hasAttribute('colspan') && heads[i] && cell.textContent !== '' && cell.getAttribute('data-label') !== heads[i]) cell.setAttribute('data-label', heads[i]);
        });
      });
    }
    new MutationObserver(label).observe(body, { childList: true });
    label();
  });
});
