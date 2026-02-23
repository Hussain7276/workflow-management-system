/* ============================================================
   WorkFlow Management — project-loader.js
   Handles: project display, task cards, template CRUD
   ============================================================ */

'use strict';

// ────────────────────────────────────────────────────────────
// CONFIG & CACHE
// ────────────────────────────────────────────────────────────

const WF_CONFIG = {
  dataUrl: 'project_template.json',
  toastDuration: 3500,
};

// In-memory cache so we only fetch once per page load
const _cache = {};

// ────────────────────────────────────────────────────────────
// DATA LOADING
// ────────────────────────────────────────────────────────────

/**
 * Fetch + cache the raw JSON data file.
 * @returns {Object|null}
 */
async function loadRawData() {
  if (_cache.raw) return _cache.raw;

  try {
    const res = await fetch(WF_CONFIG.dataUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    _cache.raw = await res.json();
    return _cache.raw;
  } catch (err) {
    console.error('[WF] Failed to load data:', err);
    showToast('Failed to load project data. Please refresh.', 'danger');
    return null;
  }
}

/**
 * Get single project data.
 * @returns {Object|null}
 */
async function loadProjectData() {
  const data = await loadRawData();
  return data ? (data.project ?? null) : null;
}

/**
 * Get templates array.
 * @returns {Array|null}
 */
async function loadTemplatesData() {
  const data = await loadRawData();
  return data ? (data.templates ?? []) : null;
}

// ────────────────────────────────────────────────────────────
// PROJECT DISPLAY
// ────────────────────────────────────────────────────────────

/**
 * Populate the individual project page (projects-1.html).
 */
async function displayProjectDetails() {
  showLoadingState('tasks-container');

  const project = await loadProjectData();
  if (!project) {
    showErrorState('tasks-container', 'Could not load project data.');
    return;
  }

  // Basic info elements — set only if element exists
  setEl('project-name',        project.name);
  setEl('project-description', project.description);
  setEl('project-owner',       project.owner?.name);
  setEl('project-owner-email', project.owner?.email);
  setEl('project-start-date',  formatDate(project.startDate));
  setEl('project-end-date',    formatDate(project.endDate));

  // Status badge
  const statusEl = document.getElementById('project-status');
  if (statusEl) {
    statusEl.textContent = project.status;
    statusEl.className   = `badge status-${slugify(project.status)}`;
  }

  // Progress
  const completedTasks = project.tasks.filter(t => t.status === 'Completed').length;
  const totalTasks     = project.tasks.length;
  const progress       = totalTasks ? Math.round((completedTasks / totalTasks) * 100) : 0;

  setEl('project-progress-text', `${completedTasks} / ${totalTasks} Tasks Completed`);

  const progressBar = document.getElementById('project-progress-bar');
  if (progressBar) {
    progressBar.style.width = `${progress}%`;
    if (progress === 100) progressBar.classList.add('prog-complete');
    else if (progress < 30) progressBar.classList.add('prog-danger');
    else if (progress < 70) progressBar.classList.add('prog-warn');
  }

  // Display tasks
  displayTasks(project.tasks);
}

// ────────────────────────────────────────────────────────────
// TASK RENDERING
// ────────────────────────────────────────────────────────────

/**
 * Render all task cards into #tasks-container.
 * @param {Array} tasks
 */
function displayTasks(tasks) {
  const container = document.getElementById('tasks-container');
  if (!container) return;

  if (!tasks || tasks.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <i class="fas fa-tasks"></i>
        <p>No tasks found for this project.</p>
      </div>`;
    return;
  }

  container.innerHTML = '';
  tasks.forEach(task => {
    const card = createTaskCard(task);
    container.appendChild(card);
  });
}

/**
 * Build a full task card DOM element.
 * @param {Object} task
 * @returns {HTMLElement}
 */
function createTaskCard(task) {
  const completedSubs = task.subtasks.filter(s => s.status === 'Completed').length;
  const totalSubs     = task.subtasks.length;
  const pct           = totalSubs ? Math.round((completedSubs / totalSubs) * 100) : 0;

  const card = document.createElement('div');
  card.className = 'task-card';
  card.dataset.taskId  = task.id;
  card.dataset.status  = task.status;

  card.innerHTML = `
    <div class="task-header">
      <div class="task-title-section">
        <h4 class="task-name">${esc(task.name)}</h4>
        <span class="badge status-${slugify(task.status)}">${esc(task.status)}</span>
      </div>
      <span class="badge priority-${task.priority.toLowerCase()}">${esc(task.priority)}</span>
    </div>

    <div class="task-meta">
      <div class="task-info">
        <span class="label"><i class="fas fa-user-circle mr-1"></i>Assignee</span>
        <span class="value">${esc(task.assignedTo?.name ?? '—')}</span>
      </div>
      <div class="task-info">
        <span class="label"><i class="fas fa-calendar-alt mr-1"></i>Deadline</span>
        <span class="value ${isOverdue(task.deadline) && task.status !== 'Completed' ? 'text-danger fw-bold' : ''}">
          ${formatDate(task.deadline)}
          ${isOverdue(task.deadline) && task.status !== 'Completed' ? '<span class="badge" style="background:#fce4ec;color:#dc3545;margin-left:4px;">Overdue</span>' : ''}
        </span>
      </div>
      <div class="task-info">
        <span class="label"><i class="fas fa-check-square mr-1"></i>Subtasks</span>
        <span class="value">${completedSubs} / ${totalSubs} done</span>
      </div>
    </div>

    ${totalSubs > 0 ? `
    <div class="progress-bar" title="${pct}% complete">
      <div class="progress-fill ${pct === 100 ? '' : pct < 30 ? 'prog-danger' : 'prog-warn'}"
           style="width:${pct}%"></div>
    </div>
    <div class="progress-label">${pct}% subtasks complete</div>` : ''}

    <div class="subtasks-section">
      <div class="subtasks-title">
        <i class="fas fa-list-ul mr-1"></i>Subtasks
        ${totalSubs === 0 ? '<span style="font-weight:400;text-transform:none;font-size:.78rem;color:#ccc;"> — none added</span>' : ''}
      </div>
      <div class="subtasks-list" id="subtasks-${esc(task.id)}"></div>
    </div>
  `;

  // Append subtask items
  const subtaskList = card.querySelector(`#subtasks-${task.id}`);
  if (subtaskList) {
    task.subtasks.forEach(sub => {
      subtaskList.appendChild(createSubtaskItem(sub, task.id));
    });
  }

  return card;
}

/**
 * Build a single subtask row.
 * @param {Object} subtask
 * @param {string} taskId  — parent task id (for checkbox handler)
 * @returns {HTMLElement}
 */
function createSubtaskItem(subtask, taskId) {
  const done  = subtask.status === 'Completed';
  const overdue = isOverdue(subtask.deadline) && !done;

  const div = document.createElement('div');
  div.className = 'subtask-item';
  div.dataset.subtaskId = subtask.id;
  div.dataset.done      = done;

  div.innerHTML = `
    <div class="subtask-main">
      <div class="subtask-checkbox">
        <input type="checkbox"
               id="sub-${esc(subtask.id)}"
               ${done ? 'checked' : ''}
               onchange="onSubtaskToggle(this, '${esc(subtask.id)}', '${esc(taskId)}')">
        <label for="sub-${esc(subtask.id)}" class="${done ? 'completed' : ''}">
          ${esc(subtask.name)}
        </label>
      </div>
      <span class="badge status-${slugify(subtask.status)}">${esc(subtask.status)}</span>
    </div>
    <div class="subtask-meta">
      <span><i class="fas fa-user"></i>${esc(subtask.assignedTo?.name ?? '—')}</span>
      <span class="${overdue ? 'text-danger' : ''}"><i class="fas fa-calendar-alt"></i>${formatDate(subtask.deadline)}${overdue ? ' ⚠' : ''}</span>
    </div>
  `;

  return div;
}

/**
 * Called when a subtask checkbox is toggled.
 * Updates the label style and status badge visually.
 * In a real app this would also POST to a backend.
 */
function onSubtaskToggle(checkbox, subtaskId, taskId) {
  const row    = checkbox.closest('.subtask-item');
  const label  = checkbox.nextElementSibling;
  const badge  = row.querySelector('.badge');
  const isDone = checkbox.checked;

  // Update label style
  label.classList.toggle('completed', isDone);

  // Update badge
  if (badge) {
    badge.textContent  = isDone ? 'Completed' : 'Pending';
    badge.className    = `badge status-${isDone ? 'completed' : 'pending'}`;
  }

  // Update data attribute for CSS
  row.dataset.done = isDone;

  // Update progress bar on parent card
  updateTaskCardProgress(taskId);

  showToast(isDone ? `Subtask marked complete ✓` : `Subtask marked incomplete`, isDone ? 'success' : 'info');
}

/**
 * Recalculate and re-render progress bar for a task card after subtask toggle.
 */
function updateTaskCardProgress(taskId) {
  const card       = document.querySelector(`.task-card[data-task-id="${taskId}"]`);
  if (!card) return;

  const checkboxes = card.querySelectorAll('.subtask-checkbox input[type="checkbox"]');
  const total      = checkboxes.length;
  const done       = [...checkboxes].filter(c => c.checked).length;
  const pct        = total ? Math.round((done / total) * 100) : 0;

  const fill  = card.querySelector('.progress-fill');
  const label = card.querySelector('.progress-label');
  const info  = card.querySelector('.task-info .value:last-child');

  if (fill)  fill.style.width = `${pct}%`;
  if (label) label.textContent = `${pct}% subtasks complete`;
}

// ────────────────────────────────────────────────────────────
// PROJECT LIST (projects.html grid)
// ────────────────────────────────────────────────────────────

/**
 * Populate the projects grid on projects.html.
 * Supports single project object or array.
 */
async function displayAllProjects() {
  const grid = document.getElementById('projects-grid');
  if (!grid) return;

  showLoadingState(grid);

  const data = await loadProjectData();
  if (!data) { showErrorState(grid, 'Could not load projects.'); return; }

  // Support both single project and arrays
  const projects = Array.isArray(data) ? data : [data];

  grid.innerHTML = '';
  if (projects.length === 0) {
    grid.innerHTML = `<div class="empty-state"><i class="fas fa-folder-open"></i><p>No projects found.</p></div>`;
    return;
  }

  projects.forEach(p => grid.appendChild(createProjectCard(p)));
}

/**
 * Build a project summary card for the grid.
 */
function createProjectCard(project) {
  const done     = project.tasks.filter(t => t.status === 'Completed').length;
  const total    = project.tasks.length;
  const pct      = total ? Math.round((done / total) * 100) : 0;
  const overdue  = isOverdue(project.endDate) && project.status !== 'Completed';

  const card = document.createElement('div');
  card.className = 'project-card';
  card.dataset.projectId = project.id;

  card.innerHTML = `
    <div class="project-card-header">
      <h3>${esc(project.name)}</h3>
      <span class="badge status-${slugify(overdue ? 'Overdue' : project.status)}">${overdue ? 'Overdue' : esc(project.status)}</span>
    </div>
    <p class="project-description">${esc(project.description || '')}</p>
    <div class="project-meta">
      <div class="meta-item">
        <span class="label">Owner</span>
        <span class="value">${esc(project.owner?.name ?? '—')}</span>
      </div>
      <div class="meta-item">
        <span class="label">Start</span>
        <span class="value">${formatDate(project.startDate)}</span>
      </div>
      <div class="meta-item">
        <span class="label">Due</span>
        <span class="value ${overdue ? 'text-danger' : ''}">${formatDate(project.endDate)}</span>
      </div>
      <div class="meta-item">
        <span class="label">Tasks</span>
        <span class="value">${done} / ${total} completed</span>
      </div>
    </div>
    <div class="progress-bar">
      <div class="progress-fill ${pct === 100 ? '' : pct < 30 ? 'prog-danger' : 'prog-warn'}"
           style="width:${pct}%"></div>
    </div>
    <div class="progress-label">${pct}% complete</div>
    <div class="project-actions">
      <a href="projects-1.html?id=${esc(project.id)}" class="btn btn-primary">
        <i class="fas fa-arrow-right"></i> View Details
      </a>
    </div>
  `;

  return card;
}

// ────────────────────────────────────────────────────────────
// TEMPLATES DISPLAY
// ────────────────────────────────────────────────────────────

async function displayAllTemplates() {
  const templates = await loadTemplatesData();
  if (!templates) return;

  displayTemplatesGrid(templates);
  displayTemplatesList(templates);
}

function displayTemplatesGrid(templates) {
  const grid = document.querySelector('.template-grid');
  if (!grid) return;

  if (templates.length === 0) {
    grid.innerHTML = `<div class="empty-state"><i class="fas fa-copy"></i><p>No templates yet.</p></div>`;
    return;
  }

  grid.innerHTML = '';
  templates.forEach(t => grid.appendChild(createTemplateCard(t)));
}

function createTemplateCard(template) {
  const card = document.createElement('div');
  card.className = `tpl-card tpl-${(template.category || '').toLowerCase().replace(/\s+/g, '-')}`;
  card.dataset.templateId = template.id;
  card.style.borderTopColor = template.color || '#28a745';

  card.innerHTML = `
    <div class="tpl-icon" style="background:${hexToLight(template.color)}; color:${template.color};">
      <i class="${template.icon || 'fas fa-file-alt'}"></i>
    </div>
    <div class="tpl-name">${esc(template.name)}</div>
    <div class="tpl-tasks">
      <span class="badge-tasks">${template.taskCount ?? 0} tasks</span>
      <br>${esc(template.description || '')}
    </div>
    <div class="tpl-actions">
      <button class="btn btn-xs btn-outline-success" onclick="viewTemplateDetails('${esc(template.id)}')">
        <i class="fas fa-eye"></i> View
      </button>
      <button class="btn btn-xs btn-outline-primary" onclick="editTemplate('${esc(template.id)}')">
        <i class="fas fa-edit"></i> Edit
      </button>
      <button class="btn btn-xs btn-outline-danger" onclick="deleteTemplate('${esc(template.id)}')">
        <i class="fas fa-trash"></i>
      </button>
    </div>
  `;

  return card;
}

function displayTemplatesList(templates) {
  const tbody = document.querySelector('#listView tbody');
  if (!tbody) return;

  if (templates.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted py-4">No templates found.</td></tr>`;
    return;
  }

  tbody.innerHTML = '';
  templates.forEach((t, i) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td class="text-muted">${i + 1}</td>
      <td>
        <i class="${t.icon || 'fas fa-file-alt'} mr-2" style="color:${t.color}"></i>
        <strong>${esc(t.name)}</strong>
      </td>
      <td><span class="badge" style="background:${hexToLight(t.color)};color:${t.color};">${esc(t.category)}</span></td>
      <td>${t.taskCount ?? 0}</td>
      <td>${formatDate(t.lastModified)}</td>
      <td>
        <button class="btn btn-xs btn-outline-success mr-1" onclick="useTemplate('${esc(t.id)}')">
          <i class="fas fa-play"></i> Use
        </button>
        <button class="btn btn-xs btn-outline-primary mr-1" onclick="editTemplate('${esc(t.id)}')">
          <i class="fas fa-edit"></i>
        </button>
        <button class="btn btn-xs btn-outline-danger" onclick="deleteTemplate('${esc(t.id)}')">
          <i class="fas fa-trash"></i>
        </button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

// ────────────────────────────────────────────────────────────
// TEMPLATE INTERACTION
// ────────────────────────────────────────────────────────────

async function viewTemplateDetails(templateId) {
  const templates = await loadTemplatesData();
  const template  = templates?.find(t => t.id === templateId);

  if (!template) {
    showToast('Template not found.', 'danger');
    return;
  }

  const modal = document.getElementById('templateDetailModal');
  if (!modal) return;

  // Title
  const titleEl = modal.querySelector('.modal-title');
  if (titleEl) titleEl.innerHTML = `<i class="${template.icon || 'fas fa-copy'} mr-2"></i>${esc(template.name)}`;

  // Meta info
  const metaEl = modal.querySelector('.tpl-modal-meta');
  if (metaEl) {
    metaEl.innerHTML = `Category: <strong>${esc(template.category)}</strong> &nbsp;|&nbsp; Tasks: <strong>${template.taskCount ?? 0}</strong>`;
  }

  // Tasks table
  const tbody = modal.querySelector('tbody');
  if (tbody) {
    tbody.innerHTML = '';

    if (!template.tasks || template.tasks.length === 0) {
      tbody.innerHTML = `<tr><td colspan="4" class="text-center text-muted">No tasks in this template.</td></tr>`;
    } else {
      template.tasks.forEach((task, i) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>${i + 1}</td>
          <td>${esc(task.name)}</td>
          <td>${esc(task.defaultAssignee || '—')}</td>
          <td>
            <button class="btn btn-xs btn-outline-primary mr-1"
                    onclick="editTemplateTask('${esc(template.id)}', '${esc(task.id)}')">
              <i class="fas fa-edit"></i>
            </button>
            <button class="btn btn-xs btn-outline-danger"
                    onclick="deleteTemplateTask('${esc(template.id)}', '${esc(task.id)}')">
              <i class="fas fa-trash"></i>
            </button>
          </td>
        `;
        tbody.appendChild(tr);
      });
    }
  }

  if (typeof $ !== 'undefined') $('#templateDetailModal').modal('show');
}

async function useTemplate(templateId) {
  const templates = await loadTemplatesData();
  const template  = templates?.find(t => t.id === templateId);

  if (!template) {
    showToast('Template not found.', 'danger');
    return;
  }

  // Pre-fill project name in the create modal
  const nameInput = document.querySelector('#addProjectModal input[type="text"]');
  if (nameInput) nameInput.value = template.name;

  // Store for later use
  window.selectedTemplate = template;

  // Switch modals
  if (typeof $ !== 'undefined') {
    $('#templateModal').modal('hide');
    setTimeout(() => $('#addProjectModal').modal('show'), 300);
  }

  showToast(`Template "${template.name}" selected.`, 'info');
}

function editTemplate(templateId) {
  // In a real app: open an edit modal pre-filled with template data.
  // For now we show a toast directing the user.
  showToast(`Edit template: ${templateId} — open modal to edit.`, 'info');
  console.log('[WF] Edit template:', templateId);
}

function deleteTemplate(templateId) {
  if (!confirm('Are you sure you want to delete this template? This cannot be undone.')) return;

  // Remove from DOM (grid + list)
  document.querySelectorAll(`[data-template-id="${templateId}"]`).forEach(el => {
    el.style.animation = 'none';
    el.style.opacity   = '0';
    el.style.transform = 'scale(.9)';
    setTimeout(() => el.remove(), 200);
  });

  showToast('Template deleted.', 'danger');
  console.log('[WF] Deleted template:', templateId);
}

function editTemplateTask(templateId, taskId) {
  showToast('Edit task panel coming soon.', 'info');
  console.log('[WF] Edit task:', taskId, 'in template:', templateId);
}

function deleteTemplateTask(templateId, taskId) {
  if (!confirm('Delete this task from the template?')) return;

  const btn  = document.querySelector(
    `button[onclick="deleteTemplateTask('${templateId}', '${taskId}')"]`
  );
  const row  = btn?.closest('tr');
  if (row) row.remove();

  showToast('Task removed from template.', 'danger');
  console.log('[WF] Deleted task:', taskId, 'from template:', templateId);
}

// ────────────────────────────────────────────────────────────
// SEARCH
// ────────────────────────────────────────────────────────────

function searchTemplates(query) {
  const q = query.toLowerCase().trim();

  // Grid cards
  document.querySelectorAll('.tpl-card').forEach(card => {
    const name = card.querySelector('.tpl-name')?.textContent.toLowerCase() ?? '';
    const desc = card.querySelector('.tpl-tasks')?.textContent.toLowerCase() ?? '';
    card.style.display = (!q || name.includes(q) || desc.includes(q)) ? '' : 'none';
  });

  // List rows
  document.querySelectorAll('#listView tbody tr').forEach(row => {
    row.style.display = (!q || row.textContent.toLowerCase().includes(q)) ? '' : 'none';
  });
}

// ────────────────────────────────────────────────────────────
// UI HELPERS
// ────────────────────────────────────────────────────────────

/**
 * Show a loading spinner inside a container (accepts id string or element).
 */
function showLoadingState(target) {
  const el = typeof target === 'string' ? document.getElementById(target) : target;
  if (!el) return;
  el.innerHTML = `
    <div class="loading-state">
      <div class="loading-spinner"></div>
      <p>Loading…</p>
    </div>`;
}

/**
 * Show an error message inside a container.
 */
function showErrorState(target, msg) {
  const el = typeof target === 'string' ? document.getElementById(target) : target;
  if (!el) return;
  el.innerHTML = `
    <div class="alert-box alert-danger">
      <i class="fas fa-exclamation-triangle"></i>
      <span>${esc(msg)}</span>
    </div>`;
}

/**
 * Display a brief toast notification.
 * @param {string} msg
 * @param {'success'|'danger'|'info'|'warning'} type
 */
function showToast(msg, type = 'success') {
  const icons = { success: 'check-circle', danger: 'times-circle', info: 'info-circle', warning: 'exclamation-triangle' };
  const icon  = icons[type] || 'info-circle';

  const toast = document.createElement('div');
  toast.className = `wf-toast toast-${type}`;
  toast.innerHTML = `<i class="fas fa-${icon}"></i> ${esc(String(msg))}`;
  document.body.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity   = '0';
    toast.style.transform = 'translateY(12px)';
    toast.style.transition = '.35s ease';
    setTimeout(() => toast.remove(), 400);
  }, WF_CONFIG.toastDuration);
}

// ────────────────────────────────────────────────────────────
// UTILITY FUNCTIONS
// ────────────────────────────────────────────────────────────

/**
 * Format a date string to "Jan 1, 2026" format.
 * @param {string} dateStr
 * @returns {string}
 */
function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d)) return dateStr;
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

/**
 * Check if a date string is in the past.
 * @param {string} dateStr
 * @returns {boolean}
 */
function isOverdue(dateStr) {
  if (!dateStr) return false;
  return new Date(dateStr) < new Date();
}

/**
 * Convert a string to a CSS-class-safe slug (e.g. "In Progress" → "in-progress").
 * @param {string} str
 * @returns {string}
 */
function slugify(str) {
  return String(str || '').toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
}

/**
 * HTML-escape a value to prevent XSS.
 * @param {*} val
 * @returns {string}
 */
function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Set text content of an element by ID (safe no-op if missing).
 * @param {string} id
 * @param {string} text
 */
function setEl(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text ?? '';
}

/**
 * Convert a hex colour to a very light tint (for icon backgrounds).
 * Falls back to #e8f5e9 if colour is invalid.
 * @param {string} hex
 * @returns {string}
 */
function hexToLight(hex) {
  try {
    const h = hex?.replace('#', '') ?? '';
    if (h.length !== 6) return '#e8f5e9';
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    // Mix with white at 88%
    const lr = Math.round(r * 0.12 + 255 * 0.88);
    const lg = Math.round(g * 0.12 + 255 * 0.88);
    const lb = Math.round(b * 0.12 + 255 * 0.88);
    return `rgb(${lr},${lg},${lb})`;
  } catch {
    return '#e8f5e9';
  }
}

// ────────────────────────────────────────────────────────────
// PAGE INITIALISATION
// ────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  const path = window.location.pathname;

  if (path.includes('projects-1.html')) {
    // ── Individual project detail page ──
    displayProjectDetails();

  } else if (path.includes('projects.html')) {
    // ── Projects list/grid page ──
    if (document.getElementById('projects-grid')) {
      displayAllProjects();
    }

  } else if (path.includes('templates.html')) {
    // ── Templates page ──
    displayAllTemplates();

    // Wire search input
    const searchInput = document.querySelector('input[placeholder*="Search"]');
    if (searchInput) {
      searchInput.addEventListener('input', e => searchTemplates(e.target.value));
    }
  }
});
