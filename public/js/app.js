document.addEventListener('DOMContentLoaded', () => {
  setupModals();
  setupChiliCalculator();
  setupFinishedGoodsCalculator();
  setupCSVImport();
  setupConfirmDelete();
});

/**
 * Setup modal display handlers.
 * Triggered by buttons with data-modal="modal-id"
 */
function setupModals() {
  const modalTriggers = document.querySelectorAll('[data-open-modal]');
  modalTriggers.forEach(trigger => {
    trigger.addEventListener('click', () => {
      const modalId = trigger.getAttribute('data-open-modal');
      const modal = document.getElementById(modalId);
      if (modal) {
        modal.style.display = 'flex';
      }
    });
  });

  const modalCloses = document.querySelectorAll('[data-close-modal]');
  modalCloses.forEach(close => {
    close.addEventListener('click', () => {
      const modalId = close.getAttribute('data-close-modal');
      const modal = document.getElementById(modalId);
      if (modal) {
        modal.style.display = 'none';
      }
    });
  });

  // Close when clicking outside the modal content
  window.addEventListener('click', (e) => {
    if (e.target.classList.contains('modal-overlay')) {
      e.target.style.display = 'none';
    }
  });
}

/**
 * Real-time Chili quantity calculator for Inventory Stocktakes.
 * Formula:
 * Phi trắng dồn × 130 + Phi trắng chưa dồn × 100 + Phi tròn dồn × 105 + Phi tròn chưa dồn × 80 + Phi xanh đỏ dồn × 120 + Phi xanh đỏ chưa dồn × 100
 */
function setupChiliCalculator() {
  const inputs = {
    'phi_trang_don': 130,
    'phi_trang_chua_don': 100,
    'phi_tron_don': 105,
    'phi_tron_chua_don': 80,
    'phi_xanh_do_don': 120,
    'phi_xanh_do_chua_don': 100
  };

  const calculateTotal = () => {
    let total = 0;
    let hasInputs = false;
    
    for (const [id, factor] of Object.entries(inputs)) {
      const el = document.getElementById(id);
      if (el) {
        hasInputs = true;
        const val = parseFloat(el.value) || 0;
        total += val * factor;
      }
    }

    const displayEl = document.getElementById('chili_calc_total');
    if (displayEl && hasInputs) {
      displayEl.textContent = total.toLocaleString('vi-VN') + ' kg';
    }
  };

  // Attach event listeners to all input elements
  for (const id of Object.keys(inputs)) {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', calculateTotal);
    }
  }

  // Initial call
  calculateTotal();
}

/**
 * Real-time Finished Goods volume converter (to 5L).
 * Conversion factors:
 * Can 5L = 1.0
 * Chai 500ml = 0.1
 * Can 1.5L = 0.3
 */
function setupFinishedGoodsCalculator() {
  const inputs = {
    'prod_can_5l': 1.0,
    'prod_chai_500ml': 0.1,
    'prod_can_1_5l': 0.3
  };

  const calculateTotal = () => {
    let total5L = 0;
    let hasInputs = false;

    for (const [id, factor] of Object.entries(inputs)) {
      const el = document.getElementById(id);
      if (el) {
        hasInputs = true;
        const qty = parseInt(el.value) || 0;
        total5L += qty * factor;
      }
    }

    const displayEl = document.getElementById('fg_calc_total');
    if (displayEl && hasInputs) {
      displayEl.textContent = total5L.toFixed(2) + ' L (5L Equivalent)';
    }
  };

  for (const id of Object.keys(inputs)) {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', calculateTotal);
    }
  }

  calculateTotal();
}

/**
 * Handle CSV import file selection UI enhancements.
 */
function setupCSVImport() {
  const boxes = document.querySelectorAll('.csv-import-box');
  boxes.forEach(box => {
    const fileInput = box.querySelector('input[type="file"]');
    const textEl = box.querySelector('.csv-import-text');
    
    if (fileInput && textEl) {
      box.addEventListener('click', () => {
        fileInput.click();
      });

      fileInput.addEventListener('change', () => {
        if (fileInput.files.length > 0) {
          textEl.textContent = `Selected: ${fileInput.files[0].name}`;
          textEl.style.color = '#ff9800';
        }
      });

      // Drag and drop support
      box.addEventListener('dragover', (e) => {
        e.preventDefault();
        box.style.borderColor = '#ff9800';
      });

      box.addEventListener('dragleave', () => {
        box.style.borderColor = 'var(--border-color)';
      });

      box.addEventListener('drop', (e) => {
        e.preventDefault();
        box.style.borderColor = 'var(--border-color)';
        if (e.dataTransfer.files.length > 0) {
          fileInput.files = e.dataTransfer.files;
          textEl.textContent = `Selected: ${fileInput.files[0].name}`;
          textEl.style.color = '#ff9800';
        }
      });
    }
  });
}

/**
 * Safe delete confirmations
 */
function setupConfirmDelete() {
  const deleteForms = document.querySelectorAll('.confirm-delete-form');
  deleteForms.forEach(form => {
    form.addEventListener('submit', (e) => {
      const entity = form.getAttribute('data-entity') || 'this item';
      const confirmed = confirm(`Are you sure you want to delete ${entity}? This action cannot be undone.`);
      if (!confirmed) {
        e.preventDefault();
      }
    });
  });
}
