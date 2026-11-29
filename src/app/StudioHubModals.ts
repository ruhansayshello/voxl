/**
 * StudioHubModals.ts — Project Hub Modal (Settings, Health Check, Backups & Recovery, Shortcuts)
 * and Interactive First-Project Tutorial Overlay for Voxl Studio.
 *
 * Keeps all project-management & beginner-onboarding surfaces consolidated inside one clean modal
 * so the main Studio top bar stays uncluttered.
 */

import { el } from '../engine';
import type { WorldProjectSettings } from '../engine/maker/WorldUndoHistory';
import type {
  AutoBackupSummary,
  ProjectValidationReport,
} from '../engine/maker/ProjectReliability';
import type { SavedVoxlGameSnapshot } from '../engine/maker/ProjectSaveStore';
import { parseAndRecoverJsonImport } from '../engine/maker/ProjectReliability';
import {
  searchStudioCommands,
  StudioCommandItem,
} from './StudioWorkspaceState';

export type ProjectHubTab = 'settings' | 'health' | 'backups' | 'shortcuts';

export interface ProjectHubHost {
  getProjectName(): string;
  setProjectName(name: string): void;
  getSettings(): WorldProjectSettings;
  updateSettings(patch: Partial<WorldProjectSettings>): void;
  runValidation(): ProjectValidationReport;
  repairAssets(): { repairedCount: number; summary: string[] };
  selectEntityAndFocus(entityId: string): void;
  getAutosaveSnapshot(): SavedVoxlGameSnapshot | null;
  restoreSnapshot(snapshot: SavedVoxlGameSnapshot, label: string): void;
  getBackups(): AutoBackupSummary[];
  restoreBackupById(backupId: string): void;
  createManualBackupNow(reason: string): void;
  importProjectSnapshot(snapshot: SavedVoxlGameSnapshot): boolean;
  openTutorial(): void;
  onStatus(msg: string): void;
}

const SHORTCUT_GROUPS: Array<{
  title: string;
  items: Array<{ keys: string; desc: string }>;
}> = [
  {
    title: 'Global & Project',
    items: [
      { keys: 'Ctrl + K', desc: 'Open Quick Command Palette (jump to objects, extensions, actions)' },
      { keys: 'Ctrl + S', desc: 'Quick Save current game locally' },
      { keys: 'Ctrl + Z / Ctrl + Y', desc: 'Undo / Redo in World, Terrain, Entity, or Scratch' },
      { keys: 'Ctrl + C / Ctrl + V', desc: 'Copy & Paste selected objects in World Editor' },
      { keys: 'Ctrl + D', desc: 'Duplicate selected object(s)' },
    ],
  },
  {
    title: 'World Editor',
    items: [
      { keys: 'G', desc: 'Toggle Move Model tool (drag across terrain/baseplate)' },
      { keys: 'R', desc: 'Rotate selected model 90°' },
      { keys: 'F', desc: 'Focus camera on selected model' },
      { keys: 'Shift + Click', desc: 'Multi-select objects in Scene Hierarchy' },
      { keys: 'Delete / Backspace', desc: 'Delete selected object(s)' },
    ],
  },
  {
    title: 'Terrain & Entity Makers',
    items: [
      { keys: '[ / ]', desc: 'Decrease / Increase Terrain brush radius' },
      { keys: 'Alt + Drag', desc: 'Carve voxels in Terrain Maker' },
      { keys: 'Shift + Drag', desc: 'Smooth terrain voxels' },
      { keys: 'X / Y / Z', desc: 'Toggle mirror symmetry in Entity Maker' },
    ],
  },
  {
    title: 'Play Mode',
    items: [
      { keys: 'W A S D', desc: 'Move character / Steer car relative to facing' },
      { keys: 'Space', desc: 'Jump / Boost / Trigger Space Scratch event' },
      { keys: 'E / F / Q', desc: 'Custom Scratch action keys' },
    ],
  },
];

function fmtTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

/**
 * Opens the unified Project Hub Modal (Settings / Health / Backups / Shortcuts).
 * Returns a close callback.
 */
export function openProjectHubModal(
  host: ProjectHubHost,
  initialTab: ProjectHubTab = 'settings',
  onClose?: () => void
): () => void {
  let activeTab: ProjectHubTab = initialTab;
  let importFeedback: { ok: boolean; title: string; detail: string; suggestion?: string } | null = null;
  let importText = '';

  const backdrop = el('div', {
    className: 'voxl-hub-backdrop',
    role: 'dialog',
    ariaLabel: 'Project Hub — Settings, Health, Backups & Shortcuts',
  });

  const close = () => {
    window.removeEventListener('keydown', onEsc);
    backdrop.remove();
    onClose?.();
  };

  const onEsc = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  window.addEventListener('keydown', onEsc);

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  const modal = el('div', { className: 'voxl-hub-modal' });
  backdrop.appendChild(modal);

  const render = () => {
    modal.replaceChildren();
    const report = host.runValidation();

    // Header
    modal.appendChild(
      el('div', { className: 'voxl-hub-head' }, [
        el('div', { className: 'voxl-hub-title-group' }, [
          el('h2', { className: 'voxl-hub-title' }, 'Project Hub'),
          el(
            'span',
            { className: 'voxl-hub-sub' },
            `${host.getProjectName()} · ${report.errorCount === 0 ? 'Healthy' : `${report.errorCount} issue(s)`}`
          ),
        ]),
        el('div', { className: 'voxl-hub-head-actions' }, [
          el(
            'button',
            {
              type: 'button',
              className: 'voxl-btn-small',
              onClick: () => {
                close();
                host.openTutorial();
              },
            },
            'Interactive Tutorial'
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'voxl-btn-small',
              ariaLabel: 'Close Project Hub',
              onClick: close,
            },
            'Close'
          ),
        ]),
      ])
    );

    // Tabs
    const tabs: Array<{ id: ProjectHubTab; label: string }> = [
      { id: 'settings', label: 'Project Settings' },
      {
        id: 'health',
        label:
          report.errorCount > 0
            ? `Health Check (${report.errorCount})`
            : report.warningCount > 0
              ? `Health Check (${report.warningCount})`
              : 'Health Check',
      },
      { id: 'backups', label: 'Backups & Recovery' },
      { id: 'shortcuts', label: 'Shortcuts' },
    ];

    modal.appendChild(
      el(
        'div',
        { className: 'voxl-hub-tabs', role: 'tablist' },
        tabs.map((t) =>
          el(
            'button',
            {
              type: 'button',
              role: 'tab',
              className: activeTab === t.id ? 'voxl-hub-tab active' : 'voxl-hub-tab',
              onClick: () => {
                activeTab = t.id;
                render();
              },
            },
            t.label
          )
        )
      )
    );

    // Body
    const body = el('div', { className: 'voxl-hub-body' });

    if (activeTab === 'settings') {
      const settings = host.getSettings();
      let draftName = host.getProjectName();

      const nameInput = el('input', {
        type: 'text',
        className: 'voxl-hub-input',
        value: draftName,
        ariaLabel: 'Project Name',
        onInput: (e) => {
          draftName = (e.target as HTMLInputElement).value;
        },
      }) as HTMLInputElement;
      nameInput.addEventListener('blur', () => {
        if (draftName.trim()) {
          host.setProjectName(draftName.trim());
          render();
        }
      });

      const gravityInput = el('input', {
        type: 'range',
        min: '8',
        max: '48',
        step: '1',
        value: String(settings.gravity),
        className: 'voxl-hub-range',
        ariaLabel: 'World Gravity',
        onInput: (e) => {
          const val = Number((e.target as HTMLInputElement).value);
          host.updateSettings({ gravity: val });
          gravReadout.textContent = `${val} m/s²`;
        },
      });
      const gravReadout = el('span', { className: 'voxl-hub-mono' }, `${settings.gravity} m/s²`);

      const timeSelect = el(
        'select',
        {
          className: 'voxl-hub-select',
          ariaLabel: 'World Lighting Preset',
          onChange: (e) => {
            host.updateSettings({
              timeOfDay: (e.target as HTMLSelectElement).value as WorldProjectSettings['timeOfDay'],
            });
            render();
          },
        },
        [
          el('option', { value: 'day', selected: settings.timeOfDay === 'day' }, 'Bright Daylight'),
          el('option', { value: 'sunset', selected: settings.timeOfDay === 'sunset' }, 'Golden Sunset'),
          el('option', { value: 'night', selected: settings.timeOfDay === 'night' }, 'Midnight Neon'),
        ]
      );

      const autosaveCheck = el('input', {
        type: 'checkbox',
        checked: settings.autosaveEnabled,
        onChange: (e) => {
          host.updateSettings({ autosaveEnabled: (e.target as HTMLInputElement).checked });
          render();
        },
      });

      const intervalSelect = el(
        'select',
        {
          className: 'voxl-hub-select',
          ariaLabel: 'Autosave Interval',
          onChange: (e) => {
            host.updateSettings({
              autosaveIntervalSec: Number((e.target as HTMLSelectElement).value),
            });
          },
        },
        [
          el('option', { value: '15', selected: settings.autosaveIntervalSec === 15 }, 'Every 15 seconds'),
          el('option', { value: '30', selected: settings.autosaveIntervalSec === 30 }, 'Every 30 seconds'),
          el('option', { value: '60', selected: settings.autosaveIntervalSec === 60 }, 'Every 60 seconds'),
        ]
      );

      const gridCheck = el('input', {
        type: 'checkbox',
        checked: settings.showGridOnBaseplate,
        onChange: (e) => {
          host.updateSettings({ showGridOnBaseplate: (e.target as HTMLInputElement).checked });
          render();
        },
      });

      body.appendChild(
        el('div', { className: 'voxl-hub-grid' }, [
          el('div', { className: 'voxl-hub-section' }, [
            el('h3', { className: 'voxl-hub-section-title' }, 'General'),
            el('label', { className: 'voxl-hub-field' }, [
              el('span', {}, 'Project Title'),
              el('div', { className: 'voxl-hub-inline' }, [
                nameInput,
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'voxl-btn-small amber',
                    onClick: () => {
                      if (draftName.trim()) {
                        host.setProjectName(draftName.trim());
                        host.onStatus(`Renamed project to "${draftName.trim()}".`);
                        render();
                      }
                    },
                  },
                  'Apply'
                ),
              ]),
            ]),
            el('label', { className: 'voxl-hub-field' }, [
              el('span', {}, 'Atmosphere & Lighting'),
              timeSelect,
            ]),
            el('label', { className: 'voxl-hub-field' }, [
              el('div', { className: 'voxl-hub-label-row' }, [
                el('span', {}, 'World Gravity'),
                gravReadout,
              ]),
              gravityInput,
            ]),
          ]),
          el('div', { className: 'voxl-hub-section' }, [
            el('h3', { className: 'voxl-hub-section-title' }, 'Editor & Safety'),
            el('label', { className: 'voxl-hub-check' }, [
              autosaveCheck,
              el('span', {}, 'Enable Automatic Background Autosave & Crash Recovery'),
            ]),
            el('label', { className: 'voxl-hub-field' }, [
              el('span', {}, 'Autosave Frequency'),
              intervalSelect,
            ]),
            el('label', { className: 'voxl-hub-check' }, [
              gridCheck,
              el('span', {}, 'Show 32×32 Studio Grid Overlay on Baseplate'),
            ]),
          ]),
        ])
      );
    } else if (activeTab === 'health') {
      const hasAutoFix = report.issues.some((i) => i.autoFixable);
      body.appendChild(
        el('div', { className: 'voxl-hub-health-bar' }, [
          el('div', { className: 'voxl-hub-health-summary' }, [
            el(
              'strong',
              {
                className:
                  report.errorCount === 0 ? 'voxl-health-ok' : 'voxl-health-err',
              },
              report.errorCount === 0
                ? 'Project Validation Passed'
                : `${report.errorCount} Error(s) Found`
            ),
            el(
              'span',
              { className: 'voxl-hub-muted' },
              `${report.warningCount} warning(s) · ${report.missingModelIds.length} missing asset(s) · ${report.brokenEntityRefs.length} broken script ref(s)`
            ),
          ]),
          el('div', { className: 'voxl-hub-inline' }, [
            ...(hasAutoFix
              ? [
                  el(
                    'button',
                    {
                      type: 'button',
                      className: 'voxl-btn-small amber',
                      onClick: () => {
                        const res = host.repairAssets();
                        host.onStatus(
                          res.repairedCount > 0
                            ? `Auto-repaired ${res.repairedCount} missing asset(s).`
                            : 'Nothing needed repair.'
                        );
                        render();
                      },
                    },
                    'Auto-Repair Missing Assets'
                  ),
                ]
              : []),
            el(
              'button',
              {
                type: 'button',
                className: 'voxl-btn-small',
                onClick: () => render(),
              },
              'Re-Scan Project'
            ),
          ]),
        ])
      );

      if (report.issues.length === 0) {
        body.appendChild(
          el('div', { className: 'voxl-hub-empty' }, [
            el('strong', {}, 'All checks passed!'),
            el(
              'p',
              {},
              'Every object references a valid voxel model, all Scratch references resolve cleanly, and your project is ready to play or export.'
            ),
          ])
        );
      } else {
        body.appendChild(
          el(
            'div',
            { className: 'voxl-hub-issue-list' },
            report.issues.map((issue) =>
              el('div', { className: `voxl-hub-issue ${issue.severity}` }, [
                el('div', { className: 'voxl-hub-issue-main' }, [
                  el('div', { className: 'voxl-hub-issue-title' }, [
                    el('span', { className: `voxl-sev-label ${issue.severity}` }, issue.severity.toUpperCase()),
                    el('strong', {}, issue.title),
                  ]),
                  el('p', { className: 'voxl-hub-issue-detail' }, issue.detail),
                ]),
                ...(issue.entityId
                  ? [
                      el(
                        'button',
                        {
                          type: 'button',
                          className: 'voxl-btn-small',
                          onClick: () => {
                            host.selectEntityAndFocus(issue.entityId!);
                            close();
                          },
                        },
                        'Inspect Object'
                      ),
                    ]
                  : []),
              ])
            )
          )
        );
      }
    } else if (activeTab === 'backups') {
      const autosave = host.getAutosaveSnapshot();
      const backups = host.getBackups();

      // Autosave block
      body.appendChild(
        el('div', { className: 'voxl-hub-section' }, [
          el('div', { className: 'voxl-hub-label-row' }, [
            el('h3', { className: 'voxl-hub-section-title' }, 'Autosave & Crash Recovery'),
            el(
              'button',
              {
                type: 'button',
                className: 'voxl-btn-small amber',
                onClick: () => {
                  host.createManualBackupNow('Manual Backup Snapshot');
                  render();
                },
              },
              '+ Create Backup Now'
            ),
          ]),
          autosave
            ? el('div', { className: 'voxl-hub-backup-row' }, [
                el('div', {}, [
                  el('strong', {}, `Latest Autosave: ${autosave.name}`),
                  el(
                    'div',
                    { className: 'voxl-hub-muted' },
                    `Saved ${fmtTime(autosave.savedAt)} · ${autosave.meta.entityCount} objects · ${autosave.meta.solidVoxelCount} voxels`
                  ),
                ]),
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'voxl-btn-small',
                    onClick: () => {
                      host.restoreSnapshot(autosave, 'Latest Autosave');
                      close();
                    },
                  },
                  'Restore Autosave'
                ),
              ])
            : el(
                'div',
                { className: 'voxl-hub-muted' },
                'No autosave stored yet. Edits are automatically backed up in the background.'
              ),
        ])
      );

      // Rolling backups list
      body.appendChild(
        el('div', { className: 'voxl-hub-section' }, [
          el('h3', { className: 'voxl-hub-section-title' }, `Automatic Rolling Backups (${backups.length}/8)`),
          backups.length === 0
            ? el(
                'div',
                { className: 'voxl-hub-muted' },
                'Automatic backups are captured before loading templates, restoring saves, or creating manual snapshots.'
              )
            : el(
                'div',
                { className: 'voxl-hub-backup-list' },
                backups.map((b) =>
                  el('div', { className: 'voxl-hub-backup-row' }, [
                    el('div', {}, [
                      el('strong', {}, `${b.projectName} — ${b.reason}`),
                      el(
                        'div',
                        { className: 'voxl-hub-muted' },
                        `${fmtTime(b.createdAt)} · ${b.entityCount} objects · ${b.modelCount} models`
                      ),
                    ]),
                    el(
                      'button',
                      {
                        type: 'button',
                        className: 'voxl-btn-small',
                        onClick: () => {
                          host.restoreBackupById(b.backupId);
                          close();
                        },
                      },
                      'Restore'
                    ),
                  ])
                )
              ),
        ])
      );

      // Safe Project JSON Import with Guided Recovery
      const textarea = el('textarea', {
        className: 'voxl-hub-textarea',
        placeholder: 'Paste a Voxl Project Snapshot JSON here to import with automatic syntax repair & validation...',
        value: importText,
        onInput: (e) => {
          importText = (e.target as HTMLTextAreaElement).value;
        },
      }) as HTMLTextAreaElement;
      textarea.rows = 4;

      body.appendChild(
        el('div', { className: 'voxl-hub-section' }, [
          el('h3', { className: 'voxl-hub-section-title' }, 'Import Project JSON (with Error Recovery)'),
          textarea,
          el('div', { className: 'voxl-hub-inline', style: { marginTop: '8px' } }, [
            el(
              'button',
              {
                type: 'button',
                className: 'voxl-btn-small amber',
                onClick: () => {
                  const res = parseAndRecoverJsonImport<SavedVoxlGameSnapshot>(importText);
                  if (!res.ok || !res.data) {
                    importFeedback = {
                      ok: false,
                      title: res.errorTitle || 'Import Failed',
                      detail: res.errorDetail || 'Could not read JSON.',
                      suggestion: res.suggestion,
                    };
                    render();
                    return;
                  }
                  const snap = res.data;
                  if (!Array.isArray(snap.worldRle) || !Array.isArray(snap.entities)) {
                    importFeedback = {
                      ok: false,
                      title: 'Not a valid Voxl Project file',
                      detail: 'Missing required "worldRle" or "entities" fields.',
                      suggestion: 'Make sure you pasted a full Voxl saved project JSON (version 1). Your current project was not changed.',
                    };
                    render();
                    return;
                  }
                  const ok = host.importProjectSnapshot(snap);
                  if (ok) {
                    host.onStatus(
                      res.repaired
                        ? `Imported "${snap.name}" (${res.repairNote})`
                        : `Imported project "${snap.name}" cleanly.`
                    );
                    close();
                  }
                },
              },
              'Validate & Import JSON'
            ),
          ]),
          ...(importFeedback
            ? [
                el('div', { className: `voxl-hub-feedback ${importFeedback.ok ? 'ok' : 'err'}` }, [
                  el('strong', {}, importFeedback.title),
                  el('div', {}, importFeedback.detail),
                  ...(importFeedback.suggestion
                    ? [el('div', { className: 'voxl-hub-muted' }, importFeedback.suggestion)]
                    : []),
                ]),
              ]
            : []),
        ])
      );
    } else {
      // Shortcuts cheat sheet
      body.appendChild(
        el(
          'div',
          { className: 'voxl-hub-grid' },
          SHORTCUT_GROUPS.map((grp) =>
            el('div', { className: 'voxl-hub-section' }, [
              el('h3', { className: 'voxl-hub-section-title' }, grp.title),
              el(
                'div',
                { className: 'voxl-shortcut-list' },
                grp.items.map((item) =>
                  el('div', { className: 'voxl-shortcut-row' }, [
                    el('kbd', { className: 'voxl-kbd' }, item.keys),
                    el('span', {}, item.desc),
                  ])
                )
              ),
            ])
          )
        )
      );
    }

    modal.appendChild(body);
  };

  render();
  document.body.appendChild(backdrop);
  return close;
}

// ============================================================================
// INTERACTIVE FIRST-PROJECT TUTORIAL WIDGET
// ============================================================================

export type TutorialStepKey =
  | 'select_or_move'
  | 'place_or_sculpt'
  | 'open_scratch'
  | 'edit_blocks'
  | 'play_preview';

interface TutorialStepDef {
  key: TutorialStepKey;
  title: string;
  body: string;
  actionLabel: string;
}

const TUTORIAL_STEPS: readonly TutorialStepDef[] = [
  {
    key: 'select_or_move',
    title: '1. Select & Position a Model',
    body: 'Click any object in the left Scene Hierarchy (or press G to drag it across the terrain). Hold Shift + Click to multi-select.',
    actionLabel: 'Focus Selected Object',
  },
  {
    key: 'place_or_sculpt',
    title: '2. Build or Sculpt Terrain',
    body: 'Use Place / Carve tools in the World Editor, or switch to Terrain Maker to paint hills, rivers, and barriers.',
    actionLabel: 'Open Terrain Maker',
  },
  {
    key: 'open_scratch',
    title: '3. Open Scratch Visual Logic',
    body: 'Switch to Scratch Logic to give your selected object interactive rules—no manual coding required.',
    actionLabel: 'Go to Scratch Logic',
  },
  {
    key: 'edit_blocks',
    title: '4. Snap a Block or Step-Debug',
    body: 'Search any of the 440 blocks on the left, drag one onto the canvas, or try the Step Debugger tab on the right.',
    actionLabel: 'Next Step',
  },
  {
    key: 'play_preview',
    title: '5. Play Your Game Live',
    body: 'Click PLAY LEVEL in the top right to jump in immediately with WASD + Space. Click STOP LEVEL anytime to keep editing.',
    actionLabel: 'Play Level Now',
  },
];

export class InteractiveTutorialWidget {
  private root: HTMLElement | null = null;
  private stepIdx = 0;
  private completed = new Set<TutorialStepKey>();
  private readonly callbacks: {
    onFocusObject: () => void;
    onOpenTerrain: () => void;
    onOpenScratch: () => void;
    onTogglePlay: () => void;
  };

  constructor(callbacks: {
    onFocusObject: () => void;
    onOpenTerrain: () => void;
    onOpenScratch: () => void;
    onTogglePlay: () => void;
  }) {
    this.callbacks = callbacks;
  }

  public isOpen(): boolean {
    return this.root !== null;
  }

  public open(reset = false): void {
    if (reset) {
      this.stepIdx = 0;
      this.completed.clear();
    }
    if (!this.root) {
      const card = el('aside', {
        className: 'voxl-tutorial-card',
        ariaLabel: 'Interactive First-Project Tutorial',
      });
      this.root = card;
      document.body.appendChild(card);
    }
    this.render();
  }

  public close(): void {
    if (this.root) {
      this.root.remove();
      this.root = null;
    }
  }

  public markStepDone(key: TutorialStepKey): void {
    if (!this.root) return;
    const wasNew = !this.completed.has(key);
    this.completed.add(key);
    if (wasNew && TUTORIAL_STEPS[this.stepIdx]?.key === key && this.stepIdx < TUTORIAL_STEPS.length - 1) {
      this.stepIdx++;
    }
    this.render();
  }

  private render(): void {
    if (!this.root) return;
    this.root.replaceChildren();
    const step = TUTORIAL_STEPS[this.stepIdx];
    const doneCount = this.completed.size;
    const allDone = doneCount >= TUTORIAL_STEPS.length;

    this.root.appendChild(
      el('div', { className: 'voxl-tut-head' }, [
        el('div', {}, [
          el('div', { className: 'voxl-tut-kicker' }, `Guided Tutorial · ${this.stepIdx + 1}/${TUTORIAL_STEPS.length}`),
          el('strong', { className: 'voxl-tut-title' }, allDone ? 'Tutorial Complete!' : step.title),
        ]),
        el(
          'button',
          {
            type: 'button',
            className: 'voxl-tut-close',
            ariaLabel: 'Close Tutorial',
            onClick: () => this.close(),
          },
          '✕'
        ),
      ])
    );

    // Progress dots bar
    this.root.appendChild(
      el(
        'div',
        { className: 'voxl-tut-progress' },
        TUTORIAL_STEPS.map((s, idx) =>
          el('button', {
            type: 'button',
            className: `voxl-tut-seg ${this.completed.has(s.key) ? 'done' : idx === this.stepIdx ? 'current' : ''}`,
            title: s.title,
            ariaLabel: s.title,
            onClick: () => {
              this.stepIdx = idx;
              this.render();
            },
          })
        )
      )
    );

    this.root.appendChild(
      el(
        'p',
        { className: 'voxl-tut-body' },
        allDone
          ? 'You know the full Voxl Studio loop! Try opening + NEW for genre templates or Project Hub for backups and health checks.'
          : step.body
      )
    );

    this.root.appendChild(
      el('div', { className: 'voxl-tut-actions' }, [
        (() => {
          const backBtn = el(
            'button',
            {
              type: 'button',
              className: 'voxl-btn-small',
              onClick: () => {
                this.stepIdx = Math.max(0, this.stepIdx - 1);
                this.render();
              },
            },
            'Back'
          ) as HTMLButtonElement;
          backBtn.disabled = this.stepIdx === 0;
          return backBtn;
        })(),
        el(
          'button',
          {
            type: 'button',
            className: 'voxl-btn-small amber',
            onClick: () => {
              if (allDone) {
                this.close();
                return;
              }
              if (step.key === 'select_or_move') this.callbacks.onFocusObject();
              else if (step.key === 'place_or_sculpt') this.callbacks.onOpenTerrain();
              else if (step.key === 'open_scratch') this.callbacks.onOpenScratch();
              else if (step.key === 'play_preview') this.callbacks.onTogglePlay();
              this.completed.add(step.key);
              if (this.stepIdx < TUTORIAL_STEPS.length - 1) {
                this.stepIdx++;
              }
              this.render();
            },
          },
          allDone ? 'Finish' : step.actionLabel
        ),
      ])
    );
  }
}

// ============================================================================
// CTRL+K QUICK COMMAND PALETTE (SPOTLIGHT SEARCH)
// ============================================================================

export type ExecutableStudioCommand = StudioCommandItem;

/**
 * Opens a fast keyboard-navigable Ctrl+K Spotlight Command Palette.
 * Returns a close callback.
 */
export function openCommandPaletteModal(
  commands: readonly StudioCommandItem[],
  onClose?: () => void
): () => void {
  let query = '';
  let activeIdx = 0;

  const backdrop = el('div', {
    className: 'voxl-cmd-backdrop',
    role: 'dialog',
    ariaLabel: 'Quick Command Palette',
  });

  const modal = el('div', { className: 'voxl-cmd-modal' });
  const listEl = el('div', { className: 'voxl-cmd-list', role: 'listbox' });

  const close = () => {
    window.removeEventListener('keydown', onKeyDown, true);
    backdrop.remove();
    onClose?.();
  };

  let visibleItems: StudioCommandItem[] = [];

  const executeSelected = () => {
    const picked = visibleItems[activeIdx];
    if (!picked) return;
    close();
    picked.run();
  };

  const renderList = () => {
    visibleItems = searchStudioCommands(query, commands, 16);
    if (activeIdx >= visibleItems.length) {
      activeIdx = Math.max(0, visibleItems.length - 1);
    }
    listEl.replaceChildren();

    if (visibleItems.length === 0) {
      listEl.appendChild(
        el(
          'div',
          { className: 'voxl-cmd-empty' },
          `No matching commands, objects, or extensions for "${query}".`
        )
      );
      return;
    }

    visibleItems.forEach((item, idx) => {
      const badgeClass = item.category.toLowerCase();
      const row = el(
        'button',
        {
          type: 'button',
          role: 'option',
          className: idx === activeIdx ? 'voxl-cmd-item active' : 'voxl-cmd-item',
          onClick: () => {
            activeIdx = idx;
            executeSelected();
          },
        },
        [
          el('div', { className: 'voxl-cmd-item-main' }, [
            el('span', { className: 'voxl-cmd-item-title' }, item.title),
            ...(item.subtitle ? [el('span', { className: 'voxl-cmd-item-sub' }, item.subtitle)] : []),
          ]),
          el('div', { className: 'voxl-cmd-item-right' }, [
            el('span', { className: `voxl-cmd-badge ${badgeClass}` }, item.category),
            ...(item.shortcut ? [el('kbd', { className: 'voxl-kbd' }, item.shortcut)] : []),
          ]),
        ]
      );
      row.addEventListener('mouseenter', () => {
        if (activeIdx !== idx) {
          activeIdx = idx;
          listEl.querySelectorAll('.voxl-cmd-item').forEach((n, i) => {
            n.classList.toggle('active', i === activeIdx);
          });
        }
      });
      listEl.appendChild(row);
    });
  };

  const searchInput = el('input', {
    type: 'search',
    className: 'voxl-cmd-input',
    placeholder: 'Jump to scene object, Scratch extension, template, or studio action...',
    ariaLabel: 'Command palette search',
    onInput: (e) => {
      query = (e.target as HTMLInputElement).value;
      activeIdx = 0;
      renderList();
    },
  }) as HTMLInputElement;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (visibleItems.length > 0) {
        activeIdx = (activeIdx + 1) % visibleItems.length;
        renderList();
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (visibleItems.length > 0) {
        activeIdx = (activeIdx - 1 + visibleItems.length) % visibleItems.length;
        renderList();
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      executeSelected();
    }
  };

  window.addEventListener('keydown', onKeyDown, true);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  modal.appendChild(
    el('div', { className: 'voxl-cmd-head' }, [
      el('span', { className: 'voxl-cmd-kicker' }, '⌘K'),
      searchInput,
      el(
        'button',
        {
          type: 'button',
          className: 'voxl-btn-small',
          ariaLabel: 'Close Command Palette',
          onClick: close,
        },
        'Esc'
      ),
    ])
  );
  modal.appendChild(listEl);
  modal.appendChild(
    el('div', { className: 'voxl-cmd-foot' }, [
      el('span', {}, '↑↓ Navigate · Enter Run · Esc Close'),
      el('span', {}, `${commands.length} items indexed`),
    ])
  );

  backdrop.appendChild(modal);
  document.body.appendChild(backdrop);
  renderList();
  requestAnimationFrame(() => searchInput.focus());

  return close;
}
